import { requireSystemAdmin } from "@/lib/adminAuth";
import { NextRequest, NextResponse } from "next/server";
import { GET as runCheckInvoices } from "@/app/api/cron/check_invoices/route";
import { GET as runCheckAttendance } from "@/app/api/cron/check_attendance/route";
import { GET as runCheckHomework } from "@/app/api/cron/check_homework/route";
import { GET as runSendOnlineLinks } from "@/app/api/cron/send_online_links/route";

type CronJobId = "check_invoices" | "check_attendance" | "check_homework" | "send_online_links";

const CRON_HANDLERS: Record<CronJobId, (req: NextRequest) => Promise<Response>> = {
  check_invoices: runCheckInvoices,
  check_attendance: runCheckAttendance,
  check_homework: runCheckHomework,
  send_online_links: runSendOnlineLinks,
};

const VALID_JOBS = new Set<string>([
  "check_invoices",
  "check_attendance",
  "check_homework",
  "send_online_links",
  "all",
]);

async function executeCronJob(jobId: CronJobId) {
  const startedAt = Date.now();
  const headers = new Headers();
  if (process.env.CRON_SECRET) {
    headers.set("authorization", `Bearer ${process.env.CRON_SECRET}`);
  }

  const syntheticReq = new NextRequest(`http://localhost/api/cron/${jobId}`, {
    method: "GET",
    headers,
  });

  const handler = CRON_HANDLERS[jobId];
  const response = await handler(syntheticReq);
  const durationMs = Date.now() - startedAt;

  const rawText = await response.text();
  let result: unknown;
  try {
    result = rawText ? JSON.parse(rawText) : {};
  } catch {
    result = { raw: rawText };
  }

  return {
    job: jobId,
    endpoint: `/api/cron/${jobId}`,
    httpStatus: response.status,
    ok: response.ok,
    durationMs,
    triggeredAt: new Date().toISOString(),
    result,
  };
}

export async function POST(req: NextRequest) {
  const auth = await requireSystemAdmin();
  if (!auth.ok) {
    return NextResponse.json({ message: auth.message }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const job = typeof body?.job === "string" ? body.job : "";

    if (!VALID_JOBS.has(job)) {
      return NextResponse.json(
        { message: "Invalid cron job identifier." },
        { status: 400 }
      );
    }

    const targets: CronJobId[] =
      job === "all"
        ? ["check_invoices", "check_attendance", "check_homework", "send_online_links"]
        : [job as CronJobId];

    const runs = [];
    for (const target of targets) {
      runs.push(await executeCronJob(target));
    }

    return NextResponse.json(
      {
        status: runs.every((r) => r.ok) ? "success" : "partial_error",
        runs,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error triggering cron job from admin console:", error);
    return NextResponse.json(
      { message: "Failed to trigger cron job.", error: error?.message },
      { status: 500 }
    );
  }
}
