import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

const VALID_ROLES = new Set(["Father", "Mother", "Guardian", "Other"]);
const VALID_TYPES = new Set(["Phone", "Email"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; student_id: string; contact_id: string }> }
) {
  try {
    const { hub_id, student_id, contact_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.EDIT_STUDENT, hub_id);
    if (perm instanceof NextResponse) return perm;

    const hubIdNum = Number(hub_id);
    const studentIdNum = Number(student_id);
    const contactIdNum = Number(contact_id);

    const [existing]: any[] = await pool.query(
      `SELECT spc.*
       FROM student_parent_contact spc
       INNER JOIN student s ON spc.StudentId = s.StudentId
       WHERE spc.ContactId = ? AND spc.StudentId = ? AND s.HubId = ?`,
      [contactIdNum, studentIdNum, hubIdNum]
    );

    if (existing.length === 0) {
      return NextResponse.json({ message: "Parent contact not found" }, { status: 404 });
    }

    const current = existing[0];
    const body = await req.json();
    const name = body.name !== undefined ? String(body.name).trim() : current.Name;
    const parentRole = body.parentRole || body.parent_role || current.ParentRole;
    const contactType = body.contactType || body.contact_type || current.ContactType;
    const contact = body.contact !== undefined ? String(body.contact).trim() : current.Contact;
    const isPrimary = body.isPrimary !== undefined || body.is_primary !== undefined
      ? (body.isPrimary || body.is_primary ? 1 : 0)
      : current.IsPrimary;

    if (!name || !contact) {
      return NextResponse.json({ message: "Name and contact are required" }, { status: 400 });
    }
    if (!VALID_ROLES.has(parentRole) || !VALID_TYPES.has(contactType)) {
      return NextResponse.json({ message: "Invalid parentRole or contactType" }, { status: 400 });
    }
    if (contactType === "Email" && !EMAIL_REGEX.test(contact)) {
      return NextResponse.json({ message: "Invalid email address format" }, { status: 400 });
    }

    await pool.query(
      `UPDATE student_parent_contact
       SET Name = ?, ParentRole = ?, ContactType = ?, Contact = ?, IsPrimary = ?
       WHERE ContactId = ? AND StudentId = ?`,
      [name, parentRole, contactType, contact, isPrimary, contactIdNum, studentIdNum]
    );

    return NextResponse.json({ status: "success", message: "Parent contact updated" }, { status: 200 });
  } catch (error: any) {
    console.error("PATCH parent contact error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; student_id: string; contact_id: string }> }
) {
  try {
    const { hub_id, student_id, contact_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.EDIT_STUDENT, hub_id);
    if (perm instanceof NextResponse) return perm;

    const hubIdNum = Number(hub_id);
    const studentIdNum = Number(student_id);
    const contactIdNum = Number(contact_id);

    const [delRes]: any = await pool.query(
      `DELETE spc FROM student_parent_contact spc
       INNER JOIN student s ON spc.StudentId = s.StudentId
       WHERE spc.ContactId = ? AND spc.StudentId = ? AND s.HubId = ?`,
      [contactIdNum, studentIdNum, hubIdNum]
    );

    if (delRes.affectedRows === 0) {
      return NextResponse.json({ message: "Parent contact not found" }, { status: 404 });
    }

    return NextResponse.json({ status: "success", message: "Parent contact deleted" }, { status: 200 });
  } catch (error: any) {
    console.error("DELETE parent contact error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
