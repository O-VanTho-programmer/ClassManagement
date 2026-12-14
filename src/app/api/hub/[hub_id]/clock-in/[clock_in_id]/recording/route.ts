import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { deleteCloudVideo } from "@/lib/cloudinary/cloudinary";
import { dispatchNotification } from "@/lib/notifications";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; clock_in_id: string }> }
) {
  try {
    const { hub_id, clock_in_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const user = perm.user;
    const userId = Number(user.userId);
    const hubIdNum = Number(hub_id);

    const body = await req.json().catch(() => ({}));
    const recordingUrl = String(body?.recordingUrl || "").trim();
    const recordingPublicId = String(body?.recordingPublicId || "").trim();
    const durationRaw = Number(body?.recordingDurationSec);
    const recordingDurationSec =
      Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null;

    if (!recordingUrl.startsWith("https://") || !recordingPublicId) {
      return NextResponse.json(
        { message: "recordingUrl (https) and recordingPublicId are required." },
        { status: 400 }
      );
    }

    const [rows]: any[] = await pool.query(
      `SELECT tci.TeacherUserId, tci.ClassId, tci.RecordingPublicId, c.Name AS ClassName
       FROM teacher_clock_in tci
       INNER JOIN class c ON tci.ClassId = c.ClassId
       WHERE tci.ClockInId = ? AND tci.HubId = ? LIMIT 1`,
      [Number(clock_in_id), hubIdNum]
    );
    if (rows.length === 0) {
      return NextResponse.json({ message: "Session not found." }, { status: 404 });
    }

    const row = rows[0];
    const isSessionTeacher = Number(row.TeacherUserId) === userId;
    const isOwner = await hasPermission(String(userId), String(hubIdNum), [
      PERMISSIONS.EDIT_MEMBER,
      PERMISSIONS.MANAGE_HUB,
    ]);
    if (!isSessionTeacher && !isOwner) {
      return NextResponse.json(
        { message: "Forbidden: only the session teacher or Hub Owner can save recordings." },
        { status: 403 }
      );
    }

    await pool.query(
      `UPDATE teacher_clock_in
       SET RecordingUrl = ?, RecordingPublicId = ?, RecordingDurationSec = ?, RecordedAt = NOW()
       WHERE ClockInId = ? AND HubId = ?`,
      [recordingUrl, recordingPublicId, recordingDurationSec, Number(clock_in_id), hubIdNum]
    );

    if (row.RecordingPublicId && row.RecordingPublicId !== recordingPublicId) {
      await deleteCloudVideo(String(row.RecordingPublicId));
    }

    try {
      await dispatchNotification({
        hubId: hubIdNum,
        classId: Number(row.ClassId),
        senderUserId: userId,
        includeHubOwners: true,
        title: `Class Recording Saved: ${row.ClassName}`,
        snippet: `${user.name} saved a class session recording for ${row.ClassName}.`,
        content: `<p>Teacher <b>${user.name}</b> saved a session recording for <b>${row.ClassName}</b>.</p>
                  <p><a href="${recordingUrl}">Watch recording</a></p>`,
        category: "class",
        type: "class_recording_saved",
        deepLink: `/dashboard/hub/${hubIdNum}/classes/${row.ClassId}`,
      });
    } catch (notifErr) {
      console.error("Error dispatching recording notification:", notifErr);
    }

    return NextResponse.json(
      {
        status: "success",
        message: "Class recording saved to Cloudinary.",
        recording: { recordingUrl, recordingPublicId, recordingDurationSec },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("PATCH recording error:", error);
    return NextResponse.json(
      { message: "Internal Server Error", error: error.message },
      { status: 500 }
    );
  }
}
