'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    X,
    Clock,
    Calendar,
    BookOpen,
    ScanFace,
    CheckCircle2,
    AlertTriangle,
    Loader2,
    UserCheck,
    Video,
    Copy,
    ExternalLink,
    Circle
} from 'lucide-react';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import FaceRecognitionAuth from '@/components/FaceSecurity/FaceRecognitionAuth';
import type { ClassData } from '@/types/ClassData';
import type { Schedule } from '@/types/Schedule';

export interface ClockInRecord {
    ClockInId: number;
    ClassId: number;
    TeacherUserId: number;
    SessionDate: string;
    SessionStartTime: string;
    SessionEndTime: string;
    ClockInTime: string;
    Status: 'OnTime' | 'Late';
    IsOnline?: number | boolean;
    MeetingProvider?: string | null;
    MeetingUrl?: string | null;
    RecordingUrl?: string | null;
    RecordingDurationSec?: number | null;
}

interface TeacherClockInModalProps {
    isOpen: boolean;
    onClose: () => void;
    hubId: string;
    classData: ClassData | null;
    session: Schedule | null;
    sessionDateStr: string | null;
    onSuccess?: () => void;
}

function formatCountdown(ms: number): string {
    const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const mins = totalMinutes % 60;
    if (days > 0) return `${days}d ${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
}

export default function TeacherClockInModal({
    isOpen,
    onClose,
    hubId,
    classData,
    session,
    sessionDateStr,
    onSuccess,
}: TeacherClockInModalProps) {
    const router = useRouter();
    const { showAlert } = useAlert();

    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [now, setNow] = useState(() => new Date());
    const [teacherInfo, setTeacherInfo] = useState<{
        userId: number;
        name: string;
        hasFaceRegistered: boolean;
        faceDescriptor: string | null;
    } | null>(null);
    const [clockIns, setClockIns] = useState<ClockInRecord[]>([]);
    const [isFaceAuthOpen, setIsFaceAuthOpen] = useState(false);
    const [openOnline, setOpenOnline] = useState(false);
    const [meetingProvider, setMeetingProvider] = useState<'jitsi' | 'custom'>('jitsi');
    const [customMeetingUrl, setCustomMeetingUrl] = useState('');

    // Live 1-second clock so the 30-minute window unlocks automatically in real time
    useEffect(() => {
        if (!isOpen) return;
        setNow(new Date());
        const timer = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(timer);
    }, [isOpen]);

    const fetchClockInStatus = useCallback(async () => {
        if (!isOpen || !hubId || !classData) return;
        setLoading(true);
        try {
            const res = await api.get(`/hub/${hubId}/clock-in?classId=${classData.id}`);
            setTeacherInfo(res.data?.teacher || null);
            setClockIns(res.data?.clockIns || []);
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to load clock-in status.', 'error');
        } finally {
            setLoading(false);
        }
    }, [isOpen, hubId, classData]);

    useEffect(() => {
        fetchClockInStatus();
    }, [fetchClockInStatus]);

    const existingClockIn = useMemo(() => {
        if (!session || !sessionDateStr || !teacherInfo) return null;
        return (
            clockIns.find(
                (c) =>
                    c.SessionDate === sessionDateStr &&
                    c.SessionStartTime.slice(0, 5) === session.startTime.slice(0, 5) &&
                    Number(c.TeacherUserId) === Number(teacherInfo.userId)
            ) || null
        );
    }, [clockIns, session, sessionDateStr, teacherInfo]);

    const windowState = useMemo(() => {
        if (!session || !sessionDateStr) {
            return { state: 'no_session' as const, canClockIn: false, opensAtLabel: '', remainingMs: 0 };
        }
        const startDt = new Date(`${sessionDateStr}T${session.startTime.slice(0, 5)}:00`);
        const endDt = new Date(`${sessionDateStr}T${session.endTime.slice(0, 5)}:00`);
        if (isNaN(startDt.getTime()) || isNaN(endDt.getTime())) {
            return { state: 'no_session' as const, canClockIn: false, opensAtLabel: '', remainingMs: 0 };
        }

        const windowOpen = new Date(startDt.getTime() - 30 * 60 * 1000);
        const opensAtLabel = windowOpen.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        if (now < windowOpen) {
            return {
                state: 'too_early' as const,
                canClockIn: false,
                opensAtLabel,
                remainingMs: windowOpen.getTime() - now.getTime(),
            };
        }
        if (now > endDt) {
            return { state: 'ended' as const, canClockIn: false, opensAtLabel, remainingMs: 0 };
        }
        return { state: 'open' as const, canClockIn: true, opensAtLabel, remainingMs: 0 };
    }, [session, sessionDateStr, now]);

    if (!isOpen || !classData) return null;

    const handleFaceVerified = async (distance?: number) => {
        setIsFaceAuthOpen(false);
        if (!session || !sessionDateStr) return;

        setSubmitting(true);
        try {
            const res = await api.post(`/hub/${hubId}/clock-in`, {
                classId: Number(classData.id),
                sessionDate: sessionDateStr,
                dayOfWeek: session.day,
                sessionStartTime: session.startTime,
                sessionEndTime: session.endTime,
                matchDistance: distance ?? null,
                openOnlineClass: openOnline,
                meetingProvider: openOnline ? meetingProvider : undefined,
                customMeetingUrl: openOnline && meetingProvider === 'custom' ? customMeetingUrl.trim() : undefined,
                timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
            });
            showAlert(res.data?.message || 'Clock-in recorded successfully!', 'success');
            await fetchClockInStatus();
            onSuccess?.();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to record clock-in.', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const customUrlInvalid =
        openOnline &&
        meetingProvider === 'custom' &&
        !/^https?:\/\//i.test(customMeetingUrl.trim());

    const isButtonEnabled =
        !loading &&
        !submitting &&
        !existingClockIn &&
        Boolean(teacherInfo?.hasFaceRegistered) &&
        windowState.canClockIn &&
        !customUrlInvalid;

    const handleCopyMeetingLink = async (url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            showAlert('Meeting link copied to clipboard.', 'success');
        } catch {
            showAlert('Failed to copy meeting link.', 'error');
        }
    };

    return (
        <>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />

                <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
                    {/* Header */}
                    <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
                        <div>
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <ScanFace className="w-5 h-5 text-indigo-600" />
                                Teacher Clock In
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">Face Biometric Session Attendance</p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    <div className="p-6 space-y-4">
                        {/* Class & Session Details */}
                        <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-sm text-indigo-950 flex items-center gap-1.5">
                                    <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
                                    {classData.name}
                                </span>
                                {classData.subject && (
                                    <span className="px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200 font-semibold text-[11px]">
                                        {classData.subject}
                                    </span>
                                )}
                            </div>

                            {session && sessionDateStr ? (
                                <div className="flex flex-wrap items-center gap-4 text-indigo-900 pt-1">
                                    <span className="inline-flex items-center gap-1.5 font-medium">
                                        <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                                        <strong>{sessionDateStr}</strong> ({session.day})
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 font-medium">
                                        <Clock className="w-3.5 h-3.5 text-indigo-600" />
                                        <strong>{session.startTime} - {session.endTime}</strong>
                                    </span>
                                </div>
                            ) : (
                                <p className="text-amber-700 font-medium pt-1">
                                    No scheduled session found for this class.
                                </p>
                            )}

                            <div className="text-[11px] text-indigo-700/80 pt-1 border-t border-indigo-200/60">
                                Current time: <span className="font-mono font-bold">{now.toLocaleTimeString()}</span>
                            </div>
                        </div>

                        {loading ? (
                            <div className="py-6 flex items-center justify-center text-xs text-slate-500 gap-2">
                                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                                Checking biometric &amp; schedule eligibility...
                            </div>
                        ) : existingClockIn ? (
                            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5 text-xs">
                                <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                    Already Clocked In ({existingClockIn.Status === 'OnTime' ? 'On Time' : 'Late'})
                                </div>
                                <p>
                                    Verified via Face Biometric at{' '}
                                    <strong>{new Date(existingClockIn.ClockInTime).toLocaleTimeString()}</strong>.
                                </p>

                                {Boolean(existingClockIn.IsOnline) && existingClockIn.MeetingUrl && (
                                    <div className="mt-2 p-3 rounded-lg bg-white border border-emerald-200 space-y-2">
                                        <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                                            <Video className="w-4 h-4 text-emerald-600" />
                                            Online Classroom Active
                                        </div>
                                        <p className="font-mono text-[11px] text-slate-600 break-all">{existingClockIn.MeetingUrl}</p>
                                        <div className="flex flex-wrap gap-2">
                                            <a
                                                href={existingClockIn.MeetingUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                                            >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                                Open Meeting
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => handleCopyMeetingLink(existingClockIn.MeetingUrl as string)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer"
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                                Copy Link
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onClose();
                                                    router.push(`/dashboard/hub/${hubId}/classes/${classData.id}/live/${existingClockIn.ClockInId}`);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                            >
                                                <Circle className="w-3 h-3 fill-current" />
                                                {existingClockIn.RecordingUrl ? 'Recording Studio' : 'Record & Save to Cloudinary'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {!teacherInfo?.hasFaceRegistered && (
                                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                                        <div className="flex items-center gap-1.5 font-bold">
                                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                            Face ID Not Registered
                                        </div>
                                        <p>You must register your Face ID before clocking in.</p>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onClose();
                                                router.push(`/dashboard/hub/${hubId}/teacher/face_security`);
                                            }}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                                        >
                                            <UserCheck className="w-3.5 h-3.5" />
                                            Register Face ID Now
                                        </button>
                                    </div>
                                )}

                                {windowState.state === 'too_early' && (
                                    <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs space-y-1">
                                        <p className="font-bold text-slate-900">Clock-In Window Not Open Yet</p>
                                        <p>
                                            Clock-in opens <strong>30 minutes</strong> before class starts (at{' '}
                                            <strong>{windowState.opensAtLabel}</strong>). Opens in{' '}
                                            <strong className="text-indigo-700">{formatCountdown(windowState.remainingMs)}</strong>.
                                        </p>
                                    </div>
                                )}

                                {windowState.state === 'ended' && (
                                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                                        <strong>Session Ended:</strong> This scheduled session has already ended.
                                    </div>
                                )}

                                {windowState.state === 'open' && teacherInfo?.hasFaceRegistered && (
                                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-1">
                                        <p className="font-bold">Clock-In Window Open</p>
                                        <p>On time within 15 minutes of class start; marked Late after 15 minutes.</p>
                                    </div>
                                )}

                                {windowState.state === 'open' && teacherInfo?.hasFaceRegistered && (
                                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2.5">
                                        <label className="flex items-center justify-between gap-3 cursor-pointer">
                                            <span className="flex items-center gap-1.5 font-bold text-slate-800">
                                                <Video className="w-4 h-4 text-indigo-600" />
                                                Open Online Classroom
                                            </span>
                                            <input
                                                type="checkbox"
                                                checked={openOnline}
                                                onChange={(e) => setOpenOnline(e.target.checked)}
                                                className="w-4 h-4 accent-indigo-600 cursor-pointer"
                                            />
                                        </label>
                                        {openOnline && (
                                            <div className="space-y-2 pt-1">
                                                <select
                                                    value={meetingProvider}
                                                    onChange={(e) => setMeetingProvider(e.target.value as 'jitsi' | 'custom')}
                                                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                >
                                                    <option value="jitsi">Instant Meeting Room (Jitsi · Free)</option>
                                                    <option value="custom">Custom Meeting Link (Google Meet / Zoom)</option>
                                                </select>
                                                {meetingProvider === 'custom' && (
                                                    <input
                                                        type="url"
                                                        value={customMeetingUrl}
                                                        onChange={(e) => setCustomMeetingUrl(e.target.value)}
                                                        placeholder="https://meet.google.com/xxx-xxxx-xxx"
                                                        className={`w-full px-2.5 py-2 rounded-lg border bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${customUrlInvalid ? 'border-rose-400' : 'border-slate-300'}`}
                                                    />
                                                )}
                                                <p className="text-[11px] text-slate-500">
                                                    A meeting link is created after Face ID verification and opens in a new tab.
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
                        >
                            Close
                        </button>
                        {!existingClockIn && (
                            <button
                                type="button"
                                disabled={!isButtonEnabled}
                                onClick={() => setIsFaceAuthOpen(true)}
                                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer"
                            >
                                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanFace className="w-4 h-4" />}
                                Clock In with Face ID
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {teacherInfo?.faceDescriptor && (
                <FaceRecognitionAuth
                    isOpen={isFaceAuthOpen}
                    onClose={() => setIsFaceAuthOpen(false)}
                    studentName={teacherInfo.name}
                    subjectLabel="teacher"
                    title="Teacher Clock-In Verification"
                    studentDescriptor={teacherInfo.faceDescriptor}
                    onAuthenticated={handleFaceVerified}
                />
            )}
        </>
    );
}
