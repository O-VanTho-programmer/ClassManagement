import { send } from "@vercel/queue";
import { after } from "next/server";
import pool from "@/lib/db";
import {
  GRADING_BATCH_SIZE,
  processSingleGradingBatch,
  recordFailedGradingBatch,
  type GradingBatchMessage,
} from "@/lib/agent/autoGradingEngine";

export const AI_GRADING_TOPIC = "ai-grading-batches";

function isTransientError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("high demand") ||
    msg.includes("service unavailable") ||
    msg.includes("overloaded")
  );
}

async function runBatchesLocallyViaAfter(batches: GradingBatchMessage[]) {
  for (const batch of batches) {
    let succeeded = false;
    let lastErr: any = null;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await processSingleGradingBatch(batch);
        succeeded = true;
        break;
      } catch (err: any) {
        lastErr = err;
        if (!isTransientError(err) || attempt === maxAttempts) {
          break;
        }
        const delayMs = attempt * 1500;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    if (!succeeded) {
      await recordFailedGradingBatch(
        batch,
        lastErr?.message || "Batch failed after local retries"
      );
    }
  }
}

export async function dispatchGradingJobToQueue(params: {
  jobId: number;
  hubId: number;
  classId: number;
  classHomeworkId: number;
  triggeredByUserId: number;
  triggerSource: "threshold_rule" | "agent_chat" | "manual_batch" | "manual_retry";
  studentHomeworkIds: number[];
}): Promise<{
  queueProvider: "vercel_queue" | "local_after";
  totalBatches: number;
  messageIds: string[];
}> {
  const chunks: number[][] = [];
  for (let i = 0; i < params.studentHomeworkIds.length; i += GRADING_BATCH_SIZE) {
    chunks.push(params.studentHomeworkIds.slice(i, i + GRADING_BATCH_SIZE));
  }

  const totalBatches = chunks.length;
  const batches: GradingBatchMessage[] = chunks.map((ids, idx) => ({
    jobId: params.jobId,
    hubId: params.hubId,
    classId: params.classId,
    classHomeworkId: params.classHomeworkId,
    triggeredByUserId: params.triggeredByUserId,
    triggerSource: params.triggerSource,
    batchIndex: idx + 1,
    totalBatches,
    studentHomeworkIds: ids,
  }));

  const messageIds: string[] = [];

  try {
    for (const batch of batches) {
      const res = await send(AI_GRADING_TOPIC, batch, {
        retentionSeconds: 86400,
        idempotencyKey: `grade-job-${params.jobId}-batch-${batch.batchIndex}`,
      });
      if (res.messageId) {
        messageIds.push(res.messageId);
      }
    }

    return {
      queueProvider: "vercel_queue",
      totalBatches,
      messageIds,
    };
  } catch (err: any) {
    // On local dev without `vercel env pull` OIDC credentials, gracefully fall back to Next.js after()
    if (process.env.VERCEL !== "1") {
      console.warn(
        `[GradingQueue] Vercel Queue unavailable locally (${err?.message || "no OIDC token"}). Falling back to Next.js after() for Job #${params.jobId}.`
      );
      await pool
        .query(`UPDATE ai_grading_job SET QueueProvider = 'local_after' WHERE JobId = ?`, [
          params.jobId,
        ])
        .catch(() => {});

      after(async () => {
        await runBatchesLocallyViaAfter(batches);
      });

      return {
        queueProvider: "local_after",
        totalBatches,
        messageIds: [],
      };
    }

    throw err;
  }
}
