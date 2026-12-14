import pool from "@/lib/db";
import { requireSystemAdmin } from "@/lib/adminAuth";
import {
  ensureAdminSandbox,
  STATIC_SANDBOX_CLASSES,
  STATIC_TEST_CASES,
} from "@/lib/adminSandbox";
import { getOrCreateAgentConfig } from "@/lib/agent/config";
import { NextResponse } from "next/server";

async function findExistingSeed(
  hubId: number,
  classId: number,
  title: string
) {
  const [rows]: any[] = await pool.query(
    `SELECT
        h.HomeworkId AS homeworkId,
        ch.ClassHomeworkId AS classHomeworkId,
        h.Title AS homeworkTitle,
        COUNT(sh.StudentHomeworkId) AS totalEnrolled,
        SUM(CASE WHEN sh.Status = 'Submitted' THEN 1 ELSE 0 END) AS seededSubmissions,
        SUM(CASE WHEN sh.IsGraded = 1 THEN 1 ELSE 0 END) AS gradedCount
     FROM homework h
     INNER JOIN class_homework ch ON h.HomeworkId = ch.HomeworkId
     LEFT JOIN student_homework sh ON ch.ClassHomeworkId = sh.ClassHomeworkId
     WHERE h.HubId = ? AND ch.ClassId = ? AND h.Title = ?
     GROUP BY h.HomeworkId, ch.ClassHomeworkId, h.Title
     ORDER BY h.HomeworkId DESC
     LIMIT 1`,
    [hubId, classId, title]
  );

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  const homeworkId = Number(r.homeworkId);
  const classHomeworkId = Number(r.classHomeworkId);

  return {
    homeworkId,
    classHomeworkId,
    homeworkTitle: String(r.homeworkTitle),
    seededSubmissions: Number(r.seededSubmissions || 0),
    totalEnrolled: Number(r.totalEnrolled || 0),
    gradedCount: Number(r.gradedCount || 0),
    gradingUrl: `/dashboard/hub/${hubId}/classes/${classId}/homework/${homeworkId}/${classHomeworkId}/submission`,
  };
}

async function findExistingRecurringSeed(hubId: number) {
  const [rows]: any[] = await pool.query(
    `SELECT
        c.ClassId AS classId,
        c.Name AS className,
        DATE_FORMAT(c.StartDate, '%Y-%m-%d') AS startDate,
        (SELECT COUNT(*) FROM class_student cs WHERE cs.ClassId = c.ClassId) AS enrolledCount,
        (SELECT COUNT(*) FROM invoice i WHERE i.ClassId = c.ClassId AND i.Version = 1 AND i.IsPaid = 1) AS cycle1PaidCount,
        (SELECT COUNT(*) FROM invoice i WHERE i.ClassId = c.ClassId AND i.Version = 2) AS cycle2Count
     FROM class c
     WHERE c.HubId = ? AND c.Name = ?
     ORDER BY c.ClassId DESC
     LIMIT 1`,
    [hubId, STATIC_SANDBOX_CLASSES.recurring_invoice.name]
  );

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  const classId = Number(r.classId);

  return {
    classId,
    className: String(r.className),
    startDate: String(r.startDate),
    enrolledCount: Number(r.enrolledCount || 0),
    cycle1PaidCount: Number(r.cycle1PaidCount || 0),
    cycle2Count: Number(r.cycle2Count || 0),
    invoicesUrl: `/dashboard/hub/${hubId}/classes/${classId}/invoices`,
    classUrl: `/dashboard/hub/${hubId}/classes/${classId}`,
  };
}

async function findExistingClockInSeed(hubId: number) {
  const [rows]: any[] = await pool.query(
    `SELECT
        c.ClassId AS classId,
        c.Name AS className,
        s.DaysOfWeek AS dayOfWeek,
        TIME_FORMAT(s.StartTime, '%H:%i') AS startTime,
        TIME_FORMAT(s.EndTime, '%H:%i') AS endTime
     FROM class c
     LEFT JOIN schedule s ON c.ClassId = s.ClassId
     WHERE c.HubId = ? AND c.Name = ?
     ORDER BY c.ClassId DESC
     LIMIT 1`,
    [hubId, STATIC_SANDBOX_CLASSES.teacher_clock_in.name]
  );

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  const classId = Number(r.classId);

  return {
    classId,
    className: String(r.className),
    dayOfWeek: r.dayOfWeek ? String(r.dayOfWeek) : "",
    startTime: r.startTime ? String(r.startTime) : "",
    endTime: r.endTime ? String(r.endTime) : "",
    scheduleUrl: `/dashboard/hub/${hubId}/class_schedule`,
    classUrl: `/dashboard/hub/${hubId}/classes/${classId}`,
  };
}

