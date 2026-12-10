import pool from "@/lib/db";
import { sendEmail, type SendEmailResult } from "@/lib/mailer";
import { generateId } from "@/utils/generateId";
import type { PoolConnection } from "mysql2/promise";

export interface ParentEmailContact {
  contactId: number;
  name: string;
  parentRole: string;
  email: string;
}

export function buildVietQrUrl(amount: number, orderCode: string): string {
  const bankId = process.env.VIETQR_BANK_ID || "MB";
  const accountNo = process.env.VIETQR_ACCOUNT_NO || "0948888999";
  const accountName = process.env.VIETQR_ACCOUNT_NAME || "TUTORDESK ACADEMY";
  const template = process.env.VIETQR_TEMPLATE || "compact2";
  return `https://img.vietqr.io/image/${bankId}-${accountNo}-${template}.png?amount=${amount}&addInfo=${orderCode}&accountName=${encodeURIComponent(accountName)}`;
}

export function getBankDetails() {
  return {
    bankId: process.env.VIETQR_BANK_ID || "MB",
    accountNo: process.env.VIETQR_ACCOUNT_NO || "0948888999",
    accountName: process.env.VIETQR_ACCOUNT_NAME || "TUTORDESK ACADEMY",
  };
}

/**
 * Fetches deduplicated parent email contacts for a student.
 */
export async function getStudentParentEmails(studentId: number): Promise<ParentEmailContact[]> {
  const [rows]: any[] = await pool.query(
    `SELECT ContactId, Name, ParentRole, Contact
     FROM student_parent_contact
     WHERE StudentId = ? AND ContactType = 'Email' AND Contact IS NOT NULL AND TRIM(Contact) <> ''
     ORDER BY IsPrimary DESC, ContactId ASC`,
    [studentId]
  );

  const seen = new Set<string>();
  const result: ParentEmailContact[] = [];
  for (const r of rows) {
    const email = String(r.Contact).trim();
    const key = email.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push({
        contactId: r.ContactId,
        name: r.Name,
        parentRole: r.ParentRole,
        email,
      });
    }
  }
  return result;
}

/**
 * Reuses an existing single-invoice Pending payment_order or creates a new one
 * so every invoice email includes a real, scannable VietQR code and transfer memo.
 */
export async function ensurePendingOrderForInvoice(
  invoiceId: number,
  studentId: number,
  hubId: number,
  amount: number
): Promise<{ orderCode: string; vietQrUrl: string; bankDetails: ReturnType<typeof getBankDetails> }> {
  let connection: PoolConnection | undefined;
  try {
    connection = await pool.getConnection();

    // Look for an existing single-item Pending order for this exact invoice
    const [existing]: any[] = await connection.query(
      `SELECT po.PaymentOrderId, po.OrderCode, po.TotalAmount
       FROM payment_order po
       INNER JOIN payment_order_item poi ON po.PaymentOrderId = poi.PaymentOrderId
       WHERE poi.InvoiceId = ?
         AND po.StudentId = ?
         AND po.Status = 'Pending'
         AND (SELECT COUNT(*) FROM payment_order_item p2 WHERE p2.PaymentOrderId = po.PaymentOrderId) = 1
       ORDER BY po.PaymentOrderId DESC
       LIMIT 1`,
      [invoiceId, studentId]
    );

    if (existing.length > 0 && Number(existing[0].TotalAmount) === Number(amount)) {
      const orderCode = existing[0].OrderCode;
      return {
        orderCode,
        vietQrUrl: buildVietQrUrl(amount, orderCode),
        bankDetails: getBankDetails(),
      };
    }

    const orderCode = `TD${generateId(6).toUpperCase()}`;
    await connection.beginTransaction();

    const [orderRes]: any = await connection.query(
      `INSERT INTO payment_order (OrderCode, StudentId, HubId, TotalAmount, Status)
       VALUES (?, ?, ?, ?, 'Pending')`,
      [orderCode, studentId, hubId, amount]
    );
    const paymentOrderId = orderRes.insertId;

    await connection.query(
      `INSERT INTO payment_order_item (PaymentOrderId, InvoiceId, Amount) VALUES (?, ?, ?)`,
      [paymentOrderId, invoiceId, amount]
    );

    await connection.commit();

    return {
      orderCode,
      vietQrUrl: buildVietQrUrl(amount, orderCode),
      bankDetails: getBankDetails(),
    };
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch {}
    }
    throw err;
  } finally {
    if (connection) connection.release();
  }
}

export interface InvoiceEmailOutcome {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
  recipients: string[];
  orderCode?: string;
  previewUrl?: string;
  mode?: "smtp" | "ethereal";
  error?: string;
}

/**
 * Sends a Tuition Invoice email with an embedded VietQR payment code to all parent emails.
 */
