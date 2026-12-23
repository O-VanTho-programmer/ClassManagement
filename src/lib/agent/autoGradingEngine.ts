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
  modelUsed?: string;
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

    const fetchAttachmentPart = async (url: string): Promise<any | null> => {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) return null;
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const urlLower = url.toLowerCase();

        if (urlLower.includes(".pdf") || urlLower.includes("/pdf")) {
          return { inlineData: { data: buffer.toString("base64"), mimeType: "application/pdf" } };
        }
        if (urlLower.includes(".docx") || urlLower.includes("/raw")) {
          const mammothResult = await mammoth.extractRawText({ buffer });
          return { text: `\n[Content of Student Document]:\n${mammothResult.value}\n` };
        }
        return { inlineData: { data: buffer.toString("base64"), mimeType: "image/jpeg" } };
      } catch (err) {
        console.error(`[AutoGradingEngine] Error fetching attachment ${url}:`, err);
        return null;
      }
    };

    const CHUNK_SIZE = 5;
    let totalAttachedCount = 0;
    let gradedCount = 0;
    let needsReviewCount = 0;
    let lastModelUsed: string | undefined;

    for (let i = 0; i < ungradedRows.length; i += CHUNK_SIZE) {
      const chunk = ungradedRows.slice(i, i + CHUNK_SIZE);
      const fetchedSubs = await Promise.all(
        chunk.map(async (sub: any) => {
          let urls: Array<{ url: string }> = [];
          try {
            const parsed =
              typeof sub.UploadSubmission === "string"
                ? JSON.parse(sub.UploadSubmission)
                : sub.UploadSubmission;
            if (Array.isArray(parsed)) urls = parsed;
          } catch {
            urls = [];
          }
          const validUrls = urls.map((u) => u?.url).filter((u): u is string => Boolean(u));
          if (validUrls.length === 0) return { sub, attachmentParts: [] as any[] };
          const loaded = await Promise.all(validUrls.map(fetchAttachmentPart));
          return {
            sub,
            attachmentParts: loaded.filter((p) => p !== null),
          };
        })
      );

      const parts: any[] = [{ text: systemInstructions }];
      let chunkAttached = 0;

      for (const { sub, attachmentParts } of fetchedSubs) {
        if (attachmentParts.length === 0) continue;
        chunkAttached++;
        totalAttachedCount++;
        parts.push({
          text: `\n\n=== BEGIN SUBMISSION FOR STUDENT HOMEWORK ID: ${sub.StudentHomeworkId} (${sub.StudentName}) ===`,
        });
        parts.push(...attachmentParts);
      }

      if (chunkAttached === 0) continue;

      const { result: aiResult, modelUsed } = await generateContentWithFallback({
        apiKey,
        parts,
        timeoutMs: 30000,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: batchGradingSchema,
          temperature: 0,
        },
      });
      lastModelUsed = modelUsed;
      const results: any[] = JSON.parse(aiResult.response.text());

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
    }

    if (totalAttachedCount === 0) {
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

    const modelUsed = lastModelUsed;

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
      modelUsed,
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

export const GRADING_BATCH_SIZE = 5;

export interface GradingBatchMessage {
  jobId: number;
  hubId: number;
  classId: number;
  classHomeworkId: number;
  triggeredByUserId: number;
  triggerSource: "threshold_rule" | "agent_chat" | "manual_batch" | "manual_retry";
  batchIndex: number;
  totalBatches: number;
  studentHomeworkIds: number[];
}

export interface EnqueueAutoGradingResult {
  triggered: boolean;
  queued: boolean;
  alreadyRunning?: boolean;
  jobId?: number;
  hubId?: number;
  classId?: number;
  triggeredByUserId?: number;
  pendingCount?: number;
  threshold?: number;
  totalBatches?: number;
  studentHomeworkIds?: number[];
  queueProvider?: string;
  reason: string;
}

async function fetchAttachmentPartForGrading(url: string): Promise<any | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const urlLower = url.toLowerCase();

    if (urlLower.includes(".pdf") || urlLower.includes("/pdf")) {
      return { inlineData: { data: buffer.toString("base64"), mimeType: "application/pdf" } };
    }
    if (urlLower.includes(".docx") || urlLower.includes("/raw")) {
      const mammothResult = await mammoth.extractRawText({ buffer });
      return { text: `\n[Content of Student Document]:\n${mammothResult.value}\n` };
    }
    return { inlineData: { data: buffer.toString("base64"), mimeType: "image/jpeg" } };
  } catch (err) {
    console.error(`[AutoGradingEngine] Error fetching attachment ${url}:`, err);
    return null;
  }
}

