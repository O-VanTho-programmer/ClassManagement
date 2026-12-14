'use client';

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import api from "@/lib/axios";
import { useAlert } from "@/components/AlertProvider/AlertContext";
import LoadingState from "@/components/QueryState/LoadingState";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";

interface ScheduleSlot {
  day: string;
  startTime: string;
  endTime: string;
}

interface RecentClockIn {
  clockInId: number;
  sessionDate: string;
  sessionStartTime: string;
  sessionEndTime: string;
  clockInTime: string;
  status: "OnTime" | "Late";
  isOnline?: boolean;
  meetingUrl?: string | null;
  recordingUrl?: string | null;
  recordingDurationSec?: number | null;
}

interface ClassClockInSummary {
  classId: number;
  className: string;
  subject: string;
  status: string;
  startDate: string;
  studentCount: number;
  schedule: ScheduleSlot[];
  timesOfClockIn: number;
  onTimeCount: number;
  lateCount: number;
  totalDaysPassed: number;
  recentClockIns: RecentClockIn[];
}

interface TeacherClockInSummary {
  userId: number;
  name: string;
  email: string;
  hubRole: string;
  hasFaceRegistered: boolean;
  totalClasses: number;
  totalClockIns: number;
  onTimeCount: number;
  lateCount: number;
  totalDaysPassed: number;
  classes: ClassClockInSummary[];
}

interface SummaryResponse {
  status: string;
  isOwnerView: boolean;
  summary: {
    totalTeachers: number;
    totalClasses: number;
    totalClockIns: number;
    totalDaysPassed: number;
  };
  teachers: TeacherClockInSummary[];
}

function getRatioBadgeStyle(clockIns: number, passed: number): string {
  if (passed === 0) {
    return "bg-slate-100 text-slate-700 border-slate-200";
  }
  const rate = clockIns / passed;
  if (rate >= 0.8) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (rate >= 0.5) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-rose-50 text-rose-700 border-rose-200";
}

function getProgressBarColor(clockIns: number, passed: number): string {
  if (passed === 0) return "bg-slate-400";
  const rate = clockIns / passed;
  if (rate >= 0.8) return "bg-emerald-500";
  if (rate >= 0.5) return "bg-amber-500";
  return "bg-rose-500";
}

