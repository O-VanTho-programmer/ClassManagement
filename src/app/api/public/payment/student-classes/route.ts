import pool from "@/lib/db";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const studentId = searchParams.get("studentId");

        if (!studentId) {
            return NextResponse.json({ message: "Bad Request: studentId is required" }, { status: 400 });
        }

        // 1. Fetch student and hub info
        const queryStudent = `
            SELECT 
                s.StudentId AS student_id,
                s.Name AS student_name,
                s.DateOfBirth AS date_of_birth,
                h.HubId AS hub_id,
                h.Name AS hub_name
            FROM student s
            INNER JOIN hub h ON s.HubId = h.HubId
            WHERE s.StudentId = ?
        `;
        const [studentRows]: any[] = await pool.query(queryStudent, [studentId]);

        if (studentRows.length === 0) {
            return NextResponse.json({ message: "Student not found" }, { status: 404 });
        }

        const student = studentRows[0];

        // 2. Fetch all unpaid invoices for this student across all their enrolled classes
        const queryInvoices = `
            SELECT 
                i.InvoiceId AS invoice_id,
                i.ClassId AS class_id,
                c.Name AS class_name,
                c.Subject AS subject,
                c.TuitionType AS tuition_type,
                u.Name AS teacher_name,
                i.Version AS version,
                i.Amount AS amount,
                DATE_FORMAT(i.DueDate, '%Y-%m-%d') AS due_date,
                i.IsPaid AS is_paid,
                CASE 
                    WHEN i.IsPaid = 0 AND i.DueDate < CURDATE() THEN 1 
                    ELSE 0 
                END AS is_overdue
            FROM invoice i
            INNER JOIN class c ON i.ClassId = c.ClassId
            LEFT JOIN user u ON c.TeacherUserId = u.UserId
            WHERE i.StudentId = ? AND i.IsPaid = 0
            ORDER BY is_overdue DESC, i.DueDate ASC, c.Name ASC
        `;
        const [invoices]: any[] = await pool.query(queryInvoices, [studentId]);

        // 3. Also fetch recently paid invoices for record transparency (limit 5)
        const queryPaidInvoices = `
            SELECT 
                i.InvoiceId AS invoice_id,
                c.Name AS class_name,
                c.Subject AS subject,
                i.Version AS version,
                i.Amount AS amount,
                DATE_FORMAT(i.DueDate, '%Y-%m-%d') AS due_date,
                DATE_FORMAT(i.UpdatedDate, '%Y-%m-%d %H:%i') AS paid_date
            FROM invoice i
            INNER JOIN class c ON i.ClassId = c.ClassId
            WHERE i.StudentId = ? AND i.IsPaid = 1
            ORDER BY i.UpdatedDate DESC
            LIMIT 5
        `;
        const [paidInvoices]: any[] = await pool.query(queryPaidInvoices, [studentId]);

        return NextResponse.json({
            message: "Success",
            student,
            unpaid_invoices: invoices,
            recent_paid_invoices: paidInvoices
        }, { status: 200 });
    } catch (error) {
        console.error("Error fetching student unpaid classes:", error);
        return NextResponse.json({ message: "Server error fetching student classes" }, { status: 500 });
    }
}
