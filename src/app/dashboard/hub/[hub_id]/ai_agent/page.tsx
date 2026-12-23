'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
    Bot,
    Shield,
    Sparkles,
    History,
    Save,
    Loader2,
    Calendar,
    BookOpen,
    Bell,
    BarChart3,
    Wand2,
    CalendarOff,
    Sun,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Send
} from 'lucide-react';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import LoadingState from '@/components/QueryState/LoadingState';

interface AgentConfig {
    agentName: string;
    isEnabled: boolean;
    canReadClassesSchedule: boolean;
    canReadHomework: boolean;
    canReadNotifications: boolean;
    canReadAttendanceGrades: boolean;
    canTriggerAutoGrading: boolean;
    canDraftLeaveRequest: boolean;
    canSendTelegramReminder: boolean;
    autoBriefingOnHubEnter: boolean;
    lastBriefingDate: string | null;
    autoGradeEnabled: boolean;
    autoGradeThreshold: number;
    autoGradeClassIds: number[] | null;
}

interface ScopedClass {
    classId: number;
    name: string;
    subject: string;
    status: string;
}

interface ActivityLog {
    logId: number;
    eventType: string;
    summary: string;
    status: 'Success' | 'Skipped' | 'Failed';
    createdDate: string;
}

interface GradingJobItem {
    jobId: number;
    classId: number;
    className: string;
    classHomeworkId: number;
    homeworkTitle: string;
    status: 'Queued' | 'Running' | 'Completed' | 'Skipped' | 'Failed';
    pendingCount: number;
    threshold: number | null;
    totalBatches?: number;
    completedBatches?: number;
    failedBatches?: number;
    queueProvider?: string;
    gradedCount: number;
    needsReviewCount: number;
    modelUsed: string | null;
    errorMessage: string | null;
    createdAt: string;
    completedAt: string | null;
}

type TabKey = 'permissions' | 'automation' | 'logs';

