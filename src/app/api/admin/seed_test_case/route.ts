import pool from "@/lib/db";
import { requireSystemAdmin } from "@/lib/adminAuth";
import {
  ensureAdminSandbox,
  STATIC_SANDBOX_CLASSES,
  STATIC_TEST_CASES,
  type StaticTestCaseKey,
} from "@/lib/adminSandbox";
import { enqueueAgentAutoGradingIfEligible } from "@/lib/agent/autoGradingEngine";
import { dispatchGradingJobToQueue } from "@/lib/queue/gradingQueue";
import { dayNames } from "@/utils/dayNames";
import { NextRequest, NextResponse } from "next/server";
import type { PoolConnection } from "mysql2/promise";

export const maxDuration = 300;

const CALCULUS_ANSWER_KEY = `Mathematics & Linear Algebra Worksheet (Total: 100 points, 25 points each)
Question 1 (25 pts): Find the derivative of f(x) = 3x^2 + 5x - 7.
Correct Answer: f'(x) = 6x + 5.
Question 2 (25 pts): Evaluate the definite integral of 4x dx from x = 0 to x = 2.
Correct Answer: [2x^2]_0^2 = 2(4) - 0 = 8.
Question 3 (25 pts): Solve for x: 2x + 6 = 14.
Correct Answer: x = 4.
Question 4 (25 pts): Compute the determinant of the 2x2 matrix [[3, 2], [1, 4]].
Correct Answer: (3 * 4) - (2 * 1) = 12 - 2 = 10.`;

const CALCULUS_CONTENT = `<p>Complete all 4 questions below and upload a clear photo of your solutions:</p>
<ol>
  <li>Find the derivative of <code>f(x) = 3x^2 + 5x - 7</code>.</li>
  <li>Evaluate the definite integral of <code>4x dx</code> from <code>0</code> to <code>2</code>.</li>
  <li>Solve <code>2x + 6 = 14</code>.</li>
  <li>Compute the determinant of <code>[[3, 2], [1, 4]]</code>.</li>
</ol>`;

