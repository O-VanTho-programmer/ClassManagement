import pool from "@/lib/db";
import { SchemaType, type Schema } from "@google/generative-ai";
import { generateContentWithFallback } from "@/lib/ai/geminiFallback";
import mammoth from "mammoth";
import { dispatchNotification } from "@/lib/notifications";
import { getOrCreateAgentConfig, logAgentActivity } from "@/lib/agent/config";
import type { PoolConnection } from "mysql2/promise";

const studentResultSchema: Schema = {
  type: SchemaType.OBJECT,
  properties: {
    student_homework_id: {
      type: SchemaType.STRING,
      description: "The unique ID of the student homework submission provided in the prompt header",
    },
    is_readable: {
      type: SchemaType.BOOLEAN,
      description: "Whether the submission image(s) are clear enough to grade accurately.",
      nullable: false,
    },
    confidence_score: {
      type: SchemaType.NUMBER,
      description: "Confidence level (0-100).",
      nullable: false,
    },
    grade: {
      type: SchemaType.NUMBER,
      description: "Total score (0-100). Set to 0 if is_readable is false.",
    },
    feedback: {
      type: SchemaType.STRING,
      description: "Overall constructive feedback.",
    },
    questions: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          question_number: { type: SchemaType.NUMBER },
          grade: { type: SchemaType.NUMBER },
          max_grade: { type: SchemaType.NUMBER },
          comment: { type: SchemaType.STRING },
        },
        required: ["question_number", "grade", "max_grade"],
      },
    },
  },
  required: ["student_homework_id", "is_readable", "confidence_score", "grade", "feedback", "questions"],
};

const batchGradingSchema: Schema = {
  type: SchemaType.ARRAY,
  items: studentResultSchema,
};

export interface AutoGradingRunResult {
  status: "success" | "skipped" | "failed";
  reason?: string;
  gradedCount: number;
  needsReviewCount: number;
  totalProcessed: number;
  homeworkTitle?: string;
  className?: string;
}

/**
 * Runs Gemini batch auto-grading for all ungraded submitted entries of a class homework assignment.
 * Saves grades into `student_homework` + `student_homework_question`, logs to `teacher_agent_activity_log`,
 * and dispatches an in-app notification to the teacher.
 */
