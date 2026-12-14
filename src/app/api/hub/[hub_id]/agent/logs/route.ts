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
      `SELECT LogId AS logId, EventType AS eventType, Summary AS summary,
              DetailsJson AS details, Status AS status, CreatedDate AS createdDate
       FROM teacher_agent_activity_log
       WHERE HubId = ? AND UserId = ?
       ORDER BY CreatedDate DESC, LogId DESC
       LIMIT 50`,
      [Number(hub_id), Number(user.userId)]
    );

    return NextResponse.json({ status: "success", logs: rows }, { status: 200 });
  } catch (error: any) {
    console.error("GET agent logs error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
