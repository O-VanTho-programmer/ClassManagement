import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { isTelegramConfigured } from "@/lib/telegram";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const [rows]: any[] = await pool.query(
      "SELECT TelegramUserId, TelegramUsername FROM user WHERE UserId = ?",
      [Number(perm.user.userId)]
    );

    const row = rows[0] || {};
    return NextResponse.json(
      {
        telegramUserId: row.TelegramUserId || "",
        telegramUsername: row.TelegramUsername || "",
        telegramConfigured: isTelegramConfigured(),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[AgentTelegram GET] Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const body = await req.json().catch(() => ({}));
    const telegramUserId =
      typeof body?.telegramUserId === "string" ? body.telegramUserId.trim() || null : null;
    const telegramUsername =
      typeof body?.telegramUsername === "string" ? body.telegramUsername.trim() || null : null;

    await pool.query(
      "UPDATE user SET TelegramUserId = ?, TelegramUsername = ? WHERE UserId = ?",
      [telegramUserId, telegramUsername, Number(perm.user.userId)]
    );

    return NextResponse.json(
      {
        message: "Telegram profile link updated.",
        telegramUserId: telegramUserId || "",
        telegramUsername: telegramUsername || "",
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[AgentTelegram PUT] Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