export async function runBatchAutoGradingForAssignment(params: {
  classHomeworkId: number;
  hubId: number;
  triggeredByUserId: number;
  triggerSource: "threshold_rule" | "agent_chat";
}): Promise<AutoGradingRunResult> {
  const { classHomeworkId, hubId, triggeredByUserId, triggerSource } = params;

  try {
    const [hwRows]: any[] = await pool.query(
      `SELECT 
          ch.ClassHomeworkId,
          ch.ClassId,
          ch.HomeworkId,
          c.Name AS ClassName,
          h.Title AS HomeworkTitle,
          h.AnswerKey
       FROM class_homework ch
       INNER JOIN class c ON ch.ClassId = c.ClassId
       INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
       WHERE ch.ClassHomeworkId = ? AND c.HubId = ?`,
      [classHomeworkId, hubId]
    );

    if (hwRows.length === 0) {
      return {
        status: "failed",
        reason: "Class homework assignment not found in this hub.",
        gradedCount: 0,
        needsReviewCount: 0,
        totalProcessed: 0,
      };
    }

    const hw = hwRows[0];
    if (!hw.AnswerKey || !String(hw.AnswerKey).trim()) {
      await logAgentActivity({
        hubId,
        userId: triggeredByUserId,
        eventType: "auto_grading_triggered",
        summary: `Skipped auto-grading for "${hw.HomeworkTitle}" (${hw.ClassName}): No Answer Key configured.`,
        details: { classHomeworkId, triggerSource },
        status: "Skipped",
      });
      return {
        status: "skipped",
        reason: "Homework does not have an Answer Key configured.",
        gradedCount: 0,
        needsReviewCount: 0,
        totalProcessed: 0,
        homeworkTitle: hw.HomeworkTitle,
        className: hw.ClassName,
      };
    }

    const [ungradedRows]: any[] = await pool.query(
      `SELECT sh.StudentHomeworkId, sh.StudentId, sh.UploadSubmission, s.Name AS StudentName
       FROM student_homework sh
       INNER JOIN student s ON sh.StudentId = s.StudentId
       WHERE sh.ClassHomeworkId = ?
         AND sh.Status = 'Submitted'
         AND (sh.IsGraded = 0 OR sh.IsGraded IS NULL)
         AND (sh.NeedsReview = 0 OR sh.NeedsReview IS NULL)
       ORDER BY sh.StudentHomeworkId ASC`,
      [classHomeworkId]
    );

    if (ungradedRows.length === 0) {
      return {
        status: "skipped",
        reason: "No ungraded submitted submissions found.",
        gradedCount: 0,
        needsReviewCount: 0,
        totalProcessed: 0,
        homeworkTitle: hw.HomeworkTitle,
        className: hw.ClassName,
      };
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      await logAgentActivity({
        hubId,
        userId: triggeredByUserId,
        eventType: "auto_grading_triggered",
        summary: `Auto-grading skipped for "${hw.HomeworkTitle}" (${ungradedRows.length} submissions ready): GEMINI_API_KEY is not configured.`,
        details: { classHomeworkId, pendingCount: ungradedRows.length, triggerSource },
        status: "Skipped",
      });
      return {
        status: "skipped",
        reason: "GEMINI_API_KEY is not configured in environment variables.",
        gradedCount: 0,
        needsReviewCount: 0,
        totalProcessed: 0,
        homeworkTitle: hw.HomeworkTitle,
        className: hw.ClassName,
      };
    }

    const systemInstructions = `
      You are a strict but fair teaching assistant grading multiple student submissions.
      CRITICAL RULE — IMAGE READABILITY:
      - If the image is blurry, too dark, or handwriting is impossible to read -> set is_readable: false, confidence_score below 40, grade: 0, questions: [], and explain in feedback.
      - Only grade (is_readable: true) when you can clearly read the submission.
      TASK:
      1. Compare each student's submission against the Answer Key.
      2. Calculate total grade out of 100 points.
      3. Return the exact "student_homework_id" provided in the header.
      --- ANSWER KEY START ---
      ${hw.AnswerKey}
      --- ANSWER KEY END ---
    `;

    const parts: any[] = [{ text: systemInstructions }];
    let attachedCount = 0;

    for (const sub of ungradedRows) {
      let urls: Array<{ url: string }> = [];
      try {
        const parsed = typeof sub.UploadSubmission === "string"
          ? JSON.parse(sub.UploadSubmission)
          : sub.UploadSubmission;
        if (Array.isArray(parsed)) urls = parsed;
      } catch {
        urls = [];
      }
      if (urls.length === 0) continue;

      attachedCount++;
      parts.push({
        text: `\n\n=== BEGIN SUBMISSION FOR STUDENT HOMEWORK ID: ${sub.StudentHomeworkId} (${sub.StudentName}) ===`,
      });

      for (const img of urls) {
        if (!img?.url) continue;
        try {
          const response = await fetch(img.url);
          if (!response.ok) continue;
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const urlLower = img.url.toLowerCase();

          if (urlLower.includes(".pdf") || urlLower.includes("/pdf")) {
            parts.push({ inlineData: { data: buffer.toString("base64"), mimeType: "application/pdf" } });
          } else if (urlLower.includes(".docx") || urlLower.includes("/raw")) {
            const mammothResult = await mammoth.extractRawText({ buffer });
            parts.push({ text: `\n[Content of Student Document]:\n${mammothResult.value}\n` });
          } else {
            parts.push({ inlineData: { data: buffer.toString("base64"), mimeType: "image/jpeg" } });
          }
        } catch (err) {
          console.error(`[AutoGradingEngine] Error fetching attachment ${img.url}:`, err);
        }
      }
    }

    if (attachedCount === 0) {
      await logAgentActivity({
        hubId,
        userId: triggeredByUserId,
        eventType: "auto_grading_triggered",
        summary: `Skipped auto-grading for "${hw.HomeworkTitle}": Submitted entries had no readable file attachments.`,
        details: { classHomeworkId, triggerSource },
        status: "Skipped",
      });
      return {
        status: "skipped",
        reason: "No attachment URLs found on ungraded submissions.",
        gradedCount: 0,
        needsReviewCount: 0,
        totalProcessed: 0,
        homeworkTitle: hw.HomeworkTitle,
        className: hw.ClassName,
      };
    }

    const { result: aiResult, modelUsed } = await generateContentWithFallback({
      apiKey,
      parts,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: batchGradingSchema,
        temperature: 0,
      },
    });
    const results: any[] = JSON.parse(aiResult.response.text());

    let gradedCount = 0;
    let needsReviewCount = 0;
    let conn: PoolConnection | undefined;

    try {
      conn = await pool.getConnection();
      for (const item of results) {
        const shId = Number(item.student_homework_id);
        if (!shId) continue;

        await conn.beginTransaction();
        try {
          if (item.is_readable === false) {
            await conn.query(
              `UPDATE student_homework SET NeedsReview = 1, IsGradedByAI = 1, IsGraded = 0 WHERE StudentHomeworkId = ?`,
              [shId]
            );
            needsReviewCount++;
          } else {
            await conn.query(
              `UPDATE student_homework SET Grade = ?, Feedback = ?, IsGraded = 1, IsGradedByAI = 1, NeedsReview = 0 WHERE StudentHomeworkId = ?`,
              [item.grade ?? 0, item.feedback || "", shId]
            );

            if (Array.isArray(item.questions) && item.questions.length > 0) {
              await conn.query(`DELETE FROM student_homework_question WHERE StudentHomeworkId = ?`, [shId]);
              const qValues = item.questions.map((q: any) => [
                shId,
                q.question_number,
                q.grade,
                q.max_grade,
                q.comment || "",
              ]);
              await conn.query(
                `INSERT INTO student_homework_question (StudentHomeworkId, QuestionNumber, Grade, MaxGrade, FeedBack) VALUES ?`,
                [qValues]
              );
            }
            gradedCount++;
          }
          await conn.commit();
        } catch (txErr) {
          await conn.rollback();
          console.error(`[AutoGradingEngine] Failed to save grade for ${shId}:`, txErr);
        }
      }
    } finally {
      if (conn) conn.release();
    }

    const totalProcessed = gradedCount + needsReviewCount;

    await logAgentActivity({
      hubId,
      userId: triggeredByUserId,
      eventType: "auto_grading_triggered",
      summary: `Agent auto-graded ${gradedCount} submission(s) for "${hw.HomeworkTitle}" (${hw.ClassName})${needsReviewCount > 0 ? `, ${needsReviewCount} flagged for manual review` : ""}.`,
      details: { classHomeworkId, triggerSource, gradedCount, needsReviewCount, modelUsed },
      status: "Success",
    });

    try {
      await dispatchNotification({
        hubId,
        classId: Number(hw.ClassId),
        recipientUserIds: [triggeredByUserId],
        includeHubOwners: false,
        title: `AI Agent Auto-Graded: ${hw.HomeworkTitle}`,
        snippet: `Your AI Agent automatically graded ${gradedCount} submission(s) in ${hw.ClassName}.`,
        content: `<p>Your personal <b>ClassHub Copilot</b> automatically ran batch AI grading for <b>${hw.HomeworkTitle}</b> (${hw.ClassName}).</p>
                  <ul class="list-disc pl-5 text-xs text-gray-700 mt-2">
                    <li><b>Graded Automatically:</b> ${gradedCount} submission(s)</li>
                    <li><b>Flagged for Manual Review:</b> ${needsReviewCount} submission(s)</li>
                    <li><b>Trigger:</b> ${triggerSource === "threshold_rule" ? "Reached N submissions threshold" : "Teacher Copilot Chat"}</li>
                  </ul>`,
        category: "homework",
        type: "ai_auto_graded",
        deepLink: `/dashboard/hub/${hubId}/classes/${hw.ClassId}/homework/${hw.HomeworkId}/${classHomeworkId}/submission`,
      });
    } catch (notifErr) {
      console.error("[AutoGradingEngine] Notification error:", notifErr);
    }

    return {
      status: "success",
      gradedCount,
      needsReviewCount,
      totalProcessed,
      homeworkTitle: hw.HomeworkTitle,
      className: hw.ClassName,
    };
  } catch (err: any) {
    console.error("[AutoGradingEngine] Unexpected error:", err);
    await logAgentActivity({
      hubId,
      userId: triggeredByUserId,
      eventType: "auto_grading_triggered",
      summary: `Auto-grading failed for assignment #${classHomeworkId}: ${err?.message || "Unknown error"}`,
      details: { classHomeworkId, triggerSource },
      status: "Failed",
    });
    return {
      status: "failed",
      reason: err?.message || "Auto-grading failed",
      gradedCount: 0,
      needsReviewCount: 0,
      totalProcessed: 0,
    };
  }
}

