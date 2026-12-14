'use client';

import React, { useEffect, useState } from 'react';
import { X, Calendar, Clock, BookOpen, CalendarPlus, CalendarClock, Loader2, Send } from 'lucide-react';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import type { ClassData } from '@/types/ClassData';
import type { Schedule } from '@/types/Schedule';

export interface SelectedLeaveSession {
    classData: ClassData;
    session: Schedule;
    date: Date;
    dateStr: string;
}

interface LeaveRequestModalProps {
    isOpen: boolean;
    onClose: () => void;
    hubId: string;
    selectedSession: SelectedLeaveSession | null;
    onSuccess?: () => void;
}

export default function LeaveRequestModal({
    isOpen,
    onClose,
    hubId,
    selectedSession,
    onSuccess
}: LeaveRequestModalProps) {
    const { showAlert } = useAlert();
    const [reason, setReason] = useState('');
    const [compensationType, setCompensationType] = useState<'ExtendCycle' | 'MakeupSession'>('ExtendCycle');
    const [proposedMakeupDate, setProposedMakeupDate] = useState('');
    const [proposedMakeupStartTime, setProposedMakeupStartTime] = useState('');
    const [proposedMakeupEndTime, setProposedMakeupEndTime] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (isOpen && selectedSession) {
            setReason('');
            setCompensationType('ExtendCycle');
            setProposedMakeupDate('');
            setProposedMakeupStartTime(selectedSession.session.startTime || '');
            setProposedMakeupEndTime(selectedSession.session.endTime || '');
        }
    }, [isOpen, selectedSession]);

    if (!isOpen || !selectedSession) return null;

    const { classData, session, dateStr } = selectedSession;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reason.trim()) {
            showAlert('Please enter a reason for your leave request.', 'error');
            return;
        }

        setSubmitting(true);
        try {
            await api.post(`/hub/${hubId}/leave-requests`, {
                classId: Number(classData.id),
                leaveDate: dateStr,
                dayOfWeek: session.day,
                startTime: session.startTime,
                endTime: session.endTime,
                reason: reason.trim(),
                compensationType,
                proposedMakeupDate: compensationType === 'MakeupSession' && proposedMakeupDate ? proposedMakeupDate : null,
                proposedMakeupStartTime: compensationType === 'MakeupSession' && proposedMakeupStartTime ? proposedMakeupStartTime : null,
                proposedMakeupEndTime: compensationType === 'MakeupSession' && proposedMakeupEndTime ? proposedMakeupEndTime : null,
            });
            showAlert('Leave request submitted to Hub Owner!', 'success');
            onSuccess?.();
            onClose();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to submit leave request.', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />

            <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900">Teacher Leave Request</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Submit a session leave request to the Hub Owner</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
                    {/* Pre-filled Session Summary */}
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                            <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>{classData.name}</span>
                            {classData.subject && (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white text-blue-700 border border-blue-200">
                                    {classData.subject}
                                </span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-blue-800 pt-1">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                Leave Date: <strong>{dateStr}</strong> ({session.day})
                            </span>
                            <span className="inline-flex items-center gap-1.5 font-medium">
                                <Clock className="w-3.5 h-3.5 text-blue-600" />
                                Session Time: <strong>{session.startTime} - {session.endTime}</strong>
                            </span>
                        </div>
                    </div>

                    {/* Compensation Option */}
                    <div className="space-y-2.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                            Session Compensation Plan
                        </label>

                        <div className="grid grid-cols-1 gap-2.5">
                            <label
                                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                    compensationType === 'ExtendCycle'
                                        ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500/30'
                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="compensationType"
                                    value="ExtendCycle"
                                    checked={compensationType === 'ExtendCycle'}
                                    onChange={() => setCompensationType('ExtendCycle')}
                                    className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                                />
                                <div>
                                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                        <CalendarPlus className="w-4 h-4 text-indigo-600" />
                                        Extend Current Cycle (+1 Session)
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        When approved, the current billing cycle end date (and class end date) will automatically be extended by +1 scheduled session.
                                    </p>
                                </div>
                            </label>

                            <label
                                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                    compensationType === 'MakeupSession'
                                        ? 'bg-emerald-50/70 border-emerald-500 ring-1 ring-emerald-500/30'
                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="compensationType"
                                    value="MakeupSession"
                                    checked={compensationType === 'MakeupSession'}
                                    onChange={() => setCompensationType('MakeupSession')}
                                    className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                                />
                                <div>
                                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                        <CalendarClock className="w-4 h-4 text-emerald-600" />
                                        Propose Makeup Session (Optional)
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Optionally propose an alternative date and time slot for a makeup class.
                                    </p>
                                </div>
                            </label>
                        </div>
                    </div>

                    {/* Optional Makeup Inputs */}
                    {compensationType === 'MakeupSession' && (
                        <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                            <p className="text-xs font-bold text-emerald-900">Proposed Makeup Schedule (Optional)</p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Makeup Date</label>
                                    <input
                                        type="date"
                                        value={proposedMakeupDate}
                                        onChange={(e) => setProposedMakeupDate(e.target.value)}
                                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Start Time</label>
                                    <input
                                        type="time"
                                        value={proposedMakeupStartTime}
                                        onChange={(e) => setProposedMakeupStartTime(e.target.value)}
                                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">End Time</label>
                                    <input
                                        type="time"
                                        value={proposedMakeupEndTime}
                                        onChange={(e) => setProposedMakeupEndTime(e.target.value)}
                                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Reason */}
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                            Reason for Leave *
                        </label>
                        <textarea
                            rows={3}
                            required
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Enter your reason for requesting leave (e.g., family emergency, medical appointment)..."
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                        >
                            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            Submit Leave Request
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
