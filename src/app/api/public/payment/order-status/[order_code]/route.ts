import pool from "@/lib/db";
import { NextResponse } from "next/server";

export async function GET(
    req: Request,
    { params }: { params: Promise<{ order_code: string }> }
) {
    try {
        const { order_code } = await params;

        if (!order_code) {
            return NextResponse.json({ message: "Bad Request: order_code is required" }, { status: 400 });
        }

        // Fetch payment_order
        const [orderRows]: any[] = await pool.query(
            `SELECT 
                po.PaymentOrderId AS order_id,
                po.OrderCode AS order_code,
                po.StudentId AS student_id,
                s.Name AS student_name,
                po.HubId AS hub_id,
                h.Name AS hub_name,
                po.TotalAmount AS total_amount,
                po.Status AS status,
                po.CreatedDate AS created_date
             FROM payment_order po
             INNER JOIN student s ON po.StudentId = s.StudentId
             INNER JOIN hub h ON po.HubId = h.HubId
             WHERE po.OrderCode = ?`,
            [order_code]
        );

        if (orderRows.length === 0) {
            return NextResponse.json({ message: "Order not found" }, { status: 404 });
        }

        const order = orderRows[0];

        // Fetch items
        const [itemRows]: any[] = await pool.query(
            `SELECT 
                poi.PaymentOrderItemId,
                poi.InvoiceId,
                poi.Amount,
                c.ClassId,
                c.Name AS ClassName,
                c.Subject,
                i.Version
             FROM payment_order_item poi
             INNER JOIN invoice i ON poi.InvoiceId = i.InvoiceId
             INNER JOIN class c ON i.ClassId = c.ClassId
             WHERE poi.PaymentOrderId = ?`,
            [order.order_id]
        );

        // Fetch transaction details if completed
        let transaction = null;
        if (order.status === "Completed") {
            const [txRows]: any[] = await pool.query(
                `SELECT 
                    TransactionId AS transaction_id,
                    IdempotencyKey AS idempotency_key,
                    BankTransactionRef AS bank_transaction_ref,
                    PaymentMethod AS payment_method,
                    DATE_FORMAT(PaidAt, '%Y-%m-%d %H:%i:%s') AS paid_at
                 FROM tuition_transaction
                 WHERE PaymentOrderId = ? AND Status = 'Success'
                 LIMIT 1`,
                [order.order_id]
            );
            if (txRows.length > 0) {
                transaction = txRows[0];
            }
        }

        return NextResponse.json({
            message: "Success",
            order: {
                ...order,
                items: itemRows.map((item: any) => ({
                    invoice_id: item.InvoiceId,
                    class_id: item.ClassId,
                    class_name: item.ClassName,
                    subject: item.Subject,
                    version: item.Version,
                    amount: item.Amount
                })),
                transaction
            }
        }, { status: 200 });

    } catch (error) {
        console.error("Error fetching order status:", error);
        return NextResponse.json({ message: "Server error fetching order status" }, { status: 500 });
    }
}