export default function TeacherAiAgentPage() {
    const { hub_id } = useParams();
    const { showAlert } = useAlert();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [activeTab, setActiveTab] = useState<TabKey>('permissions');

    const [config, setConfig] = useState<AgentConfig | null>(null);
    const [classes, setClasses] = useState<ScopedClass[]>([]);
    const [canGradeHomework, setCanGradeHomework] = useState(false);
    const [logs, setLogs] = useState<ActivityLog[]>([]);
    const [gradingJobs, setGradingJobs] = useState<GradingJobItem[]>([]);
    const [loadingLogs, setLoadingLogs] = useState(false);

    // Daily Briefing preview
    const [previewBriefing, setPreviewBriefing] = useState<any>(null);
    const [loadingBriefing, setLoadingBriefing] = useState(false);

    // Telegram personal link
    const [telegramUserId, setTelegramUserId] = useState('');
    const [telegramUsername, setTelegramUsername] = useState('');
    const [telegramConfigured, setTelegramConfigured] = useState(false);
    const [savingTelegramLink, setSavingTelegramLink] = useState(false);

    const fetchConfig = useCallback(async () => {
        if (!hub_id) return;
        setLoading(true);
        try {
            const res = await api.get(`/hub/${hub_id}/agent/config`);
            setConfig(res.data.config);
            setClasses(res.data.classes || []);
            setCanGradeHomework(Boolean(res.data.canGradeHomework));
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to load AI Agent settings.', 'error');
        } finally {
            setLoading(false);
        }
    }, [hub_id]);

    const fetchLogs = useCallback(async () => {
        if (!hub_id) return;
        setLoadingLogs(true);
        try {
            const [logsRes, jobsRes] = await Promise.all([
                api.get(`/hub/${hub_id}/agent/logs`),
                api.get(`/hub/${hub_id}/agent/grading_jobs?limit=10`).catch(() => ({ data: { jobs: [] } })),
            ]);
            setLogs(logsRes.data?.logs || []);
            setGradingJobs(jobsRes.data?.jobs || []);
        } catch {}
        finally {
            setLoadingLogs(false);
        }
    }, [hub_id]);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const tabParam = new URLSearchParams(window.location.search).get('tab');
            if (tabParam === 'permissions' || tabParam === 'automation' || tabParam === 'logs') {
                setActiveTab(tabParam);
            }
        }
    }, []);

    useEffect(() => {
        fetchConfig();
        fetchLogs();
        if (hub_id) {
            api.get(`/hub/${hub_id}/agent/telegram`)
                .then((res) => {
                    setTelegramUserId(res.data?.telegramUserId || '');
                    setTelegramUsername(res.data?.telegramUsername || '');
                    setTelegramConfigured(Boolean(res.data?.telegramConfigured));
                })
                .catch(() => {});
        }
    }, [fetchConfig, fetchLogs, hub_id]);

    // Auto-poll background AI grading jobs while any job is Queued or Running
    useEffect(() => {
        const hasActiveJob = gradingJobs.some(
            (j) => j.status === 'Queued' || j.status === 'Running'
        );
        if (!hasActiveJob || activeTab !== 'logs') return;
        const timer = setInterval(() => {
            fetchLogs();
        }, 3000);
        return () => clearInterval(timer);
    }, [gradingJobs, activeTab, fetchLogs]);

    const handleSaveTelegramLink = async () => {
        setSavingTelegramLink(true);
        try {
            const res = await api.put(`/hub/${hub_id}/agent/telegram`, {
                telegramUserId: telegramUserId.trim(),
                telegramUsername: telegramUsername.trim(),
            });
            setTelegramUserId(res.data?.telegramUserId || '');
            setTelegramUsername(res.data?.telegramUsername || '');
            showAlert('Telegram profile link saved!', 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to save Telegram link.', 'error');
        } finally {
            setSavingTelegramLink(false);
        }
    };

    const handleSaveConfig = async () => {
        if (!config) return;
        setSaving(true);
        try {
            const res = await api.put(`/hub/${hub_id}/agent/config`, config);
            setConfig(res.data.config);
            showAlert('AI Agent settings saved successfully!', 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to save settings.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handlePreviewBriefing = async () => {
        setLoadingBriefing(true);
        try {
            const res = await api.get(`/hub/${hub_id}/agent/briefing?force=true`);
            setPreviewBriefing(res.data);
            await fetchLogs();
        } catch {
            showAlert('Failed to generate Daily Briefing.', 'error');
        } finally {
            setLoadingBriefing(false);
        }
    };

    const toggleClassSelection = (classId: number) => {
        if (!config) return;
        const current = config.autoGradeClassIds;
        if (current === null) {
            // Switch from "All classes" to all except this one
            const next = classes.map((c) => c.classId).filter((id) => id !== classId);
            setConfig({ ...config, autoGradeClassIds: next });
        } else if (current.includes(classId)) {
            setConfig({ ...config, autoGradeClassIds: current.filter((id) => id !== classId) });
        } else {
            setConfig({ ...config, autoGradeClassIds: [...current, classId] });
        }
    };

    if (loading || !config) {
        return <LoadingState fullScreen message="Loading AI Agent settings..." />;
    }

    const permissionCards = [
        {
            key: 'canReadClassesSchedule' as const,
            title: 'Read Classes & Schedule',
            desc: "Allow the Agent to view your classes, weekly timetable, today's sessions, and leave/makeup schedules.",
            icon: Calendar,
            color: 'text-blue-600 bg-blue-50',
        },
        {
            key: 'canReadHomework' as const,
            title: 'Read Homework & Submissions',
            desc: 'Allow the Agent to check homework assignments, due dates, submission counts, and ungraded items.',
            icon: BookOpen,
            color: 'text-indigo-600 bg-indigo-50',
        },
        {
            key: 'canReadNotifications' as const,
            title: 'Read Hub Notifications',
            desc: 'Allow the Agent to summarize unread notifications, tuition alerts, and system updates.',
            icon: Bell,
            color: 'text-amber-600 bg-amber-50',
        },
        {
            key: 'canReadAttendanceGrades' as const,
            title: 'Read Attendance & Grades',
            desc: 'Allow the Agent to summarize student attendance rates and average homework grades.',
            icon: BarChart3,
            color: 'text-emerald-600 bg-emerald-50',
        },
        {
            key: 'canTriggerAutoGrading' as const,
            title: 'Trigger AI Auto-Grading',
            desc: canGradeHomework
                ? 'Allow the Agent to trigger Gemini batch grading on demand or when N submissions are reached.'
                : 'Your account does not have the GRADE_HOMEWORK permission in this hub.',
            icon: Wand2,
            color: 'text-purple-600 bg-purple-50',
            disabled: !canGradeHomework,
        },
        {
            key: 'canDraftLeaveRequest' as const,
            title: 'Draft Leave Requests via Chat',
            desc: 'Allow the Agent to prepare a leave request confirmation card for you to review before submitting to the Owner.',
            icon: CalendarOff,
            color: 'text-rose-600 bg-rose-50',
        },
        {
            key: 'canSendTelegramReminder' as const,
            title: 'Send Telegram Group Reminders',
            desc: 'Allow the Agent to send homework reminders (unsubmitted student lists) and online class links to your class Telegram groups.',
            icon: Send,
            color: 'text-sky-600 bg-sky-50',
        },
    ];

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-8 space-y-6">
            {/* Header */}
            <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
                        <Bot className="w-7 h-7 text-indigo-600" />
                        Personal AI Agent Settings
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Manage data access permissions, automation rules (Auto-Grading &amp; Daily Briefing), and Copilot activity logs.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={handleSaveConfig}
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors disabled:opacity-50 cursor-pointer self-start md:self-auto"
                >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Settings
                </button>
            </div>

            {/* Master Enable & Name Card */}
            <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 flex-1">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                        <Sparkles className="w-6 h-6 text-indigo-600" />
                    </div>
                    <div className="flex-1 max-w-sm">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Assistant Name
                        </label>
                        <input
                            type="text"
                            value={config.agentName}
                            onChange={(e) => setConfig({ ...config, agentName: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>
                </div>

                <label className="flex items-center gap-3 cursor-pointer select-none">
                    <span className="text-xs font-bold text-slate-700">
                        {config.isEnabled ? 'Agent Active' : 'Agent Disabled'}
                    </span>
                    <button
                        type="button"
                        onClick={() => setConfig({ ...config, isEnabled: !config.isEnabled })}
                        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer ${
                            config.isEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                        }`}
                    >
                        <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform shadow-xs ${
                                config.isEnabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                        />
                    </button>
                </label>
            </div>

            {/* Telegram Copilot Link Card */}
            <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4 flex-1">
                    <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
                        <Send className="w-5 h-5 text-sky-600" />
                    </div>
                    <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-2">
                            <h2 className="text-sm font-bold text-slate-900">Telegram Copilot Integration</h2>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    telegramConfigured
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                            >
                                {telegramConfigured ? 'Bot Token Active' : 'Bot Token Not Set'}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500">
                            Link your Telegram User ID to chat with {config.agentName} from Telegram (<code className="bg-slate-100 px-1 rounded">/link your@email.com</code> or <code className="bg-slate-100 px-1 rounded">/today</code>).
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        type="text"
                        value={telegramUserId}
                        onChange={(e) => setTelegramUserId(e.target.value)}
                        placeholder="Telegram User ID"
                        className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl w-40 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                        type="text"
                        value={telegramUsername}
                        onChange={(e) => setTelegramUsername(e.target.value)}
                        placeholder="@username (optional)"
                        className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl w-40 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                        type="button"
                        onClick={handleSaveTelegramLink}
                        disabled={savingTelegramLink}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white transition-colors disabled:opacity-50 cursor-pointer"
                    >
                        {savingTelegramLink ? 'Saving...' : 'Link Telegram'}
                    </button>
                </div>
            </div>

            {/* Tabs */}
            <div className="max-w-5xl mx-auto flex gap-2 bg-slate-200/70 p-1 rounded-xl w-fit">
                {[
                    { id: 'permissions' as const, label: 'Permissions & Tools', icon: Shield },
                    { id: 'automation' as const, label: 'Automation Rules', icon: Sparkles },
                    { id: 'logs' as const, label: 'Activity Log', icon: History },
                ].map(({ id, label, icon: Icon }) => (
                    <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            activeTab === id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Icon className="w-4 h-4" />
                        {label}
                    </button>
                ))}
            </div>

            {/* Tab 1: Permissions & Tools */}
            {activeTab === 'permissions' && (
                <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
                    {permissionCards.map((item) => {
                        const Icon = item.icon;
                        const checked = Boolean(config[item.key]) && !item.disabled;
                        return (
                            <div
                                key={item.key}
                                className={`bg-white rounded-2xl border p-5 flex items-start justify-between gap-4 transition-all ${
                                    checked ? 'border-indigo-200 shadow-xs' : 'border-slate-200 opacity-85'
                                }`}
                            >
                                <div className="flex items-start gap-3.5">
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
                                        <Icon className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">{item.desc}</p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    disabled={item.disabled}
                                    onClick={() => setConfig({ ...config, [item.key]: !config[item.key] })}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                                        checked ? 'bg-emerald-500' : 'bg-slate-200'
                                    }`}
                                >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                                            checked ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Tab 2: Automation Rules */}
            {activeTab === 'automation' && (
                <div className="max-w-5xl mx-auto space-y-5">
                    {/* Rule 1: Daily Briefing */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                    <Sun className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">Daily Briefing on Hub Entry</h3>
                                    <p className="text-xs text-slate-500 mt-1">
                                        Automatically display a summary card of today&apos;s classes, unread notifications, and pending homework once per day when entering the hub.
                                    </p>
                                    {config.lastBriefingDate && (
                                        <p className="text-[11px] text-slate-400 mt-1">
                                            Last shown: <span className="font-mono">{config.lastBriefingDate}</span>
                                        </p>
                                    )}
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setConfig({ ...config, autoBriefingOnHubEnter: !config.autoBriefingOnHubEnter })}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                    config.autoBriefingOnHubEnter ? 'bg-emerald-500' : 'bg-slate-200'
                                }`}
                            >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                                        config.autoBriefingOnHubEnter ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                />
                            </button>
                        </div>

                        <div className="pt-2 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={handlePreviewBriefing}
                                disabled={loadingBriefing}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                            >
                                {loadingBriefing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sun className="w-3.5 h-3.5" />}
                                Preview Today&apos;s Briefing
                            </button>
                        </div>

                        {previewBriefing && (
                            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                                <p className="font-bold text-slate-900">
                                    Briefing {previewBriefing.dayOfWeek} ({previewBriefing.date})
                                </p>
                                <p>Today&apos;s classes: <strong>{previewBriefing.todayClasses?.length || 0}</strong></p>
                                <p>Unread notifications: <strong>{previewBriefing.unreadNotifications?.count || 0}</strong></p>
                                <p>Assignments pending grading: <strong>{previewBriefing.ungradedHomeworks?.length || 0}</strong></p>
                            </div>
                        )}
                    </div>

                    {/* Rule 2: Auto-Grading Threshold N */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                                    <Wand2 className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">Auto-Trigger AI Grading at N Submissions</h3>
                                    <p className="text-xs text-slate-500 mt-1">
                                        Whenever a student submits homework, the Agent checks if ungraded submissions for that assignment (with an Answer Key) reach threshold <strong>N</strong>, then automatically runs Gemini batch grading and notifies you.
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setConfig({ ...config, autoGradeEnabled: !config.autoGradeEnabled })}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                    config.autoGradeEnabled ? 'bg-emerald-500' : 'bg-slate-200'
                                }`}
                            >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                                        config.autoGradeEnabled ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Ungraded Submission Threshold (N = 1..50)
                                </label>
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={config.autoGradeThreshold}
                                    onChange={(e) =>
                                        setConfig({
                                            ...config,
                                            autoGradeThreshold: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                                        })
                                    }
                                    className="w-36 px-3.5 py-2 text-sm font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label className="text-xs font-bold text-slate-700">Apply to Classes</label>
                                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={config.autoGradeClassIds === null}
                                            onChange={(e) =>
                                                setConfig({
                                                    ...config,
                                                    autoGradeClassIds: e.target.checked
                                                        ? null
                                                        : classes.map((c) => c.classId),
                                                })
                                            }
                                            className="rounded border-slate-300 text-indigo-600"
                                        />
                                        All Classes ({classes.length})
                                    </label>
                                </div>

                                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                                    {classes.map((cls) => {
                                        const isChecked =
                                            config.autoGradeClassIds === null ||
                                            config.autoGradeClassIds.includes(cls.classId);
                                        return (
                                            <label
                                                key={cls.classId}
                                                className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => toggleClassSelection(cls.classId)}
                                                    className="rounded border-slate-300 text-indigo-600"
                                                />
                                                <span className="font-semibold text-slate-800">{cls.name}</span>
                                                <span className="text-slate-400">({cls.subject})</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Tab 3: Activity Log */}
            {activeTab === 'logs' && (
                <div className="max-w-5xl mx-auto space-y-5">
                    {gradingJobs.length > 0 && (
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                                <h3 className="text-sm font-bold text-slate-900">Background AI Grading Jobs</h3>
                                <span className="text-[11px] font-medium text-slate-400">
                                    Auto-updates while jobs are running
                                </span>
                            </div>
                            <div className="divide-y divide-slate-100">
                                {gradingJobs.map((job) => (
                                    <div key={job.jobId} className="px-5 py-3 flex items-center justify-between gap-4">
                                        <div className="space-y-0.5 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-[11px] font-mono font-bold text-slate-600">
                                                    Job #{job.jobId}
                                                </span>
                                                <span className="text-xs font-bold text-slate-900 truncate">
                                                    {job.homeworkTitle}
                                                </span>
                                                <span className="text-[11px] text-slate-400">
                                                    ({job.className})
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-slate-500">
                                                Pending: {job.pendingCount}
                                                {job.threshold ? ` / Threshold: ${job.threshold}` : ''}
                                                {job.totalBatches ? ` · Batch ${Math.min(job.totalBatches, (job.completedBatches || 0) + (job.failedBatches || 0))}/${job.totalBatches}` : ''}
                                                {job.queueProvider ? ` · ${job.queueProvider === 'vercel_queue' ? 'Vercel Queue' : 'Local Queue'}` : ''}
                                                {job.status === 'Completed' && ` · Graded: ${job.gradedCount}, Needs Review: ${job.needsReviewCount}`}
                                                {job.errorMessage && ` · ${job.errorMessage}`}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0">
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                                    job.status === 'Completed'
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : job.status === 'Running' || job.status === 'Queued'
                                                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                                        : job.status === 'Skipped'
                                                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                }`}
                                            >
                                                {(job.status === 'Queued' || job.status === 'Running') && (
                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                )}
                                                {job.status}
                                            </span>
                                            <span className="text-[11px] text-slate-400 whitespace-nowrap">
                                                {new Date(job.createdAt).toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Agent Activity Log</h3>
                        <button
                            type="button"
                            onClick={fetchLogs}
                            disabled={loadingLogs}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                            Refresh
                        </button>
                    </div>

                    {logs.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                            No agent activity recorded yet.
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {logs.map((log) => (
                                <div key={log.logId} className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70">
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                {log.eventType}
                                            </span>
                                            {log.status === 'Success' && (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                                    <CheckCircle2 className="w-3.5 h-3.5" /> Success
                                                </span>
                                            )}
                                            {log.status === 'Skipped' && (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                                    <AlertTriangle className="w-3.5 h-3.5" /> Skipped
                                                </span>
                                            )}
                                            {log.status === 'Failed' && (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                                                    <XCircle className="w-3.5 h-3.5" /> Failed
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-700">{log.summary}</p>
                                    </div>
                                    <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                                        {new Date(log.createdDate).toLocaleString()}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                    </div>
                </div>
            )}
        </div>
    );
}
