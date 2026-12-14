import crypto from "crypto";

export type MeetingProvider = "jitsi" | "daily" | "custom";

export interface CreatedMeetingRoom {
  provider: MeetingProvider;
  roomName: string | null;
  meetingUrl: string;
}

/**
 * Creates or validates an online classroom meeting URL for a clocked-in session.
 * - `jitsi` (default): 100% free instant room on `NEXT_PUBLIC_JITSI_DOMAIN` (defaults to `meet.ffmuc.net`).
 * - `daily` (optional): uses `DAILY_API_KEY` if configured.
 * - `custom`: validates a teacher-supplied `http(s)://` link (e.g. Google Meet / Zoom).
 */
export async function createOnlineMeetingRoom(params: {
  hubId: number;
  classId: number;
  sessionDate: string;
  provider?: MeetingProvider;
  customMeetingUrl?: string;
}): Promise<CreatedMeetingRoom> {
  const provider: MeetingProvider = params.provider || "jitsi";

  if (provider === "custom") {
    const rawUrl = String(params.customMeetingUrl || "").trim();
    if (!rawUrl || (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://"))) {
      throw new Error("Please enter a valid meeting URL starting with https:// or http://.");
    }
    return {
      provider: "custom",
      roomName: null,
      meetingUrl: rawUrl,
    };
  }

  const dateCompact = params.sessionDate.replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex");
  const roomName = `ClassHub-H${params.hubId}-C${params.classId}-${dateCompact}-${suffix}`;

  if (provider === "daily") {
    const dailyKey = process.env.DAILY_API_KEY?.trim();
    if (!dailyKey) {
      throw new Error("DAILY_API_KEY is not configured. Please use Jitsi Instant Room or Custom Link.");
    }

    const exp = Math.floor(Date.now() / 1000) + 4 * 60 * 60; // 4-hour room expiry
    const res = await fetch("https://api.daily.co/v1/rooms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${dailyKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: roomName,
        properties: { exp, enable_chat: true, enable_screenshare: true },
      }),
    });

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json?.url) {
      throw new Error(json?.info || json?.error || "Failed to create Daily.co meeting room.");
    }

    return {
      provider: "daily",
      roomName: String(json.name || roomName),
      meetingUrl: String(json.url),
    };
  }

  const domain =
    process.env.NEXT_PUBLIC_JITSI_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "") ||
    "meet.ffmuc.net";

  return {
    provider: "jitsi",
    roomName,
    meetingUrl: `https://${domain}/${roomName}`,
  };
}
