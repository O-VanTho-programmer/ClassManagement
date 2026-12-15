import pool from "@/lib/db";
import { requireSystemAdmin } from "@/lib/adminAuth";
import { NextResponse } from "next/server";

export async function GET() {
  const auth = await requireSystemAdmin();
  if (!auth.ok) {
    return NextResponse.json({ message: auth.message }, { status: auth.status });
  }

  try {
    const [
      [activeClassesRows],
      [unpaidInvoicesRows],
      [overdueInvoicesRows],
      [pendingHomeworkRows],
      [totalHubsRows],
    ]: any[] = await Promise.all([
      pool.query("SELECT COUNT(*) AS count FROM class WHERE Status = 'Active'"),
      pool.query("SELECT COUNT(*) AS count FROM invoice WHERE IsPaid = 0"),
      pool.query(
        `SELECT COUNT(*) AS count
         FROM invoice i
         INNER JOIN class c ON i.ClassId = c.ClassId
         WHERE c.Status = 'Active'
           AND i.IsPaid = 0
           AND i.DueDate < DATE(NOW())`
      ),
      pool.query(
        "SELECT COUNT(*) AS count FROM student_homework WHERE Status = 'Pending'"
      ),
      pool.query("SELECT COUNT(*) AS count FROM hub"),
    ]);

    return NextResponse.json(
      {
        admin: auth.admin,
        cronSecretConfigured: Boolean(process.env.CRON_SECRET),
        serverTime: new Date().toISOString(),
        stats: {
          activeClasses: Number(activeClassesRows?.[0]?.count || 0),
          unpaidInvoices: Number(unpaidInvoicesRows?.[0]?.count || 0),
          overdueInvoices: Number(overdueInvoicesRows?.[0]?.count || 0),
          pendingHomework: Number(pendingHomeworkRows?.[0]?.count || 0),
          totalHubs: Number(totalHubsRows?.[0]?.count || 0),
        },
        jobs: [
          {
            id: "check_invoices",
            title: "Recurring Invoices & Overdue Alerts",
            endpoint: "/api/cron/check_invoices",
            method: "GET",
            schedule: "0 0 * * *",
            timezone: "Asia/Ho_Chi_Minh",
            category: "Billing",
            description:
              "Generates recurring cycle invoices for active classes, emails VietQR payment instructions to parents, and dispatches overdue tuition alerts.",
          },
          {
            id: "check_attendance",
            title: "Daily Absent Attendance Logger",
            endpoint: "/api/cron/check_attendance",
            method: "GET",
            schedule: "0 22 * * *",
            timezone: "Asia/Ho_Chi_Minh",
            category: "Attendance",
            description:
              "Scans today's scheduled classes and automatically marks enrolled students without an attendance record as Absent.",
          },
          {
            id: "check_homework",
            title: "Homework Deadlines & Missed Tracker",
            endpoint: "/api/cron/check_homework",
            method: "GET",
            schedule: "30 22 * * *",
            timezone: "Asia/Ho_Chi_Minh",
            category: "Homework",
            description:
              "Transitions past-due pending student submissions to Missed and dispatches 2-day warning and due-today notifications.",
          },
          {
            id: "send_online_links",
            title: "15-Minute Pre-Class Online Link Dispatcher",
            endpoint: "/api/cron/send_online_links",
            method: "GET",
            schedule: "*/15 * * * *",
            timezone: "Asia/Ho_Chi_Minh",
            category: "Telegram",
            description:
              "Scans upcoming online-enabled classes 15 minutes before start time, generates/reuses the Jitsi classroom URL, and dispatches it to the class Telegram group.",
          },
        ],
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error fetching admin cron status:", error);
    return NextResponse.json(
      { message: "Failed to load system cron status.", error: error?.message },
      { status: 500 }
    );
  }
}
