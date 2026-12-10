import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import type { PoolConnection } from "mysql2/promise";

export async function POST(req: Request) {
    let connection: PoolConnection | undefined;
    try {
        const { newStudentForm, hubId } = await req.json();
        
        // Check permission
        const permissionCheck = await checkPermission(req, PERMISSIONS.CREATE_STUDENT, hubId, { hubId });
        if (permissionCheck instanceof NextResponse) {
            return permissionCheck;
        }
        const { name, birthday, parentContacts } = newStudentForm;

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const queryNewStudent = `
            INSERT INTO student (Name, DateOfBirth, HubId)
            VALUES (?, ?, ?)
        `;

        const [result]: any = await connection.query(queryNewStudent, [name, birthday ? birthday : null, hubId]);
        const newStudentId = result.insertId;

        if (Array.isArray(parentContacts) && parentContacts.length > 0) {
            const validContacts = parentContacts
                .filter((c: any) => c && c.name?.trim() && c.contact?.trim() && ['Phone', 'Email'].includes(c.contactType))
                .map((c: any) => [
                    newStudentId,
                    String(c.name).trim(),
                    ['Father', 'Mother', 'Guardian', 'Other'].includes(c.parentRole) ? c.parentRole : 'Guardian',
                    c.contactType,
                    String(c.contact).trim(),
                    c.isPrimary ? 1 : 0,
                ]);

            if (validContacts.length > 0) {
                await connection.query(
                    `INSERT INTO student_parent_contact (StudentId, Name, ParentRole, ContactType, Contact, IsPrimary)
                     VALUES ?`,
                    [validContacts]
                );
            }
        }

        await connection.commit();
        return NextResponse.json({ message: "Success", newStudentId }, { status: 200 });

    } catch (error) {
        if (connection) await connection.rollback();
        console.log("Error ", error);
        return NextResponse.json({ message: "Server error" }, { status: 500 });
    } finally {
        if (connection) connection.release();
    }
}