export async function sendInvoiceVietQrEmail(invoiceId: number): Promise<InvoiceEmailOutcome> {
  try {
    const [rows]: any[] = await pool.query(
      `SELECT 
          i.InvoiceId,
          i.ClassId,
          i.StudentId,
          i.IsPaid,
          i.Version,
          i.Amount,
          DATE_FORMAT(i.DueDate, '%Y-%m-%d') AS DueDate,
          s.Name AS StudentName,
          c.Name AS ClassName,
          c.Subject AS Subject,
          c.HubId,
          h.Name AS HubName
       FROM invoice i
       INNER JOIN student s ON i.StudentId = s.StudentId
       INNER JOIN class c ON i.ClassId = c.ClassId
       INNER JOIN hub h ON c.HubId = h.HubId
       WHERE i.InvoiceId = ?`,
      [invoiceId]
    );

    if (rows.length === 0) {
      return { sent: false, skipped: true, reason: "Invoice not found", recipients: [] };
    }

    const inv = rows[0];
    if (inv.IsPaid === 1) {
      return { sent: false, skipped: true, reason: "Invoice is already paid", recipients: [] };
    }

    const parentEmails = await getStudentParentEmails(Number(inv.StudentId));
    if (parentEmails.length === 0) {
      return {
        sent: false,
        skipped: true,
        reason: "No parent email contact found for this student",
        recipients: [],
      };
    }

    const amount = Number(inv.Amount) || 0;
    const { orderCode, vietQrUrl, bankDetails } = await ensurePendingOrderForInvoice(
      Number(inv.InvoiceId),
      Number(inv.StudentId),
      Number(inv.HubId),
      amount
    );

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const paymentLink = `${appUrl}/public/tuition/${inv.HubId}`;
    const formattedAmount = amount.toLocaleString("en-US");
    const recipients = parentEmails.map((p) => p.email);

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; padding: 24px; border-radius: 16px;">
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #1d4ed8, #2563eb); color: #ffffff; padding: 24px;">
            <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; opacity: 0.9;">${inv.HubName}</p>
            <h1 style="margin: 6px 0 0; font-size: 22px; font-weight: 700;">Tuition Invoice — Cycle ${inv.Version || 1}</h1>
          </div>

          <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">Dear Parent / Guardian,</p>
            <p>A new tuition invoice has been issued for <strong>${inv.StudentName}</strong>. Please review the details below and scan the VietQR code to complete payment.</p>

            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 12px; overflow: hidden;">
              <tr>
                <td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Student</td>
                <td style="padding: 10px 14px; font-weight: 700; text-align: right; border-bottom: 1px solid #e2e8f0;">${inv.StudentName}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Class</td>
                <td style="padding: 10px 14px; font-weight: 600; text-align: right; border-bottom: 1px solid #e2e8f0;">${inv.ClassName} (${inv.Subject || "Course"})</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Billing Cycle</td>
                <td style="padding: 10px 14px; font-weight: 600; text-align: right; border-bottom: 1px solid #e2e8f0;">Cycle ${inv.Version || 1}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Due Date</td>
                <td style="padding: 10px 14px; font-weight: 600; color: #b45309; text-align: right; border-bottom: 1px solid #e2e8f0;">${inv.DueDate}</td>
              </tr>
              <tr>
                <td style="padding: 12px 14px; color: #0f172a; font-weight: 700;">Amount Due</td>
                <td style="padding: 12px 14px; font-weight: 800; font-size: 18px; color: #059669; text-align: right;">$${formattedAmount}</td>
              </tr>
            </table>

            <div style="text-align: center; margin: 24px 0; padding: 20px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px;">
              <p style="margin: 0 0 12px; font-weight: 700; color: #1e3a8a;">Scan VietQR to Pay Instantly</p>
              <img src="${vietQrUrl}" alt="VietQR Code" style="width: 220px; max-width: 100%; border-radius: 10px; border: 2px solid #ffffff; background: #ffffff;" />
              <div style="margin-top: 14px; font-size: 13px; color: #1e40af;">
                <div><strong>Bank:</strong> ${bankDetails.bankId} — <strong>Account:</strong> ${bankDetails.accountNo}</div>
                <div><strong>Account Holder:</strong> ${bankDetails.accountName}</div>
                <div style="margin-top: 6px;"><strong>Required Transfer Memo:</strong> <span style="font-family: monospace; background: #ffffff; padding: 3px 8px; border-radius: 6px; border: 1px solid #93c5fd; font-weight: 800;">${orderCode}</span></div>
              </div>
            </div>

            <div style="text-align: center; margin: 20px 0 8px;">
              <a href="${paymentLink}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 24px; border-radius: 10px;">
                Open Tuition Payment Portal
              </a>
            </div>
            <p style="font-size: 12px; color: #64748b; text-align: center; margin-bottom: 0;">
              Please keep the exact transfer memo <strong>${orderCode}</strong> so our system automatically marks the invoice as Paid.
            </p>
          </div>
        </div>
      </div>
    `;

    const mailRes: SendEmailResult = await sendEmail({
      to: recipients,
      subject: `[${inv.HubName}] Tuition Invoice (${inv.ClassName} - Cycle ${inv.Version || 1})`,
      html,
    });

    return {
      sent: mailRes.sent,
      recipients,
      orderCode,
      previewUrl: mailRes.previewUrl,
      mode: mailRes.mode,
      error: mailRes.error,
    };
  } catch (err: any) {
    console.error("[BillingEmail] sendInvoiceVietQrEmail error:", err);
    return {
      sent: false,
      recipients: [],
      error: err?.message || "Failed to send invoice email",
    };
  }
}

export interface ReceiptEmailInput {
  studentId: number;
  hubId: number;
  orderCode: string;
  paymentMethod: string;
  transactionRef?: string | null;
  paidAt: string | Date;
  totalAmount: number;
  items: Array<{ className: string; amount: number; cycle?: number }>;
  cashierName?: string | null;
}

/**
 * Sends an official Digital Tuition Receipt email to all parent emails after payment completes.
 */
export async function sendPaymentReceiptEmail(input: ReceiptEmailInput): Promise<InvoiceEmailOutcome> {
  try {
    const [infoRows]: any[] = await pool.query(
      `SELECT s.Name AS StudentName, h.Name AS HubName
       FROM student s
       INNER JOIN hub h ON h.HubId = ?
       WHERE s.StudentId = ?`,
      [input.hubId, input.studentId]
    );

    if (infoRows.length === 0) {
      return { sent: false, skipped: true, reason: "Student or hub not found", recipients: [] };
    }

    const { StudentName, HubName } = infoRows[0];
    const parentEmails = await getStudentParentEmails(input.studentId);
    if (parentEmails.length === 0) {
      return {
        sent: false,
        skipped: true,
        reason: "No parent email contact found for this student",
        recipients: [],
      };
    }

    const recipients = parentEmails.map((p) => p.email);
    const formattedTotal = Number(input.totalAmount).toLocaleString("en-US");
    const paidAtStr = new Date(input.paidAt).toLocaleString("en-US");

    const itemsRowsHtml = input.items
      .map(
        (item) => `
          <tr>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0;">${item.className}${item.cycle ? ` (Cycle ${item.cycle})` : ""}</td>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700;">$${Number(item.amount).toLocaleString("en-US")}</td>
          </tr>`
      )
      .join("");

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; padding: 24px; border-radius: 16px;">
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #059669, #10b981); color: #ffffff; padding: 24px;">
            <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; opacity: 0.9;">${HubName}</p>
            <h1 style="margin: 6px 0 0; font-size: 22px; font-weight: 700;">Official Tuition Receipt — PAID</h1>
          </div>

          <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">Dear Parent / Guardian,</p>
            <p>Thank you! Tuition payment for <strong>${StudentName}</strong> has been confirmed and settled.</p>

            <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 14px 16px; margin: 16px 0; font-size: 13px; color: #065f46;">
              <div><strong>Receipt / Order Code:</strong> <span style="font-family: monospace;">${input.orderCode}</span></div>
              <div><strong>Payment Method:</strong> ${input.paymentMethod}</div>
              ${input.transactionRef ? `<div><strong>Reference:</strong> ${input.transactionRef}</div>` : ""}
              ${input.cashierName ? `<div><strong>Cashier Staff:</strong> ${input.cashierName}</div>` : ""}
              <div><strong>Paid At:</strong> ${paidAtStr}</div>
            </div>

            <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
              <thead>
                <tr style="background: #f1f5f9; color: #475569; font-size: 12px; text-transform: uppercase;">
                  <th style="padding: 10px 12px; text-align: left;">Class / Item</th>
                  <th style="padding: 10px 12px; text-align: right;">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${itemsRowsHtml}
                <tr>
                  <td style="padding: 12px; font-weight: 800; font-size: 15px;">Total Paid</td>
                  <td style="padding: 12px; font-weight: 800; font-size: 18px; color: #059669; text-align: right;">$${formattedTotal}</td>
                </tr>
              </tbody>
            </table>

            <p style="font-size: 12px; color: #64748b; text-align: center; margin-bottom: 0;">
              This is an automated digital receipt issued by ${HubName}.
            </p>
          </div>
        </div>
      </div>
    `;

    const mailRes = await sendEmail({
      to: recipients,
      subject: `[${HubName}] Payment Receipt #${input.orderCode} (${StudentName})`,
      html,
    });

    return {
      sent: mailRes.sent,
      recipients,
      orderCode: input.orderCode,
      previewUrl: mailRes.previewUrl,
      mode: mailRes.mode,
      error: mailRes.error,
    };
  } catch (err: any) {
    console.error("[BillingEmail] sendPaymentReceiptEmail error:", err);
    return {
      sent: false,
      recipients: [],
      orderCode: input.orderCode,
      error: err?.message || "Failed to send receipt email",
    };
  }
}
