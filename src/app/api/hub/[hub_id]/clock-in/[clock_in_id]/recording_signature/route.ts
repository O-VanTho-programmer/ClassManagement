import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { createSignedVideoUploadParams } from "@/lib/cloudinary/cloudinary";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; clock_in_id: string }> }
) {
  try {
    const { hub_id, clock_in_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const userId = Number(perm.user.userId);
    const [rows]: any[] = await pool.query(
      `SELECT TeacherUserId FROM teacher_clock_in WHERE ClockInId = ? AND HubId = ? LIMIT 1`,
      [Number(clock_in_id), Number(hub_id)]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: "Session not found." }, { status: 404 });
    }

    const isSessionTeacher = Number(rows[0].TeacherUserId) === userId;
    const isOwner = await hasPermission(String(userId), String(hub_id), [
      PERMISSIONS.EDIT_MEMBER,
      PERMISSIONS.MANAGE_HUB,
    ]);
    if (!isSessionTeacher && !isOwner) {
      return NextResponse.json(
        { message: "Forbidden: only the session teacher or Hub Owner can upload recordings." },
        { status: 403 }
      );
    }

    const uploadParams = createSignedVideoUploadParams("class_recordings");
    return NextResponse.json({ status: "success", uploadParams }, { status: 200 });
  } catch (error: any) {
    console.error("POST recording_signature error:", error);
    return NextResponse.json(
      { message: error?.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
