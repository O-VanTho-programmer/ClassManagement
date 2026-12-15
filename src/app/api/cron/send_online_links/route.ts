import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";
import { dayNames } from "@/utils/dayNames";
import { createOnlineMeetingRoom } from "@/lib/onlineMeeting";
import { escapeTelegramHtml, isTelegramConfigured, sendTelegramMessage } from "@/lib/telegram";
import { dispatchNotification } from "@/lib/notifications";

function getVietnamNowParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const ymd = `${year}-${month}-${day}`;
  // Construct a local Date for day-of-week lookup
  const vnDate = new Date(`${ymd}T12:00:00Z`);
  const dayOfWeek = dayNames[vnDate.getUTCDay()];
  const currentMinutes = hour * 60 + minute;
  return { ymd, dayOfWeek, currentMinutes, hour, minute };
}

function timeStringToMinutes(timeStr: string): number {
  const [h, m] = String(timeStr || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { ymd: todayYmd, dayOfWeek, currentMinutes } = getVietnamNowParts();

  try {
    // Find all active classes scheduled today with AutoSendOnlineLink = 1 and TelegramChatId set
    const [candidates]: any[] = await pool.query(
      `SELECT
          c.ClassId,
          c.HubId,
          c.Name AS ClassName,
          c.Subject,
          c.TelegramChatId,
          u.Name AS TeacherName,
          s.StartTime,
          s.EndTime,
          TIME_FORMAT(s.StartTime, '%H:%i') AS StartHM,
          TIME_FORMAT(s.EndTime, '%H:%i') AS EndHM
       FROM schedule s
       INNER JOIN class c ON c.ClassId = s.ClassId
       LEFT JOIN user u ON u.UserId = c.TeacherUserId
       WHERE c.Status = 'Active'
         AND c.AutoSendOnlineLink = 1
         AND c.TelegramChatId IS NOT NULL
         AND TRIM(c.TelegramChatId) <> ''
         AND s.DaysOfWeek = ?
         AND (c.StartDate IS NULL OR c.StartDate <= ?)
         AND (c.EndDate IS NULL OR c.EndDate >= ?)`,
      [dayOfWeek, todayYmd, todayYmd]
    );

    const results: Array<{
      classId: number;
      className: string;
      startTime: string;
      status: "Sent" | "Skipped" | "Failed";
      reason?: string;
      meetingUrl?: string;
    }> = [];

    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const row of candidates) {
      const startMinutes = timeStringToMinutes(row.StartHM);
      const diffMinutes = startMinutes - currentMinutes;

      // Dispatch window: from 25 minutes before start up to 5 minutes after start
      // (accommodates Vercel Hobby's 15-minute schedule cadence & jitter; idempotency log prevents duplicates)
      if (diffMinutes > 25 || diffMinutes < -5) {
        continue;
      }

      // 1. Check idempotency: already dispatched for this ClassId + SessionDate + StartTime?
      const [existingLog]: any[] = await pool.query(
        `SELECT DispatchId, MeetingUrl, TelegramMessageId
         FROM class_online_dispatch_log
         WHERE ClassId = ? AND SessionDate = ? AND TIME_FORMAT(SessionStartTime, '%H:%i') = ?
         LIMIT 1`,
        [row.ClassId, todayYmd, row.StartHM]
      );
      if (existingLog.length > 0) {
        skippedCount++;
        results.push({
          classId: Number(row.ClassId),
          className: row.ClassName,
          startTime: row.StartHM,
          status: "Skipped",
          reason: existingLog[0].TelegramMessageId
            ? "Already dispatched to Telegram"
            : "Already logged for this session",
          meetingUrl: existingLog[0].MeetingUrl,
        });
        continue;
      }

      // 2. Skip if teacher has an approved leave request for this exact session
      const [leaveRows]: any[] = await pool.query(
        `SELECT LeaveRequestId FROM teacher_leave_request
         WHERE ClassId = ? AND LeaveDate = ? AND TIME_FORMAT(StartTime, '%H:%i') = ? AND Status = 'Approved'
         LIMIT 1`,
        [row.ClassId, todayYmd, row.StartHM]
      );
      if (leaveRows.length > 0) {
        skippedCount++;
        results.push({
          classId: Number(row.ClassId),
          className: row.ClassName,
          startTime: row.StartHM,
          status: "Skipped",
          reason: "Teacher has an approved leave request for this session",
        });
        continue;
      }

      // 3. Reuse MeetingUrl from teacher_clock_in if already clocked in, else create Jitsi room
      let provider = "jitsi";
      let roomName = "";
      let meetingUrl = "";

      const [clockInRows]: any[] = await pool.query(
        `SELECT MeetingProvider, MeetingRoomName, MeetingUrl
         FROM teacher_clock_in
         WHERE ClassId = ? AND SessionDate = ? AND TIME_FORMAT(SessionStartTime, '%H:%i') = ? AND MeetingUrl IS NOT NULL
         LIMIT 1`,
        [row.ClassId, todayYmd, row.StartHM]
      );

      if (clockInRows.length > 0 && clockInRows[0].MeetingUrl) {
        provider = clockInRows[0].MeetingProvider || "jitsi";
        roomName = clockInRows[0].MeetingRoomName || `classhub-${row.HubId}-${row.ClassId}`;
        meetingUrl = clockInRows[0].MeetingUrl;
      } else {
        const room = await createOnlineMeetingRoom({
          hubId: Number(row.HubId),
          classId: Number(row.ClassId),
          sessionDate: todayYmd,
          provider: "jitsi",
        });
        provider = room.provider;
        roomName = room.roomName || `classhub-${row.HubId}-${row.ClassId}`;
        meetingUrl = room.meetingUrl;
      }

      // 4. Send Telegram message in English
      const text = [
        `🔔 <b>Online Class Starting Soon</b>`,
        `📚 <b>Class:</b> ${escapeTelegramHtml(row.ClassName)} (${escapeTelegramHtml(row.Subject)})`,
        `🕒 <b>Time:</b> ${escapeTelegramHtml(row.StartHM)} – ${escapeTelegramHtml(row.EndHM)} (${escapeTelegramHtml(todayYmd)})`,
        row.TeacherName ? `👨‍🏫 <b>Teacher:</b> ${escapeTelegramHtml(row.TeacherName)}` : null,
        `🎥 <b>Join Link:</b> <a href="${escapeTelegramHtml(meetingUrl)}">Open Online Classroom</a>`,
        meetingUrl,
      ]
        .filter(Boolean)
        .join("\n");

      const tgResult = await sendTelegramMessage({
        chatId: row.TelegramChatId,
        text,
        parseMode: "HTML",
        disableWebPagePreview: false,
      });

      const dispatchStatus: "Sent" | "Skipped" | "Failed" = tgResult.ok
        ? "Sent"
        : tgResult.skipped
        ? "Skipped"
        : "Failed";

      await pool.query(
        `INSERT INTO class_online_dispatch_log (
           HubId, ClassId, SessionDate, SessionStartTime, SessionEndTime,
           MeetingProvider, MeetingRoomName, MeetingUrl, TelegramChatId, TelegramMessageId
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           MeetingUrl = VALUES(MeetingUrl),
           TelegramMessageId = COALESCE(VALUES(TelegramMessageId), TelegramMessageId)`,
        [
          row.HubId,
          row.ClassId,
          todayYmd,
          row.StartTime,
          row.EndTime,
          provider,
          roomName,
          meetingUrl,
          row.TelegramChatId,
          tgResult.messageId ? String(tgResult.messageId) : null,
        ]
      );

      if (dispatchStatus === "Sent") {
        sentCount++;
        await dispatchNotification({
          hubId: Number(row.HubId),
          classId: Number(row.ClassId),
          title: `Online Link Sent: ${row.ClassName}`,
          snippet: `Online meeting link dispatched to Telegram group for ${row.StartHM} session.`,
          content: `ClassHub automatically dispatched the online classroom link (${meetingUrl}) to Telegram group ${row.TelegramChatId} ahead of the ${row.StartHM}–${row.EndHM} session on ${todayYmd}.`,
          category: "class",
          type: "Info",
          deepLink: `/dashboard/hub/${row.HubId}/classes/${row.ClassId}`,
        }).catch(() => {});
      } else if (dispatchStatus === "Skipped") {
        skippedCount++;
      } else {
        failedCount++;
      }

      results.push({
        classId: Number(row.ClassId),
        className: row.ClassName,
        startTime: row.StartHM,
        status: dispatchStatus,
        reason: tgResult.error,
        meetingUrl,
      });
    }

    return NextResponse.json(
      {
        message: "Online class link dispatch check completed",
        date: todayYmd,
        dayOfWeek,
        telegramConfigured: isTelegramConfigured(),
        checkedCandidates: candidates.length,
        sentCount,
        skippedCount,
        failedCount,
        results,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[Cron send_online_links] Error:", error);
    return NextResponse.json(
      { message: "Internal Server Error", error: error?.message },
      { status: 500 }
    );
  }
}
