import pool from "@/lib/db";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const query = searchParams.get("query")?.trim() || "";
        const hubId = searchParams.get("hubId");

        let sql = `
            SELECT 
                s.StudentId AS student_id,
                s.Name AS student_name,
                s.DateOfBirth AS date_of_birth,
                h.HubId AS hub_id,
                h.Name AS hub_name,
                COUNT(DISTINCT i.InvoiceId) AS unpaid_invoices_count,
                COALESCE(SUM(CASE WHEN i.IsPaid = 0 THEN i.Amount ELSE 0 END), 0) AS total_unpaid_amount
            FROM student s
            INNER JOIN hub h ON s.HubId = h.HubId
            LEFT JOIN invoice i ON s.StudentId = i.StudentId AND i.IsPaid = 0
            WHERE 1=1
        `;

        const params: any[] = [];

        if (hubId) {
            sql += ` AND s.HubId = ?`;
            params.push(hubId);
        }

        if (query) {
            sql += ` AND (s.Name LIKE ? OR s.StudentId = ?)`;
            params.push(`%${query}%`, isNaN(Number(query)) ? -1 : Number(query));
        }

        sql += `
            GROUP BY s.StudentId, s.Name, s.DateOfBirth, h.HubId, h.Name
            ORDER BY unpaid_invoices_count DESC, s.Name ASC
            LIMIT 50
        `;

        const [students]: any = await pool.query(sql, params);

        let hubInfo: { hub_id: number; hub_name: string; description: string | null } | null = null;
        if (hubId) {
            const [hubRows]: any = await pool.query(
                "SELECT HubId AS hub_id, Name AS hub_name, Description AS description FROM hub WHERE HubId = ? LIMIT 1",
                [hubId]
            );
            if (hubRows.length > 0) {
                hubInfo = hubRows[0];
            }
        }

        return NextResponse.json({ message: "Success", students, hub: hubInfo }, { status: 200 });
    } catch (error) {
        console.error("Error fetching public students list:", error);
        return NextResponse.json({ message: "Server error fetching students" }, { status: 500 });
    }
}
