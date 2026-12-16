import { GoogleGenerativeAI, type GenerationConfig } from "@google/generative-ai";

const DEFAULT_MODEL_CANDIDATES = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite",
];

function isTransientGeminiError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("404") ||
    msg.includes("service unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("resource_exhausted") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("aborted") ||
    msg.includes("deadline")
  );
}

/**
 * Calls Gemini `generateContent` with automatic fallback across healthy models
 * when Google AI Studio returns transient 503/429 high-demand spikes or stalls.
 */
export async function generateContentWithFallback(params: {
  apiKey: string;
  parts: any[];
  generationConfig?: GenerationConfig;
  preferredModel?: string;
  timeoutMs?: number;
}) {
  const genAI = new GoogleGenerativeAI(params.apiKey);
  const timeoutMs = params.timeoutMs ?? 25000;

  const candidates = Array.from(
    new Set(
      [
        params.preferredModel,
        process.env.GEMINI_AGENT_MODEL?.trim(),
        ...DEFAULT_MODEL_CANDIDATES,
      ].filter((m): m is string => Boolean(m && m.trim()))
    )
  );

  let lastError: any = null;

  for (let i = 0; i < candidates.length; i++) {
    const modelName = candidates[i];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: params.generationConfig,
      });
      const result = await Promise.race([
        model.generateContent(params.parts),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`Gemini model "${modelName}" timed out after ${timeoutMs}ms`));
          }, timeoutMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      return { result, modelUsed: modelName };
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      lastError = err;
      if (!isTransientGeminiError(err) || i === candidates.length - 1) {
        throw err;
      }
      console.warn(
        `[GeminiFallback] Model "${modelName}" failed (${err?.message || "transient error"}). Switching to fallback...`
      );
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  throw lastError;
}