function resolveSafeTimeZone(raw?: unknown): string {
  const candidate = typeof raw === "string" ? raw.trim() : "";
  if (candidate) {
    try {
      Intl.DateTimeFormat("en-CA", { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      // Fallback to Vietnam timezone if invalid IANA string
    }
  }
  return "Asia/Ho_Chi_Minh";
}

function getDatePartsInTimeZone(date: Date, timeZone = "Asia/Ho_Chi_Minh") {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hourNum = Number(get("hour")) % 24;
  const hour = String(hourNum).padStart(2, "0");
  const minute = get("minute");
  const ymd = `${year}-${month}-${day}`;
  const dayOfWeek = dayNames[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
  return { ymd, hms: `${hour}:${minute}:00`, dayOfWeek };
}

function formatLocalYMD(date: Date, timeZone = "Asia/Ho_Chi_Minh"): string {
  return getDatePartsInTimeZone(date, timeZone).ymd;
}

function formatLocalHMS(date: Date, timeZone = "Asia/Ho_Chi_Minh"): string {
  return getDatePartsInTimeZone(date, timeZone).hms;
}

export async function POST(req: NextRequest) {
  const auth = await requireSystemAdmin();
  if (!auth.ok) {
    return NextResponse.json({ message: auth.message }, { status: auth.status });
  }

  let connection: PoolConnection | undefined;

  try {
    const body = await req.json().catch(() => ({}));
    const testCase = typeof body?.testCase === "string" ? body.testCase : "";

    const validTestCases = new Set([
      "ai_auto_grading",
      "ai_threshold_trigger",
      "recurring_invoice",
      "teacher_clock_in",
      "telegram_online_dispatch",
    ]);

    if (!validTestCases.has(testCase)) {
      return NextResponse.json(
        { message: "Invalid testCase identifier." },
        { status: 400 }
      );
    }

    const sandbox = await ensureAdminSandbox(auth.admin.userId);
    const origin = new URL(req.url).origin;
    const now = new Date();
    const clientTimeZone = resolveSafeTimeZone(body?.timeZone);

    // =========================================================================
    // TC-03: Recurring Invoice When Passing Class Term End
    // =========================================================================
    if (testCase === "recurring_invoice") {
      const className = STATIC_SANDBOX_CLASSES.recurring_invoice.name;
      const startDt = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate() - 5);
      const startDateStr = formatLocalYMD(startDt);
      const dueDt = new Date(startDt.getTime() + 14 * 24 * 60 * 60 * 1000);
      const cycle1DueDateStr = formatLocalYMD(dueDt);
      const tuition = 1500000;
      const targetStudents = sandbox.students.slice(0, 4);

      connection = await pool.getConnection();
      await connection.beginTransaction();

      let classId = 0;
      try {
        await connection.query(
          `DELETE FROM class WHERE HubId = ? AND Name = ?`,
          [sandbox.hubId, className]
        );

        const [clsInsert]: any = await connection.query(
          `INSERT INTO class (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Status, Base, Tuition, TuitionType, Subject, HubId, BillingIntervalMonths)
           VALUES (?, ?, NULL, ?, NULL, 'Active', 'QA Billing Room', ?, 'Monthly', 'Mathematics', ?, 1)`,
          [className, startDateStr, auth.admin.userId, tuition, sandbox.hubId]
        );
        classId = Number(clsInsert.insertId);

        await connection.query(
          `INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId)
           VALUES ('Tuesday', '18:00:00', '19:30:00', ?), ('Thursday', '18:00:00', '19:30:00', ?)`,
          [classId, classId]
        );

        const enrollValues = targetStudents.map((st) => [
          classId,
          st.studentId,
          startDateStr,
        ]);
        await connection.query(
          `INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES ?`,
          [enrollValues]
        );

        const invoiceValues = targetStudents.map((st) => [
          classId,
          st.studentId,
          1, // IsPaid = 1 (Cycle 1 Paid)
          1, // Version = 1
          tuition,
          cycle1DueDateStr,
          startDt,
          startDt,
        ]);
        await connection.query(
          `INSERT INTO invoice (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
           VALUES ?`,
          [invoiceValues]
        );

        await connection.commit();
      } catch (txErr) {
        await connection.rollback();
        throw txErr;
      } finally {
        connection.release();
        connection = undefined;
      }

      return NextResponse.json(
        {
          status: "success",
          testCase,
          mode: "delete_and_insert_static",
          hubId: sandbox.hubId,
          hubName: sandbox.hubName,
          classId,
          className,
          startDate: startDateStr,
          enrolledCount: targetStudents.length,
          paidCycle1Count: targetStudents.length,
          links: {
            invoicesUrl: `/dashboard/hub/${sandbox.hubId}/classes/${classId}/invoices`,
            classUrl: `/dashboard/hub/${sandbox.hubId}/classes/${classId}`,
          },
        },
        { status: 200 }
      );
    }

    // =========================================================================
    // TC-04: Clock In for Teacher (Class starting in ~20 minutes)
    // =========================================================================
    if (testCase === "teacher_clock_in") {
      const className = STATIC_SANDBOX_CLASSES.teacher_clock_in.name;
      const clientNow = getDatePartsInTimeZone(now, clientTimeZone);
      const todayYMD = clientNow.ymd;
      const todayDayOfWeek = clientNow.dayOfWeek;

      const startDt = new Date(now.getTime() + 20 * 60 * 1000);
      const endDt = new Date(startDt.getTime() + 90 * 60 * 1000);
      let startTimeHMS = formatLocalHMS(startDt, clientTimeZone);
      let endTimeHMS = formatLocalHMS(endDt, clientTimeZone);
      if (formatLocalYMD(startDt, clientTimeZone) !== todayYMD) {
        startTimeHMS = "23:35:00";
        endTimeHMS = "23:59:00";
      } else if (formatLocalYMD(endDt, clientTimeZone) !== todayYMD) {
        endTimeHMS = "23:59:00";
      }
      const dueDateStr = formatLocalYMD(
        new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
      );
      const tuition = 1500000;
      const targetStudents = sandbox.students.slice(0, 4);

      connection = await pool.getConnection();
      await connection.beginTransaction();

      let classId = 0;
      try {
        await connection.query(
          `DELETE FROM class WHERE HubId = ? AND Name = ?`,
          [sandbox.hubId, className]
        );

        const [clsInsert]: any = await connection.query(
          `INSERT INTO class (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Status, Base, Tuition, TuitionType, Subject, HubId, BillingIntervalMonths)
           VALUES (?, ?, NULL, ?, NULL, 'Active', 'QA Clock-In Room', ?, 'Monthly', 'Mathematics', ?, 1)`,
          [className, todayYMD, auth.admin.userId, tuition, sandbox.hubId]
        );
        classId = Number(clsInsert.insertId);

        await connection.query(
          `INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId)
           VALUES (?, ?, ?, ?)`,
          [todayDayOfWeek, startTimeHMS, endTimeHMS, classId]
        );

        const enrollValues = targetStudents.map((st) => [
          classId,
          st.studentId,
          todayYMD,
        ]);
        await connection.query(
          `INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES ?`,
          [enrollValues]
        );

        const invoiceValues = targetStudents.map((st) => [
          classId,
          st.studentId,
          0,
          1,
          tuition,
          dueDateStr,
          now,
          now,
        ]);
        await connection.query(
          `INSERT INTO invoice (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
           VALUES ?`,
          [invoiceValues]
        );

        await connection.commit();
      } catch (txErr) {
        await connection.rollback();
        throw txErr;
      } finally {
        connection.release();
        connection = undefined;
      }

      return NextResponse.json(
        {
          status: "success",
          testCase,
          mode: "delete_and_insert_static",
          hubId: sandbox.hubId,
          hubName: sandbox.hubName,
          classId,
          className,
          session: {
            dayOfWeek: todayDayOfWeek,
            sessionDate: todayYMD,
            startTime: startTimeHMS.slice(0, 5),
            endTime: endTimeHMS.slice(0, 5),
          },
          links: {
            scheduleUrl: `/dashboard/hub/${sandbox.hubId}/class_schedule`,
            classUrl: `/dashboard/hub/${sandbox.hubId}/classes/${classId}`,
            faceSecurityUrl: `/dashboard/hub/${sandbox.hubId}/teacher/face_security`,
          },
        },
        { status: 200 }
      );
    }

    // =========================================================================
    // TC-05: 15-Minute Pre-Class Telegram Online Link Dispatch
    // =========================================================================
    if (testCase === "telegram_online_dispatch") {
      const className = STATIC_SANDBOX_CLASSES.telegram_online_dispatch.name;
      const customChatId =
        typeof body?.telegramChatId === "string" && body.telegramChatId.trim()
          ? body.telegramChatId.trim()
          : "-100999888777";
      const clientNow = getDatePartsInTimeZone(now, clientTimeZone);
      const todayYMD = clientNow.ymd;
      const todayDayOfWeek = clientNow.dayOfWeek;

      const startDt = new Date(now.getTime() + 12 * 60 * 1000);
      const endDt = new Date(startDt.getTime() + 90 * 60 * 1000);
      let startTimeHMS = formatLocalHMS(startDt, clientTimeZone);
      let endTimeHMS = formatLocalHMS(endDt, clientTimeZone);
      if (formatLocalYMD(startDt, clientTimeZone) !== todayYMD) {
        startTimeHMS = "23:40:00";
        endTimeHMS = "23:59:00";
      } else if (formatLocalYMD(endDt, clientTimeZone) !== todayYMD) {
        endTimeHMS = "23:59:00";
      }
      const tuition = 1500000;
      const targetStudents = sandbox.students.slice(0, 4);

      connection = await pool.getConnection();
      await connection.beginTransaction();

      let classId = 0;
      try {
        await connection.query(
          `DELETE FROM class WHERE HubId = ? AND Name = ?`,
          [sandbox.hubId, className]
        );

        const [clsInsert]: any = await connection.query(
          `INSERT INTO class (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Status, Base, Tuition, TuitionType, Subject, HubId, BillingIntervalMonths, TelegramChatId, AutoSendOnlineLink)
           VALUES (?, ?, NULL, ?, NULL, 'Active', 'QA Online Room', ?, 'Monthly', 'Physics', ?, 1, ?, 1)`,
          [className, todayYMD, auth.admin.userId, tuition, sandbox.hubId, customChatId]
        );
        classId = Number(clsInsert.insertId);

        await connection.query(
          `INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId)
           VALUES (?, ?, ?, ?)`,
          [todayDayOfWeek, startTimeHMS, endTimeHMS, classId]
        );

        const enrollValues = targetStudents.map((st) => [
          classId,
          st.studentId,
          todayYMD,
        ]);
        await connection.query(
          `INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES ?`,
          [enrollValues]
        );

        await connection.commit();
      } catch (txErr) {
        await connection.rollback();
        throw txErr;
      } finally {
        connection.release();
        connection = undefined;
      }

      return NextResponse.json(
        {
          status: "success",
          testCase,
          mode: "delete_and_insert_static",
          hubId: sandbox.hubId,
          hubName: sandbox.hubName,
          classId,
          className,
          telegramChatId: customChatId,
          session: {
            dayOfWeek: todayDayOfWeek,
            sessionDate: todayYMD,
            startTime: startTimeHMS.slice(0, 5),
            endTime: endTimeHMS.slice(0, 5),
          },
          links: {
            classUrl: `/dashboard/hub/${sandbox.hubId}/classes/${classId}`,
            scheduleUrl: `/dashboard/hub/${sandbox.hubId}/class_schedule`,
          },
        },
        { status: 200 }
      );
    }

    // =========================================================================
    // TC-01 & TC-02: AI Auto-Grading & N-Submissions Auto-Trigger
    // =========================================================================
    const submissionCount = Number(body?.submissionCount);
    if (
      !Number.isInteger(submissionCount) ||
      submissionCount <= 0 ||
      submissionCount > sandbox.studentCount
    ) {
      return NextResponse.json(
        {
          message: `submissionCount must be an integer between 1 and ${sandbox.studentCount}.`,
        },
        { status: 400 }
      );
    }

    const spec = STATIC_TEST_CASES[testCase as StaticTestCaseKey];

    connection = await pool.getConnection();
    await connection.beginTransaction();

    let homeworkId = 0;
    let classHomeworkId = 0;

    try {
      // 1. DELETE existing static data strictly inside Admin Sandbox Hub/Class only
      await connection.query(
        `DELETE FROM homework WHERE HubId = ? AND Title = ?`,
        [sandbox.hubId, spec.title]
      );
      await connection.query(
        `DELETE FROM class_homework WHERE ClassId = ? AND PublicIdForm = ?`,
        [sandbox.classId, spec.publicCode]
      );

      // 2. INSERT fresh static homework, class assignment, and student submissions
      const [hwInsert]: any = await connection.query(
        `INSERT INTO homework (HubId, Title, Content, CreatedByUserId, CreatedDate, UpdatedDate, AnswerKey)
         VALUES (?, ?, ?, ?, NOW(), NOW(), ?)`,
        [
          sandbox.hubId,
          spec.title,
          CALCULUS_CONTENT,
          auth.admin.userId,
          CALCULUS_ANSWER_KEY,
        ]
      );
      homeworkId = Number(hwInsert.insertId);

      const [chInsert]: any = await connection.query(
        `INSERT INTO class_homework (ClassId, HomeworkId, DueDate, AssignedDate, PublicIdForm, IsFaceAuthEnabled, Type)
         VALUES (?, ?, DATE_ADD(CURDATE(), INTERVAL 7 DAY), CURDATE(), ?, 0, 'Homework')`,
        [sandbox.classId, homeworkId, spec.publicCode]
      );
      classHomeworkId = Number(chInsert.insertId);

      const submissionRows = sandbox.students.map((st, index) => {
        const isSubmitted = index < submissionCount;
        if (isSubmitted) {
          const sampleNum = (index % 5) + 1;
          const uploadJson = JSON.stringify([
            {
              url: `${origin}/test_samples/submission_${sampleNum}.jpg`,
              public_id: `sandbox_${spec.publicCode}_${sampleNum}`,
            },
          ]);
          return [
            classHomeworkId,
            st.studentId,
            now,
            "Submitted",
            uploadJson,
            0,
            0,
            0,
            "InTime",
            now,
          ];
        }
        return [
          classHomeworkId,
          st.studentId,
          null,
          "Pending",
          null,
          0,
          0,
          0,
          "InTime",
          now,
        ];
      });

      await connection.query(
        `INSERT INTO student_homework
          (ClassHomeworkId, StudentId, SubmittedDate, Status, UploadSubmission, IsGraded, IsGradedByAI, NeedsReview, TimingStatus, CreatedDate)
         VALUES ?`,
        [submissionRows]
      );

      await connection.commit();
    } catch (txErr) {
      await connection.rollback();
      throw txErr;
    } finally {
      connection.release();
      connection = undefined;
    }

    const links = {
      gradingUrl: `/dashboard/hub/${sandbox.hubId}/classes/${sandbox.classId}/homework/${homeworkId}/${classHomeworkId}/submission`,
      aiSettingsUrl: `/dashboard/hub/${sandbox.hubId}/ai_agent?tab=automation`,
      activityLogUrl: `/dashboard/hub/${sandbox.hubId}/ai_agent?tab=logs`,
      notificationsUrl: `/dashboard/hub/${sandbox.hubId}/notifications`,
    };

    if (testCase === "ai_threshold_trigger") {
      const autoTrigger = await enqueueAgentAutoGradingIfEligible(classHomeworkId);
      if (
        autoTrigger.queued &&
        autoTrigger.jobId &&
        autoTrigger.studentHomeworkIds?.length
      ) {
        const dispatchRes = await dispatchGradingJobToQueue({
          jobId: autoTrigger.jobId,
          hubId: Number(autoTrigger.hubId),
          classId: Number(autoTrigger.classId),
          classHomeworkId,
          triggeredByUserId: Number(autoTrigger.triggeredByUserId),
          triggerSource: "threshold_rule",
          studentHomeworkIds: autoTrigger.studentHomeworkIds,
        });
        autoTrigger.queueProvider = dispatchRes.queueProvider;
        autoTrigger.totalBatches = dispatchRes.totalBatches;
      }
      return NextResponse.json(
        {
          status: "success",
          testCase,
          mode: "delete_and_insert_static",
          homeworkId,
          classHomeworkId,
          homeworkTitle: spec.title,
          classId: sandbox.classId,
          className: sandbox.className,
          hubId: sandbox.hubId,
          hubName: sandbox.hubName,
          seededSubmissions: submissionCount,
          totalEnrolled: sandbox.studentCount,
          links,
          autoTrigger,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        status: "success",
        testCase,
        mode: "delete_and_insert_static",
        homeworkId,
        classHomeworkId,
        homeworkTitle: spec.title,
        classId: sandbox.classId,
        className: sandbox.className,
        hubId: sandbox.hubId,
        hubName: sandbox.hubName,
        seededSubmissions: submissionCount,
        totalEnrolled: sandbox.studentCount,
        links,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error seeding admin test case:", error);
    return NextResponse.json(
      { message: "Failed to seed test case data.", error: error?.message },
      { status: 500 }
    );
  }
}
