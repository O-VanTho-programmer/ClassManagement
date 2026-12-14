import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const [rows]: any[] = await pool.query(
      `SELECT ConversationId AS conversationId, Title AS title,
              CreatedDate AS createdDate, UpdatedDate AS updatedDate
       FROM teacher_agent_conversation
       WHERE HubId = ? AND UserId = ?
       ORDER BY UpdatedDate DESC, ConversationId DESC
       LIMIT 30`,
      [Number(hub_id), Number(user.userId)]
    );

    return NextResponse.json({ status: "success", conversations: rows }, { status: 200 });
  } catch (error: any) {
    console.error("GET conversations error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    let title = "New Conversation";
    try {
      const body = await req.json();
      if (body?.title) title = String(body.title).trim().slice(0, 255) || "New Conversation";
    } catch {}

    const [res]: any = await pool.query(
      `INSERT INTO teacher_agent_conversation (HubId, UserId, Title) VALUES (?, ?, ?)`,
      [Number(hub_id), Number(user.userId), title]
    );

    return NextResponse.json({
      status: "success",
      conversation: {
        conversationId: res.insertId,
        title,
      },
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST conversation error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
