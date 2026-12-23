"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { useAlert } from "@/components/AlertProvider/AlertContext";
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Database,
  ExternalLink,
  FlaskConical,
  LayoutDashboard,
  Loader2,
  LogOut,
  Play,
  Receipt,
  RefreshCw,
  ScanFace,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";

interface AdminUser {
  userId: number;
  name: string;
  email: string;
  role: string;
}

interface CronJobMeta {
  id: "check_invoices" | "check_attendance" | "check_homework";
  title: string;
  endpoint: string;
  method: string;
  schedule: string;
  timezone: string;
  category: string;
  description: string;
}

interface SystemStats {
  activeClasses: number;
  unpaidInvoices: number;
  overdueInvoices: number;
  pendingHomework: number;
  totalHubs: number;
}

interface CronStatusResponse {
  admin: AdminUser;
  cronSecretConfigured: boolean;
  serverTime: string;
  stats: SystemStats;
  jobs: CronJobMeta[];
}

interface CronRunEntry {
  job: string;
  endpoint: string;
  httpStatus: number;
  ok: boolean;
  durationMs: number;
  triggeredAt: string;
  result: unknown;
}

interface SandboxSummary {
  hubId: number;
  hubName: string;
  classId: number;
  className: string;
  studentCount: number;
}

interface SandboxAgentConfig {
  isEnabled: boolean;
  canTriggerAutoGrading: boolean;
  autoGradeEnabled: boolean;
  autoGradeThreshold: number;
  autoGradeClassIds: number[] | null;
}

interface ExistingSeedInfo {
  homeworkId: number;
  classHomeworkId: number;
  homeworkTitle: string;
  seededSubmissions: number;
  totalEnrolled: number;
  gradedCount: number;
  gradingUrl: string;
}

interface ExistingRecurringSeedInfo {
  classId: number;
  className: string;
  startDate: string;
  enrolledCount: number;
  cycle1PaidCount: number;
  cycle2Count: number;
  invoicesUrl: string;
  classUrl: string;
}

interface ExistingClockInSeedInfo {
  classId: number;
  className: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  scheduleUrl: string;
  classUrl: string;
}

interface TestCasesPayload {
  admin: AdminUser;
  hasFaceRegistered?: boolean;
  sandbox: SandboxSummary;
  agentConfig: SandboxAgentConfig;
  links: {
    hubUrl: string;
    aiSettingsUrl: string;
    activityLogUrl: string;
    notificationsUrl: string;
    scheduleUrl: string;
    faceSecurityUrl: string;
  };
  existingSeeds: {
    tc1: ExistingSeedInfo | null;
    tc2: ExistingSeedInfo | null;
    tc3?: ExistingRecurringSeedInfo | null;
    tc4?: ExistingClockInSeedInfo | null;
    tc5?: any | null;
  };
}

interface RecurringSeedResult {
  classId: number;
  className: string;
  startDate: string;
  enrolledCount: number;
  paidCycle1Count: number;
  cycle2Count?: number;
  links: {
    invoicesUrl: string;
    classUrl: string;
  };
}

interface ClockInSeedResult {
  classId: number;
  className: string;
  session: {
    dayOfWeek: string;
    sessionDate?: string;
    startTime: string;
    endTime: string;
  };
  links: {
    scheduleUrl: string;
    classUrl: string;
    faceSecurityUrl: string;
  };
}

interface TestCaseSeedResponse {
  status: string;
  testCase: "ai_auto_grading" | "ai_threshold_trigger";
  mode?: string;
  homeworkId: number;
  classHomeworkId: number;
  homeworkTitle: string;
  classId: number;
  className: string;
  hubId: number;
  hubName?: string;
  seededSubmissions: number;
  totalEnrolled: number;
  links: {
    gradingUrl: string;
    aiSettingsUrl: string;
    activityLogUrl: string;
    notificationsUrl: string;
  };
  autoTrigger?: {
    triggered: boolean;
    queued?: boolean;
    alreadyRunning?: boolean;
    jobId?: number;
    triggeredByUserId?: number;
    pendingCount?: number;
    threshold?: number;
    reason: string;
    runResult?: {
      status: string;
      gradedCount: number;
      needsReviewCount: number;
      totalProcessed: number;
      reason?: string;
    };
  };
}

interface Tc2JobStatus {
  jobId: number;
  status: "Queued" | "Running" | "Completed" | "Skipped" | "Failed";
  gradedCount: number;
  needsReviewCount: number;
  totalBatches?: number;
  completedBatches?: number;
  failedBatches?: number;
  queueProvider?: string;
  modelUsed?: string | null;
  errorMessage?: string | null;
}

interface TestCaseLogEntry {
  testCase: string;
  durationMs: number;
  triggeredAt: string;
  ok: boolean;
  payload: unknown;
}

type AdminTab = "cron" | "test_cases";

const CATEGORY_STYLES: Record<string, string> = {
  Billing: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Attendance: "bg-sky-50 text-sky-700 border-sky-200",
  Homework: "bg-violet-50 text-violet-700 border-violet-200",
};