async function enqueueGradingJobLocked(params: {
  hubId: number;
  classId: number;
  classHomeworkId: number;
  triggeredByUserId: number;
  triggerSource: "threshold_rule" | "agent_chat" | "manual_batch" | "manual_retry";
  threshold: number | null;
}): Promise<EnqueueAutoGradingResult> {
  const { hubId, classId, classHomeworkId, triggeredByUserId, triggerSource, threshold } = params;
  let lockConn: PoolConnection | undefined;
  try {
    lockConn = await pool.getConnection();
    await lockConn.beginTransaction();

    // Serialize concurrent enqueue attempts for the same assignment
    await lockConn.query(
      `SELECT ClassHomeworkId FROM class_homework WHERE ClassHomeworkId = ? FOR UPDATE`,
      [classHomeworkId]
    );

    const [activeJobs]: any[] = await lockConn.query(
      `SELECT JobId, Status
       FROM ai_grading_job
       WHERE ClassHomeworkId = ?
         AND Status IN ('Queued', 'Running')
         AND CreatedAt >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)
       ORDER BY JobId DESC
       LIMIT 1`,
      [classHomeworkId]
    );

    if (activeJobs.length > 0) {
      const activeJob = activeJobs[0];
      await lockConn.commit();
      return {
        triggered: true,
        queued: false,
        alreadyRunning: true,
        jobId: Number(activeJob.JobId),
        hubId,
        classId,
        triggeredByUserId,
        threshold: threshold ?? undefined,
        reason: `An AI auto-grading job (#${activeJob.JobId}) is already ${String(activeJob.Status).toLowerCase()} for this assignment.`,
      };
    }

    const [pendingRows]: any[] = await lockConn.query(
      `SELECT StudentHomeworkId
       FROM student_homework
       WHERE ClassHomeworkId = ?
         AND Status = 'Submitted'
         AND (IsGraded = 0 OR IsGraded IS NULL)
         AND (NeedsReview = 0 OR NeedsReview IS NULL)
       ORDER BY StudentHomeworkId ASC`,
      [classHomeworkId]
    );

    const studentHomeworkIds: number[] = pendingRows.map((r: any) => Number(r.StudentHomeworkId));
    if (studentHomeworkIds.length === 0) {
      await lockConn.commit();
      return {
        triggered: false,
        queued: false,
        hubId,
        classId,
        triggeredByUserId,
        pendingCount: 0,
        threshold: threshold ?? undefined,
        reason: "No ungraded submitted submissions found.",
      };
    }

    const totalBatches = Math.ceil(studentHomeworkIds.length / GRADING_BATCH_SIZE);
    const [insertRes]: any = await lockConn.query(
      `INSERT INTO ai_grading_job (
          HubId, ClassId, ClassHomeworkId, TriggeredByUserId,
          TriggerSource, Status, PendingCount, Threshold,
          TotalBatches, CompletedBatches, FailedBatches, QueueProvider
       ) VALUES (?, ?, ?, ?, ?, 'Queued', ?, ?, ?, 0, 0, 'vercel_queue')`,
      [
        hubId,
        classId,
        classHomeworkId,
        triggeredByUserId,
        triggerSource,
        studentHomeworkIds.length,
        threshold,
        totalBatches,
      ]
    );
    const jobId = Number(insertRes.insertId);
    await lockConn.commit();

    return {
      triggered: true,
      queued: true,
      jobId,
      hubId,
      classId,
      triggeredByUserId,
      pendingCount: studentHomeworkIds.length,
      threshold: threshold ?? undefined,
      totalBatches,
      studentHomeworkIds,
      queueProvider: "vercel_queue",
      reason:
        triggerSource === "threshold_rule"
          ? `Threshold reached (${studentHomeworkIds.length}/${threshold}). AI auto-grading queued (${totalBatches} batch(es), Job #${jobId}).`
          : `Queued ${studentHomeworkIds.length} ungraded submission(s) across ${totalBatches} batch(es) (Job #${jobId}).`,
    };
  } catch (err) {
    if (lockConn) {
      await lockConn.rollback().catch(() => {});
    }
    throw err;
  } finally {
    if (lockConn) lockConn.release();
  }
}

