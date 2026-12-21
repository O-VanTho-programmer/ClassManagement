import {
  streamText,
  convertToModelMessages,
  stepCountIs,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getOrCreateAgentConfig } from "@/lib/agent/config";
import { buildTeacherAgentTools, getEnabledToolNames } from "@/lib/agent/tools";

export const maxDuration = 60;

function extractTextFromUIMessage(msg: any): string {
  if (!msg) return "";
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.parts)) {
    return msg.parts
      .filter((p: any) => p?.type === "text" && typeof p.text === "string")
      .map((p: any) => p.text)
      .join("");
  }
  return "";
}

export async function POST(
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

    const body = await req.json();
    const uiMessages: UIMessage[] = Array.isArray(body?.messages) ? body.messages : [];
    const requestedConvId = body?.conversationId ? Number(body.conversationId) : null;

    const config = await getOrCreateAgentConfig(hubIdNum, userIdNum);
    if (!config.isEnabled) {
      return NextResponse.json(
        { message: "Your AI Agent is currently disabled in Agent Settings." },
        { status: 403 }
      );
    }

    // Resolve or create conversation
    let activeConvId = requestedConvId;
    const lastUserMsg = [...uiMessages].reverse().find((m) => m.role === "user");
    const lastUserText = extractTextFromUIMessage(lastUserMsg).trim();

    if (activeConvId) {
      const [convCheck]: any[] = await pool.query(
        "SELECT ConversationId FROM teacher_agent_conversation WHERE ConversationId = ? AND HubId = ? AND UserId = ?",
        [activeConvId, hubIdNum, userIdNum]
      );
      if (convCheck.length === 0) {
        activeConvId = null;
      }
    }

    if (!activeConvId) {
      const title = lastUserText ? lastUserText.slice(0, 80) : "New Conversation";
      const [convRes]: any = await pool.query(
        `INSERT INTO teacher_agent_conversation (HubId, UserId, Title) VALUES (?, ?, ?)`,
        [hubIdNum, userIdNum, title]
      );
      activeConvId = convRes.insertId;
    }

    // Save latest user message
    if (lastUserMsg && lastUserText) {
      await pool.query(
        `INSERT INTO teacher_agent_message (ConversationId, Role, Content, PartsJson)
         VALUES (?, 'user', ?, ?)`,
        [activeConvId, lastUserText, JSON.stringify((lastUserMsg as any).parts || [{ type: "text", text: lastUserText }])]
      );
      await pool.query(
        `UPDATE teacher_agent_conversation SET UpdatedDate = NOW() WHERE ConversationId = ?`,
        [activeConvId]
      );
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const fallbackText =
        `Hello **${user.name}**, \`GEMINI_API_KEY\` is not configured in \`.env.local\` yet, so **${config.agentName}** cannot connect to the Gemini model.\n\n` +
        `Please add \`GEMINI_API_KEY=<your-google-ai-studio-key>\` to \`.env.local\` and restart the server. In the meantime, you can still use the **"Today's Summary"** button for your Daily Briefing or configure permissions & Auto-Grading rules in **AI Agent Settings**!`;

      await pool.query(
        `INSERT INTO teacher_agent_message (ConversationId, Role, Content, PartsJson)
         VALUES (?, 'assistant', ?, ?)`,
        [activeConvId, fallbackText, JSON.stringify([{ type: "text", text: fallbackText }])]
      );

      const stream = createUIMessageStream({
        execute: ({ writer }) => {
          const textId = `msg-nokey-${Date.now()}`;
          writer.write({ type: "text-start", id: textId });
          writer.write({ type: "text-delta", id: textId, delta: fallbackText });
          writer.write({ type: "text-end", id: textId });
        },
      });

      return createUIMessageStreamResponse({
        stream,
        headers: { "x-conversation-id": String(activeConvId) },
      });
    }

    const tools = await buildTeacherAgentTools({
      hubId: hubIdNum,
      userId: userIdNum,
      userName: user.name,
      config,
    });

    const canGradeHomework = await hasPermission(
      String(userIdNum),
      String(hubIdNum),
      PERMISSIONS.GRADE_HOMEWORK
    );
    const canCreateHomework = await hasPermission(
      String(userIdNum),
      String(hubIdNum),
      PERMISSIONS.CREATE_HOMEWORK
    );
    const canAssignHomework = await hasPermission(
      String(userIdNum),
      String(hubIdNum),
      PERMISSIONS.ASSIGN_HOMEWORK
    );
    const enabledTools = getEnabledToolNames(config, canGradeHomework, {
      canCreateHomework,
      canAssignHomework,
    });

    const todayIso = new Date().toISOString().split("T")[0];
    const systemPrompt = `You are "${config.agentName}", the personal AI teaching assistant for ${user.name} in Hub #${hubIdNum} (Today is ${todayIso}).
Always respond concisely in English only (100% English), regardless of the user's input language.
Strictly respect the teacher's active permissions:
- Currently enabled tools: ${enabledTools.length > 0 ? enabledTools.join(", ") : "NONE (all tools are toggled OFF)"}.
- If the teacher asks for information whose tool is NOT enabled, politely inform them that the corresponding permission toggle is turned OFF in AI Agent Settings (/dashboard/hub/${hubIdNum}/ai_agent) and tell them how to turn it on.
- Never fabricate class names, dates, grades, or student names. Always call the appropriate tool first.
- When drafting a leave request with draftLeaveRequest, tell the teacher to review and click the confirmation button shown below.
- Guided Homework Creation & Assignment:
  - When the teacher wants to create new homework (and draftCreateHomework is enabled), gather the required details step by step by asking concise questions for any missing items:
    1) Homework Name / Title
    2) Assignment Content (let them know they can type/paste it or upload a .docx, .pdf, .txt, or image file using the paperclip button)
    3) Answer Key (ask if they want to upload/paste an answer key, have you AI-generate it via generateHomeworkAnswerKey, or skip)
    4) Assign to a Class? (optional: ask if they want to assign it to a class now; if yes, ask for the class name and optional due date, defaulting to 7 days from today).
  - Once Title + Content are collected and Answer Key / Class preference are confirmed (or skipped), call draftCreateHomework and tell the teacher to review and click the confirmation card below.
  - When the teacher wants to assign an existing homework to a class (and draftAssignHomework is enabled), use listHubHomeworkLibrary and getMyClassesAndSchedule if needed, confirm the class name and due date, and call draftAssignHomework.`;

    const modelMessages = await convertToModelMessages(uiMessages);
    const googleProvider = createGoogleGenerativeAI({ apiKey: apiKey.trim() });

    const result = streamText({
      model: googleProvider(process.env.GEMINI_AGENT_MODEL || "gemini-3.5-flash-lite"),
      system: systemPrompt,
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(5),
      onError: ({ error }) => {
        console.error("[AgentChat] streamText error:", error);
      },
      onFinish: async ({ text, steps }) => {
        try {
          const savedParts: any[] = [];
          if (Array.isArray(steps)) {
            for (const step of steps) {
              if (Array.isArray((step as any).toolResults)) {
                for (const tr of (step as any).toolResults) {
                  savedParts.push({
                    type: `tool-${tr.toolName}`,
                    toolCallId: tr.toolCallId,
                    state: "output-available",
                    input: tr.input,
                    output: tr.output,
                  });
                }
              }
            }
          }
          if (text && text.trim()) {
            savedParts.push({ type: "text", text });
          }

          await pool.query(
            `INSERT INTO teacher_agent_message (ConversationId, Role, Content, PartsJson)
             VALUES (?, 'assistant', ?, ?)`,
            [
              activeConvId,
              text || "",
              JSON.stringify(savedParts.length > 0 ? savedParts : [{ type: "text", text: text || "" }]),
            ]
          );
          await pool.query(
            `UPDATE teacher_agent_conversation SET UpdatedDate = NOW() WHERE ConversationId = ?`,
            [activeConvId]
          );
        } catch (saveErr) {
          console.error("[AgentChat] Failed to persist assistant message:", saveErr);
        }
      },
    });

    return result.toUIMessageStreamResponse({
      headers: {
        "x-conversation-id": String(activeConvId),
      },
      onError: (error) =>
        error instanceof Error
          ? error.message
          : "An error occurred while contacting Gemini.",
    });
  } catch (error: any) {
    console.error("POST agent chat error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
