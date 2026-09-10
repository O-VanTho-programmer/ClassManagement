import pool from "@/lib/db";
import { generateId } from "@/utils/generateId";
import { NextResponse } from "next/server";
import type { PoolConnection } from "mysql2/promise";

export async function POST(req: Request) {
    let connection: PoolConnection | undefined;
    try {
        const body = await req.json();
        const { studentId, invoiceIds } = body;

        if (!studentId || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
            return NextResponse.json({ 
                message: "Bad Request: studentId and a non-empty list of invoiceIds are required" 
            }, { status: 400 });
        }

        connection = await pool.getConnection();

        // 1. Fetch student info and hub
        const [studentRows]: any[] = await connection.query(
            "SELECT s.StudentId, s.Name, s.HubId, h.Name AS HubName FROM student s INNER JOIN hub h ON s.HubId = h.HubId WHERE s.StudentId = ?",
            [studentId]
        );

        if (studentRows.length === 0) {
            return NextResponse.json({ message: "Student not found" }, { status: 404 });
        }

        const student = studentRows[0];

        // 2. Fetch selected invoices and ensure they belong to this student and are unpaid
        const [invoiceRows]: any[] = await connection.query(
            `SELECT 
                i.InvoiceId, 
                i.ClassId, 
                i.Amount, 
                i.IsPaid, 
                i.Version,
                c.Name AS ClassName,
                c.Subject
             FROM invoice i
             INNER JOIN class c ON i.ClassId = c.ClassId
             WHERE i.InvoiceId IN (?) AND i.StudentId = ?`,
            [invoiceIds, studentId]
        );

        if (invoiceRows.length !== invoiceIds.length) {
            return NextResponse.json({ 
                message: "Some selected invoices could not be found or do not belong to this student." 
            }, { status: 400 });
        }

        // Check if any invoice is already paid
        const alreadyPaid = invoiceRows.filter((inv: any) => inv.IsPaid === 1);
        if (alreadyPaid.length > 0) {
            return NextResponse.json({ 
                message: "One or more of the selected invoices have already been paid." 
            }, { status: 400 });
        }

        const totalAmount = invoiceRows.reduce((sum: number, inv: any) => sum + Number(inv.Amount), 0);

        const orderCode = `TD${generateId(6).toUpperCase()}`;

        await connection.beginTransaction();

        const [orderResult]: any = await connection.query(
            `INSERT INTO payment_order (OrderCode, StudentId, HubId, TotalAmount, Status)
             VALUES (?, ?, ?, ?, 'Pending')`,
            [orderCode, studentId, student.HubId, totalAmount]
        );

        const paymentOrderId = orderResult.insertId;

        const orderItemValues = invoiceRows.map((inv: any) => [
            paymentOrderId,
            inv.InvoiceId,
            inv.Amount
        ]);

        await connection.query(
            `INSERT INTO payment_order_item (PaymentOrderId, InvoiceId, Amount)
             VALUES ?`,
            [orderItemValues]
        );

        await connection.commit();

        // 6. Build VietQR payment parameters
        const bankId = process.env.VIETQR_BANK_ID || "MB";
        const accountNo = process.env.VIETQR_ACCOUNT_NO || "0948888999";
        const accountName = process.env.VIETQR_ACCOUNT_NAME || "TUTORDESK ACADEMY";
        const template = process.env.VIETQR_TEMPLATE || "compact2";

        const vietQrUrl = `https://img.vietqr.io/image/${bankId}-${accountNo}-${template}.png?amount=${totalAmount}&addInfo=${orderCode}&accountName=${encodeURIComponent(accountName)}`;

        return NextResponse.json({
            message: "Order created successfully",
            order: {
                order_id: paymentOrderId,
                order_code: orderCode,
                total_amount: totalAmount,
                student_id: student.StudentId,
                student_name: student.Name,
                hub_id: student.HubId,
                hub_name: student.HubName,
                status: "Pending",
                items: invoiceRows.map((inv: any) => ({
                    invoice_id: inv.InvoiceId,
                    class_id: inv.ClassId,
                    class_name: inv.ClassName,
                    subject: inv.Subject,
                    version: inv.Version,
                    amount: inv.Amount
                })),
                bank_details: {
                    bank_id: bankId,
                    account_no: accountNo,
                    account_name: accountName,
                    transfer_memo: orderCode,
                    amount: totalAmount
                },
                viet_qr_url: vietQrUrl
            }
        }, { status: 201 });

    } catch (error) {
        console.error("Error creating payment order:", error);
        if (connection) await connection.rollback();
        return NextResponse.json({ message: "Server error creating payment order" }, { status: 500 });
    } finally {
        if (connection) connection.release();
    }
}
