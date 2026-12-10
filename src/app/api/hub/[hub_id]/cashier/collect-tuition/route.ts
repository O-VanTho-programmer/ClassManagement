import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { dispatchNotification } from "@/lib/notifications";
import { sendPaymentReceiptEmail } from "@/lib/billingEmails";
import type { PoolConnection } from "mysql2/promise";

export async function POST(
    req: Request,
    { params }: { params: Promise<{ hub_id: string }> }
) {
    const { hub_id } = await params;
    const hubIdNum = Number(hub_id);

    // 1. Authorize: Hub Owner or staff with TUITION_MANAGEMENT
    const permissionCheck = await checkPermission(req, PERMISSIONS.TUITION_MANAGEMENT, hub_id);
    if (permissionCheck instanceof NextResponse) {
        return permissionCheck;
    }

    const { user: cashierUser } = permissionCheck;

    let connection: PoolConnection | undefined;

    try {
        const body = await req.json();
        const { studentId, invoiceIds, paymentMethod = 'Cash', cashierNotes, tenderedAmount } = body;

        if (!studentId || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
            return NextResponse.json({
                message: "Missing required parameters: studentId and a non-empty invoiceIds array."
            }, { status: 400 });
        }

        connection = await pool.getConnection();

        // 2. Verify student belongs to this hub
        const [studentRows]: any[] = await connection.query(
            "SELECT StudentId, Name FROM student WHERE StudentId = ? AND HubId = ?",
            [studentId, hubIdNum]
        );

        if (studentRows.length === 0) {
            return NextResponse.json({
                message: "Student not found in this hub."
            }, { status: 404 });
        }

        const student = studentRows[0];

        // 3. Verify and fetch all specified invoices
        const [invoices]: any[] = await connection.query(
            `SELECT 
                i.InvoiceId,
                i.Amount,
                i.IsPaid,
                i.Version,
                i.DueDate,
                c.ClassId,
                c.Name AS ClassName,
                c.Subject
             FROM invoice i
             INNER JOIN class c ON i.ClassId = c.ClassId
             WHERE i.InvoiceId IN (?) 
               AND i.StudentId = ?
               AND c.HubId = ?`,
            [invoiceIds, studentId, hubIdNum]
        );

        if (invoices.length !== invoiceIds.length) {
            return NextResponse.json({
                message: "One or more invoices do not exist or do not belong to this student/hub."
            }, { status: 400 });
        }

        // Check if any invoice is already paid
        const alreadyPaid = invoices.filter((inv: any) => inv.IsPaid === 1);
        if (alreadyPaid.length > 0) {
            return NextResponse.json({
                message: `Invoice #${alreadyPaid[0].InvoiceId} (${alreadyPaid[0].ClassName}) is already marked as Paid.`
            }, { status: 400 });
        }

        const totalAmount = invoices.reduce((sum: number, inv: any) => sum + Number(inv.Amount), 0);

        // Generate unique order code for in-person cash settlement
        const orderCode = `CASH-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;
        const idempotencyKey = `CASH_TX_${orderCode}_${Date.now()}`;

        // 4. Atomic SQL Transaction
        await connection.beginTransaction();

        // Insert into payment_order
        const [orderResult]: any = await connection.query(
            `INSERT INTO payment_order 
             (OrderCode, StudentId, HubId, TotalAmount, Status, CreatedDate, UpdatedDate)
             VALUES (?, ?, ?, ?, 'Completed', NOW(), NOW())`,
            [orderCode, studentId, hubIdNum, totalAmount]
        );

        const paymentOrderId = orderResult.insertId;

        // Insert into payment_order_item
        const orderItemsValues = invoices.map((inv: any) => [
            paymentOrderId,
            inv.InvoiceId,
            inv.Amount
        ]);

        await connection.query(
            `INSERT INTO payment_order_item (PaymentOrderId, InvoiceId, Amount) VALUES ?`,
            [orderItemsValues]
        );

        // Insert into tuition_transaction
        const notesRef = cashierNotes ? `${paymentMethod} | ${cashierNotes}` : `${paymentMethod} (In-person counter)`;
        const [txResult]: any = await connection.query(
            `INSERT INTO tuition_transaction 
             (IdempotencyKey, PaymentOrderId, StudentId, HubId, Amount, PaymentMethod, BankTransactionRef, Status, PaidAt, RawPayload)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Success', NOW(), ?)`,
            [
                idempotencyKey,
                paymentOrderId,
                studentId,
                hubIdNum,
                totalAmount,
                paymentMethod,
                notesRef,
                JSON.stringify({
                    cashierUserId: cashierUser.userId,
                    cashierName: cashierUser.name,
                    tenderedAmount: tenderedAmount || totalAmount,
                    changeGiven: tenderedAmount ? Math.max(0, Number(tenderedAmount) - totalAmount) : 0,
                    notes: cashierNotes || null
                })
            ]
        );

        const transactionId = txResult.insertId;

        // Mark invoices as Paid
        await connection.query(
            `UPDATE invoice SET IsPaid = 1, UpdatedDate = NOW() WHERE InvoiceId IN (?)`,
            [invoiceIds]
        );

        await connection.commit();

        // 5. Trigger automated notifications to teachers, assistants, hub owners, and cashiers
        try {
            for (const inv of invoices) {
                const formattedAmount = Number(inv.Amount).toLocaleString('en-US');
                await dispatchNotification({
                    hubId: hubIdNum,
                    classId: Number(inv.ClassId),
                    title: `Tuition Received: ${student.Name}`,
                    snippet: `${student.Name} paid $${formattedAmount} for ${inv.ClassName} via ${paymentMethod} (Receipt #${orderCode}).`,
                    content: `<p>Dear Teacher & Finance Team,</p>
                              <p>Student <b>${student.Name}</b> has completed tuition payment for <b>${inv.ClassName}</b> at the cashier counter.</p>
                              <div class="my-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                                <p class="text-sm font-semibold text-emerald-800">Receipt Details:</p>
                                <ul class="text-xs text-emerald-700 mt-1 space-y-1">
                                    <li><b>Receipt Code:</b> ${orderCode}</li>
                                    <li><b>Amount Paid:</b> $${formattedAmount}</li>
                                    <li><b>Payment Method:</b> ${paymentMethod}</li>
                                    <li><b>Cashier Staff:</b> ${cashierUser.name}</li>
                                    <li><b>Notes:</b> ${cashierNotes || 'In-person payment settled'}</li>
                                    <li><b>Timestamp:</b> ${new Date().toLocaleString()}</li>
                                </ul>
                              </div>
                              <p>The class invoice has automatically been marked as <b>Paid</b>.</p>`,
                    category: 'class',
                    type: 'tuition_paid',
                    deepLink: `/dashboard/hub/${hubIdNum}/classes/${inv.ClassId}/invoices`
                });
            }
        } catch (notifErr) {
            console.error("Error dispatching in-person tuition notification:", notifErr);
        }

        // 6. Send digital receipt email to parent contacts (non-blocking)
        try {
            await sendPaymentReceiptEmail({
                studentId: Number(studentId),
                hubId: hubIdNum,
                orderCode,
                paymentMethod,
                transactionRef: notesRef,
                paidAt: new Date(),
                totalAmount,
                cashierName: cashierUser.name,
                items: invoices.map((inv: any) => ({
                    className: inv.ClassName,
                    amount: Number(inv.Amount),
                    cycle: inv.Version,
                })),
            });
        } catch (emailErr) {
            console.error("Error sending cashier receipt email:", emailErr);
        }

        return NextResponse.json({
            status: "success",
            message: "In-person tuition payment recorded successfully.",
            receipt: {
                transactionId,
                orderCode,
                paidAt: new Date().toISOString(),
                paymentMethod,
                studentId,
                studentName: student.Name,
                totalAmount,
                tenderedAmount: tenderedAmount || totalAmount,
                changeDue: tenderedAmount ? Math.max(0, Number(tenderedAmount) - totalAmount) : 0,
                cashierNotes: cashierNotes || '',
                cashierName: cashierUser.name,
                invoices: invoices.map((inv: any) => ({
                    invoiceId: inv.InvoiceId,
                    classId: inv.ClassId,
                    className: inv.ClassName,
                    subject: inv.Subject,
                    cycle: inv.Version,
                    amount: inv.Amount
                }))
            }
        }, { status: 200 });

    } catch (error: any) {
        if (connection) {
            await connection.rollback();
        }
        console.error("Error in cashier collect-tuition API:", error);
        return NextResponse.json({
            message: "Failed to process in-person tuition payment.",
            error: error.message
        }, { status: 500 });
    } finally {
        if (connection) {
            connection.release();
        }
    }
}
