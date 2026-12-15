import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import {
  getOrCreateAgentConfig,
  getTeacherScopedClasses,
  logAgentActivity,
} from "@/lib/agent/config";
import { dayNames } from "@/utils/dayNames";

function formatLocalYMD(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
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
    const userIdNum = Number(user.userId);
    const { searchParams } = new URL(req.url);
    const force = searchParams.get("force") === "true";

    const config = await getOrCreateAgentConfig(hubIdNum, userIdNum);
    const now = new Date();
    const todayStr = formatLocalYMD(now);
    const todayName = dayNames[now.getDay()];

    if (
      !force &&
      (!config.isEnabled ||
        !config.autoBriefingOnHubEnter ||
        config.lastBriefingDate === todayStr)
    ) {
      return NextResponse.json({
        shouldShow: false,
        alreadyShownToday: config.lastBriefingDate === todayStr,
        agentName: config.agentName,
      }, { status: 200 });
    }

    const scoped = await getTeacherScopedClasses(hubIdNum, userIdNum);
    const accessibleClassIds = scoped.classes.map((c) => Number(c.classId));

    let todayClasses: any[] = [];
    if (config.canReadClassesSchedule && accessibleClassIds.length > 0) {
      const [schedRows]: any[] = await pool.query(
        `SELECT c.ClassId AS classId, c.Name AS className, c.Subject AS subject,
                TIME_FORMAT(sc.StartTime, '%H:%i') AS startTime,
                TIME_FORMAT(sc.EndTime, '%H:%i') AS endTime
         FROM class c
         INNER JOIN schedule sc ON c.ClassId = sc.ClassId
         WHERE c.ClassId IN (?) AND c.Status = 'Active' AND sc.DaysOfWeek = ?
         ORDER BY sc.StartTime ASC`,
        [accessibleClassIds, todayName]
      );

      const [leaveTodayRows]: any[] = await pool.query(
        `SELECT ClassId, TIME_FORMAT(StartTime, '%H:%i') AS StartTime, Status
         FROM teacher_leave_request
         WHERE ClassId IN (?) AND LeaveDate = ? AND Status = 'Approved'`,
        [accessibleClassIds, todayStr]
      );

      const disabledSet = new Set(
        leaveTodayRows.map((l: any) => `${Number(l.ClassId)}-${l.StartTime}`)
      );

      todayClasses = schedRows.map((r: any) => ({
        classId: Number(r.classId),
        className: r.className,
        subject: r.subject,
        startTime: r.startTime,
        endTime: r.endTime,
        isOnLeaveToday: disabledSet.has(`${Number(r.classId)}-${r.startTime}`),
      }));

      // Include approved MakeupSessions scheduled specifically for today
      const [makeupToday]: any[] = await pool.query(
        `SELECT tlr.ClassId AS classId, c.Name AS className, c.Subject AS subject,
                TIME_FORMAT(tlr.ProposedMakeupStartTime, '%H:%i') AS startTime,
                TIME_FORMAT(tlr.ProposedMakeupEndTime, '%H:%i') AS endTime
         FROM teacher_leave_request tlr
         INNER JOIN class c ON tlr.ClassId = c.ClassId
         WHERE tlr.ClassId IN (?) AND tlr.Status = 'Approved'
           AND tlr.CompensationType = 'MakeupSession' AND tlr.ProposedMakeupDate = ?`,
        [accessibleClassIds, todayStr]
      );

      for (const m of makeupToday) {
        todayClasses.push({
          classId: Number(m.classId),
          className: `${m.className} (Makeup)`,
          subject: m.subject,
          startTime: m.startTime || "TBD",
          endTime: m.endTime || "TBD",
          isMakeup: true,
        });
      }
    }

    let unreadNotifications = { count: 0, items: [] as any[] };
    if (config.canReadNotifications) {
      const [notifRows]: any[] = await pool.query(
        `SELECT n.NotificationId AS id, n.Title AS title, n.Snippet AS snippet, n.DeepLink AS deepLink
         FROM notification n
         INNER JOIN notification_recipient nr ON n.NotificationId = nr.NotificationId
         WHERE nr.RecipientUserId = ? AND n.HubId = ?
           AND (nr.IsRead = 0 OR nr.IsRead IS NULL)
           AND (nr.IsDeleted = 0 OR nr.IsDeleted IS NULL)
         ORDER BY n.CreatedDate DESC
         LIMIT 5`,
        [userIdNum, hubIdNum]
      );
      unreadNotifications = {
        count: notifRows.length,
        items: notifRows,
      };
    }

    let ungradedHomeworks: any[] = [];
    if (config.canReadHomework && accessibleClassIds.length > 0) {
      const [hwRows]: any[] = await pool.query(
        `SELECT 
            ch.ClassHomeworkId AS classHomeworkId,
            ch.ClassId AS classId,
            c.Name AS className,
            h.Title AS title,
            COUNT(sh.StudentHomeworkId) AS ungradedCount
         FROM class_homework ch
         INNER JOIN class c ON ch.ClassId = c.ClassId
         INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
         INNER JOIN student_homework sh ON ch.ClassHomeworkId = sh.ClassHomeworkId
         WHERE ch.ClassId IN (?)
           AND sh.Status = 'Submitted'
           AND (sh.IsGraded = 0 OR sh.IsGraded IS NULL)
         GROUP BY ch.ClassHomeworkId, ch.ClassId, c.Name, h.Title
         HAVING ungradedCount > 0
         ORDER BY ungradedCount DESC
         LIMIT 5`,
        [accessibleClassIds]
      );
      ungradedHomeworks = hwRows.map((h: any) => ({
        classHomeworkId: Number(h.classHomeworkId),
        classId: Number(h.classId),
        className: h.className,
        title: h.title,
        ungradedCount: Number(h.ungradedCount),
      }));
    }

    await pool.query(
      `UPDATE teacher_agent_config SET LastBriefingDate = ? WHERE HubId = ? AND UserId = ?`,
      [todayStr, hubIdNum, userIdNum]
    );

    await logAgentActivity({
      hubId: hubIdNum,
      userId: userIdNum,
      eventType: "daily_briefing",
      summary: `Delivered Daily Briefing for ${todayStr}: ${todayClasses.length} class(es) today, ${unreadNotifications.count} unread notification(s), ${ungradedHomeworks.length} homework(s) pending grading.`,
      details: { force, todayStr, todayName },
    });

    return NextResponse.json({
      shouldShow: true,
      date: todayStr,
      dayOfWeek: todayName,
      agentName: config.agentName,
      todayClasses,
      unreadNotifications,
      ungradedHomeworks,
      permissions: {
        canReadClassesSchedule: config.canReadClassesSchedule,
        canReadNotifications: config.canReadNotifications,
        canReadHomework: config.canReadHomework,
      },
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET agent briefing error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