export default function TeacherClockInAttendancePage() {
  const { hub_id } = useParams();
  const { showAlert } = useAlert();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedTeachers, setExpandedTeachers] = useState<
    Record<number, boolean>
  >({});
  const [watchRecordingUrl, setWatchRecordingUrl] = useState<string | null>(null);

  const fetchSummary = useCallback(
    async (isRefresh = false) => {
      if (!hub_id) return;
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        const res = await api.get<SummaryResponse>(
          `/hub/${hub_id}/teacher_clock_in_summary`
        );
        setData(res.data);

        // Expand the first teacher by default on initial load
        if (!isRefresh && res.data?.teachers?.length > 0) {
          setExpandedTeachers((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            return { [res.data.teachers[0].userId]: true };
          });
        }
      } catch (err: any) {
        showAlert(
          err?.response?.data?.message ||
            "Failed to load teacher clock-in attendance.",
          "error"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hub_id, showAlert]
  );

  useEffect(() => {
    fetchSummary(false);
  }, [fetchSummary]);

  const filteredTeachers = useMemo(() => {
    const teachers = data?.teachers || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return teachers;

    return teachers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.classes.some((c) => c.className.toLowerCase().includes(q))
    );
  }, [data, searchTerm]);

  const toggleTeacher = (userId: number) => {
    setExpandedTeachers((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  if (loading) {
    return (
      <LoadingState
        fullScreen
        message="Loading teacher clock-in attendance..."
      />
    );
  }

  const summary = data?.summary || {
    totalTeachers: 0,
    totalClasses: 0,
    totalClockIns: 0,
    totalDaysPassed: 0,
  };
  const overallPercent =
    summary.totalDaysPassed > 0
      ? Math.round((summary.totalClockIns / summary.totalDaysPassed) * 100)
      : 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <Link
            href={`/dashboard/hub/${hub_id}/teacher`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Teacher Management
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              Teacher Clock-In Attendance
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              {data?.isOwnerView
                ? "Owner View · All Teachers"
                : "My Teaching Attendance"}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            Track teacher biometric clock-in attendance across assigned classes
            against scheduled sessions passed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchSummary(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-700 shadow-2xs transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Teachers Tracked
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summary.totalTeachers}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Assigned Classes
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summary.totalClasses}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Clock-Ins
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summary.totalClockIns}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Overall Attendance
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summary.totalClockIns}/{summary.totalDaysPassed}{" "}
              <span className="text-sm font-semibold text-slate-500">
                ({overallPercent}%)
              </span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by teacher name, email, or class name..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <span className="text-xs text-slate-500">
          Click a teacher row to expand class clock-in breakdown.
        </span>
      </div>

      {/* Expandable Teacher -> Classes Accordion */}
      {filteredTeachers.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          No matching teachers found.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTeachers.map((teacher) => {
            const isExpanded = Boolean(expandedTeachers[teacher.userId]);
            const teacherRate =
              teacher.totalDaysPassed > 0
                ? Math.round(
                    (teacher.totalClockIns / teacher.totalDaysPassed) * 100
                  )
                : 0;
            const teacherRatioStyle = getRatioBadgeStyle(
              teacher.totalClockIns,
              teacher.totalDaysPassed
            );

            return (
              <div
                key={teacher.userId}
                className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
              >
                {/* Parent Row: Teacher Name */}
                <button
                  type="button"
                  onClick={() => toggleTeacher(teacher.userId)}
                  className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-slate-500 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </span>

                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                      {teacher.name.charAt(0).toUpperCase()}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-900 truncate">
                          {teacher.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {teacher.hubRole}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            teacher.hasFaceRegistered
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          <ScanFace className="w-3 h-3" />
                          {teacher.hasFaceRegistered
                            ? "Face ID Ready"
                            : "No Face ID"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {teacher.email} · {teacher.totalClasses} class
                        {teacher.totalClasses === 1 ? "" : "es"}
                      </p>
                    </div>
                  </div>

                  {/* Right Summary Ratio */}
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="text-right hidden sm:block">
                      <p className="text-[11px] text-slate-400 font-medium">
                        On-Time: {teacher.onTimeCount} · Late:{" "}
                        {teacher.lateCount}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold font-mono ${teacherRatioStyle}`}
                    >
                      {teacher.totalClockIns} / {teacher.totalDaysPassed}
                      <span className="font-sans font-semibold">
                        ({teacherRate}%)
                      </span>
                    </span>
                  </div>
                </button>

                {/* Children Rows: Assigned Classes */}
                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/70">
                    {teacher.classes.length === 0 ? (
                      <div className="px-6 py-8 pl-14 text-sm text-slate-500 italic">
                        No classes assigned to this teacher yet.
                      </div>
                    ) : (
                      <>
                        {/* Column Header Strip */}
                        <div className="hidden md:grid md:grid-cols-12 gap-4 px-6 py-2.5 pl-14 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <div className="col-span-4">Class Name</div>
                          <div className="col-span-4">Schedule</div>
                          <div className="col-span-2">Students</div>
                          <div className="col-span-2 text-right">
                            Clock-In / Days Passed
                          </div>
                        </div>

                        <div className="divide-y divide-slate-200">
                          {teacher.classes.map((cls) => {
                            const clsRate =
                              cls.totalDaysPassed > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      (cls.timesOfClockIn /
                                        cls.totalDaysPassed) *
                                        100
                                    )
                                  )
                                : 0;
                            const clsRatioStyle = getRatioBadgeStyle(
                              cls.timesOfClockIn,
                              cls.totalDaysPassed
                            );
                            const barColor = getProgressBarColor(
                              cls.timesOfClockIn,
                              cls.totalDaysPassed
                            );

                            return (
                              <div
                                key={cls.classId}
                                className="px-6 py-4 md:pl-14 grid grid-cols-1 md:grid-cols-12 gap-4 items-center hover:bg-white transition-colors"
                              >
                                {/* Class Name */}
                                <div className="md:col-span-4 min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Link
                                      href={`/dashboard/hub/${hub_id}/classes/${cls.classId}`}
                                      className="text-sm font-bold text-indigo-700 hover:text-indigo-900 hover:underline truncate"
                                    >
                                      {cls.className}
                                    </Link>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                        cls.status === "Active"
                                          ? "bg-emerald-100 text-emerald-700"
                                          : "bg-slate-200 text-slate-600"
                                      }`}
                                    >
                                      {cls.status}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    {cls.subject || "General"} · Started{" "}
                                    {cls.startDate || "N/A"}
                                  </p>
                                </div>

                                {/* Schedule */}
                                <div className="md:col-span-4 flex flex-wrap gap-1.5">
                                  {cls.schedule.length === 0 ? (
                                    <span className="text-xs text-slate-400 italic">
                                      No schedule set
                                    </span>
                                  ) : (
                                    cls.schedule.map((slot, idx) => (
                                      <span
                                        key={idx}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700"
                                      >
                                        <CalendarClock className="w-3.5 h-3.5 text-indigo-500" />
                                        {slot.day} · {slot.startTime} -{" "}
                                        {slot.endTime}
                                      </span>
                                    ))
                                  )}
                                </div>

                                {/* Number of Students */}
                                <div className="md:col-span-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                  <Users className="w-4 h-4 text-slate-400" />
                                  <span>
                                    {cls.studentCount} student
                                    {cls.studentCount === 1 ? "" : "s"}
                                  </span>
                                </div>

                                {/* Right: timesOfClockIn / TotalDayPassed */}
                                <div className="md:col-span-2 flex flex-col md:items-end gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold font-mono ${clsRatioStyle}`}
                                  >
                                    {cls.timesOfClockIn} / {cls.totalDaysPassed}
                                    <span className="font-sans font-semibold">
                                      ({clsRate}%)
                                    </span>
                                  </span>
                                  <div className="w-28 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${barColor}`}
                                      style={{ width: `${clsRate}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] text-slate-500">
                                    On-Time: {cls.onTimeCount} · Late:{" "}
                                    {cls.lateCount}
                                  </span>
                                  {cls.recentClockIns
                                    .filter((r) => r.isOnline || r.recordingUrl)
                                    .slice(0, 2)
                                    .map((r) => (
                                      <div
                                        key={r.clockInId}
                                        className="flex flex-wrap md:justify-end gap-1.5"
                                      >
                                        {r.meetingUrl && (
                                          <a
                                            href={r.meetingUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold hover:bg-indigo-100"
                                          >
                                            Open Meeting {r.sessionDate.slice(5)}
                                          </a>
                                        )}
                                        <Link
                                          href={`/dashboard/hub/${hub_id}/classes/${cls.classId}/live/${r.clockInId}`}
                                          className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold hover:bg-rose-100"
                                        >
                                          Recorder
                                        </Link>
                                        {r.recordingUrl && (
                                          <button
                                            type="button"
                                            onClick={() => setWatchRecordingUrl(r.recordingUrl as string)}
                                            className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700 cursor-pointer"
                                          >
                                            Watch Recording
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {watchRecordingUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/60"
            onClick={() => setWatchRecordingUrl(null)}
          />
          <div className="relative bg-white rounded-xl shadow-2xl max-w-3xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 text-sm">Class Recording</h4>
              <button
                type="button"
                onClick={() => setWatchRecordingUrl(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
            <video
              src={watchRecordingUrl}
              controls
              autoPlay
              className="w-full max-h-[70vh] rounded-lg bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
