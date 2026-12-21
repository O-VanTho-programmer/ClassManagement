import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { generateContentWithFallback } from "@/lib/ai/geminiFallback";
import mammoth from "mammoth";

export const maxDuration = 60;

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripHtmlToPreview(html: string, maxLen = 400): string {
  const plain = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen)}...`;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const purpose = String(formData.get("purpose") || "assignment");

    if (!file) {
      return NextResponse.json({ message: "No file uploaded." }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { message: "File size exceeds the 10 MB limit." },
        { status: 400 }
      );
    }

    const fileName = file.name || "uploaded_file";
    const lowerName = fileName.toLowerCase();
    const mimeType = (file.type || "").toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());

    let extractedHtml = "";

    if (
      lowerName.endsWith(".docx") ||
      mimeType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const result = await mammoth.convertToHtml({ buffer });
      extractedHtml = result.value || "";
    } else if (lowerName.endsWith(".txt") || mimeType.startsWith("text/plain")) {
      const rawText = buffer.toString("utf8").trim();
      extractedHtml = rawText
        .split(/\r?\n\r?\n+/)
        .map((p) => `<p>${escapeHtml(p).replace(/\r?\n/g, "<br/>")}</p>`)
        .join("");
    } else if (
      lowerName.endsWith(".pdf") ||
      mimeType === "application/pdf" ||
      mimeType.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif)$/.test(lowerName)
    ) {
      const apiKey =
        process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey || !apiKey.trim()) {
        return NextResponse.json(
          {
            message:
              "GEMINI_API_KEY is required to extract content from PDF or image files.",
          },
          { status: 500 }
        );
      }

      const resolvedMime =
        mimeType ||
        (lowerName.endsWith(".pdf")
          ? "application/pdf"
          : lowerName.endsWith(".png")
          ? "image/png"
          : "image/jpeg");

      const prompt =
        purpose === "answer_key"
          ? `Extract the full answer key / solution content from this file into clean HTML suitable for a rich text editor (<p>, <h3>, <ol>, <ul>, <li>, <strong>). Preserve all question numbers, formulas, and explanations accurately. Return ONLY the HTML without markdown code fences.`
          : `Extract the full homework assignment questions and instructions from this file into clean HTML suitable for a rich text editor (<p>, <h3>, <ol>, <ul>, <li>, <strong>). Preserve all question numbers, points, and formulas accurately. Return ONLY the HTML without markdown code fences.`;

      const { result } = await generateContentWithFallback({
        apiKey: apiKey.trim(),
        timeoutMs: 30000,
        parts: [
          { text: prompt },
          {
            inlineData: {
              data: buffer.toString("base64"),
              mimeType: resolvedMime,
            },
          },
        ],
      });

      extractedHtml = result.response
        .text()
        .replace(/^```html\n?/i, "")
        .replace(/\n?```$/, "")
        .trim();
    } else {
      return NextResponse.json(
        {
          message:
            "Unsupported file type. Please upload a .docx, .pdf, .txt, or image (.png, .jpg) file.",
        },
        { status: 400 }
      );
    }

    if (!extractedHtml.trim()) {
      return NextResponse.json(
        { message: "Could not extract readable text from the uploaded file." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        fileName,
        purpose,
        extractedHtml,
        previewText: stripHtmlToPreview(extractedHtml),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[AgentParseFile] Error:", error);
    return NextResponse.json(
      { message: error?.message || "Failed to process uploaded file." },
      { status: 500 }
    );
  }
}