export default function AdminConsolePage() {
  const { showAlert } = useAlert();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [statusData, setStatusData] = useState<CronStatusResponse | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [executionLogs, setExecutionLogs] = useState<CronRunEntry[]>([]);

  // Admin Tabs & Test Cases state
  const [activeTab, setActiveTab] = useState<AdminTab>("cron");
  const [testCasesData, setTestCasesData] = useState<TestCasesPayload | null>(null);
  const [loadingTestCases, setLoadingTestCases] = useState(false);
  const [expandedCases, setExpandedCases] = useState<Record<string, boolean>>({
    tc1: true,
    tc2: false,
    tc3: false,
    tc4: false,
    tc5: false,
  });
  const [tc1SubmissionCount, setTc1SubmissionCount] = useState<number>(3);
  const [tc2ThresholdCount, setTc2ThresholdCount] = useState<number>(3);
  const [seedingCase, setSeedingCase] = useState<string | null>(null);
  const [tc1Result, setTc1Result] = useState<TestCaseSeedResponse | null>(null);
  const [tc2Result, setTc2Result] = useState<TestCaseSeedResponse | null>(null);
  const [tc2JobStatus, setTc2JobStatus] = useState<Tc2JobStatus | null>(null);
  const [tc3Result, setTc3Result] = useState<RecurringSeedResult | null>(null);
  const [tc5ChatId, setTc5ChatId] = useState<string>("-100999888777");
  const [tc5Result, setTc5Result] = useState<any | null>(null);
  const [tc5CronResult, setTc5CronResult] = useState<CronRunEntry | null>(null);
  const [tc3CronResult, setTc3CronResult] = useState<CronRunEntry | null>(null);
  const [tc4Result, setTc4Result] = useState<ClockInSeedResult | null>(null);
  const [testCaseLogs, setTestCaseLogs] = useState<TestCaseLogEntry[]>([]);

  const fetchCronStatus = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const res = await api.get<CronStatusResponse>("/admin/cron_status");
      setStatusData(res.data);
      setAccessDenied(false);
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (error: any) {
      const status = error?.response?.status;
      if (status === 403) {
        setAccessDenied(true);
      } else if (status === 401) {
        window.location.href = "/auth";
      } else {
        showAlert(
          error?.response?.data?.message || "Failed to load Admin Console data.",
          "error"
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showAlert]);

  const fetchTestCases = useCallback(async () => {
    try {
      setLoadingTestCases(true);
      const res = await api.get<TestCasesPayload>("/admin/test_cases");
      const payload = res.data;
      setTestCasesData(payload);

      if (payload?.existingSeeds?.tc1) {
        const s1 = payload.existingSeeds.tc1;
        setTc1Result((prev) =>
          prev ?? {
            status: "success",
            testCase: "ai_auto_grading",
            homeworkId: s1.homeworkId,
            classHomeworkId: s1.classHomeworkId,
            homeworkTitle: s1.homeworkTitle,
            classId: payload.sandbox.classId,
            className: payload.sandbox.className,
            hubId: payload.sandbox.hubId,
            hubName: payload.sandbox.hubName,
            seededSubmissions: s1.seededSubmissions,
            totalEnrolled: s1.totalEnrolled,
            links: {
              gradingUrl: s1.gradingUrl,
              aiSettingsUrl: payload.links.aiSettingsUrl,
              activityLogUrl: payload.links.activityLogUrl,
              notificationsUrl: payload.links.notificationsUrl,
            },
          }
        );
      }

      if (payload?.existingSeeds?.tc2) {
        const s2 = payload.existingSeeds.tc2;
        setTc2Result((prev) =>
          prev ?? {
            status: "success",
            testCase: "ai_threshold_trigger",
            homeworkId: s2.homeworkId,
            classHomeworkId: s2.classHomeworkId,
            homeworkTitle: s2.homeworkTitle,
            classId: payload.sandbox.classId,
            className: payload.sandbox.className,
            hubId: payload.sandbox.hubId,
            hubName: payload.sandbox.hubName,
            seededSubmissions: s2.seededSubmissions,
            totalEnrolled: s2.totalEnrolled,
            links: {
              gradingUrl: s2.gradingUrl,
              aiSettingsUrl: payload.links.aiSettingsUrl,
              activityLogUrl: payload.links.activityLogUrl,
              notificationsUrl: payload.links.notificationsUrl,
            },
          }
        );
      }

      if (payload?.existingSeeds?.tc3) {
        const s3 = payload.existingSeeds.tc3;
        setTc3Result({
          classId: s3.classId,
          className: s3.className,
          startDate: s3.startDate,
          enrolledCount: s3.enrolledCount,
          paidCycle1Count: s3.cycle1PaidCount,
          cycle2Count: s3.cycle2Count,
          links: {
            invoicesUrl: s3.invoicesUrl,
            classUrl: s3.classUrl,
          },
        });
      }

      if (payload?.existingSeeds?.tc4) {
        const s4 = payload.existingSeeds.tc4;
        setTc4Result((prev) =>
          prev ?? {
            classId: s4.classId,
            className: s4.className,
            session: {
              dayOfWeek: s4.dayOfWeek,
              startTime: s4.startTime,
              endTime: s4.endTime,
            },
            links: {
              scheduleUrl: s4.scheduleUrl,
              classUrl: s4.classUrl,
              faceSecurityUrl: payload.links.faceSecurityUrl,
            },
          }
        );
      }
    } catch {
      // Handled by main status guard if 401/403
    } finally {
      setLoadingTestCases(false);
    }
  }, []);

  useEffect(() => {
    fetchCronStatus(false);
    fetchTestCases();
  }, [fetchCronStatus, fetchTestCases]);

  const handleTriggerCron = async (job: string) => {
    if (runningJob) return;
    setRunningJob(job);
    try {
      const res = await api.post<{ status: string; runs: CronRunEntry[] }>(
        "/admin/trigger_cron",
        { job }
      );
      const runs = res.data?.runs || [];
      setExecutionLogs((prev) => [...runs.slice().reverse(), ...prev]);

      const allOk = runs.length > 0 && runs.every((r) => r.ok);
      showAlert(
        job === "all"
          ? allOk
            ? "All cron jobs executed successfully."
            : "Completed with one or more cron job errors."
          : allOk
          ? `Cron job "${job}" completed (${runs[0]?.durationMs ?? 0} ms).`
          : `Cron job "${job}" returned HTTP ${runs[0]?.httpStatus ?? 500}.`,
        allOk ? "success" : "warning"
      );

      await fetchCronStatus(true);
    } catch (error: any) {
      showAlert(
        error?.response?.data?.message || "Failed to execute cron job.",
        "error"
      );
    } finally {
      setRunningJob(null);
    }
  };

  const handleSeedTestCase = async (
    testCase: "ai_auto_grading" | "ai_threshold_trigger",
    submissionCount: number
  ) => {
    if (!testCasesData?.sandbox || seedingCase) return;
    setSeedingCase(testCase);
    const startedAt = Date.now();
    try {
      const res = await api.post<TestCaseSeedResponse>("/admin/seed_test_case", {
        testCase,
        submissionCount,
      });
      const durationMs = Date.now() - startedAt;
      const data = res.data;

      if (testCase === "ai_auto_grading") {
        setTc1Result(data);
        showAlert(
          `Seeded ${data.seededSubmissions} submission(s) for "${data.homeworkTitle}".`,
          "success"
        );
      } else {
        setTc2Result(data);
        setTc2JobStatus(null);
        if (data.autoTrigger?.queued && data.autoTrigger?.jobId) {
          const targetJobId = data.autoTrigger.jobId;
          const targetHubId = data.hubId;
          setTc2JobStatus({
            jobId: targetJobId,
            status: "Queued",
            gradedCount: 0,
            needsReviewCount: 0,
          });
          showAlert(
            `Seeded ${data.seededSubmissions} submission(s). AI Auto-Grading queued in background (Job #${targetJobId}).`,
            "success"
          );

          let attempts = 0;
          const pollJob = async () => {
            attempts++;
            try {
              const jobRes = await api.get<{ job: Tc2JobStatus | null }>(
                `/hub/${targetHubId}/agent/grading_jobs?jobId=${targetJobId}`
              );
              const job = jobRes.data?.job;
              if (job) {
                setTc2JobStatus(job);
                if (
                  job.status === "Completed" ||
                  job.status === "Skipped" ||
                  job.status === "Failed"
                ) {
                  await Promise.all([fetchCronStatus(true), fetchTestCases()]);
                  if (job.status === "Completed") {
                    showAlert(
                      `Job #${job.jobId} completed: graded ${job.gradedCount} submission(s).`,
                      "success"
                    );
                  } else if (job.status === "Failed") {
                    showAlert(
                      `Job #${job.jobId} failed: ${job.errorMessage || "Unknown error"}`,
                      "error"
                    );
                  }
                  return;
                }
              }
            } catch {
              // Ignore transient poll errors
            }
            if (attempts < 45) {
              setTimeout(pollJob, 2000);
            }
          };
          setTimeout(pollJob, 2000);
        } else if (data.autoTrigger?.triggered) {
          showAlert(
            data.autoTrigger.reason ||
              `Threshold reached! Job #${data.autoTrigger.jobId ?? ""} already active.`,
            "success"
          );
        } else {
          showAlert(
            data.autoTrigger?.reason ||
              `Seeded ${data.seededSubmissions} submission(s) for TC-02.`,
            "warning"
          );
        }
      }

      setTestCaseLogs((prev) => [
        {
          testCase,
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: true,
          payload: data,
        },
        ...prev,
      ]);

      await Promise.all([fetchCronStatus(true), fetchTestCases()]);
    } catch (error: any) {
      const durationMs = Date.now() - startedAt;
      const errMsg =
        error?.response?.data?.message || "Failed to seed test case data.";
      showAlert(errMsg, "error");
      setTestCaseLogs((prev) => [
        {
          testCase,
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: false,
          payload: error?.response?.data || { message: errMsg },
        },
        ...prev,
      ]);
    } finally {
      setSeedingCase(null);
    }
  };

  const handleSeedRecurringTestCase = async () => {
    if (!testCasesData?.sandbox || seedingCase) return;
    setSeedingCase("recurring_invoice");
    setTc3CronResult(null);
    const startedAt = Date.now();
    try {
      const res = await api.post<any>("/admin/seed_test_case", {
        testCase: "recurring_invoice",
      });
      const durationMs = Date.now() - startedAt;
      const data = res.data;
      setTc3Result({
        classId: data.classId,
        className: data.className,
        startDate: data.startDate,
        enrolledCount: data.enrolledCount,
        paidCycle1Count: data.paidCycle1Count,
        cycle2Count: 0,
        links: data.links,
      });
      showAlert(
        `Seeded "${data.className}" with 4 paid Cycle 1 invoices.`,
        "success"
      );
      setTestCaseLogs((prev) => [
        {
          testCase: "recurring_invoice",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: true,
          payload: data,
        },
        ...prev,
      ]);
      await Promise.all([fetchCronStatus(true), fetchTestCases()]);
    } catch (error: any) {
      const durationMs = Date.now() - startedAt;
      const errMsg =
        error?.response?.data?.message || "Failed to seed recurring invoice test case.";
      showAlert(errMsg, "error");
      setTestCaseLogs((prev) => [
        {
          testCase: "recurring_invoice",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: false,
          payload: error?.response?.data || { message: errMsg },
        },
        ...prev,
      ]);
    } finally {
      setSeedingCase(null);
    }
  };

  const handleRunCheckInvoicesForTc3 = async () => {
    if (runningJob || seedingCase) return;
    setRunningJob("tc3_check_invoices");
    try {
      const res = await api.post<{ status: string; runs: CronRunEntry[] }>(
        "/admin/trigger_cron",
        { job: "check_invoices" }
      );
      const run = res.data?.runs?.[0];
      if (run) {
        setTc3CronResult(run);
        setExecutionLogs((prev) => [run, ...prev]);
        setTestCaseLogs((prev) => [
          {
            testCase: "check_invoices (TC-03)",
            durationMs: run.durationMs,
            triggeredAt: run.triggeredAt,
            ok: run.ok,
            payload: run.result,
          },
          ...prev,
        ]);
        showAlert(
          run.ok
            ? `check_invoices completed (${run.durationMs} ms).`
            : `check_invoices returned HTTP ${run.httpStatus}.`,
          run.ok ? "success" : "warning"
        );
      }
      await Promise.all([fetchCronStatus(true), fetchTestCases()]);
    } catch (error: any) {
      showAlert(
        error?.response?.data?.message || "Failed to run check_invoices.",
        "error"
      );
    } finally {
      setRunningJob(null);
    }
  };

  const handleSeedTelegramDispatchTestCase = async () => {
    if (!testCasesData?.sandbox || seedingCase) return;
    setSeedingCase("telegram_online_dispatch");
    const startedAt = Date.now();
    try {
      const res = await api.post<any>("/admin/seed_test_case", {
        testCase: "telegram_online_dispatch",
        telegramChatId: tc5ChatId.trim() || "-100999888777",
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const durationMs = Date.now() - startedAt;
      setTc5Result(res.data);
      setTestCaseLogs((prev) => [
        {
          testCase: "telegram_online_dispatch",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: true,
          payload: res.data,
        },
        ...prev,
      ]);
      showAlert(
        `Seeded ${res.data.className} starting at ${res.data.session?.startTime} with AutoSendOnlineLink = ON.`,
        "success"
      );
      await fetchTestCases();
    } catch (error: any) {
      const durationMs = Date.now() - startedAt;
      const errMsg =
        error?.response?.data?.message || "Failed to seed Telegram dispatch test case.";
      showAlert(errMsg, "error");
      setTestCaseLogs((prev) => [
        {
          testCase: "telegram_online_dispatch",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: false,
          payload: error?.response?.data || { message: errMsg },
        },
        ...prev,
      ]);
    } finally {
      setSeedingCase(null);
    }
  };

  const handleRunSendOnlineLinksForTc5 = async () => {
    if (runningJob || seedingCase) return;
    setRunningJob("tc5_send_online_links");
    try {
      const res = await api.post<{ status: string; runs: CronRunEntry[] }>(
        "/admin/trigger_cron",
        { job: "send_online_links" }
      );
      const run = res.data?.runs?.[0];
      if (run) {
        setTc5CronResult(run);
        setExecutionLogs((prev) => [run, ...prev]);
        setTestCaseLogs((prev) => [
          {
            testCase: "send_online_links (TC-05)",
            durationMs: run.durationMs,
            triggeredAt: run.triggeredAt,
            ok: run.ok,
            payload: run.result,
          },
          ...prev,
        ]);
        showAlert(
          run.ok
            ? `send_online_links completed (${run.durationMs} ms).`
            : `send_online_links returned HTTP ${run.httpStatus}.`,
          run.ok ? "success" : "warning"
        );
      }
      await Promise.all([fetchCronStatus(true), fetchTestCases()]);
    } catch (error: any) {
      showAlert(
        error?.response?.data?.message || "Failed to run send_online_links.",
        "error"
      );
    } finally {
      setRunningJob(null);
    }
  };

  const handleSeedClockInTestCase = async () => {
    if (!testCasesData?.sandbox || seedingCase) return;
    setSeedingCase("teacher_clock_in");
    const startedAt = Date.now();
    try {
      const res = await api.post<any>("/admin/seed_test_case", {
        testCase: "teacher_clock_in",
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const durationMs = Date.now() - startedAt;
      const data = res.data;
      setTc4Result({
        classId: data.classId,
        className: data.className,
        session: data.session,
        links: data.links,
      });
      showAlert(
        `Created "${data.className}" starting today at ${data.session.startTime}.`,
        "success"
      );
      setTestCaseLogs((prev) => [
        {
          testCase: "teacher_clock_in",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: true,
          payload: data,
        },
        ...prev,
      ]);
      await Promise.all([fetchCronStatus(true), fetchTestCases()]);
    } catch (error: any) {
      const durationMs = Date.now() - startedAt;
      const errMsg =
        error?.response?.data?.message || "Failed to seed clock-in test case.";
      showAlert(errMsg, "error");
      setTestCaseLogs((prev) => [
        {
          testCase: "teacher_clock_in",
          durationMs,
          triggeredAt: new Date().toISOString(),
          ok: false,
          payload: error?.response?.data || { message: errMsg },
        },
        ...prev,
      ]);
    } finally {
      setSeedingCase(null);
    }
  };

  const toggleExpandedCase = (key: string) => {
    setExpandedCases((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSignOut = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      window.location.href = "/auth";
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="bg-slate-900 text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-800 animate-pulse" />
              <div className="h-5 w-48 bg-slate-800 rounded animate-pulse" />
            </div>
            <div className="h-8 w-36 bg-slate-800 rounded animate-pulse" />
          </div>
        </header>
        <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse"
              />
            ))}
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse"
              />
            ))}
          </div>
        </main>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">
            System Administrator Access Required
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            Your current account does not have System Administrator privileges to
            access the Cron Operations Console.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/dashboard/hub"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              <LayoutDashboard className="w-4 h-4" />
              Go to Hub Dashboard
            </Link>
            <button
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign In as Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stats = statusData?.stats;
  const jobs = statusData?.jobs || [];

  const getLatestRunForJob = (jobId: string): CronRunEntry | undefined =>
    executionLogs.find((entry) => entry.job === jobId);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Standalone Dark Slate Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold tracking-tight">
                  ClassHub Admin Console
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                  SYSTEM OPS
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Scheduled Cron Triggers &amp; System Health Monitor
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {statusData?.admin && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="font-medium text-slate-100">
                  {statusData.admin.name}
                </span>
                <span className="text-slate-400">({statusData.admin.email})</span>
              </div>
            )}

            <Link
              href="/dashboard/hub"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              Hub Dashboard
            </Link>

            <button
              onClick={() => {
                fetchCronStatus(true);
                fetchTestCases();
              }}
              disabled={refreshing || loadingTestCases || Boolean(runningJob)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  refreshing || loadingTestCases ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>

            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-xs font-medium text-rose-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Top Admin Console Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("cron")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === "cron"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <CalendarClock className="w-4 h-4" />
              Cron Jobs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("test_cases")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === "test_cases"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FlaskConical className="w-4 h-4" />
              Test Cases
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-100 text-indigo-700">
                4
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-500">
            {activeTab === "cron"
              ? "Monitor and manually execute scheduled system jobs."
              : "Seed realistic test data and verify AI grading & threshold automation."}
          </div>
        </div>

        {activeTab === "cron" ? (
          <>
            {/* System Snapshot KPIs & Environment Strip */}
        <section className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  Active Classes
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.activeClasses ?? 0}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Activity className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  Unpaid Invoices
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.unpaidInvoices ?? 0}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`rounded-xl border p-5 shadow-xs flex items-center justify-between ${
                (stats?.overdueInvoices ?? 0) > 0
                  ? "bg-rose-50/60 border-rose-200"
                  : "bg-white border-slate-200"
              }`}
            >
              <div>
                <p
                  className={`text-xs font-medium uppercase tracking-wider ${
                    (stats?.overdueInvoices ?? 0) > 0
                      ? "text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  Overdue Invoices
                </p>
                <p
                  className={`text-2xl font-bold mt-1 ${
                    (stats?.overdueInvoices ?? 0) > 0
                      ? "text-rose-700"
                      : "text-slate-900"
                  }`}
                >
                  {stats?.overdueInvoices ?? 0}
                </p>
              </div>
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  (stats?.overdueInvoices ?? 0) > 0
                    ? "bg-rose-100 text-rose-600"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  Pending Homework
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.pendingHomework ?? 0}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Server className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-medium text-slate-700">CRON_SECRET:</span>
                {statusData?.cronSecretConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                    <CheckCircle2 className="w-3 h-3" />
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                    <AlertTriangle className="w-3 h-3" />
                    Not Set
                  </span>
                )}
              </div>
              <div className="text-slate-400 hidden sm:block">|</div>
              <div>
                <span className="font-medium text-slate-700">Total Hubs:</span>{" "}
                {stats?.totalHubs ?? 0}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              <span>Last refreshed: {lastRefreshed || "Just now"}</span>
            </div>
          </div>
        </section>

        {/* Scheduled Cron Jobs Panel */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Scheduled Cron Jobs
              </h2>
              <p className="text-sm text-slate-600">
                Trigger individual background jobs or run the full maintenance
                sequence on demand.
              </p>
            </div>

            <button
              onClick={() => handleTriggerCron("all")}
              disabled={Boolean(runningJob)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {runningJob === "all" ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Running All Jobs...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Run All Jobs
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col gap-4">
            {jobs.map((job) => {
              const isThisRunning =
                runningJob === job.id || runningJob === "all";
              const latestRun = getLatestRunForJob(job.id);
              const categoryClass =
                CATEGORY_STYLES[job.category] ||
                "bg-slate-100 text-slate-700 border-slate-200";

              return (
                <div
                  key={job.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                >
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${categoryClass}`}
                      >
                        {job.category}
                      </span>
                      <h3 className="text-base font-bold text-slate-900">
                        {job.title}
                      </h3>
                      <code className="px-2 py-0.5 rounded bg-slate-900 text-slate-100 text-xs font-mono">
                        {job.method} {job.endpoint}
                      </code>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                        <CalendarClock className="w-3 h-3" />
                        {job.schedule} · {job.timezone}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">
                      {job.description}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center gap-3 shrink-0">
                    {latestRun && (
                      <div className="flex items-center justify-between gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            latestRun.ok ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {latestRun.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          {latestRun.httpStatus} {latestRun.ok ? "OK" : "Error"}
                        </span>
                        <span className="text-slate-500 font-mono">
                          {latestRun.durationMs} ms ·{" "}
                          {new Date(latestRun.triggeredAt).toLocaleTimeString()}
                        </span>
                      </div>
                    )}

                    <button
                      onClick={() => handleTriggerCron(job.id)}
                      disabled={Boolean(runningJob)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isThisRunning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Executing...
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          Trigger Now
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Execution Output Log */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-2.5">
              <Terminal className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-bold text-slate-900">
                Execution Output Log
              </h2>
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-200 text-slate-700">
                {executionLogs.length}
              </span>
            </div>

            {executionLogs.length > 0 && (
              <button
                onClick={() => setExecutionLogs([])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Log
              </button>
            )}
          </div>

          {executionLogs.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No cron jobs have been triggered in this session yet. Click{" "}
              <span className="font-semibold text-slate-700">Trigger Now</span>{" "}
              on any job above to inspect its live response payload.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {executionLogs.map((entry, index) => (
                <div
                  key={`${entry.job}-${entry.triggeredAt}-${index}`}
                  className="p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          entry.ok
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {entry.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        HTTP {entry.httpStatus}
                      </span>
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {entry.job}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        {entry.endpoint}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                      <span>{entry.durationMs} ms</span>
                      <span>
                        {new Date(entry.triggeredAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <pre className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                    {JSON.stringify(entry.result, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
          </>
        ) : (
          (() => {
            const sandbox = testCasesData?.sandbox || null;
            const agentCfg = testCasesData?.agentConfig || null;
            const sandboxLinks = testCasesData?.links || null;
            const maxStudents = sandbox?.studentCount || 10;

            const autoRuleReady = Boolean(
              sandbox &&
                agentCfg &&
                agentCfg.isEnabled &&
                agentCfg.canTriggerAutoGrading &&
                agentCfg.autoGradeEnabled &&
                (agentCfg.autoGradeClassIds === null ||
                  agentCfg.autoGradeClassIds.includes(sandbox.classId))
            );

            return (
              <div className="space-y-6">
                {/* Isolated Admin Sandbox Banner */}
                <section className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        {sandbox
                          ? `${sandbox.hubName} (#${sandbox.hubId})`
                          : "Admin QA Sandbox Hub"}
                      </h2>
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Isolated Sandbox · Other Hubs Untouched
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {sandbox ? (
                        <>
                          Target Class:{" "}
                          <span className="font-semibold text-slate-800">
                            {sandbox.className} (#{sandbox.classId})
                          </span>{" "}
                          ·{" "}
                          <span className="font-semibold text-slate-800">
                            {sandbox.studentCount} QA Students
                          </span>{" "}
                          · Owned exclusively by{" "}
                          <span className="font-semibold text-slate-800">
                            {statusData?.admin.email}
                          </span>
                          . Seeding runs{" "}
                          <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">
                            DELETE → INSERT
                          </code>{" "}
                          on static test records only.
                        </>
                      ) : (
                        "Loading isolated Admin QA Sandbox..."
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {sandboxLinks && (
                      <a
                        href={sandboxLinks.hubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        Open Sandbox Hub
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={fetchTestCases}
                      disabled={loadingTestCases}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          loadingTestCases ? "animate-spin" : ""
                        }`}
                      />
                      Refresh Config
                    </button>
                  </div>
                </section>

                {/* Expandable Test Cases Accordion */}
                <section className="space-y-4">
                  {/* TEST CASE 1 */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleExpandedCase("tc1")}
                      className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <span className="mt-0.5 sm:mt-0 text-slate-500">
                          {expandedCases.tc1 ? (
                            <ChevronDown className="w-5 h-5" />
                          ) : (
                            <ChevronRight className="w-5 h-5" />
                          )}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold shrink-0">
                          TC-01
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900">
                            Testing AI Auto-Grading
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Seed a fresh homework assignment with an Answer Key and
                            readable student submission images, then open AI Grading.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {tc1Result ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Seeded #{tc1Result.classHomeworkId}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                            2 Steps
                          </span>
                        )}
                      </div>
                    </button>

                    {expandedCases.tc1 && (
                      <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
                        {/* Child Row 1.1 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 1
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Quick Create Homework &amp; Submissions
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Creates a 4-question Calculus homework with Answer Key
                              and attaches readable sample worksheets (max{" "}
                              {maxStudents} enrolled).
                            </p>
                            {tc1Result && (
                              <p className="text-xs text-emerald-700 font-medium pt-1">
                                Created: <span className="font-semibold">{tc1Result.homeworkTitle}</span>{" "}
                                ({tc1Result.seededSubmissions} submitted /{" "}
                                {tc1Result.totalEnrolled} enrolled)
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                              <span>Submissions:</span>
                              <input
                                type="number"
                                min={1}
                                max={maxStudents}
                                value={tc1SubmissionCount}
                                onChange={(e) =>
                                  setTc1SubmissionCount(
                                    Math.max(
                                      1,
                                      Math.min(
                                        maxStudents,
                                        Number(e.target.value) || 1
                                      )
                                    )
                                  )
                                }
                                className="w-20 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </label>

                            <button
                              type="button"
                              disabled={!sandbox || Boolean(seedingCase)}
                              onClick={() =>
                                handleSeedTestCase(
                                  "ai_auto_grading",
                                  tc1SubmissionCount
                                )
                              }
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {seedingCase === "ai_auto_grading" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Seeding...
                                </>
                              ) : (
                                <>
                                  <Database className="w-4 h-4" />
                                  Seed Data
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Child Row 1.2 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 2
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Go to AI Grading
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              {tc1Result
                                ? `Open "${tc1Result.homeworkTitle}" and click "Auto-Grade All with AI" to test batch grading.`
                                : "Run Seed Data in Step 1 to generate a direct link to the newly created homework."}
                            </p>
                          </div>

                          <div className="shrink-0">
                            {tc1Result ? (
                              <a
                                href={tc1Result.links.gradingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                              >
                                <Sparkles className="w-4 h-4" />
                                Go to AI Grading
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-200 text-slate-500 text-sm font-medium cursor-not-allowed">
                                <Sparkles className="w-4 h-4" />
                                Go to AI Grading
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TEST CASE 2 */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleExpandedCase("tc2")}
                      className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <span className="mt-0.5 sm:mt-0 text-slate-500">
                          {expandedCases.tc2 ? (
                            <ChevronDown className="w-5 h-5" />
                          ) : (
                            <ChevronRight className="w-5 h-5" />
                          )}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-violet-50 text-violet-700 border border-violet-200 text-xs font-bold shrink-0">
                          TC-02
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900">
                            AI Auto-Trigger When Reaching N Submissions
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Configure threshold N in AI Agent Settings, seed N
                            submissions, and verify automatic AI grading &amp; alerts.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {autoRuleReady ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Rule ON (N = {agentCfg?.autoGradeThreshold})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Rule OFF
                          </span>
                        )}
                      </div>
                    </button>

                    {expandedCases.tc2 && (
                      <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
                        {/* Child Row 2.1 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 1
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Direct to AI Settings Page
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Enable{" "}
                              <span className="font-semibold">
                                Auto-Grade on N Submissions
                              </span>{" "}
                              in your Sandbox Hub&apos;s Automation tab and set
                              threshold N.
                            </p>
                            {sandbox && agentCfg && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                                <span
                                  className={`px-2 py-0.5 rounded border font-medium ${
                                    autoRuleReady
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  Admin Sandbox Rule:{" "}
                                  {autoRuleReady
                                    ? `ON (N=${agentCfg.autoGradeThreshold})`
                                    : "OFF"}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            {sandboxLinks && (
                              <a
                                href={sandboxLinks.aiSettingsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-medium transition-colors"
                              >
                                <Settings className="w-4 h-4 text-indigo-600" />
                                Open AI Settings
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Child Row 2.2 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 2
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Set N Submissions &amp; Seed Data
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Seeds N student submissions and invokes the real{" "}
                              <code className="px-1 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-[11px]">
                                checkAndTriggerAgentAutoGrading
                              </code>{" "}
                              hook.
                            </p>

                            {tc2Result?.autoTrigger && (
                              <div
                                className={`mt-2 px-3 py-2 rounded-lg border text-xs ${
                                  tc2Result.autoTrigger.triggered
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-amber-50 border-amber-200 text-amber-800"
                                }`}
                              >
                                <span className="font-bold">
                                  {tc2Result.autoTrigger.triggered
                                    ? tc2Result.autoTrigger.queued
                                      ? "Queued (Async):"
                                      : "Triggered:"
                                    : "Not Triggered:"}
                                </span>{" "}
                                {tc2Result.autoTrigger.reason}
                                {tc2JobStatus && (
                                  <span className="ml-2 inline-flex items-center gap-1.5 font-mono font-semibold">
                                    {(tc2JobStatus.status === "Queued" ||
                                      tc2JobStatus.status === "Running") && (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    )}
                                    <span>
                                      Job #{tc2JobStatus.jobId}: {tc2JobStatus.status}
                                      {tc2JobStatus.totalBatches
                                        ? ` (Batch ${Math.min(
                                            tc2JobStatus.totalBatches,
                                            (tc2JobStatus.completedBatches || 0) +
                                              (tc2JobStatus.failedBatches || 0)
                                          )}/${tc2JobStatus.totalBatches})`
                                        : ""}
                                    </span>
                                    {tc2JobStatus.status === "Completed" && (
                                      <span>
                                        (Graded: {tc2JobStatus.gradedCount}, Needs Review:{" "}
                                        {tc2JobStatus.needsReviewCount})
                                      </span>
                                    )}
                                    {tc2JobStatus.status === "Failed" &&
                                      tc2JobStatus.errorMessage && (
                                        <span className="text-rose-700">
                                          — {tc2JobStatus.errorMessage}
                                        </span>
                                      )}
                                  </span>
                                )}
                                {!tc2JobStatus && tc2Result.autoTrigger.runResult && (
                                  <span className="ml-2 font-mono">
                                    (Graded:{" "}
                                    {tc2Result.autoTrigger.runResult.gradedCount},
                                    Needs Review:{" "}
                                    {
                                      tc2Result.autoTrigger.runResult
                                        .needsReviewCount
                                    }
                                    )
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                              <span>N Submissions:</span>
                              <input
                                type="number"
                                min={1}
                                max={maxStudents}
                                value={tc2ThresholdCount}
                                onChange={(e) =>
                                  setTc2ThresholdCount(
                                    Math.max(
                                      1,
                                      Math.min(
                                        maxStudents,
                                        Number(e.target.value) || 1
                                      )
                                    )
                                  )
                                }
                                className="w-20 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                            </label>

                            <button
                              type="button"
                              disabled={!sandbox || Boolean(seedingCase)}
                              onClick={() =>
                                handleSeedTestCase(
                                  "ai_threshold_trigger",
                                  tc2ThresholdCount
                                )
                              }
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {seedingCase === "ai_threshold_trigger" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Seeding &amp; Running...
                                </>
                              ) : (
                                <>
                                  <Database className="w-4 h-4" />
                                  Seed Data
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Child Row 2.3 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 3
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Go and Check Results
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              {tc2Result
                                ? "Verify grades, Agent Activity Log, and in-app notifications across these 3 screens:"
                                : "Run Seed Data in Step 2 to unlock direct verification links."}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            {tc2Result ? (
                              <>
                                <a
                                  href={tc2Result.links.gradingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                                >
                                  <BookOpen className="w-3.5 h-3.5" />
                                  1. Graded Submissions
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <a
                                  href={tc2Result.links.activityLogUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                                >
                                  <Bot className="w-3.5 h-3.5" />
                                  2. AI Agent Activity Log
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <a
                                  href={tc2Result.links.notificationsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                                >
                                  <Bell className="w-3.5 h-3.5" />
                                  3. Notifications
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400 italic">
                                Waiting for Step 2 Seed Data...
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TEST CASE 3 */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleExpandedCase("tc3")}
                      className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <span className="mt-0.5 sm:mt-0 text-slate-500">
                          {expandedCases.tc3 ? (
                            <ChevronDown className="w-5 h-5" />
                          ) : (
                            <ChevronRight className="w-5 h-5" />
                          )}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold shrink-0">
                          TC-03
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900">
                            Recurring Invoice When Passing Class Term End
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Create a Monthly class whose Cycle 1 term has ended (4
                            students with paid Cycle 1 invoices), then trigger the
                            recurring invoices cron job.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {tc3Result ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            C1 Paid: {tc3Result.paidCycle1Count}/4 · C2:{" "}
                            {tc3Result.cycle2Count ?? 0}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                            3 Steps
                          </span>
                        )}
                      </div>
                    </button>

                    {expandedCases.tc3 && (
                      <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
                        {/* Child Row 3.1 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 1
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Create Term-Ended Class &amp; 4 Paid Invoices
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Deletes &amp; re-creates{" "}
                              <span className="font-semibold">
                                QA-102: Recurring Billing Sandbox
                              </span>{" "}
                              with Start Date ~1 month + 5 days ago and 4 paid Cycle
                              1 invoices (no Cycle 2 invoices yet).
                            </p>
                            {tc3Result && (
                              <p className="text-xs text-emerald-700 font-medium pt-0.5">
                                Active: <span className="font-semibold">{tc3Result.className}</span>{" "}
                                (Start: {tc3Result.startDate} · Paid C1:{" "}
                                {tc3Result.paidCycle1Count}/{tc3Result.enrolledCount} · C2
                                Invoices: {tc3Result.cycle2Count ?? 0})
                              </p>
                            )}
                          </div>

                          <div className="shrink-0">
                            <button
                              type="button"
                              disabled={!sandbox || Boolean(seedingCase)}
                              onClick={handleSeedRecurringTestCase}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {seedingCase === "recurring_invoice" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Seeding...
                                </>
                              ) : (
                                <>
                                  <Database className="w-4 h-4" />
                                  Seed Data
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Child Row 3.2 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 2
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Trigger Recurring Invoices Cron Job
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Executes{" "}
                              <code className="px-1 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-[11px]">
                                GET /api/cron/check_invoices
                              </code>{" "}
                              to generate Cycle 2 invoices for the ended term.
                            </p>
                            {tc3CronResult && (
                              <div
                                className={`mt-1.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
                                  tc3CronResult.ok
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-rose-50 border-rose-200 text-rose-800"
                                }`}
                              >
                                <span className="font-bold">
                                  HTTP {tc3CronResult.httpStatus}
                                </span>
                                <span className="font-mono">
                                  generatedCount:{" "}
                                  {(tc3CronResult.result as any)?.generatedCount ?? 0} ·{" "}
                                  {tc3CronResult.durationMs} ms
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="shrink-0">
                            <button
                              type="button"
                              disabled={!tc3Result || Boolean(runningJob) || Boolean(seedingCase)}
                              onClick={handleRunCheckInvoicesForTc3}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {runningJob === "tc3_check_invoices" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Running Cron...
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4" />
                                  Run check_invoices Cron
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Child Row 3.3 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 3
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Verify Generated Cycle 2 Invoices
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              {tc3Result
                                ? "Open the class Invoices page and filter between Cycle 1 (Paid) and Cycle 2 (Unpaid)."
                                : "Run Step 1 Seed Data first to generate the class invoices link."}
                            </p>
                          </div>

                          <div className="shrink-0">
                            {tc3Result ? (
                              <a
                                href={tc3Result.links.invoicesUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                              >
                                <Receipt className="w-4 h-4" />
                                Open Class Invoices
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-200 text-slate-500 text-sm font-medium cursor-not-allowed">
                                <Receipt className="w-4 h-4" />
                                Open Class Invoices
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TEST CASE 4 */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleExpandedCase("tc4")}
                      className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <span className="mt-0.5 sm:mt-0 text-slate-500">
                          {expandedCases.tc4 ? (
                            <ChevronDown className="w-5 h-5" />
                          ) : (
                            <ChevronRight className="w-5 h-5" />
                          )}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold shrink-0">
                          TC-04
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900">
                            Clock In for Teacher
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Create a class starting in the next 20 minutes (within the
                            30-min clock-in window) and open Class Schedule to verify
                            Face Biometric Clock-In.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${
                            testCasesData?.hasFaceRegistered
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          <ScanFace className="w-3.5 h-3.5" />
                          {testCasesData?.hasFaceRegistered
                            ? "Face ID Ready"
                            : "Face ID Not Registered"}
                        </span>
                        {tc4Result && (
                          <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-xs font-semibold font-mono">
                            {tc4Result.session.dayOfWeek} {tc4Result.session.startTime}–
                            {tc4Result.session.endTime}
                          </span>
                        )}
                      </div>
                    </button>

                    {expandedCases.tc4 && (
                      <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
                        {/* Child Row 4.1 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 1
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Create Class Starting in 20 Minutes
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Deletes &amp; re-creates{" "}
                              <span className="font-semibold">
                                QA-103: Teacher Clock-In Sandbox
                              </span>{" "}
                              scheduled today starting 20 minutes from now so Clock-In
                              is immediately enabled.
                            </p>
                            {tc4Result && (
                              <p className="text-xs text-sky-700 font-medium pt-0.5">
                                Scheduled:{" "}
                                <span className="font-semibold">
                                  {tc4Result.session.dayOfWeek} {tc4Result.session.startTime} –{" "}
                                  {tc4Result.session.endTime}
                                </span>{" "}
                                ({tc4Result.className})
                              </p>
                            )}
                          </div>

                          <div className="shrink-0">
                            <button
                              type="button"
                              disabled={!sandbox || Boolean(seedingCase)}
                              onClick={handleSeedClockInTestCase}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {seedingCase === "teacher_clock_in" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Seeding...
                                </>
                              ) : (
                                <>
                                  <Database className="w-4 h-4" />
                                  Seed Data
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Child Row 4.2 */}
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 2
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Go to Class Schedule &amp; Clock In
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Click today&apos;s{" "}
                              <span className="font-semibold">
                                QA-103: Teacher Clock-In Sandbox
                              </span>{" "}
                              block on the schedule and select{" "}
                              <span className="font-semibold">Clock In</span>.
                              {!testCasesData?.hasFaceRegistered &&
                                " (Register your Face ID first if not yet enrolled.)"}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            {sandboxLinks && (
                              <a
                                href={sandboxLinks.scheduleUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
                              >
                                <CalendarClock className="w-4 h-4" />
                                Open Class Schedule
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {tc4Result && (
                              <a
                                href={tc4Result.links.classUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors"
                              >
                                Open Class Details
                                <ExternalLink className="w-3 h-3 text-slate-400" />
                              </a>
                            )}
                            {!testCasesData?.hasFaceRegistered && sandboxLinks && (
                              <a
                                href={sandboxLinks.faceSecurityUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
                              >
                                <ScanFace className="w-3.5 h-3.5" />
                                Register Face ID
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Test Case 5: 15-Minute Pre-Class Telegram Online Link Dispatch */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    <div
                      onClick={() => toggleExpandedCase("tc5")}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleExpandedCase("tc5");
                        }
                      }}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 text-slate-500">
                          {expandedCases.tc5 ? (
                            <ChevronDown className="w-5 h-5" />
                          ) : (
                            <ChevronRight className="w-5 h-5" />
                          )}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-xs font-bold">
                              TC-05
                            </span>
                            <h3 className="text-base font-bold text-slate-900">
                              15-Min Pre-Class Telegram Online Link Dispatch
                            </h3>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Seeds an active class starting in 12 minutes with AutoSendOnlineLink enabled and triggers the Telegram link dispatcher cron job.
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-500 shrink-0">
                        {expandedCases.tc5 ? "Collapse" : "Expand"}
                      </span>
                    </div>

                    {expandedCases.tc5 && (
                      <div className="border-t border-slate-200 bg-slate-50/60 divide-y divide-slate-200">
                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 1
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Seed Online Class Starting in 12 Minutes
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Resets{" "}
                              <span className="font-semibold">
                                QA-104: Telegram Dispatch Sandbox
                              </span>{" "}
                              with a schedule starting 12 minutes from now and{" "}
                              <span className="font-semibold">AutoSendOnlineLink = 1</span>.
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <input
                              type="text"
                              value={tc5ChatId}
                              onChange={(e) => setTc5ChatId(e.target.value)}
                              placeholder="-100999888777"
                              className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg w-40"
                            />
                            <button
                              type="button"
                              onClick={handleSeedTelegramDispatchTestCase}
                              disabled={Boolean(seedingCase)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                            >
                              {seedingCase === "telegram_online_dispatch" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Seeding...
                                </>
                              ) : (
                                <>
                                  <Database className="w-4 h-4" />
                                  Seed Data
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="px-6 py-4 pl-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                                Step 2
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                Trigger send_online_links Cron &amp; Inspect Class
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              Generates a Jitsi room URL, dispatches it to Telegram (if token configured), and logs idempotently in{" "}
                              <code className="bg-slate-200/70 px-1 rounded">class_online_dispatch_log</code>.
                              {Boolean(tc5CronResult?.result) && (
                                <span className="ml-2 font-semibold text-slate-800">
                                  (Checked: {(tc5CronResult?.result as any)?.checkedCandidates ?? 0}, Sent:{" "}
                                  {(tc5CronResult?.result as any)?.sentCount ?? 0}, Skipped:{" "}
                                  {(tc5CronResult?.result as any)?.skippedCount ?? 0})
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <button
                              type="button"
                              onClick={handleRunSendOnlineLinksForTc5}
                              disabled={Boolean(runningJob) || Boolean(seedingCase)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                            >
                              {runningJob === "tc5_send_online_links" ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Running Cron...
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4" />
                                  Trigger send_online_links
                                </>
                              )}
                            </button>
                            {(tc5Result?.links?.classUrl || testCasesData?.existingSeeds?.tc5?.classUrl) && (
                              <a
                                href={tc5Result?.links?.classUrl || testCasesData?.existingSeeds?.tc5?.classUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors"
                              >
                                Open Class Details
                                <ExternalLink className="w-3 h-3 text-slate-400" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Test Case Execution Log */}
                <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                    <div className="flex items-center gap-2.5">
                      <Terminal className="w-4 h-4 text-slate-700" />
                      <h2 className="text-base font-bold text-slate-900">
                        Test Case Execution Log
                      </h2>
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-200 text-slate-700">
                        {testCaseLogs.length}
                      </span>
                    </div>

                    {testCaseLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTestCaseLogs([])}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Clear Log
                      </button>
                    )}
                  </div>

                  {testCaseLogs.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-slate-500">
                      No test cases seeded in this session yet. Expand any test
                      case above and click{" "}
                      <span className="font-semibold text-slate-700">
                        Seed Data
                      </span>
                      .
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {testCaseLogs.map((entry, idx) => (
                        <div
                          key={`${entry.testCase}-${entry.triggeredAt}-${idx}`}
                          className="p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                  entry.ok
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                }`}
                              >
                                {entry.ok ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5" />
                                )}
                                {entry.ok ? "Success" : "Error"}
                              </span>
                              <span className="font-mono text-sm font-semibold text-slate-900">
                                {entry.testCase}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                              <span>{entry.durationMs} ms</span>
                              <span>
                                {new Date(entry.triggeredAt).toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <pre className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                            {JSON.stringify(entry.payload, null, 2)}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            );
          })()
        )}
      </main>
    </div>
  );
}
