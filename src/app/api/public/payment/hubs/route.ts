import pool from "@/lib/db";
import { NextResponse } from "next/server";

export async function GET() {
    try {
        const [hubs]: any = await pool.query(`
            SELECT 
                h.HubId AS hub_id,
                h.Name AS hub_name,
                h.Description AS description,
                COUNT(DISTINCT s.StudentId) AS total_students,
                COUNT(DISTINCT c.ClassId) AS total_classes
            FROM hub h
            LEFT JOIN student s ON s.HubId = h.HubId
            LEFT JOIN class c ON c.HubId = h.HubId
            WHERE h.IsDeleted = 0 OR h.IsDeleted IS NULL
            GROUP BY h.HubId, h.Name, h.Description
            ORDER BY h.Name ASC
        `);

        return NextResponse.json({ message: "Success", hubs }, { status: 200 });
    } catch (error) {
        console.error("Error fetching public hubs list:", error);
        return NextResponse.json({ message: "Server error fetching hubs" }, { status: 500 });
    }
}
