import nodemailer, { type Transporter } from "nodemailer";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
}

export interface SendEmailResult {
  sent: boolean;
  messageId?: string;
  previewUrl?: string;
  error?: string;
  mode: "smtp" | "ethereal";
}

let cachedEtherealTransporter: Transporter | null = null;

async function getTransporter(): Promise<{
  transporter: Transporter;
  mode: "smtp" | "ethereal";
}> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");

  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true"
      : port === 465;

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
    return { transporter, mode: "smtp" };
  }

  if (!cachedEtherealTransporter) {
    const testAccount = await nodemailer.createTestAccount();
    cachedEtherealTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
  }

  return { transporter: cachedEtherealTransporter, mode: "ethereal" };
}

async function getEtherealTransporter(): Promise<Transporter> {
  if (!cachedEtherealTransporter) {
    const testAccount = await nodemailer.createTestAccount();
    cachedEtherealTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
  }
  return cachedEtherealTransporter;
}

/**
 * Sends an HTML email via configured SMTP or falls back to Ethereal Email in dev.
 * Never throws; returns a structured result with delivery status.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const recipients = Array.isArray(input.to) ? input.to.filter(Boolean) : [input.to].filter(Boolean);
  if (recipients.length === 0) {
    return { sent: false, error: "No recipient email addresses provided", mode: "smtp" };
  }

  const from =
    process.env.SMTP_FROM ||
    (process.env.SMTP_USER
      ? `"ClassHub" <${process.env.SMTP_USER}>`
      : '"ClassHub" <no-reply@classhub.local>');

  try {
    const { transporter, mode } = await getTransporter();

    const info = await transporter.sendMail({
      from,
      to: recipients.join(", "),
      subject: input.subject,
      html: input.html,
    });

    let previewUrl: string | undefined;
    if (mode === "ethereal") {
      const url = nodemailer.getTestMessageUrl(info);
      if (url) {
        previewUrl = url;
        console.log(`[Mailer][Ethereal Preview]: ${previewUrl}`);
      }
    } else {
      console.log(`[Mailer][SMTP] Sent "${input.subject}" to ${recipients.join(", ")} (msgId: ${info.messageId})`);
    }

    return {
      sent: true,
      messageId: info.messageId,
      previewUrl,
      mode,
    };
  } catch (err: any) {
    console.error("[Mailer] SMTP send failed, attempting Ethereal fallback:", err?.message || err);
    try {
      const ethereal = await getEtherealTransporter();
      const info = await ethereal.sendMail({
        from,
        to: recipients.join(", "),
        subject: input.subject,
        html: input.html,
      });
      const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
      if (previewUrl) {
        console.log(`[Mailer][Ethereal Fallback Preview]: ${previewUrl}`);
      }
      return {
        sent: true,
        messageId: info.messageId,
        previewUrl,
        mode: "ethereal",
        error: `SMTP fallback used (${err?.code || "EAUTH"}: check SMTP_USER/SMTP_PASS in .env.local)`,
      };
    } catch (fallbackErr: any) {
      return {
        sent: false,
        error: err?.message || fallbackErr?.message || "Email delivery failed",
        mode: "smtp",
      };
    }
  }
}
