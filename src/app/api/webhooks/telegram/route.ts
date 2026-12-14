import { NextRequest, NextResponse } from "next/server";
import { generateText, stepCountIs } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import pool from "@/lib/db";
import { getOrCreateAgentConfig, logAgentActivity } from "@/lib/agent/config";
import { buildTeacherAgentTools, getEnabledToolNames } from "@/lib/agent/tools";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { escapeTelegramHtml, sendTelegramMessage } from "@/lib/telegram";

export const maxDuration = 60;

async function runCopilotForTelegram(params: {
  hubId: number;
  userId: number;
  userName: string;
  prompt: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return "GEMINI_API_KEY is not configured on the server, so AI replies are temporarily unavailable.";
  }

  const config = await getOrCreateAgentConfig(params.hubId, params.userId);
  if (!config.isEnabled) {
    return `Your AI Agent is currently disabled in Hub #${params.hubId}. Enable it in AI Agent Settings to use Telegram Copilot.`;
  }

  const tools = await buildTeacherAgentTools({
    hubId: params.hubId,
    userId: params.userId,
    userName: params.userName,
    config,
  });

  const canGradeHomework = await hasPermission(
    String(params.userId),
    String(params.hubId),
    PERMISSIONS.GRADE_HOMEWORK
  );
  const enabledTools = getEnabledToolNames(config, canGradeHomework);

  const todayIso = new Date().toISOString().split("T")[0];
  const systemPrompt = `You are "${config.agentName}", the personal AI teaching assistant for ${params.userName} in Hub #${params.hubId} (Today is ${todayIso}), responding via Telegram.
Always respond concisely in English only (100% English), regardless of the user's input language.
Format for Telegram plain text (keep it clean, short, and readable without complex markdown tables).
Strictly respect the teacher's active permissions:
- Currently enabled tools: ${enabledTools.length > 0 ? enabledTools.join(", ") : "NONE (all tools are toggled OFF)"}.
- If the teacher asks for information or actions whose tool is NOT enabled, politely tell them which toggle to enable in AI Agent Settings (/dashboard/hub/${params.hubId}/ai_agent).
- Never fabricate class names, dates, grades, or student names. Always call the appropriate tool first.`;

  const googleProvider = createGoogleGenerativeAI({ apiKey });
  const primaryModel = process.env.GEMINI_AGENT_MODEL || "gemini-3.5-flash-lite";
  const fallbackModel = "gemini-3.5-flash";

  let replyText = "";
  try {
    const res = await generateText({
      model: googleProvider(primaryModel),
      system: systemPrompt,
      prompt: params.prompt,
      tools,
      stopWhen: stepCountIs(5),
    });
    replyText = res.text?.trim() || "Done.";
  } catch (primaryErr: any) {
    console.warn("[TelegramCopilot] Primary model failed, trying fallback:", primaryErr?.message);
    try {
      const res = await generateText({
        model: googleProvider(fallbackModel),
        system: systemPrompt,
        prompt: params.prompt,
        tools,
        stopWhen: stepCountIs(5),
      });
      replyText = res.text?.trim() || "Done.";
    } catch (fallbackErr: any) {
      console.error("[TelegramCopilot] Fallback model failed:", fallbackErr?.message);
      replyText = "Sorry, the AI service is temporarily busy. Please try again in a moment.";
    }
  }

  await logAgentActivity({
    hubId: params.hubId,
    userId: params.userId,
    eventType: "telegram_chat",
    summary: `Telegram Copilot handled prompt: "${params.prompt.slice(0, 120)}"`,
    status: "Success",
  });

  return replyText;
}

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (expectedSecret) {
      const providedSecret = req.headers.get("x-telegram-bot-api-secret-token");
      if (providedSecret !== expectedSecret) {
        return NextResponse.json({ message: "Unauthorized Telegram webhook" }, { status: 401 });
      }
    }

    const update: any = await req.json().catch(() => null);
    const msg = update?.message || update?.edited_message;
    if (!msg || !msg.chat?.id) {
      return NextResponse.json({ ok: true, ignored: true }, { status: 200 });
    }

    const chatId = String(msg.chat.id);
    const chatType = String(msg.chat.type || "private");
    const chatTitle = msg.chat.title ? String(msg.chat.title) : null;
    const fromId = msg.from?.id ? String(msg.from.id) : null;
    const fromUsername = msg.from?.username ? String(msg.from.username) : null;
    const rawText = String(msg.text || "").trim();

    if (!rawText) {
      return NextResponse.json({ ok: true, ignored: true }, { status: 200 });
    }

    // Helper to send and return JSON
    const reply = async (text: string, parseMode?: "HTML") => {
      const tgRes = await sendTelegramMessage({
        chatId,
        text,
        parseMode,
        disableWebPagePreview: true,
      });
      return NextResponse.json(
        {
          ok: true,
          chatId,
          telegramSent: tgRes.ok,
          telegramSkipped: tgRes.skipped || false,
          replyText: text,
        },
        { status: 200 }
      );
    };

    const lower = rawText.toLowerCase();

    // 1. /start or /help
    if (lower.startsWith("/start") || lower.startsWith("/help")) {
      const helpHtml = [
        `👋 <b>Welcome to ClassHub Copilot Bot!</b>`,
        `Available commands (100% English):`,
        `• <code>/chatid</code> — Show this chat's ID (use in Class Details or AI Agent Settings)`,
        `• <code>/link your@email.com</code> — Link your Telegram account to your ClassHub teacher account`,
        `• <code>/today</code> — Get today's teaching schedule`,
        `• <code>/ask your question</code> — Ask ClassHub Copilot (or send any message directly in DM)`,
      ].join("\n");
      return reply(helpHtml, "HTML");
    }

    // 2. /chatid
    if (lower.startsWith("/chatid")) {
      const infoLines = [
        `🆔 <b>Telegram Chat Info</b>`,
        `• <b>Chat ID:</b> <code>${escapeTelegramHtml(chatId)}</code>`,
        `• <b>Chat Type:</b> ${escapeTelegramHtml(chatType)}`,
        chatTitle ? `• <b>Group Title:</b> ${escapeTelegramHtml(chatTitle)}` : null,
        fromId ? `• <b>Your User ID:</b> <code>${escapeTelegramHtml(fromId)}</code>` : null,
        ``,
        `Paste the <b>Chat ID</b> into <i>Class Details → Telegram Integration</i> to enable automated 15-minute online class link dispatches and group reminders.`,
      ]
        .filter((l) => l !== null)
        .join("\n");
      return reply(infoLines, "HTML");
    }

    // 3. /link <email>
    if (lower.startsWith("/link")) {
      if (!fromId) {
        return reply("Unable to read your Telegram user ID from this message.");
      }
      const parts = rawText.split(/\s+/);
      const email = parts[1]?.trim();
      if (!email || !email.includes("@")) {
        return reply("Usage: /link teacher@example.com");
      }

      const [userRows]: any[] = await pool.query(
        "SELECT UserId, Name, Email FROM user WHERE LOWER(Email) = LOWER(?) LIMIT 1",
        [email]
      );
      if (userRows.length === 0) {
        return reply(`No ClassHub account found with email "${email}".`);
      }

      const targetUser = userRows[0];
      await pool.query(
        "UPDATE user SET TelegramUserId = ?, TelegramUsername = ? WHERE UserId = ?",
        [fromId, fromUsername, targetUser.UserId]
      );

      return reply(
        `✅ Linked Telegram account (@${escapeTelegramHtml(fromUsername || fromId)}) to <b>${escapeTelegramHtml(targetUser.Name)}</b> (${escapeTelegramHtml(targetUser.Email)}).\nYou can now run <code>/today</code> or ask questions directly!`,
        "HTML"
      );
    }

    // 4. AI Copilot handling (/today, /ask, or private DM text)
    const isCommandToday = lower.startsWith("/today");
    const isCommandAsk = lower.startsWith("/ask");
    const isPrivateChat = chatType === "private";

    if (!isCommandToday && !isCommandAsk && !isPrivateChat) {
      // In group chats, ignore normal student chatter unless /ask or /today or /chatid is invoked
      return NextResponse.json({ ok: true, ignored: true, reason: "group_non_command" }, { status: 200 });
    }

    if (!fromId) {
      return reply("Unable to identify your Telegram user ID.");
    }

    const [linkedUsers]: any[] = await pool.query(
      "SELECT UserId, Name, Email FROM user WHERE TelegramUserId = ? LIMIT 1",
      [fromId]
    );
    if (linkedUsers.length === 0) {
      return reply(
        "Your Telegram account is not linked to ClassHub yet. Send /link your-email@example.com or add your Telegram User ID in AI Agent Settings."
      );
    }

    const linkedUser = linkedUsers[0];
    const [hubRows]: any[] = await pool.query(
      `SELECT HubId FROM hub_role
       WHERE UserId = ?
       ORDER BY IsOwner DESC, HubRoleId ASC
       LIMIT 1`,
      [linkedUser.UserId]
    );

    if (hubRows.length === 0) {
      return reply(`Hello ${linkedUser.Name}, your account is not assigned to any Hub yet.`);
    }

    const hubId = Number(hubRows[0].HubId);
    const prompt = isCommandToday
      ? "What classes am I teaching today? Include times and class names."
      : isCommandAsk
      ? rawText.replace(/^\/ask(@\w+)?\s*/i, "").trim() || "Give me a quick summary of today's classes and pending tasks."
      : rawText;

    const aiReply = await runCopilotForTelegram({
      hubId,
      userId: Number(linkedUser.UserId),
      userName: linkedUser.Name,
      prompt,
    });

    return reply(aiReply);
  } catch (error: any) {
    console.error("[TelegramWebhook] Error:", error);
    return NextResponse.json(
      { ok: false, message: "Internal Server Error", error: error?.message },
      { status: 500 }
    );
  }
}