/**
 * Fast DB-only threshold check + concurrency-safe job enqueue.
 */
export async function enqueueAgentAutoGradingIfEligible(
  classHomeworkId: number,
  extraCandidateUserIds: number[] = []
): Promise<EnqueueAutoGradingResult> {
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
      return { triggered: false, queued: false, reason: "Class homework assignment not found." };
    }
    const row = rows[0];
    if (!row.AnswerKey || !String(row.AnswerKey).trim()) {
      return { triggered: false, queued: false, reason: "Homework has no Answer Key configured." };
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
      return { triggered: false, queued: false, reason: "No candidate teacher or admin user found for this class." };
    }

    const hubId = Number(row.HubId);
    const classId = Number(row.ClassId);
    let belowThresholdResult: EnqueueAutoGradingResult | null = null;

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
        return enqueueGradingJobLocked({
          hubId,
          classId,
          classHomeworkId,
          triggeredByUserId: userId,
          triggerSource: "threshold_rule",
          threshold: config.autoGradeThreshold,
        });
      }

      belowThresholdResult = {
        triggered: false,
        queued: false,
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
      queued: false,
      reason: "Auto-grading on threshold N is disabled in AI Agent Settings for this class.",
    };
  } catch (err: any) {
    console.error("[AutoGradingHook] Error enqueuing auto-grading job:", err);
    return {
      triggered: false,
      queued: false,
      reason: err?.message || "Unexpected error enqueuing auto-grading job.",
    };
  }
}

/**
 * Enqueues a manual "Grade All" (ungraded submissions only) job for an assignment.
 */
export async function enqueueManualBatchGrading(params: {
  hubId: number;
  classHomeworkId: number;
  triggeredByUserId: number;
  triggerSource?: "manual_batch" | "manual_retry";
}): Promise<EnqueueAutoGradingResult> {
  const { hubId, classHomeworkId, triggeredByUserId, triggerSource = "manual_batch" } = params;
  try {
    const [rows]: any[] = await pool.query(
      `SELECT ch.ClassHomeworkId, ch.ClassId, c.HubId, h.AnswerKey
       FROM class_homework ch
       INNER JOIN class c ON ch.ClassId = c.ClassId
       INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
       WHERE ch.ClassHomeworkId = ? AND c.HubId = ?`,
      [classHomeworkId, hubId]
    );
    if (rows.length === 0) {
      return {
        triggered: false,
        queued: false,
        reason: "Class homework assignment not found in this hub.",
      };
    }
    const row = rows[0];
    if (!row.AnswerKey || !String(row.AnswerKey).trim()) {
      return {
        triggered: false,
        queued: false,
        reason: "Please set an Answer Key before running AI Grade.",
      };
    }

    return enqueueGradingJobLocked({
      hubId,
      classId: Number(row.ClassId),
      classHomeworkId,
      triggeredByUserId,
      triggerSource,
      threshold: null,
    });
  } catch (err: any) {
    console.error("[ManualBatchGrading] Error enqueuing manual job:", err);
    return {
      triggered: false,
      queued: false,
      reason: err?.message || "Failed to queue manual AI grading job.",
    };
  }
}

/**
 * Atomically finalizes an `ai_grading_job` once all batches have completed or failed,
 * writing the activity log and dispatching the teacher notification exactly once.
 */
