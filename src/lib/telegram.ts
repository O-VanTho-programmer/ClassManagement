// Telegram Bot API helper (zero external SDK dependency, uses native fetch)

export interface SendTelegramResult {
  ok: boolean;
  skipped?: boolean;
  messageId?: number;
  error?: string;
}

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function escapeTelegramHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendTelegramMessage(params: {
  chatId: string | number;
  text: string;
  parseMode?: "HTML" | "Markdown" | "MarkdownV2";
  disableWebPagePreview?: boolean;
}): Promise<SendTelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      skipped: true,
      error: "TELEGRAM_BOT_TOKEN is not configured",
    };
  }

  const chatIdStr = String(params.chatId || "").trim();
  if (!chatIdStr) {
    return {
      ok: false,
      error: "Telegram chatId is empty",
    };
  }

  try {
    const body: Record<string, unknown> = {
      chat_id: chatIdStr,
      text: params.text.slice(0, 4096),
      disable_web_page_preview: params.disableWebPagePreview ?? false,
    };
    if (params.parseMode) {
      body.parse_mode = params.parseMode;
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.description || `Telegram API HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      messageId: data?.result?.message_id,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Failed to reach Telegram API",
    };
  }
}
