import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { sendInvoiceVietQrEmail } from "@/lib/billingEmails";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; invoice_id: string }> }
) {
  try {
    const { hub_id, invoice_id } = await params;

    // Allow staff with VIEW_CLASS or TUITION_MANAGEMENT
    const permView = await checkPermission(req, PERMISSIONS.VIEW_CLASS, hub_id);
    if (permView instanceof NextResponse) {
      const permTuition = await checkPermission(req, PERMISSIONS.TUITION_MANAGEMENT, hub_id);
      if (permTuition instanceof NextResponse) {
        return permTuition;
      }
    }

    const invoiceIdNum = Number(invoice_id);
    const hubIdNum = Number(hub_id);
    if (!invoiceIdNum || !hubIdNum) {
      return NextResponse.json({ message: "Invalid hub_id or invoice_id" }, { status: 400 });
    }

    const [rows]: any[] = await pool.query(
      `SELECT i.InvoiceId, i.IsPaid
       FROM invoice i
       INNER JOIN class c ON i.ClassId = c.ClassId
       WHERE i.InvoiceId = ? AND c.HubId = ?`,
      [invoiceIdNum, hubIdNum]
    );

    if (rows.length === 0) {
      return NextResponse.json({ message: "Invoice not found in this hub" }, { status: 404 });
    }

    if (rows[0].IsPaid === 1) {
      return NextResponse.json({
        status: "skipped",
        message: "This invoice has already been paid.",
      }, { status: 400 });
    }

    const result = await sendInvoiceVietQrEmail(invoiceIdNum);

    if (result.skipped) {
      return NextResponse.json({
        status: "skipped",
        message: result.reason || "No parent email contact found for this student.",
        recipients: []
      }, { status: 400 });
    }

    if (!result.sent) {
      return NextResponse.json({
        status: "error",
        message: result.error || "Failed to send invoice email.",
        recipients: result.recipients
      }, { status: 500 });
    }

    return NextResponse.json({
      status: "success",
      message: `Invoice VietQR email sent to ${result.recipients.join(", ")}`,
      recipients: result.recipients,
      orderCode: result.orderCode,
      previewUrl: result.previewUrl,
      mode: result.mode
    }, { status: 200 });

  } catch (error: any) {
    console.error("Error in manual invoice send-email API:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