export async function finalizeGradingJobIfComplete(jobId: number): Promise<void> {
  const [jobRows]: any[] = await pool.query(
    `SELECT
        j.JobId, j.HubId, j.ClassId, j.ClassHomeworkId, j.TriggeredByUserId,
        j.TriggerSource, j.Status, j.TotalBatches, j.CompletedBatches,
        j.FailedBatches, j.GradedCount, j.NeedsReviewCount, j.ModelUsed, j.ErrorMessage,
        c.Name AS ClassName, h.HomeworkId, h.Title AS HomeworkTitle
     FROM ai_grading_job j
     LEFT JOIN class c ON j.ClassId = c.ClassId
     LEFT JOIN class_homework ch ON j.ClassHomeworkId = ch.ClassHomeworkId
     LEFT JOIN homework h ON ch.HomeworkId = h.HomeworkId
     WHERE j.JobId = ?
     LIMIT 1`,
    [jobId]
  );

  if (jobRows.length === 0) return;
  const job = jobRows[0];
  if (job.Status !== "Queued" && job.Status !== "Running") return;

  const totalBatches = Math.max(1, Number(job.TotalBatches || 1));
  const doneBatches = Number(job.CompletedBatches || 0) + Number(job.FailedBatches || 0);
  if (doneBatches < totalBatches) return;

  const gradedCount = Number(job.GradedCount || 0);
  const needsReviewCount = Number(job.NeedsReviewCount || 0);
  const failedBatches = Number(job.FailedBatches || 0);
  const completedBatches = Number(job.CompletedBatches || 0);

  const finalStatus: "Completed" | "Skipped" | "Failed" =
    failedBatches > 0 && completedBatches === 0
      ? "Failed"
      : gradedCount === 0 && needsReviewCount === 0 && failedBatches === 0
      ? "Skipped"
      : "Completed";

  const [updRes]: any = await pool.query(
    `UPDATE ai_grading_job
     SET Status = ?, CompletedAt = NOW()
     WHERE JobId = ? AND Status IN ('Queued', 'Running')`,
    [finalStatus, jobId]
  );
  if (!updRes || updRes.affectedRows === 0) return;

  const hwTitle = job.HomeworkTitle || `Assignment #${job.ClassHomeworkId}`;
  const clsName = job.ClassName || `Class #${job.ClassId}`;
  const hubId = Number(job.HubId);
  const triggeredByUserId = Number(job.TriggeredByUserId);

  if (finalStatus === "Completed") {
    await logAgentActivity({
      hubId,
      userId: triggeredByUserId,
      eventType: "auto_grading_triggered",
      summary: `Background queue graded ${gradedCount} submission(s) for "${hwTitle}" (${clsName})${needsReviewCount > 0 ? `, ${needsReviewCount} flagged for manual review` : ""}${failedBatches > 0 ? `, ${failedBatches} batch(es) failed` : ""}.`,
      details: {
        jobId,
        classHomeworkId: Number(job.ClassHomeworkId),
        triggerSource: job.TriggerSource,
        gradedCount,
        needsReviewCount,
        failedBatches,
        modelUsed: job.ModelUsed,
      },
      status: "Success",
    });

    try {
      await dispatchNotification({
        hubId,
        classId: Number(job.ClassId),
        recipientUserIds: [triggeredByUserId],
        includeHubOwners: false,
        title: `AI Grading Complete: ${hwTitle}`,
        snippet: `Graded ${gradedCount} submission(s) in ${clsName}${needsReviewCount > 0 ? ` (${needsReviewCount} need review)` : ""}.`,
        content: `<p>Your background AI grading job (<b>Job #${jobId}</b>) finished for <b>${hwTitle}</b> (${clsName}).</p>
                  <ul class="list-disc pl-5 text-xs text-gray-700 mt-2">
                    <li><b>Graded Automatically:</b> ${gradedCount} submission(s)</li>
                    <li><b>Flagged for Manual Review:</b> ${needsReviewCount} submission(s)</li>
                    ${failedBatches > 0 ? `<li><b>Failed Batches:</b> ${failedBatches} (you can retry remaining ungraded submissions)</li>` : ""}
                  </ul>`,
        category: "homework",
        type: "ai_auto_graded",
        deepLink: `/dashboard/hub/${hubId}/classes/${job.ClassId}/homework/${job.HomeworkId}/${job.ClassHomeworkId}/submission`,
      });
    } catch (notifErr) {
      console.error("[AutoGradingEngine] Notification error:", notifErr);
    }
  } else if (finalStatus === "Failed") {
    await logAgentActivity({
      hubId,
      userId: triggeredByUserId,
      eventType: "auto_grading_triggered",
      summary: `Background AI grading Job #${jobId} failed for "${hwTitle}": ${job.ErrorMessage || "Transient AI error"}`,
      details: { jobId, classHomeworkId: Number(job.ClassHomeworkId), failedBatches },
      status: "Failed",
    });
  }
}

/**
 * Processes a single 5-submission batch message from the queue worker.
 * Strictly idempotent: only grades rows in `msg.studentHomeworkIds` that are still ungraded.
 * Throws on transient Gemini/network errors so Vercel Queues retries this batch automatically.
 */