export interface ThresholdCheckResult {
  triggered: boolean;
  triggeredByUserId?: number;
  pendingCount?: number;
  threshold?: number;
  reason: string;
  runResult?: AutoGradingRunResult;
}

/**
 * Called right after a student submits homework.
 * Checks whether the class's teacher has enabled Agent Auto-Grading on threshold N,
 * and if ungraded submitted count >= N, automatically triggers batch AI grading.
 */
export async function checkAndTriggerAgentAutoGrading(
  classHomeworkId: number,
  extraCandidateUserIds: number[] = []
): Promise<ThresholdCheckResult> {
  try {
    const [rows]: any[] = await pool.query(
      `SELECT 
          ch.ClassHomeworkId,
          ch.ClassId,
          c.HubId,
          c.TeacherUserId,
          c.AssistantUserId,
          h.AnswerKey
       FROM class_homework ch
       INNER JOIN class c ON ch.ClassId = c.ClassId
       INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
       WHERE ch.ClassHomeworkId = ?`,
      [classHomeworkId]
    );

    if (rows.length === 0) {
      return { triggered: false, reason: "Class homework assignment not found." };
    }
    const row = rows[0];
    if (!row.AnswerKey || !String(row.AnswerKey).trim()) {
      return { triggered: false, reason: "Homework has no Answer Key configured." };
    }

    const candidateSet = new Set<number>();
    for (const rawId of [row.TeacherUserId, row.AssistantUserId, ...extraCandidateUserIds]) {
      const id = Number(rawId);
      if (Number.isFinite(id) && id > 0) {
        candidateSet.add(id);
      }
    }
    const candidateUserIds = Array.from(candidateSet);

    if (candidateUserIds.length === 0) {
      return { triggered: false, reason: "No candidate teacher or admin user found for this class." };
    }

    const hubId = Number(row.HubId);
    const classId = Number(row.ClassId);
    let belowThresholdResult: ThresholdCheckResult | null = null;

    for (const userId of candidateUserIds) {
      const config = await getOrCreateAgentConfig(hubId, userId);
      if (!config.isEnabled || !config.canTriggerAutoGrading || !config.autoGradeEnabled) {
        continue;
      }

      if (config.autoGradeClassIds !== null && !config.autoGradeClassIds.includes(classId)) {
        continue;
      }

      const [countRows]: any[] = await pool.query(
        `SELECT COUNT(*) AS pendingCount
         FROM student_homework
         WHERE ClassHomeworkId = ?
           AND Status = 'Submitted'
           AND (IsGraded = 0 OR IsGraded IS NULL)
           AND (NeedsReview = 0 OR NeedsReview IS NULL)`,
        [classHomeworkId]
      );

      const pendingCount = Number(countRows[0]?.pendingCount || 0);
      if (pendingCount >= config.autoGradeThreshold) {
        const runResult = await runBatchAutoGradingForAssignment({
          classHomeworkId,
          hubId,
          triggeredByUserId: userId,
          triggerSource: "threshold_rule",
        });
        return {
          triggered: true,
          triggeredByUserId: userId,
          pendingCount,
          threshold: config.autoGradeThreshold,
          reason: "Threshold reached and auto-grading executed.",
          runResult,
        };
      }

      belowThresholdResult = {
        triggered: false,
        triggeredByUserId: userId,
        pendingCount,
        threshold: config.autoGradeThreshold,
        reason: `Pending submissions (${pendingCount}) is below threshold (${config.autoGradeThreshold}).`,
      };
    }

    if (belowThresholdResult) {
      return belowThresholdResult;
    }

    return {
      triggered: false,
      reason: "Auto-grading on threshold N is disabled in AI Agent Settings for this class.",
    };
  } catch (err: any) {
    console.error("[AutoGradingHook] Error checking threshold:", err);
    return {
      triggered: false,
      reason: err?.message || "Unexpected error checking auto-grading threshold.",
    };
  }
}
