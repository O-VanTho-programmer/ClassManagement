import { handleCallback } from "@vercel/queue";
import {
  processSingleGradingBatch,
  recordFailedGradingBatch,
  type GradingBatchMessage,
} from "@/lib/agent/autoGradingEngine";

export const maxDuration = 300;
const MAX_DELIVERIES = 4;

export const POST = handleCallback<GradingBatchMessage>(
  async (message, metadata) => {
    console.log(
      `[AI Grading Worker] Job #${message.jobId} Batch ${message.batchIndex}/${message.totalBatches} (delivery ${metadata.deliveryCount}, msg ${metadata.messageId})`
    );

    try {
      await processSingleGradingBatch(message);
    } catch (err: any) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (metadata.deliveryCount >= MAX_DELIVERIES) {
        console.error(
          `[AI Grading Worker] Max deliveries (${MAX_DELIVERIES}) reached for Job #${message.jobId} Batch ${message.batchIndex}: ${errMsg}`
        );
        await recordFailedGradingBatch(message, errMsg);
        // Return normally to acknowledge and prevent infinite redelivery
        return;
      }
      throw err;
    }
  },
  {
    visibilityTimeoutSeconds: 300,
    retry: (error, metadata) => {
      const errMsg = error instanceof Error ? error.message : String(error);
      if (metadata.deliveryCount >= MAX_DELIVERIES) {
        return { acknowledge: true };
      }
      const delaySec = Math.min(300, Math.pow(2, metadata.deliveryCount) * 10);
      console.warn(
        `[AI Grading Worker] Scheduling retry for msg ${metadata.messageId} in ${delaySec}s (attempt ${metadata.deliveryCount}/${MAX_DELIVERIES}): ${errMsg}`
      );
      return { afterSeconds: delaySec };
    },
  }
);
