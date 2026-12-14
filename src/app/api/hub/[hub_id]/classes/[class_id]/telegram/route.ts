import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { escapeTelegramHtml, isTelegramConfigured, sendTelegramMessage } from "@/lib/telegram";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; class_id: string }> }
) {
  try {
    const { hub_id, class_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_CLASS, hub_id);
    if (perm instanceof NextResponse) return perm;

    const [rows]: any[] = await pool.query(
      `SELECT ClassId, Name, Subject, TelegramChatId, AutoSendOnlineLink
       FROM class
       WHERE ClassId = ? AND HubId = ?`,
      [Number(class_id), Number(hub_id)]
    );

    if (rows.length === 0) {
      return NextResponse.json({ message: "Class not found" }, { status: 404 });
    }

    const cls = rows[0];
    return NextResponse.json(
      {
        classId: Number(cls.ClassId),
        className: cls.Name,
        telegramChatId: cls.TelegramChatId || "",
        autoSendOnlineLink: Boolean(cls.AutoSendOnlineLink),
        telegramConfigured: isTelegramConfigured(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[ClassTelegram GET] Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; class_id: string }> }
) {
  try {
    const { hub_id, class_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.EDIT_CLASS, hub_id);
    if (perm instanceof NextResponse) return perm;

    const body = await req.json().catch(() => ({}));
    const telegramChatId =
      typeof body?.telegramChatId === "string" ? body.telegramChatId.trim() || null : null;
    const autoSendOnlineLink = body?.autoSendOnlineLink ? 1 : 0;

    if (autoSendOnlineLink === 1 && !telegramChatId) {
      return NextResponse.json(
        { message: "Please provide a Telegram Group Chat ID before enabling auto-send." },
        { status: 400 }
      );
    }

    const [result]: any = await pool.query(
      `UPDATE class
       SET TelegramChatId = ?, AutoSendOnlineLink = ?
       WHERE ClassId = ? AND HubId = ?`,
      [telegramChatId, autoSendOnlineLink, Number(class_id), Number(hub_id)]
    );

    if (result.affectedRows === 0) {
      return NextResponse.json({ message: "Class not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: "Telegram settings saved.",
        telegramChatId: telegramChatId || "",
        autoSendOnlineLink: Boolean(autoSendOnlineLink),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[ClassTelegram PUT] Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; class_id: string }> }
) {
  try {
    const { hub_id, class_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.EDIT_CLASS, hub_id);
    if (perm instanceof NextResponse) return perm;

    const body = await req.json().catch(() => ({}));
    const [rows]: any[] = await pool.query(
      "SELECT ClassId, Name, Subject, TelegramChatId FROM class WHERE ClassId = ? AND HubId = ?",
      [Number(class_id), Number(hub_id)]
    );

    if (rows.length === 0) {
      return NextResponse.json({ message: "Class not found" }, { status: 404 });
    }

    const cls = rows[0];
    const chatId =
      (typeof body?.telegramChatId === "string" && body.telegramChatId.trim()) ||
      cls.TelegramChatId;

    if (!chatId) {
      return NextResponse.json(
        { message: "Please enter a Telegram Group Chat ID first." },
        { status: 400 }
      );
    }

    const text = [
      `✅ <b>ClassHub Telegram Test Message</b>`,
      `📚 <b>Class:</b> ${escapeTelegramHtml(cls.Name)} (${escapeTelegramHtml(cls.Subject)})`,
      `This group is connected for automated 15-minute online class link dispatches and teacher reminders.`,
    ].join("\n");

    const tgRes = await sendTelegramMessage({
      chatId,
      text,
      parseMode: "HTML",
      disableWebPagePreview: true,
    });

    if (!tgRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          skipped: Boolean(tgRes.skipped),
          message: tgRes.skipped
            ? "TELEGRAM_BOT_TOKEN is not configured in .env.local yet."
            : tgRes.error || "Failed to send test message.",
        },
        { status: tgRes.skipped ? 400 : 502 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        message: "Test message sent to Telegram group successfully!",
        messageId: tgRes.messageId,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[ClassTelegram POST] Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
