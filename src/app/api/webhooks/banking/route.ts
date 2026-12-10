import pool from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications";
import { verifyWebhookSignature } from "@/lib/webhookSecurity";
import { sendPaymentReceiptEmail } from "@/lib/billingEmails";
import { NextResponse } from "next/server";
import type { PoolConnection } from "mysql2/promise";

export async function POST(req: Request) {
    let connection: PoolConnection | undefined;
    try {
        const rawBody = await req.text();

        const webhookSecret = process.env.WEBHOOK_SECRET;
        if (webhookSecret) {
            const verification = verifyWebhookSignature(
                rawBody,
                req.headers.get("x-webhook-signature"),
                req.headers.get("x-webhook-timestamp"),
                webhookSecret
            );
            if (!verification.valid) {
                return NextResponse.json(
                    { message: `Unauthorized: ${verification.reason}` },
                    { status: 401 }
                );
            }
        }

        let body: any;
        try {
            body = JSON.parse(rawBody);
        } catch {
            return NextResponse.json({ message: "Bad Request: Invalid JSON payload" }, { status: 400 });
        }

        const idempotencyKey = body.idempotency_key || body.transaction_id || body.transactionId || body.reference || body.id;
        const amount = Number(body.amount || body.transferAmount || 0);
        const description = (body.description || body.content || body.transferContent || body.orderCode || "").toString();
        const bankTransactionRef = body.bank_transaction_ref || body.bankRef || body.transaction_id || body.id || null;

        if (!idempotencyKey) {
            return NextResponse.json({
                message: "Bad Request: idempotency_key (or transaction_id) is required"
            }, { status: 400 });
        }

        connection = await pool.getConnection();

        // 1. Idempotency Check: Prevent double-charging / duplicate processing
        const [existingTx]: any[] = await connection.query(
            "SELECT TransactionId, PaymentOrderId, Status, PaidAt FROM tuition_transaction WHERE IdempotencyKey = ?",
            [idempotencyKey.toString()]
        );

        if (existingTx.length > 0) {
            return NextResponse.json({
                status: "ignored_duplicate",
                message: "This banking transaction has already been processed.",
                transaction_id: existingTx[0].TransactionId,
                paid_at: existingTx[0].PaidAt
            }, { status: 200 });
        }

        // 2. Extract Order Code (Pattern: TD followed by 6 alphanumeric characters, case-insensitive)
        const orderCodeMatch = description.toUpperCase().match(/TD[A-Z0-9]{6}/);
        const orderCode = orderCodeMatch ? orderCodeMatch[0] : null;

        if (!orderCode) {
            return NextResponse.json({
                message: `Order code matching format 'TDXXXXXX' was not found in transfer content: "${description}"`
            }, { status: 400 });
        }

        // 3. Locate the payment_order
        const [orderRows]: any[] = await connection.query(
            `SELECT 
                po.PaymentOrderId,
                po.OrderCode,
                po.StudentId,
                po.HubId,
                po.TotalAmount,
                po.Status,
                s.Name AS StudentName
             FROM payment_order po
             INNER JOIN student s ON po.StudentId = s.StudentId
             WHERE po.OrderCode = ?`,
            [orderCode]
        );

        if (orderRows.length === 0) {
            return NextResponse.json({
                message: `Payment order with code ${orderCode} not found.`
            }, { status: 404 });
        }

        const order = orderRows[0];

        // 4. Validate Amount
        if (amount < Number(order.TotalAmount)) {
            return NextResponse.json({
                message: `Transferred amount (${amount}) is less than required order total (${order.TotalAmount}).`
            }, { status: 400 });
        }

        // 5. Atomic SQL Transaction to update ledger and invoice records
        await connection.beginTransaction();

        // Insert into tuition_transaction
        const [txResult]: any = await connection.query(
            `INSERT INTO tuition_transaction 
             (IdempotencyKey, PaymentOrderId, StudentId, HubId, Amount, PaymentMethod, BankTransactionRef, Status, PaidAt, RawPayload)
             VALUES (?, ?, ?, ?, ?, 'VietQR', ?, 'Success', NOW(), ?)`,
            [
                idempotencyKey.toString(),
                order.PaymentOrderId,
                order.StudentId,
                order.HubId,
                amount,
                bankTransactionRef ? bankTransactionRef.toString() : null,
                JSON.stringify(body)
            ]
        );

        const transactionId = txResult.insertId;

        // Update payment_order status
        await connection.query(
            "UPDATE payment_order SET Status = 'Completed', UpdatedDate = NOW() WHERE PaymentOrderId = ?",
            [order.PaymentOrderId]
        );

        // Fetch all linked invoice items to update
        const [orderItems]: any[] = await connection.query(
            `SELECT 
                poi.InvoiceId, 
                poi.Amount, 
                i.ClassId, 
                c.Name AS ClassName
             FROM payment_order_item poi
             INNER JOIN invoice i ON poi.InvoiceId = i.InvoiceId
             INNER JOIN class c ON i.ClassId = c.ClassId
             WHERE poi.PaymentOrderId = ?`,
            [order.PaymentOrderId]
        );

        const invoiceIds = orderItems.map((item: any) => item.InvoiceId);
        if (invoiceIds.length > 0) {
            await connection.query(
                "UPDATE invoice SET IsPaid = 1, UpdatedDate = NOW() WHERE InvoiceId IN (?)",
                [invoiceIds]
            );
        }

        await connection.commit();

        // Trigger automated notifications to teachers & assistants for each paid class
        try {
            for (const item of orderItems) {
                const formattedAmount = Number(item.Amount).toLocaleString('en-US');
                await dispatchNotification({
                    hubId: Number(order.HubId),
                    classId: Number(item.ClassId),
                    title: `Tuition Received: ${order.StudentName}`,
                    snippet: `${order.StudentName} paid tuition of $${formattedAmount} for ${item.ClassName} via VietQR.`,
                    content: `<p>Dear Teacher,</p>
                              <p>Student <b>${order.StudentName}</b> has completed tuition payment for your class <b>${item.ClassName}</b>.</p>
                              <div class="my-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                                <p class="text-sm font-semibold text-emerald-800">Payment Details:</p>
                                <ul class="text-xs text-emerald-700 mt-1 space-y-1">
                                    <li><b>Order Reference:</b> ${orderCode}</li>
                                    <li><b>Amount:</b> $${formattedAmount}</li>
                                    <li><b>Payment Method:</b> VietQR Dynamic Bank Transfer</li>
                                    <li><b>Transaction Ref:</b> ${bankTransactionRef || 'N/A'}</li>
                                </ul>
                              </div>
                              <p>The class invoice has automatically been marked as <b>Paid</b>.</p>`,
                    category: 'class',
                    type: 'tuition_paid',
                    deepLink: `/dashboard/hub/${order.HubId}/classes/${item.ClassId}/invoices`
                });
            }
        } catch (notifErr) {
            console.error("Error dispatching tuition paid notifications:", notifErr);
        }

        // Send digital receipt email to parent contacts (non-blocking)
        try {
            await sendPaymentReceiptEmail({
                studentId: Number(order.StudentId),
                hubId: Number(order.HubId),
                orderCode,
                paymentMethod: "VietQR Bank Transfer",
                transactionRef: bankTransactionRef ? bankTransactionRef.toString() : null,
                paidAt: new Date(),
                totalAmount: amount,
                items: orderItems.map((item: any) => ({
                    className: item.ClassName,
                    amount: Number(item.Amount),
                })),
            });
        } catch (emailErr) {
            console.error("Error sending VietQR receipt email:", emailErr);
        }

        return NextResponse.json({
            status: "success",
            message: "Tuition payment processed and recorded successfully.",
            transaction_id: transactionId,
            order_code: orderCode,
            paid_amount: amount,
            student_name: order.StudentName,
            classes_count: orderItems.length
        }, { status: 200 });

    } catch (error: any) {
        console.error("Error in banking webhook:", error);
        if (connection) await connection.rollback();

        // Catch MySQL duplicate key on idempotencyKey gracefully
        if (error.code === 'ER_DUP_ENTRY') {
            return NextResponse.json({
                status: "ignored_duplicate",
                message: "Duplicate idempotency key detected at database level."
            }, { status: 200 });
        }

        return NextResponse.json({ message: "Server error in banking webhook" }, { status: 500 });
    } finally {
        if (connection) connection.release();
    }
}
