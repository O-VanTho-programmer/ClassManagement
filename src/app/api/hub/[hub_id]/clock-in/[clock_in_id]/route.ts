import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; clock_in_id: string }> }
) {
  try {
    const { hub_id, clock_in_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const [rows]: any[] = await pool.query(
      `SELECT
          tci.ClockInId AS clockInId,
          tci.HubId AS hubId,
          tci.ClassId AS classId,
          tci.TeacherUserId AS teacherUserId,
          DATE_FORMAT(tci.SessionDate, '%Y-%m-%d') AS sessionDate,
          tci.DayOfWeek AS dayOfWeek,
          TIME_FORMAT(tci.SessionStartTime, '%H:%i') AS sessionStartTime,
          TIME_FORMAT(tci.SessionEndTime, '%H:%i') AS sessionEndTime,
          tci.Status AS status,
          tci.IsOnline AS isOnline,
          tci.MeetingProvider AS meetingProvider,
          tci.MeetingUrl AS meetingUrl,
          tci.RecordingUrl AS recordingUrl,
          tci.RecordingPublicId AS recordingPublicId,
          tci.RecordingDurationSec AS recordingDurationSec,
          DATE_FORMAT(tci.RecordedAt, '%Y-%m-%d %H:%i') AS recordedAt,
          c.Name AS className,
          c.Subject AS subject,
          u.Name AS teacherName
       FROM teacher_clock_in tci
       INNER JOIN class c ON tci.ClassId = c.ClassId
       INNER JOIN user u ON tci.TeacherUserId = u.UserId
       WHERE tci.ClockInId = ? AND tci.HubId = ?
       LIMIT 1`,
      [Number(clock_in_id), Number(hub_id)]
    );

    if (rows.length === 0) {
      return NextResponse.json({ message: "Session not found." }, { status: 404 });
    }

    const r = rows[0];
    return NextResponse.json(
      {
        status: "success",
        session: {
          ...r,
          clockInId: Number(r.clockInId),
          hubId: Number(r.hubId),
          classId: Number(r.classId),
          teacherUserId: Number(r.teacherUserId),
          isOnline: Boolean(r.isOnline),
          recordingDurationSec: r.recordingDurationSec
            ? Number(r.recordingDurationSec)
            : null,
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("GET clock-in session error:", error);
    return NextResponse.json(
      { message: "Internal Server Error", error: error.message },
      { status: 500 }
    );
  }
}