async function findExistingTelegramDispatchSeed(hubId: number) {
  const [rows]: any[] = await pool.query(
    `SELECT
        c.ClassId AS classId,
        c.Name AS className,
        c.TelegramChatId AS telegramChatId,
        c.AutoSendOnlineLink AS autoSendOnlineLink,
        s.DaysOfWeek AS dayOfWeek,
        TIME_FORMAT(s.StartTime, '%H:%i') AS startTime,
        TIME_FORMAT(s.EndTime, '%H:%i') AS endTime,
        (SELECT COUNT(*) FROM class_online_dispatch_log d WHERE d.ClassId = c.ClassId) AS dispatchCount
     FROM class c
     LEFT JOIN schedule s ON c.ClassId = s.ClassId
     WHERE c.HubId = ? AND c.Name = ?
     ORDER BY c.ClassId DESC
     LIMIT 1`,
    [hubId, STATIC_SANDBOX_CLASSES.telegram_online_dispatch.name]
  );

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  const classId = Number(r.classId);

  return {
    classId,
    className: String(r.className),
    telegramChatId: r.telegramChatId ? String(r.telegramChatId) : "",
    autoSendOnlineLink: Boolean(r.autoSendOnlineLink),
    dayOfWeek: r.dayOfWeek ? String(r.dayOfWeek) : "",
    startTime: r.startTime ? String(r.startTime) : "",
    endTime: r.endTime ? String(r.endTime) : "",
    dispatchCount: Number(r.dispatchCount || 0),
    classUrl: `/dashboard/hub/${hubId}/classes/${classId}`,
  };
}

export async function GET() {
  const auth = await requireSystemAdmin();
  if (!auth.ok) {
    return NextResponse.json({ message: auth.message }, { status: auth.status });
  }

  try {
    const sandbox = await ensureAdminSandbox(auth.admin.userId);
    const [
      agentConfig,
      [userFaceRows],
      tc1Seed,
      tc2Seed,
      tc3Seed,
      tc4Seed,
      tc5Seed,
    ]: any[] = await Promise.all([
      getOrCreateAgentConfig(sandbox.hubId, auth.admin.userId),
      pool.query(`SELECT FaceDescriptor FROM user WHERE UserId = ? LIMIT 1`, [
        auth.admin.userId,
      ]),
      findExistingSeed(
        sandbox.hubId,
        sandbox.classId,
        STATIC_TEST_CASES.ai_auto_grading.title
      ),
      findExistingSeed(
        sandbox.hubId,
        sandbox.classId,
        STATIC_TEST_CASES.ai_threshold_trigger.title
      ),
      findExistingRecurringSeed(sandbox.hubId),
      findExistingClockInSeed(sandbox.hubId),
      findExistingTelegramDispatchSeed(sandbox.hubId),
    ]);

    const hasFaceRegistered = Boolean(userFaceRows?.[0]?.FaceDescriptor);

    return NextResponse.json(
      {
        admin: auth.admin,
        hasFaceRegistered,
        sandbox: {
          hubId: sandbox.hubId,
          hubName: sandbox.hubName,
          classId: sandbox.classId,
          className: sandbox.className,
          studentCount: sandbox.studentCount,
        },
        agentConfig: {
          isEnabled: agentConfig.isEnabled,
          canTriggerAutoGrading: agentConfig.canTriggerAutoGrading,
          autoGradeEnabled: agentConfig.autoGradeEnabled,
          autoGradeThreshold: agentConfig.autoGradeThreshold,
          autoGradeClassIds: agentConfig.autoGradeClassIds,
        },
        links: {
          hubUrl: `/dashboard/hub/${sandbox.hubId}/classes`,
          aiSettingsUrl: `/dashboard/hub/${sandbox.hubId}/ai_agent?tab=automation`,
          activityLogUrl: `/dashboard/hub/${sandbox.hubId}/ai_agent?tab=logs`,
          notificationsUrl: `/dashboard/hub/${sandbox.hubId}/notifications`,
          scheduleUrl: `/dashboard/hub/${sandbox.hubId}/class_schedule`,
          faceSecurityUrl: `/dashboard/hub/${sandbox.hubId}/teacher/face_security`,
        },
        existingSeeds: {
          tc1: tc1Seed,
          tc2: tc2Seed,
          tc3: tc3Seed,
          tc4: tc4Seed,
          tc5: tc5Seed,
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error loading admin test cases:", error);
    return NextResponse.json(
      { message: "Failed to load admin sandbox test cases.", error: error?.message },
      { status: 500 }
    );
  }
}
