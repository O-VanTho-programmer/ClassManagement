import { tool } from "ai";
import { z } from "zod";
import pool from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  getTeacherScopedClasses,
  logAgentActivity,
  type TeacherAgentConfig,
} from "@/lib/agent/config";
import { runBatchAutoGradingForAssignment } from "@/lib/agent/autoGradingEngine";
import { dayNames } from "@/utils/dayNames";
import { escapeTelegramHtml, sendTelegramMessage } from "@/lib/telegram";
import { createOnlineMeetingRoom } from "@/lib/onlineMeeting";
import { generateContentWithFallback } from "@/lib/ai/geminiFallback";

function formatLocalYMD(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function getEnabledToolNames(
  config: TeacherAgentConfig,
  canGradeHomework: boolean,
  extraPerms?: { canCreateHomework?: boolean; canAssignHomework?: boolean }
): string[] {
  const names: string[] = [];
  if (config.canReadClassesSchedule) names.push("getMyClassesAndSchedule");
  if (config.canReadHomework) names.push("getMyHomeworkAndSubmissions");
  if (config.canReadHomework || extraPerms?.canAssignHomework) {
    names.push("listHubHomeworkLibrary");
  }
  if (config.canReadNotifications) names.push("getMyNotifications");
  if (config.canReadAttendanceGrades) names.push("getAttendanceAndGrades");
  if (config.canTriggerAutoGrading && canGradeHomework) {
    names.push("triggerHomeworkAutoGrading");
  }
  if (config.canDraftLeaveRequest) names.push("draftLeaveRequest");
  if (config.canSendTelegramReminder) names.push("sendClassGroupReminder");
  if (extraPerms?.canCreateHomework) {
    names.push("generateHomeworkAnswerKey", "draftCreateHomework");
  }
  if (extraPerms?.canAssignHomework) {
    names.push("draftAssignHomework");
  }
  return names;
}

/**
 * Dynamically constructs the AI SDK toolset for a teacher in a hub.
 * Tools whose toggle is disabled in `teacher_agent_config` are NOT registered at all,
 * enforcing strict Gate 2 security at the server level.
 */
export async function buildTeacherAgentTools(ctx: {
  hubId: number;
  userId: number;
  userName: string;
  config: TeacherAgentConfig;
}) {
  const { hubId, userId, config } = ctx;
  const scoped = await getTeacherScopedClasses(hubId, userId);
  const accessibleClassIds = scoped.classes.map((c) => Number(c.classId));
  const canGradeHomework = await hasPermission(
    String(userId),
    String(hubId),
    PERMISSIONS.GRADE_HOMEWORK
  );
  const canCreateHomework = await hasPermission(
    String(userId),
    String(hubId),
    PERMISSIONS.CREATE_HOMEWORK
  );
  const canAssignHomework = await hasPermission(
    String(userId),
    String(hubId),
    PERMISSIONS.ASSIGN_HOMEWORK
  );

  const tools: Record<string, any> = {};

  if (config.canReadClassesSchedule) {
    tools.getMyClassesAndSchedule = tool({
      description:
        "Fetch the teacher's accessible classes, weekly schedule, today's classes, and any approved/pending leave or makeup sessions.",
      inputSchema: z.object({
        onlyToday: z
          .boolean()
          .optional()
          .describe("If true, filter schedule slots to today's day of week."),
      }),
      execute: async ({ onlyToday }) => {
        const now = new Date();
        const todayName = dayNames[now.getDay()];
        const todayStr = formatLocalYMD(now);

        if (accessibleClassIds.length === 0) {
          return { today: todayStr, dayOfWeek: todayName, classes: [] };
        }

        const [schedRows]: any[] = await pool.query(
          `SELECT c.ClassId, c.Name AS ClassName, c.Subject, c.Status,
                  sc.DaysOfWeek, TIME_FORMAT(sc.StartTime, '%H:%i') AS StartTime,
                  TIME_FORMAT(sc.EndTime, '%H:%i') AS EndTime
           FROM class c
           LEFT JOIN schedule sc ON c.ClassId = sc.ClassId
           WHERE c.ClassId IN (?)
           ORDER BY c.ClassId ASC`,
          [accessibleClassIds]
        );

        const [leaveRows]: any[] = await pool.query(
          `SELECT LeaveRequestId, ClassId, DATE_FORMAT(LeaveDate, '%Y-%m-%d') AS LeaveDate,
                  TIME_FORMAT(StartTime, '%H:%i') AS StartTime, Status, CompensationType,
                  DATE_FORMAT(ProposedMakeupDate, '%Y-%m-%d') AS ProposedMakeupDate,
                  TIME_FORMAT(ProposedMakeupStartTime, '%H:%i') AS ProposedMakeupStartTime,
                  TIME_FORMAT(ProposedMakeupEndTime, '%H:%i') AS ProposedMakeupEndTime
           FROM teacher_leave_request
           WHERE ClassId IN (?) AND Status IN ('Pending', 'Approved')
             AND (LeaveDate >= ? OR ProposedMakeupDate >= ?)`,
          [accessibleClassIds, todayStr, todayStr]
        );

        const classMap = new Map<number, any>();
        for (const r of schedRows) {
          const cid = Number(r.ClassId);
          if (!classMap.has(cid)) {
            classMap.set(cid, {
              classId: cid,
              name: r.ClassName,
              subject: r.Subject,
              status: r.Status,
              schedules: [],
            });
          }
          if (r.DaysOfWeek) {
            if (!onlyToday || r.DaysOfWeek.toLowerCase() === todayName.toLowerCase()) {
              classMap.get(cid).schedules.push({
                day: r.DaysOfWeek,
                startTime: r.StartTime,
                endTime: r.EndTime,
              });
            }
          }
        }

        let classesList = Array.from(classMap.values());
        if (onlyToday) {
          classesList = classesList.filter((c) => c.schedules.length > 0);
        }

        await logAgentActivity({
          hubId,
          userId,
          eventType: "tool_call",
          summary: `Agent read ${onlyToday ? "today's" : "all"} classes & schedule (${classesList.length} classes).`,
        });

        return {
          today: todayStr,
          dayOfWeek: todayName,
          classes: classesList,
          upcomingLeaves: leaveRows,
        };
      },
    });
  }

  if (config.canReadHomework) {
    tools.getMyHomeworkAndSubmissions = tool({
      description:
        "Fetch homework assignments for the teacher's classes along with submission counts (submitted, ungraded, graded) and whether an Answer Key exists.",
      inputSchema: z.object({
        classId: z.number().int().optional().describe("Optional ClassId filter"),
        onlyUngraded: z
          .boolean()
          .optional()
          .describe("If true, only return assignments that have ungraded submissions waiting."),
      }),
      execute: async ({ classId, onlyUngraded }) => {
        if (accessibleClassIds.length === 0) {
          return { assignments: [] };
        }

        const targetIds =
          classId && accessibleClassIds.includes(classId)
            ? [classId]
            : accessibleClassIds;

        const [rows]: any[] = await pool.query(
          `SELECT 
              ch.ClassHomeworkId AS classHomeworkId,
              ch.ClassId AS classId,
              c.Name AS className,
              ch.HomeworkId AS homeworkId,
              h.Title AS title,
              DATE_FORMAT(ch.DueDate, '%Y-%m-%d') AS dueDate,
              IF(h.AnswerKey IS NOT NULL AND TRIM(h.AnswerKey) <> '', 1, 0) AS hasAnswerKey,
              COUNT(sh.StudentHomeworkId) AS totalStudents,
              SUM(CASE WHEN sh.Status = 'Submitted' THEN 1 ELSE 0 END) AS submittedCount,
              SUM(CASE WHEN sh.Status = 'Submitted' AND (sh.IsGraded = 0 OR sh.IsGraded IS NULL) THEN 1 ELSE 0 END) AS ungradedCount,
              SUM(CASE WHEN sh.IsGraded = 1 THEN 1 ELSE 0 END) AS gradedCount
           FROM class_homework ch
           INNER JOIN class c ON ch.ClassId = c.ClassId
           INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
           LEFT JOIN student_homework sh ON ch.ClassHomeworkId = sh.ClassHomeworkId
           WHERE ch.ClassId IN (?)
           GROUP BY ch.ClassHomeworkId, ch.ClassId, c.Name, ch.HomeworkId, h.Title, ch.DueDate, h.AnswerKey
           ORDER BY ch.DueDate DESC, ch.ClassHomeworkId DESC
           LIMIT 25`,
          [targetIds]
        );

        let assignments = rows.map((r: any) => ({
          classHomeworkId: Number(r.classHomeworkId),
          classId: Number(r.classId),
          className: r.className,
          homeworkId: Number(r.homeworkId),
          title: r.title,
          dueDate: r.dueDate,
          hasAnswerKey: Boolean(r.hasAnswerKey),
          totalStudents: Number(r.totalStudents || 0),
          submittedCount: Number(r.submittedCount || 0),
          ungradedCount: Number(r.ungradedCount || 0),
          gradedCount: Number(r.gradedCount || 0),
        }));

        if (onlyUngraded) {
          assignments = assignments.filter((a: any) => a.ungradedCount > 0);
        }

        await logAgentActivity({
          hubId,
          userId,
          eventType: "tool_call",
          summary: `Agent read homework & submissions (${assignments.length} assignments).`,
        });

        return { assignments };
      },
    });
  }

  if (config.canReadNotifications) {
    tools.getMyNotifications = tool({
      description: "Fetch the teacher's recent notifications in this hub.",
      inputSchema: z.object({
        onlyUnread: z.boolean().optional().describe("If true, only return unread notifications."),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ onlyUnread, limit }) => {
        const maxRows = limit || 10;
        const [rows]: any[] = await pool.query(
          `SELECT 
              n.NotificationId AS id,
              n.Title AS title,
              n.Snippet AS snippet,
              n.Category AS category,
              n.Type AS type,
              n.DeepLink AS deepLink,
              n.CreatedDate AS createdDate,
              nr.IsRead AS isRead
           FROM notification n
           INNER JOIN notification_recipient nr ON n.NotificationId = nr.NotificationId
           WHERE nr.RecipientUserId = ? AND n.HubId = ? AND (nr.IsDeleted = 0 OR nr.IsDeleted IS NULL)
             ${onlyUnread ? "AND (nr.IsRead = 0 OR nr.IsRead IS NULL)" : ""}
           ORDER BY n.CreatedDate DESC
           LIMIT ?`,
          [userId, hubId, maxRows]
        );

        const notifications = rows.map((r: any) => ({
          id: Number(r.id),
          title: r.title,
          snippet: r.snippet,
          category: r.category,
          type: r.type,
          deepLink: r.deepLink,
          createdDate: r.createdDate,
          isRead: Boolean(r.isRead),
        }));

        await logAgentActivity({
          hubId,
          userId,
          eventType: "tool_call",
          summary: `Agent read ${notifications.length} notification(s).`,
        });

        return {
          unreadCount: notifications.filter((n: any) => !n.isRead).length,
          notifications,
        };
      },
    });
  }

  if (config.canReadAttendanceGrades) {
    tools.getAttendanceAndGrades = tool({
      description:
        "Fetch recent attendance summary and homework average scores for the teacher's classes or a specific student.",
      inputSchema: z.object({
        classId: z.number().int().optional(),
        studentName: z.string().optional(),
      }),
      execute: async ({ classId, studentName }) => {
        if (accessibleClassIds.length === 0) {
          return { attendanceSummary: [], gradeSummary: [] };
        }
        const targetIds =
          classId && accessibleClassIds.includes(classId)
            ? [classId]
            : accessibleClassIds;

        const [attRows]: any[] = await pool.query(
          `SELECT 
              c.ClassId AS classId,
              c.Name AS className,
              COUNT(ra.RecordAttendanceId) AS totalRecords,
              SUM(CASE WHEN ra.Present = 'Present' THEN 1 ELSE 0 END) AS presentCount,
              SUM(CASE WHEN ra.Present = 'Late' THEN 1 ELSE 0 END) AS lateCount,
              SUM(CASE WHEN ra.Present = 'Absent' THEN 1 ELSE 0 END) AS absentCount
           FROM class c
           LEFT JOIN record_attendance ra ON c.ClassId = ra.ClassId
           WHERE c.ClassId IN (?)
           GROUP BY c.ClassId, c.Name`,
          [targetIds]
        );

        let gradeSql = `
          SELECT 
              c.ClassId AS classId,
              c.Name AS className,
              s.Name AS studentName,
              ROUND(AVG(sh.Grade), 1) AS avgGrade,
              COUNT(CASE WHEN sh.IsGraded = 1 THEN 1 END) AS gradedAssignments
          FROM student_homework sh
          INNER JOIN class_homework ch ON sh.ClassHomeworkId = ch.ClassHomeworkId
          INNER JOIN class c ON ch.ClassId = c.ClassId
          INNER JOIN student s ON sh.StudentId = s.StudentId
          WHERE ch.ClassId IN (?)
        `;
        const gradeParams: any[] = [targetIds];
        if (studentName && studentName.trim()) {
          gradeSql += ` AND s.Name LIKE ?`;
          gradeParams.push(`%${studentName.trim()}%`);
        }
        gradeSql += ` GROUP BY c.ClassId, c.Name, s.StudentId, s.Name ORDER BY avgGrade DESC LIMIT 20`;

        const [gradeRows]: any[] = await pool.query(gradeSql, gradeParams);

        await logAgentActivity({
          hubId,
          userId,
          eventType: "tool_call",
          summary: `Agent checked attendance & grades across ${targetIds.length} class(es).`,
        });

        return {
          attendanceSummary: attRows,
          gradeSummary: gradeRows,
        };
      },
    });
  }

  if (config.canTriggerAutoGrading && canGradeHomework) {
    tools.triggerHomeworkAutoGrading = tool({
      description:
        "Trigger AI batch auto-grading for all ungraded submitted student works of a specific homework assignment (requires classHomeworkId from getMyHomeworkAndSubmissions).",
      inputSchema: z.object({
        classHomeworkId: z.number().int().describe("The ClassHomeworkId of the assignment to grade"),
      }),
      execute: async ({ classHomeworkId }) => {
        if (accessibleClassIds.length === 0) {
          return { status: "failed", reason: "You do not have access to any classes in this hub." };
        }
        const [check]: any[] = await pool.query(
          "SELECT ClassId FROM class_homework WHERE ClassHomeworkId = ?",
          [classHomeworkId]
        );
        if (check.length === 0 || !accessibleClassIds.includes(Number(check[0].ClassId))) {
          return { status: "failed", reason: "Assignment not found in your accessible classes." };
        }

        return runBatchAutoGradingForAssignment({
          classHomeworkId,
          hubId,
          triggeredByUserId: userId,
          triggerSource: "agent_chat",
        });
      },
    });
  }

  if (config.canDraftLeaveRequest) {
    tools.draftLeaveRequest = tool({
      description:
        "Prepare a leave request draft for the teacher to review and confirm with a button before submitting to the Hub Owner. Never submits automatically.",
      inputSchema: z.object({
        classId: z.number().int().describe("ClassId of the class"),
        leaveDate: z.string().describe("YYYY-MM-DD date of the missed session"),
        startTime: z.string().describe("HH:mm session start time"),
        endTime: z.string().describe("HH:mm session end time"),
        reason: z.string().describe("Reason for requesting leave"),
        compensationType: z
          .enum(["ExtendCycle", "MakeupSession"])
          .default("ExtendCycle"),
        proposedMakeupDate: z.string().optional(),
        proposedMakeupStartTime: z.string().optional(),
        proposedMakeupEndTime: z.string().optional(),
      }),
      execute: async (input) => {
        const [clsRows]: any[] = await pool.query(
          "SELECT ClassId, Name, Subject FROM class WHERE ClassId = ? AND HubId = ?",
          [input.classId, hubId]
        );
        if (clsRows.length === 0) {
          return { requiresConfirmation: false, error: "Class not found in this hub." };
        }
        const cls = clsRows[0];
        const parsedDate = new Date(`${input.leaveDate}T00:00:00`);
        const dayOfWeek = isNaN(parsedDate.getTime())
          ? "Monday"
          : dayNames[parsedDate.getDay()];

        await logAgentActivity({
          hubId,
          userId,
          eventType: "chat_action",
          summary: `Agent drafted leave request for ${cls.Name} on ${input.leaveDate} (awaiting teacher confirmation).`,
        });

        return {
          requiresConfirmation: true,
          draft: {
            classId: Number(cls.ClassId),
            className: cls.Name,
            subject: cls.Subject,
            leaveDate: input.leaveDate,
            dayOfWeek,
            startTime: input.startTime,
            endTime: input.endTime,
            reason: input.reason,
            compensationType: input.compensationType,
            proposedMakeupDate: input.proposedMakeupDate || null,
            proposedMakeupStartTime: input.proposedMakeupStartTime || null,
            proposedMakeupEndTime: input.proposedMakeupEndTime || null,
          },
        };
      },
    });
  }

  if (config.canSendTelegramReminder) {
    tools.sendClassGroupReminder = tool({
      description:
        "Send an English announcement, homework reminder (optionally listing students who have not submitted yet), or online class Jitsi meeting link to the class's linked Telegram group chat.",
      inputSchema: z.object({
        classId: z.number().int().describe("ClassId of the target class"),
        messageType: z
          .enum(["homework_reminder", "online_link", "custom"])
          .default("custom")
          .describe("Type of group message to send"),
        customMessage: z
          .string()
          .optional()
          .describe("Optional custom announcement text in English"),
        includeUnsubmittedList: z
          .boolean()
          .default(false)
          .describe("Whether to include students who have not submitted the latest homework"),
        includeOnlineLink: z
          .boolean()
          .default(false)
          .describe("Whether to include today's online class meeting link"),
      }),
      execute: async (input) => {
        if (!accessibleClassIds.includes(input.classId)) {
          return {
            ok: false,
            error: "You do not have access to this class.",
          };
        }

        const [clsRows]: any[] = await pool.query(
          "SELECT ClassId, Name, Subject, TelegramChatId FROM class WHERE ClassId = ? AND HubId = ?",
          [input.classId, hubId]
        );
        if (clsRows.length === 0) {
          return { ok: false, error: "Class not found in this hub." };
        }
        const cls = clsRows[0];
        if (!cls.TelegramChatId) {
          return {
            ok: false,
            error: `Class "${cls.Name}" does not have a Telegram Group Chat ID configured. Please add it in Class Details -> Telegram Integration.`,
          };
        }

        const todayYmd = formatLocalYMD(new Date());
        const sections: string[] = [
          `<b>[${escapeTelegramHtml(cls.Name)} - ${escapeTelegramHtml(cls.Subject)}]</b>`,
        ];

        if (input.customMessage?.trim()) {
          sections.push(escapeTelegramHtml(input.customMessage.trim()));
        }

        let unsubmittedCount = 0;
        let homeworkTitle: string | null = null;
        if (input.includeUnsubmittedList || input.messageType === "homework_reminder") {
          const [hwRows]: any[] = await pool.query(
            `SELECT ch.ClassHomeworkId, ch.DueDate, h.Title
             FROM class_homework ch
             JOIN homework h ON h.HomeworkId = ch.HomeworkId
             WHERE ch.ClassId = ?
             ORDER BY ch.DueDate DESC, ch.ClassHomeworkId DESC
             LIMIT 1`,
            [input.classId]
          );

          if (hwRows.length > 0) {
            const hw = hwRows[0];
            homeworkTitle = hw.Title;
            const [missingRows]: any[] = await pool.query(
              `SELECT s.Name
               FROM class_student cs
               JOIN student s ON s.StudentId = cs.StudentId
               LEFT JOIN student_homework sh
                 ON sh.ClassHomeworkId = ? AND sh.StudentId = s.StudentId
               WHERE cs.ClassId = ? AND sh.StudentHomeworkId IS NULL
               ORDER BY s.Name ASC`,
              [hw.ClassHomeworkId, input.classId]
            );
            unsubmittedCount = missingRows.length;
            const dueStr = String(hw.DueDate).slice(0, 10);
            if (missingRows.length > 0) {
              const names = missingRows.map((r: any) => `• ${escapeTelegramHtml(r.Name)}`).join("\n");
              sections.push(
                `📝 <b>Homework Reminder:</b> ${escapeTelegramHtml(hw.Title)} (Due: ${escapeTelegramHtml(dueStr)})\nStudents pending submission (${missingRows.length}):\n${names}`
              );
            } else {
              sections.push(
                `✅ <b>Homework Update:</b> All students have submitted "${escapeTelegramHtml(hw.Title)}" (Due: ${escapeTelegramHtml(dueStr)}).`
              );
            }
          } else if (input.messageType === "homework_reminder") {
            sections.push("📝 No active homework assignments found for this class.");
          }
        }

        let meetingUrl: string | null = null;
        if (input.includeOnlineLink || input.messageType === "online_link") {
          const [clockRows]: any[] = await pool.query(
            `SELECT MeetingUrl FROM teacher_clock_in
             WHERE ClassId = ? AND SessionDate = ? AND MeetingUrl IS NOT NULL
             ORDER BY ClockInId DESC LIMIT 1`,
            [input.classId, todayYmd]
          );
          if (clockRows.length > 0 && clockRows[0].MeetingUrl) {
            meetingUrl = clockRows[0].MeetingUrl;
          } else {
            const [dispatchRows]: any[] = await pool.query(
              `SELECT MeetingUrl FROM class_online_dispatch_log
               WHERE ClassId = ? AND SessionDate = ? AND MeetingUrl IS NOT NULL
               ORDER BY DispatchId DESC LIMIT 1`,
              [input.classId, todayYmd]
            );
            if (dispatchRows.length > 0 && dispatchRows[0].MeetingUrl) {
              meetingUrl = dispatchRows[0].MeetingUrl;
            } else {
              const room = await createOnlineMeetingRoom({
                hubId,
                classId: input.classId,
                sessionDate: todayYmd,
                provider: "jitsi",
              });
              meetingUrl = room.meetingUrl;
            }
          }
          sections.push(
            `🎥 <b>Online Class Room:</b>\n<a href="${escapeTelegramHtml(meetingUrl!)}">Join Online Class Now</a>\n${escapeTelegramHtml(meetingUrl!)}`
          );
        }

        if (sections.length === 1) {
          sections.push(
            `Reminder from ${escapeTelegramHtml(ctx.userName)} via ClassHub Copilot.`
          );
        }

        const text = sections.join("\n\n");
        const tgRes = await sendTelegramMessage({
          chatId: cls.TelegramChatId,
          text,
          parseMode: "HTML",
          disableWebPagePreview: false,
        });

        await logAgentActivity({
          hubId,
          userId,
          eventType: "telegram_reminder",
          summary: tgRes.ok
            ? `Sent ${input.messageType} message to Telegram group for ${cls.Name}.`
            : `Telegram reminder for ${cls.Name}: ${tgRes.error || "failed"}.`,
          details: {
            classId: input.classId,
            messageType: input.messageType,
            unsubmittedCount,
            homeworkTitle,
            meetingUrl,
            skipped: tgRes.skipped || false,
          },
          status: tgRes.ok ? "Success" : tgRes.skipped ? "Skipped" : "Failed",
        });

        return {
          ok: tgRes.ok,
          skipped: Boolean(tgRes.skipped),
          classId: input.classId,
          className: cls.Name,
          telegramChatId: cls.TelegramChatId,
          homeworkTitle,
          unsubmittedCount,
          meetingUrl,
          messageId: tgRes.messageId || null,
          error: tgRes.error || null,
        };
      },
    });
  }

  if (config.canReadHomework || canAssignHomework) {
    tools.listHubHomeworkLibrary = tool({
      description:
        "List homework items in this hub's Homework Library (including unassigned homework) so the teacher can inspect or assign an existing homework to a class.",
      inputSchema: z.object({
        search: z.string().optional().describe("Optional title keyword filter"),
      }),
      execute: async ({ search }) => {
        let sql = `SELECT HomeworkId AS homeworkId, Title AS title,
                          IF(AnswerKey IS NOT NULL AND TRIM(AnswerKey) <> '', 1, 0) AS hasAnswerKey,
                          DATE_FORMAT(CreatedDate, '%Y-%m-%d') AS createdDate
                   FROM homework
                   WHERE HubId = ?`;
        const params: any[] = [hubId];
        if (search && search.trim()) {
          sql += ` AND Title LIKE ?`;
          params.push(`%${search.trim()}%`);
        }
        sql += ` ORDER BY HomeworkId DESC LIMIT 20`;
        const [rows]: any[] = await pool.query(sql, params);
        return {
          homeworks: rows.map((r: any) => ({
            homeworkId: Number(r.homeworkId),
            title: r.title,
            hasAnswerKey: Boolean(r.hasAnswerKey),
            createdDate: r.createdDate,
          })),
        };
      },
    });
  }

  if (canCreateHomework) {
    tools.generateHomeworkAnswerKey = tool({
      description:
        "Use AI to generate a structured HTML answer key from the homework title and assignment content.",
      inputSchema: z.object({
        title: z.string().describe("Homework title"),
        contentHtml: z.string().describe("Homework assignment content or HTML"),
      }),
      execute: async ({ title, contentHtml }) => {
        const apiKey =
          process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
        if (!apiKey || !apiKey.trim()) {
          return { ok: false, error: "GEMINI_API_KEY is not configured." };
        }
        const prompt = `You are an expert educator. Given the homework title and assignment content below, generate a clear, comprehensive draft answer key in clean HTML suitable for a rich text editor (<p>, <h3>, <ol>, <ul>, <li>, <strong>). Organize by question number and show concise step-by-step solutions where helpful. Return ONLY the HTML without markdown code fences.

Title: ${title}
Assignment Content:
${contentHtml}`;
        const { result, modelUsed } = await generateContentWithFallback({
          apiKey: apiKey.trim(),
          parts: [{ text: prompt }],
          timeoutMs: 25000,
        });
        const answerKeyHtml = result.response
          .text()
          .replace(/^```html\n?/i, "")
          .replace(/\n?```$/, "")
          .trim();

        await logAgentActivity({
          hubId,
          userId,
          eventType: "tool_call",
          summary: `Agent generated draft AI answer key for "${title}" (${modelUsed}).`,
        });

        return { ok: true, answerKeyHtml, modelUsed };
      },
    });

    tools.draftCreateHomework = tool({
      description:
        "Prepare a confirmation card to create a new homework in the Hub Library and optionally assign it to a class. Never writes to the database until the teacher clicks Confirm.",
      inputSchema: z.object({
        title: z.string().describe("Name/title of the homework"),
        contentHtml: z.string().describe("Assignment questions/content (HTML or plain text)"),
        answerKeyHtml: z.string().optional().describe("Optional Answer Key (HTML or plain text)"),
        assignToClassName: z
          .string()
          .optional()
          .describe("Optional class name to assign this homework to immediately"),
        dueDate: z
          .string()
          .optional()
          .describe("Optional YYYY-MM-DD due date when assigning to a class (defaults to 7 days from today)"),
      }),
      execute: async (input) => {
        const defaultDue = formatLocalYMD(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
        const normalizedContent = input.contentHtml.includes("<")
          ? input.contentHtml
          : `<p>${input.contentHtml.replace(/\n/g, "<br/>")}</p>`;
        const normalizedAnswerKey = input.answerKeyHtml?.trim()
          ? input.answerKeyHtml.includes("<")
            ? input.answerKeyHtml
            : `<p>${input.answerKeyHtml.replace(/\n/g, "<br/>")}</p>`
          : "";

        let matchedClass: { classId: number; name: string; subject: string } | null = null;
        if (input.assignToClassName && input.assignToClassName.trim()) {
          if (!canAssignHomework) {
            return {
              requiresConfirmation: false,
              error: "You have CREATE_HOMEWORK permission, but not ASSIGN_HOMEWORK permission to assign it to a class.",
            };
          }
          const q = input.assignToClassName.trim().toLowerCase();
          const exact = scoped.classes.find((c) => c.name.toLowerCase() === q);
          const partial = scoped.classes.filter((c) => c.name.toLowerCase().includes(q));
          const hit = exact || (partial.length === 1 ? partial[0] : null);
          if (!hit) {
            return {
              requiresConfirmation: false,
              error:
                partial.length > 1
                  ? `Multiple classes match "${input.assignToClassName}": ${partial.map((c) => c.name).join(", ")}. Please specify the exact class name.`
                  : `No accessible class matched "${input.assignToClassName}". Available classes: ${scoped.classes.map((c) => c.name).join(", ") || "None"}.`,
            };
          }
          matchedClass = { classId: Number(hit.classId), name: hit.name, subject: hit.subject };
        }

        await logAgentActivity({
          hubId,
          userId,
          eventType: "chat_action",
          summary: `Agent drafted new homework "${input.title}"${matchedClass ? ` for class ${matchedClass.name}` : ""} (awaiting confirmation).`,
        });

        return {
          requiresConfirmation: true,
          draft: {
            hubId,
            title: input.title.trim(),
            contentHtml: normalizedContent,
            answerKeyHtml: normalizedAnswerKey,
            targetClass: matchedClass,
            assignedDate: formatLocalYMD(new Date()),
            dueDate: input.dueDate?.trim() || defaultDue,
          },
        };
      },
    });
  }

  if (canAssignHomework) {
    tools.draftAssignHomework = tool({
      description:
        "Prepare a confirmation card to assign an existing homework from the Hub Library to an accessible class with a due date. Never writes to the database until the teacher clicks Confirm.",
      inputSchema: z.object({
        homeworkId: z.number().int().describe("HomeworkId from listHubHomeworkLibrary"),
        className: z.string().describe("Target class name"),
        dueDate: z
          .string()
          .optional()
          .describe("YYYY-MM-DD due date (defaults to 7 days from today)"),
      }),
      execute: async (input) => {
        const [hwRows]: any[] = await pool.query(
          "SELECT HomeworkId, Title FROM homework WHERE HomeworkId = ? AND HubId = ? LIMIT 1",
          [input.homeworkId, hubId]
        );
        if (hwRows.length === 0) {
          return {
            requiresConfirmation: false,
            error: `Homework #${input.homeworkId} was not found in this hub.`,
          };
        }

        const q = input.className.trim().toLowerCase();
        const exact = scoped.classes.find((c) => c.name.toLowerCase() === q);
        const partial = scoped.classes.filter((c) => c.name.toLowerCase().includes(q));
        const hit = exact || (partial.length === 1 ? partial[0] : null);
        if (!hit) {
          return {
            requiresConfirmation: false,
            error:
              partial.length > 1
                ? `Multiple classes match "${input.className}": ${partial.map((c) => c.name).join(", ")}. Please specify the exact class name.`
                : `No accessible class matched "${input.className}". Available classes: ${scoped.classes.map((c) => c.name).join(", ") || "None"}.`,
          };
        }

        const defaultDue = formatLocalYMD(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
        await logAgentActivity({
          hubId,
          userId,
          eventType: "chat_action",
          summary: `Agent drafted assignment of "${hwRows[0].Title}" to ${hit.name} (awaiting confirmation).`,
        });

        return {
          requiresConfirmation: true,
          draft: {
            hubId,
            homeworkId: Number(hwRows[0].HomeworkId),
            homeworkTitle: hwRows[0].Title,
            classId: Number(hit.classId),
            className: hit.name,
            assignedDate: formatLocalYMD(new Date()),
            dueDate: input.dueDate?.trim() || defaultDue,
          },
        };
      },
    });
  }

  return tools;
}
