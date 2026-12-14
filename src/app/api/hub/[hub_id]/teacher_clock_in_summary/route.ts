import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { dayNames } from "@/utils/dayNames";

interface ScheduleSlot {
  day: string;
  startTime: string;
  endTime: string;
}

function formatLocalYMD(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function parseYMD(ymd: string | null | undefined): Date | null {
  if (!ymd) return null;
  const parts = String(ymd).split("T")[0].split("-");
  if (parts.length !== 3) return null;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return isNaN(d.getTime()) ? null : d;
}

function calculatePassedSessions(params: {
  startDateStr: string | null;
  endDateStr: string | null;
  schedules: ScheduleSlot[];
  approvedLeaveKeys: Set<string>;
  clockedInTodayStartTimes: Set<string>;
  timesOfClockIn: number;
}): number {
  const {
    startDateStr,
    endDateStr,
    schedules,
    approvedLeaveKeys,
    clockedInTodayStartTimes,
    timesOfClockIn,
  } = params;

  const start = parseYMD(startDateStr);
  if (!start || schedules.length === 0) {
    return timesOfClockIn;
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayYMD = formatLocalYMD(todayStart);

  const endParsed = parseYMD(endDateStr);
  const upperBound =
    endParsed && endParsed.getTime() < todayStart.getTime()
      ? endParsed
      : todayStart;

  if (start.getTime() > upperBound.getTime()) {
    return timesOfClockIn;
  }

  const byDay = new Map<string, ScheduleSlot[]>();
  for (const s of schedules) {
    const key = s.day.trim().toLowerCase();
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(s);
  }

  let passed = 0;
  const cursor = new Date(start.getTime());

  // Safety cap at 730 days (~2 years)
  let safetyCounter = 0;
  while (cursor.getTime() <= upperBound.getTime() && safetyCounter < 730) {
    safetyCounter++;
    const dayName = dayNames[cursor.getDay()].toLowerCase();
    const daySlots = byDay.get(dayName);

    if (daySlots && daySlots.length > 0) {
      const dateYMD = formatLocalYMD(cursor);
      const isToday = dateYMD === todayYMD;

      for (const slot of daySlots) {
        const leaveKey = `${dateYMD}-${slot.startTime}`;
        if (approvedLeaveKeys.has(leaveKey)) {
          continue;
        }

        if (!isToday) {
          passed++;
        } else {
          if (clockedInTodayStartTimes.has(slot.startTime)) {
            passed++;
          } else {
            const [hh, mm] = slot.startTime.split(":").map(Number);
            if (Number.isFinite(hh) && Number.isFinite(mm)) {
              const slotStartDt = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate(),
                hh,
                mm,
                0
              );
              const windowOpenDt = new Date(slotStartDt.getTime() - 30 * 60 * 1000);
              if (now.getTime() >= windowOpenDt.getTime()) {
                passed++;
              }
            }
          }
        }
      }
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return Math.max(passed, timesOfClockIn);
}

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
    const currentUserId = Number(user.userId);

    const isOwnerView = await hasPermission(
      String(currentUserId),
      String(hubIdNum),
      [PERMISSIONS.EDIT_MEMBER, PERMISSIONS.MANAGE_HUB]
    );

    const teacherSql = isOwnerView
      ? `SELECT
            u.UserId AS userId,
            u.Name AS name,
            u.Email AS email,
            hr.Role AS hubRole,
            hr.IsOwner AS isOwner,
            IF(u.FaceDescriptor IS NOT NULL AND TRIM(u.FaceDescriptor) <> '', 1, 0) AS hasFaceRegistered
         FROM hub_role hr
         INNER JOIN user u ON hr.UserId = u.UserId
         WHERE hr.HubId = ?
         ORDER BY hr.IsOwner DESC, u.Name ASC`
      : `SELECT
            u.UserId AS userId,
            u.Name AS name,
            u.Email AS email,
            hr.Role AS hubRole,
            hr.IsOwner AS isOwner,
            IF(u.FaceDescriptor IS NOT NULL AND TRIM(u.FaceDescriptor) <> '', 1, 0) AS hasFaceRegistered
         FROM hub_role hr
         INNER JOIN user u ON hr.UserId = u.UserId
         WHERE hr.HubId = ? AND u.UserId = ?
         LIMIT 1`;

    const teacherParams = isOwnerView ? [hubIdNum] : [hubIdNum, currentUserId];

    const [
      [teacherRows],
      [classRows],
      [scheduleRows],
      [clockInRows],
      [leaveRows],
    ]: any[] = await Promise.all([
      pool.query(teacherSql, teacherParams),
      pool.query(
        `SELECT
            c.ClassId AS classId,
            c.Name AS className,
            c.Subject AS subject,
            c.Status AS status,
            DATE_FORMAT(c.StartDate, '%Y-%m-%d') AS startDate,
            DATE_FORMAT(c.EndDate, '%Y-%m-%d') AS endDate,
            c.TeacherUserId AS teacherUserId,
            c.AssistantUserId AS assistantUserId,
            COUNT(cs.StudentId) AS studentCount
         FROM class c
         LEFT JOIN class_student cs ON c.ClassId = cs.ClassId
         WHERE c.HubId = ?
         GROUP BY c.ClassId, c.Name, c.Subject, c.Status, c.StartDate, c.EndDate, c.TeacherUserId, c.AssistantUserId
         ORDER BY c.ClassId ASC`,
        [hubIdNum]
      ),
      pool.query(
        `SELECT
            s.ClassId AS classId,
            s.DaysOfWeek AS day,
            TIME_FORMAT(s.StartTime, '%H:%i') AS startTime,
            TIME_FORMAT(s.EndTime, '%H:%i') AS endTime
         FROM schedule s
         INNER JOIN class c ON s.ClassId = c.ClassId
         WHERE c.HubId = ?
         ORDER BY s.ScheduleId ASC`,
        [hubIdNum]
      ),
      pool.query(
        `SELECT
            ClockInId AS clockInId,
            ClassId AS classId,
            TeacherUserId AS teacherUserId,
            DATE_FORMAT(SessionDate, '%Y-%m-%d') AS sessionDate,
            TIME_FORMAT(SessionStartTime, '%H:%i') AS sessionStartTime,
            TIME_FORMAT(SessionEndTime, '%H:%i') AS sessionEndTime,
            DATE_FORMAT(ClockInTime, '%Y-%m-%d %H:%i') AS clockInTime,
            Status AS status,
            IsOnline AS isOnline,
            MeetingProvider AS meetingProvider,
            MeetingUrl AS meetingUrl,
            RecordingUrl AS recordingUrl,
            RecordingDurationSec AS recordingDurationSec
         FROM teacher_clock_in
         WHERE HubId = ?
         ORDER BY SessionDate DESC, ClockInTime DESC`,
        [hubIdNum]
      ),
      pool.query(
        `SELECT
            tlr.ClassId AS classId,
            DATE_FORMAT(tlr.LeaveDate, '%Y-%m-%d') AS leaveDate,
            TIME_FORMAT(tlr.StartTime, '%H:%i') AS startTime
         FROM teacher_leave_request tlr
         INNER JOIN class c ON tlr.ClassId = c.ClassId
         WHERE c.HubId = ? AND tlr.Status = 'Approved'`,
        [hubIdNum]
      ),
    ]);

    const schedulesByClass = new Map<number, ScheduleSlot[]>();
    for (const s of scheduleRows) {
      const cid = Number(s.classId);
      if (!schedulesByClass.has(cid)) schedulesByClass.set(cid, []);
      schedulesByClass.get(cid)!.push({
        day: String(s.day),
        startTime: String(s.startTime),
        endTime: String(s.endTime),
      });
    }

    const leavesByClass = new Map<number, Set<string>>();
    for (const l of leaveRows) {
      const cid = Number(l.classId);
      if (!leavesByClass.has(cid)) leavesByClass.set(cid, new Set());
      leavesByClass.get(cid)!.add(`${l.leaveDate}-${l.startTime}`);
    }

    const clockInsByClassTeacher = new Map<string, any[]>();
    for (const ci of clockInRows) {
      const key = `${Number(ci.classId)}-${Number(ci.teacherUserId)}`;
      if (!clockInsByClassTeacher.has(key)) clockInsByClassTeacher.set(key, []);
      clockInsByClassTeacher.get(key)!.push({
        clockInId: Number(ci.clockInId),
        sessionDate: String(ci.sessionDate),
        sessionStartTime: String(ci.sessionStartTime),
        sessionEndTime: String(ci.sessionEndTime),
        clockInTime: String(ci.clockInTime),
        status: String(ci.status),
        isOnline: Boolean(ci.isOnline),
        meetingProvider: ci.meetingProvider ? String(ci.meetingProvider) : null,
        meetingUrl: ci.meetingUrl ? String(ci.meetingUrl) : null,
        recordingUrl: ci.recordingUrl ? String(ci.recordingUrl) : null,
        recordingDurationSec: ci.recordingDurationSec ? Number(ci.recordingDurationSec) : null,
      });
    }

    const todayYMD = formatLocalYMD(new Date());

    const teachers = teacherRows.map((t: any) => {
      const tUserId = Number(t.userId);
      const assignedClasses = classRows.filter(
        (c: any) =>
          Number(c.teacherUserId) === tUserId ||
          Number(c.assistantUserId) === tUserId
      );

      let totalClockIns = 0;
      let totalOnTime = 0;
      let totalLate = 0;
      let totalDaysPassed = 0;

      const classes = assignedClasses.map((c: any) => {
        const cid = Number(c.classId);
        const classSchedules = schedulesByClass.get(cid) || [];
        const classLeaves = leavesByClass.get(cid) || new Set<string>();
        const records = clockInsByClassTeacher.get(`${cid}-${tUserId}`) || [];

        const timesOfClockIn = records.length;
        const onTimeCount = records.filter((r) => r.status === "OnTime").length;
        const lateCount = records.filter((r) => r.status === "Late").length;

        const clockedInTodayStartTimes = new Set<string>(
          records
            .filter((r) => r.sessionDate === todayYMD)
            .map((r) => r.sessionStartTime)
        );

        const daysPassed = calculatePassedSessions({
          startDateStr: c.startDate,
          endDateStr: c.endDate,
          schedules: classSchedules,
          approvedLeaveKeys: classLeaves,
          clockedInTodayStartTimes,
          timesOfClockIn,
        });

        totalClockIns += timesOfClockIn;
        totalOnTime += onTimeCount;
        totalLate += lateCount;
        totalDaysPassed += daysPassed;

        return {
          classId: cid,
          className: String(c.className),
          subject: c.subject ? String(c.subject) : "",
          status: String(c.status),
          startDate: c.startDate ? String(c.startDate) : "",
          studentCount: Number(c.studentCount || 0),
          schedule: classSchedules,
          timesOfClockIn,
          onTimeCount,
          lateCount,
          totalDaysPassed: daysPassed,
          recentClockIns: records.slice(0, 5),
        };
      });

      return {
        userId: tUserId,
        name: String(t.name),
        email: String(t.email),
        hubRole: Number(t.isOwner) === 1 ? "Owner" : String(t.hubRole),
        hasFaceRegistered: Boolean(t.hasFaceRegistered),
        totalClasses: classes.length,
        totalClockIns,
        onTimeCount: totalOnTime,
        lateCount: totalLate,
        totalDaysPassed,
        classes,
      };
    });

    const summary = {
      totalTeachers: teachers.length,
      totalClasses: teachers.reduce((acc: number, t: any) => acc + t.totalClasses, 0),
      totalClockIns: teachers.reduce((acc: number, t: any) => acc + t.totalClockIns, 0),
      totalDaysPassed: teachers.reduce(
        (acc: number, t: any) => acc + t.totalDaysPassed,
        0
      ),
    };

    return NextResponse.json(
      {
        status: "success",
        isOwnerView,
        summary,
        teachers,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error fetching teacher clock-in summary:", error);
    return NextResponse.json(
      {
        message: "Failed to load teacher clock-in attendance summary.",
        error: error?.message,
      },
      { status: 500 }
    );
  }
}
