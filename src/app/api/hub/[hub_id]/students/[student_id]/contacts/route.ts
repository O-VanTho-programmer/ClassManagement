import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

const VALID_ROLES = new Set(["Father", "Mother", "Guardian", "Other"]);
const VALID_TYPES = new Set(["Phone", "Email"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function verifyStudentInHub(studentId: number, hubId: number) {
  const [rows]: any[] = await pool.query(
    "SELECT StudentId, Name, HubId FROM student WHERE StudentId = ? AND HubId = ?",
    [studentId, hubId]
  );
  return rows[0] || null;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; student_id: string }> }
) {
  try {
    const { hub_id, student_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_STUDENT, hub_id);
    if (perm instanceof NextResponse) return perm;

    const hubIdNum = Number(hub_id);
    const studentIdNum = Number(student_id);
    const student = await verifyStudentInHub(studentIdNum, hubIdNum);
    if (!student) {
      return NextResponse.json({ message: "Student not found in this hub" }, { status: 404 });
    }

    const [rows]: any[] = await pool.query(
      `SELECT 
          ContactId AS contact_id,
          StudentId AS student_id,
          Name AS name,
          ParentRole AS parent_role,
          ContactType AS contact_type,
          Contact AS contact,
          IsPrimary AS is_primary
       FROM student_parent_contact
       WHERE StudentId = ?
       ORDER BY IsPrimary DESC, ContactId ASC`,
      [studentIdNum]
    );

    return NextResponse.json({ status: "success", contacts: rows }, { status: 200 });
  } catch (error: any) {
    console.error("GET parent contacts error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; student_id: string }> }
) {
  try {
    const { hub_id, student_id } = await params;
    let perm = await checkPermission(req, PERMISSIONS.EDIT_STUDENT, hub_id);
    if (perm instanceof NextResponse) {
      perm = await checkPermission(req, PERMISSIONS.CREATE_STUDENT, hub_id);
      if (perm instanceof NextResponse) return perm;
    }

    const hubIdNum = Number(hub_id);
    const studentIdNum = Number(student_id);
    const student = await verifyStudentInHub(studentIdNum, hubIdNum);
    if (!student) {
      return NextResponse.json({ message: "Student not found in this hub" }, { status: 404 });
    }

    const body = await req.json();
    const name = String(body.name || "").trim();
    const parentRole = String(body.parentRole || body.parent_role || "Guardian").trim();
    const contactType = String(body.contactType || body.contact_type || "").trim();
    const contact = String(body.contact || "").trim();
    const isPrimary = body.isPrimary || body.is_primary ? 1 : 0;

    if (!name) {
      return NextResponse.json({ message: "Parent name is required" }, { status: 400 });
    }
    if (!VALID_ROLES.has(parentRole)) {
      return NextResponse.json({ message: "Invalid parentRole. Must be Father, Mother, Guardian, or Other." }, { status: 400 });
    }
    if (!VALID_TYPES.has(contactType)) {
      return NextResponse.json({ message: "Invalid contactType. Must be Phone or Email." }, { status: 400 });
    }
    if (!contact) {
      return NextResponse.json({ message: "Contact value is required" }, { status: 400 });
    }
    if (contactType === "Email" && !EMAIL_REGEX.test(contact)) {
      return NextResponse.json({ message: "Invalid email address format" }, { status: 400 });
    }
    if (contactType === "Phone" && contact.replace(/\D/g, "").length < 7) {
      return NextResponse.json({ message: "Invalid phone number" }, { status: 400 });
    }

    const [insertRes]: any = await pool.query(
      `INSERT INTO student_parent_contact (StudentId, Name, ParentRole, ContactType, Contact, IsPrimary)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [studentIdNum, name, parentRole, contactType, contact, isPrimary]
    );

    const [createdRows]: any[] = await pool.query(
      `SELECT 
          ContactId AS contact_id,
          StudentId AS student_id,
          Name AS name,
          ParentRole AS parent_role,
          ContactType AS contact_type,
          Contact AS contact,
          IsPrimary AS is_primary
       FROM student_parent_contact
       WHERE ContactId = ?`,
      [insertRes.insertId]
    );

    return NextResponse.json({
      status: "success",
      message: "Parent contact added successfully",
      contact: createdRows[0]
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST parent contact error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