export async function processSingleGradingBatch(msg: GradingBatchMessage): Promise<{
  gradedCount: number;
  needsReviewCount: number;
  modelUsed?: string;
}> {
  await pool.query(
    `UPDATE ai_grading_job
     SET Status = 'Running', StartedAt = COALESCE(StartedAt, NOW())
     WHERE JobId = ? AND Status = 'Queued'`,
    [msg.jobId]
  );

  if (!Array.isArray(msg.studentHomeworkIds) || msg.studentHomeworkIds.length === 0) {
    await pool.query(
      `UPDATE ai_grading_job SET CompletedBatches = CompletedBatches + 1 WHERE JobId = ?`,
      [msg.jobId]
    );
    await finalizeGradingJobIfComplete(msg.jobId);
    return { gradedCount: 0, needsReviewCount: 0 };
  }

  const [hwRows]: any[] = await pool.query(
    `SELECT ch.ClassHomeworkId, c.Name AS ClassName, h.Title AS HomeworkTitle, h.AnswerKey
     FROM class_homework ch
     INNER JOIN class c ON ch.ClassId = c.ClassId
     INNER JOIN homework h ON ch.HomeworkId = h.HomeworkId
     WHERE ch.ClassHomeworkId = ? AND c.HubId = ?`,
    [msg.classHomeworkId, msg.hubId]
  );

  if (hwRows.length === 0 || !hwRows[0].AnswerKey?.trim()) {
    await pool.query(
      `UPDATE ai_grading_job
       SET CompletedBatches = CompletedBatches + 1,
           ErrorMessage = COALESCE(ErrorMessage, ?)
       WHERE JobId = ?`,
      ["Homework or Answer Key not found.", msg.jobId]
    );
    await finalizeGradingJobIfComplete(msg.jobId);
    return { gradedCount: 0, needsReviewCount: 0 };
  }

  const hw = hwRows[0];

  const [ungradedRows]: any[] = await pool.query(
    `SELECT sh.StudentHomeworkId, sh.StudentId, sh.UploadSubmission, s.Name AS StudentName
     FROM student_homework sh
     INNER JOIN student s ON sh.StudentId = s.StudentId
     WHERE sh.ClassHomeworkId = ?
       AND sh.StudentHomeworkId IN (?)
       AND sh.Status = 'Submitted'
       AND (sh.IsGraded = 0 OR sh.IsGraded IS NULL)
       AND (sh.NeedsReview = 0 OR sh.NeedsReview IS NULL)
     ORDER BY sh.StudentHomeworkId ASC`,
    [msg.classHomeworkId, msg.studentHomeworkIds]
  );

  if (ungradedRows.length === 0) {
    await pool.query(
      `UPDATE ai_grading_job SET CompletedBatches = CompletedBatches + 1 WHERE JobId = ?`,
      [msg.jobId]
    );
    await finalizeGradingJobIfComplete(msg.jobId);
    return { gradedCount: 0, needsReviewCount: 0 };
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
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

  const fetchedSubs = await Promise.all(
    ungradedRows.map(async (sub: any) => {
      let urls: Array<{ url: string }> = [];
      try {
        const parsed =
          typeof sub.UploadSubmission === "string"
            ? JSON.parse(sub.UploadSubmission)
            : sub.UploadSubmission;
        if (Array.isArray(parsed)) urls = parsed;
      } catch {
        urls = [];
      }
      const validUrls = urls.map((u) => u?.url).filter((u): u is string => Boolean(u));
      if (validUrls.length === 0) return { sub, attachmentParts: [] as any[] };
      const loaded = await Promise.all(validUrls.map(fetchAttachmentPartForGrading));
      return { sub, attachmentParts: loaded.filter((p) => p !== null) };
    })
  );

  const parts: any[] = [{ text: systemInstructions }];
  let attachedCount = 0;
  for (const { sub, attachmentParts } of fetchedSubs) {
    if (attachmentParts.length === 0) continue;
    attachedCount++;
    parts.push({
      text: `\n\n=== BEGIN SUBMISSION FOR STUDENT HOMEWORK ID: ${sub.StudentHomeworkId} (${sub.StudentName}) ===`,
    });
    parts.push(...attachmentParts);
  }

  if (attachedCount === 0) {
    await pool.query(
      `UPDATE ai_grading_job
       SET CompletedBatches = CompletedBatches + 1,
           ErrorMessage = COALESCE(ErrorMessage, ?)
       WHERE JobId = ?`,
      ["No attachment URLs found on ungraded submissions.", msg.jobId]
    );
    await finalizeGradingJobIfComplete(msg.jobId);
    return { gradedCount: 0, needsReviewCount: 0 };
  }

  const { result: aiResult, modelUsed } = await generateContentWithFallback({
    apiKey: apiKey.trim(),
    parts,
    timeoutMs: 30000,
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
        console.error(`[AutoGradingBatch] Failed to save grade for ${shId}:`, txErr);
      }
    }
  } finally {
    if (conn) conn.release();
  }

  await pool.query(
    `UPDATE ai_grading_job
     SET CompletedBatches = CompletedBatches + 1,
         GradedCount = GradedCount + ?,
         NeedsReviewCount = NeedsReviewCount + ?,
         ModelUsed = ?
     WHERE JobId = ?`,
    [gradedCount, needsReviewCount, modelUsed || null, msg.jobId]
  );

  await finalizeGradingJobIfComplete(msg.jobId);
  return { gradedCount, needsReviewCount, modelUsed };
}

