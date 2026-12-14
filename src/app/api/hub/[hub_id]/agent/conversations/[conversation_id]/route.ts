import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; conversation_id: string }> }
) {
  try {
    const { hub_id, conversation_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const [convRows]: any[] = await pool.query(
      `SELECT ConversationId AS conversationId, Title AS title, CreatedDate AS createdDate, UpdatedDate AS updatedDate
       FROM teacher_agent_conversation
       WHERE ConversationId = ? AND HubId = ? AND UserId = ?`,
      [Number(conversation_id), Number(hub_id), Number(user.userId)]
    );

    if (convRows.length === 0) {
      return NextResponse.json({ message: "Conversation not found" }, { status: 404 });
    }

    const [msgRows]: any[] = await pool.query(
      `SELECT MessageId, Role, Content, PartsJson, CreatedDate
       FROM teacher_agent_message
       WHERE ConversationId = ?
       ORDER BY MessageId ASC`,
      [Number(conversation_id)]
    );

    const messages = msgRows.map((m: any) => {
      let parts: any[] = [{ type: "text", text: m.Content || "" }];
      if (m.PartsJson) {
        try {
          const parsed = JSON.parse(m.PartsJson);
          if (Array.isArray(parsed) && parsed.length > 0) parts = parsed;
        } catch {}
      }
      return {
        id: `db-${m.MessageId}`,
        role: m.Role,
        parts,
      };
    });

    return NextResponse.json({
      status: "success",
      conversation: convRows[0],
      messages,
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET conversation detail error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; conversation_id: string }> }
) {
  try {
    const { hub_id, conversation_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const [delRes]: any = await pool.query(
      `DELETE FROM teacher_agent_conversation
       WHERE ConversationId = ? AND HubId = ? AND UserId = ?`,
      [Number(conversation_id), Number(hub_id), Number(user.userId)]
    );

    if (delRes.affectedRows === 0) {
      return NextResponse.json({ message: "Conversation not found" }, { status: 404 });
    }

    return NextResponse.json({ status: "success", message: "Conversation deleted" }, { status: 200 });
  } catch (error: any) {
    console.error("DELETE conversation error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
