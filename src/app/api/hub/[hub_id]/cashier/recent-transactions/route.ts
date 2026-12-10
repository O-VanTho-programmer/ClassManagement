import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

export async function GET(
    req: Request,
    { params }: { params: Promise<{ hub_id: string }> }
) {
    const { hub_id } = await params;
    const hubIdNum = Number(hub_id);

    // Authorize: Hub Owner or staff with TUITION_MANAGEMENT
    const permissionCheck = await checkPermission(req, PERMISSIONS.TUITION_MANAGEMENT, hub_id);
    if (permissionCheck instanceof NextResponse) {
        return permissionCheck;
    }

    try {
        const query = `
            SELECT 
                tt.TransactionId AS transaction_id,
                po.OrderCode AS order_code,
                tt.StudentId AS student_id,
                s.Name AS student_name,
                tt.Amount AS amount,
                tt.PaymentMethod AS payment_method,
                tt.BankTransactionRef AS cashier_notes,
                DATE_FORMAT(tt.PaidAt, '%Y-%m-%d %H:%i:%s') AS paid_at,
                tt.Status AS status,
                GROUP_CONCAT(DISTINCT c.Name SEPARATOR ', ') AS class_names
            FROM tuition_transaction tt
            INNER JOIN student s ON tt.StudentId = s.StudentId
            INNER JOIN payment_order po ON tt.PaymentOrderId = po.PaymentOrderId
            LEFT JOIN payment_order_item poi ON po.PaymentOrderId = poi.PaymentOrderId
            LEFT JOIN invoice i ON poi.InvoiceId = i.InvoiceId
            LEFT JOIN class c ON i.ClassId = c.ClassId
            WHERE tt.HubId = ?
            GROUP BY tt.TransactionId
            ORDER BY tt.PaidAt DESC
            LIMIT 20
        `;

        const [rows] = await pool.query(query, [hubIdNum]);

        return NextResponse.json({
            status: "success",
            transactions: rows
        }, { status: 200 });

    } catch (error: any) {
        console.error("Error in cashier recent-transactions API:", error);
        return NextResponse.json({
            message: "Failed to fetch recent transactions.",
            error: error.message
        }, { status: 500 });
    }
}
