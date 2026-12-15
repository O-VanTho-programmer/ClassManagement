import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { dispatchNotification } from "@/lib/notifications";
import { createOnlineMeetingRoom, type MeetingProvider } from "@/lib/onlineMeeting";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const hubIdNum = Number(hub_id);
    const userIdNum = Number(user.userId);
    const { searchParams } = new URL(req.url);
    const classIdParam = searchParams.get("classId");
    const dateParam = searchParams.get("date");

    const [userRows]: any[] = await pool.query(
      `SELECT UserId, Name, FaceDescriptor, FaceImageUrl FROM user WHERE UserId = ?`,
      [userIdNum]
    );
    const teacherRow = userRows[0] || {};

    let whereSql = "WHERE tci.HubId = ?";
    const queryParams: any[] = [hubIdNum];

    if (classIdParam) {
      whereSql += " AND tci.ClassId = ?";
      queryParams.push(Number(classIdParam));
    }
    if (dateParam) {
      whereSql += " AND tci.SessionDate = ?";
      queryParams.push(dateParam);
    }

    const [clockIns]: any[] = await pool.query(
      `SELECT 
          tci.ClockInId,
          tci.HubId,
          tci.ClassId,
          tci.TeacherUserId,
          DATE_FORMAT(tci.SessionDate, '%Y-%m-%d') AS SessionDate,
          tci.DayOfWeek,
          TIME_FORMAT(tci.SessionStartTime, '%H:%i') AS SessionStartTime,
          TIME_FORMAT(tci.SessionEndTime, '%H:%i') AS SessionEndTime,
          tci.ClockInTime,
          tci.Status,
          tci.VerificationMethod,
          tci.MatchDistance,
          tci.IsOnline,
          tci.MeetingProvider,
          tci.MeetingRoomName,
          tci.MeetingUrl,
          tci.RecordingUrl,
          tci.RecordingPublicId,
          tci.RecordingDurationSec,
          tci.RecordedAt,
          c.Name AS ClassName,
          u.Name AS TeacherName
       FROM teacher_clock_in tci
       INNER JOIN class c ON tci.ClassId = c.ClassId
       INNER JOIN user u ON tci.TeacherUserId = u.UserId
       ${whereSql}
       ORDER BY tci.SessionDate DESC, tci.ClockInTime DESC
       LIMIT 100`,
      queryParams
    );

    return NextResponse.json({
      status: "success",
      teacher: {
        userId: userIdNum,
        name: teacherRow.Name || user.name,
        hasFaceRegistered: Boolean(teacherRow.FaceDescriptor),
        faceDescriptor: teacherRow.FaceDescriptor || null,
        faceImageUrl: teacherRow.FaceImageUrl || null,
      },
      clockIns,
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET clock-in error:", error);
    return NextResponse.json({ message: "Internal Server Error", error: error.message }, { status: 500 });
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
    const hubIdNum = Number(hub_id);
    const userIdNum = Number(user.userId);
    const body = await req.json();

    const classId = Number(body.classId);
    const sessionDate = String(body.sessionDate || "").trim();
    const dayOfWeek = String(body.dayOfWeek || "").trim();
    const sessionStartTime = String(body.sessionStartTime || "").trim().slice(0, 5);
    const sessionEndTime = String(body.sessionEndTime || "").trim().slice(0, 5);
    const matchDistance =
      body.matchDistance !== undefined && body.matchDistance !== null
        ? Number(body.matchDistance)
        : null;

    const openOnlineClass = Boolean(body.openOnlineClass);
    const requestedProvider = String(body.meetingProvider || "jitsi") as MeetingProvider;
    const customMeetingUrl = body.customMeetingUrl ? String(body.customMeetingUrl) : undefined;

    if (!classId || !sessionDate || !dayOfWeek || !sessionStartTime || !sessionEndTime) {
      return NextResponse.json(
        { message: "classId, sessionDate, dayOfWeek, sessionStartTime, and sessionEndTime are required." },
        { status: 400 }
      );
    }

    // 1. Verify class exists in this hub
    const [classRows]: any[] = await pool.query(
      "SELECT ClassId, Name, Subject FROM class WHERE ClassId = ? AND HubId = ?",
      [classId, hubIdNum]
    );
    if (classRows.length === 0) {
      return NextResponse.json({ message: "Class not found in this hub." }, { status: 404 });
    }
    const classInfo = classRows[0];

    // 2. Verify teacher has registered Face ID
    const [teacherRows]: any[] = await pool.query(
      "SELECT FaceDescriptor FROM user WHERE UserId = ?",
      [userIdNum]
    );
    if (!teacherRows[0]?.FaceDescriptor) {
      return NextResponse.json(
        { message: "Please register your Face ID in Teacher Biometrics before clocking in." },
        { status: 400 }
      );
    }

    // 3. Enforce 30-minute pre-class window & session end boundary (dynamic client offset, fallback +07:00)
    const rawOffset = Number(body?.timezoneOffsetMinutes);
    const offsetMinutes =
      Number.isFinite(rawOffset) && rawOffset >= -720 && rawOffset <= 840
        ? Math.round(rawOffset)
        : 420;
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const absOffset = Math.abs(offsetMinutes);
    const offsetStr = `${sign}${String(Math.floor(absOffset / 60)).padStart(2, "0")}:${String(
      absOffset % 60
    ).padStart(2, "0")}`;

    const sessionStart = new Date(`${sessionDate}T${sessionStartTime}:00${offsetStr}`);
    const sessionEnd = new Date(`${sessionDate}T${sessionEndTime}:00${offsetStr}`);
    if (isNaN(sessionStart.getTime()) || isNaN(sessionEnd.getTime())) {
      return NextResponse.json({ message: "Invalid session date or time format." }, { status: 400 });
    }

    const now = new Date();
    const windowOpen = new Date(sessionStart.getTime() - 30 * 60 * 1000);
    const lateThreshold = new Date(sessionStart.getTime() + 15 * 60 * 1000);

    if (now < windowOpen) {
      return NextResponse.json(
        { message: "Clock-in is only enabled starting 30 minutes before the scheduled class start time." },
        { status: 400 }
      );
    }
    if (now > sessionEnd) {
      return NextResponse.json(
        { message: "This class session has already ended." },
        { status: 400 }
      );
    }

    // 4. Reject if session has an approved leave request
    const [leaveRows]: any[] = await pool.query(
      `SELECT LeaveRequestId FROM teacher_leave_request
       WHERE ClassId = ? AND LeaveDate = ? AND TIME_FORMAT(StartTime, '%H:%i') = ? AND Status = 'Approved'
       LIMIT 1`,
      [classId, sessionDate, sessionStartTime]
    );
    if (leaveRows.length > 0) {
      return NextResponse.json(
        { message: "Cannot clock in for a session with an approved leave request." },
        { status: 400 }
      );
    }

    // 5. Prevent duplicate clock-in for the same session
    const [existing]: any[] = await pool.query(
      `SELECT ClockInId FROM teacher_clock_in
       WHERE ClassId = ? AND TeacherUserId = ? AND SessionDate = ? AND TIME_FORMAT(SessionStartTime, '%H:%i') = ?
       LIMIT 1`,
      [classId, userIdNum, sessionDate, sessionStartTime]
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { message: "You have already clocked in for this class session." },
        { status: 409 }
      );
    }

    // Late if clocked in more than 15 minutes after session start
    const status: "OnTime" | "Late" = now <= lateThreshold ? "OnTime" : "Late";

    // Optional: create or reuse online classroom meeting room
    let meeting: { provider: string; roomName: string | null; meetingUrl: string } | null = null;
    if (openOnlineClass) {
      try {
        if (requestedProvider !== "custom") {
          const [dispatchedRows]: any[] = await pool.query(
            `SELECT MeetingProvider, MeetingRoomName, MeetingUrl
             FROM class_online_dispatch_log
             WHERE ClassId = ? AND SessionDate = ? AND TIME_FORMAT(SessionStartTime, '%H:%i') = ? AND MeetingUrl IS NOT NULL
             LIMIT 1`,
            [classId, sessionDate, sessionStartTime]
          );
          if (dispatchedRows.length > 0 && dispatchedRows[0].MeetingUrl) {
            meeting = {
              provider: dispatchedRows[0].MeetingProvider || "jitsi",
              roomName: dispatchedRows[0].MeetingRoomName || null,
              meetingUrl: dispatchedRows[0].MeetingUrl,
            };
          }
        }

        if (!meeting) {
          meeting = await createOnlineMeetingRoom({
            hubId: hubIdNum,
            classId,
            sessionDate,
            provider: requestedProvider,
            customMeetingUrl,
          });
        }
      } catch (meetErr: any) {
        return NextResponse.json(
          { message: meetErr?.message || "Failed to create online meeting room." },
          { status: 400 }
        );
      }
    }

    const [insertRes]: any = await pool.query(
      `INSERT INTO teacher_clock_in (
          HubId, ClassId, TeacherUserId, SessionDate, DayOfWeek,
          SessionStartTime, SessionEndTime, ClockInTime, Status, VerificationMethod, MatchDistance,
          IsOnline, MeetingProvider, MeetingRoomName, MeetingUrl
       ) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, 'FaceBiometric', ?, ?, ?, ?, ?)`,
      [
        hubIdNum,
        classId,
        userIdNum,
        sessionDate,
        dayOfWeek,
        sessionStartTime,
        sessionEndTime,
        status,
        matchDistance,
        meeting ? 1 : 0,
        meeting?.provider ?? null,
        meeting?.roomName ?? null,
        meeting?.meetingUrl ?? null,
      ]
    );

    // 6. Notify Hub Owner(s)
    try {
      const statusLabel = status === "OnTime" ? "On Time" : "Late (>15m)";
      await dispatchNotification({
        hubId: hubIdNum,
        classId,
        senderUserId: userIdNum,
        includeHubOwners: true,
        title: `Teacher Clock-In (${statusLabel}): ${user.name}`,
        snippet: `${user.name} clocked in for ${classInfo.Name} (${sessionDate} ${sessionStartTime}-${sessionEndTime}) via Face Biometric.`,
        content: `<p>Dear Hub Owner,</p>
                  <p>Teacher <b>${user.name}</b> has completed biometric clock-in for <b>${classInfo.Name}</b>.</p>
                  <div class="my-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <ul class="text-xs text-emerald-900 space-y-1">
                      <li><b>Class:</b> ${classInfo.Name} (${classInfo.Subject || "Course"})</li>
                      <li><b>Session:</b> ${sessionDate} (${dayOfWeek}) • ${sessionStartTime} - ${sessionEndTime}</li>
                      <li><b>Status:</b> ${statusLabel}</li>
                      <li><b>Verification:</b> Face Biometric</li>
                      ${meeting ? `<li><b>Online Classroom:</b> <a href="${meeting.meetingUrl}">${meeting.meetingUrl}</a></li>` : ""}
                    </ul>
                  </div>`,
        category: "class",
        type: "teacher_clock_in",
        deepLink: `/dashboard/hub/${hubIdNum}/classes/${classId}`,
      });
    } catch (notifErr) {
      console.error("Error dispatching teacher clock-in notification:", notifErr);
    }

    return NextResponse.json({
      status: "success",
      message: `Clock-in recorded (${status === "OnTime" ? "On Time" : "Late"}).`,
      clockIn: {
        clockInId: insertRes.insertId,
        classId,
        sessionDate,
        sessionStartTime,
        sessionEndTime,
        status,
        isOnline: Boolean(meeting),
        meetingProvider: meeting?.provider ?? null,
        meetingUrl: meeting?.meetingUrl ?? null,
        liveRoomUrl: `/dashboard/hub/${hubIdNum}/classes/${classId}/live/${insertRes.insertId}`,
      },
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST clock-in error:", error);
    return NextResponse.json({ message: "Internal Server Error", error: error.message }, { status: 500 });
  }
}