/**
 * Records a permanently failed batch after all queue retries are exhausted.
 */
export async function recordFailedGradingBatch(
  msg: GradingBatchMessage,
  errorMessage: string
): Promise<void> {
  try {
    await pool.query(
      `UPDATE ai_grading_job
       SET FailedBatches = FailedBatches + 1,
           ErrorMessage = ?
       WHERE JobId = ?`,
      [String(errorMessage || "Batch grading failed after retries").slice(0, 1000), msg.jobId]
    );
    await finalizeGradingJobIfComplete(msg.jobId);
  } catch (err) {
    console.error(`[AutoGradingBatch] Failed to record batch failure for Job #${msg.jobId}:`, err);
  }
}

/**
 * Executes a queued `ai_grading_job` asynchronously inside Next.js `after()`.
 * Acquires its own pool queries and safely updates job status on completion/failure.
 */
export async function executeAiGradingJob(jobId: number): Promise<AutoGradingRunResult | null> {
  try {
    const [claimRes]: any = await pool.query(
      `UPDATE ai_grading_job
       SET Status = 'Running', StartedAt = NOW()
       WHERE JobId = ? AND Status = 'Queued'`,
      [jobId]
    );
    if (!claimRes || claimRes.affectedRows === 0) {
      return null;
    }

    const [jobRows]: any[] = await pool.query(
      `SELECT JobId, HubId, ClassHomeworkId, TriggeredByUserId, TriggerSource
       FROM ai_grading_job
       WHERE JobId = ?
       LIMIT 1`,
      [jobId]
    );
    if (jobRows.length === 0) {
      return null;
    }

    const job = jobRows[0];
    const runResult = await runBatchAutoGradingForAssignment({
      classHomeworkId: Number(job.ClassHomeworkId),
      hubId: Number(job.HubId),
      triggeredByUserId: Number(job.TriggeredByUserId),
      triggerSource: job.TriggerSource === "agent_chat" ? "agent_chat" : "threshold_rule",
    });

    const finalStatus =
      runResult.status === "success"
        ? "Completed"
        : runResult.status === "skipped"
        ? "Skipped"
        : "Failed";

    await pool.query(
      `UPDATE ai_grading_job
       SET Status = ?,
           GradedCount = ?,
           NeedsReviewCount = ?,
           ModelUsed = ?,
           ErrorMessage = ?,
           CompletedAt = NOW()
       WHERE JobId = ?`,
      [
        finalStatus,
        runResult.gradedCount || 0,
        runResult.needsReviewCount || 0,
        runResult.modelUsed || null,
        runResult.status !== "success" ? (runResult.reason || null) : null,
        jobId,
      ]
    );

    return runResult;
  } catch (err: any) {
    console.error(`[AutoGradingJob #${jobId}] Background execution failed:`, err);
    try {
      await pool.query(
        `UPDATE ai_grading_job
         SET Status = 'Failed',
             ErrorMessage = ?,
             CompletedAt = NOW()
         WHERE JobId = ?`,
        [String(err?.message || "Unexpected background error").slice(0, 1000), jobId]
      );
    } catch (updateErr) {
      console.error(`[AutoGradingJob #${jobId}] Failed to record error status:`, updateErr);
    }
    return null;
  }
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
