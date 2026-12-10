'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    FileText,
    Clock,
    CheckCircle2,
    XCircle,
    Calendar,
    CalendarPlus,
    CalendarClock,
    Search,
    Check,
    X,
    Loader2,
    BookOpen,
    ArrowRight
} from 'lucide-react';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import HeaderAvatar from '@/components/HeaderAvatar/HeaderAvatar';
import LoadingState from '@/components/QueryState/LoadingState';

interface LeaveRequestItem {
    LeaveRequestId: number;
    HubId: number;
    ClassId: number;
    TeacherUserId: number;
    LeaveDate: string;
    DayOfWeek: string;
    StartTime: string;
    EndTime: string;
    Reason: string;
    CompensationType: 'ExtendCycle' | 'MakeupSession';
    ProposedMakeupDate: string | null;
    ProposedMakeupStartTime: string | null;
    ProposedMakeupEndTime: string | null;
    AffectedCycleNumber: number | null;
    ExtendedDays: number;
    Status: 'Pending' | 'Approved' | 'Rejected';
    ReviewNote: string | null;
    ReviewedAt: string | null;
    CreatedDate: string;
    ClassName: string;
    Subject: string;
    TeacherName: string;
    TeacherEmail: string;
    ReviewerName: string | null;
}

type StatusFilter = 'All' | 'Pending' | 'Approved' | 'Rejected';

export default function RequestFormPage() {
    const { hub_id } = useParams();
    const router = useRouter();
    const { showAlert } = useAlert();

    const [loading, setLoading] = useState(true);
    const [isOwner, setIsOwner] = useState(false);
    const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
    const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });

    const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
    const [searchTerm, setSearchTerm] = useState('');

    // Review Modal State (Owner only)
    const [reviewModal, setReviewModal] = useState<{
        item: LeaveRequestItem;
        decision: 'Approved' | 'Rejected';
    } | null>(null);
    const [reviewNote, setReviewNote] = useState('');
    const [submittingReview, setSubmittingReview] = useState(false);

    const fetchRequests = useCallback(async () => {
        if (!hub_id) return;
        setLoading(true);
        try {
            const res = await api.get(`/hub/${hub_id}/leave-requests`);
            setIsOwner(Boolean(res.data?.isOwner));
            setRequests(res.data?.requests || []);
            setStats(res.data?.stats || { total: 0, pending: 0, approved: 0, rejected: 0 });
        } catch (err: any) {
            console.error('Failed to load leave requests:', err);
            showAlert(err?.response?.data?.message || 'Failed to load request forms.', 'error');
        } finally {
            setLoading(false);
        }
    }, [hub_id]);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    const filteredRequests = useMemo(() => {
        return requests.filter((r) => {
            if (statusFilter !== 'All' && r.Status !== statusFilter) return false;
            if (searchTerm.trim()) {
                const q = searchTerm.toLowerCase();
                return (
                    r.TeacherName.toLowerCase().includes(q) ||
                    r.ClassName.toLowerCase().includes(q) ||
                    r.Reason.toLowerCase().includes(q) ||
                    r.LeaveDate.includes(q)
                );
            }
            return true;
        });
    }, [requests, statusFilter, searchTerm]);

    const handleConfirmReview = async () => {
        if (!reviewModal) return;
        setSubmittingReview(true);
        try {
            const res = await api.patch(`/hub/${hub_id}/leave-requests/${reviewModal.item.LeaveRequestId}`, {
                status: reviewModal.decision,
                reviewNote: reviewNote.trim() || null,
            });
            const data = res.data;
            let msg = `Đã ${reviewModal.decision === 'Approved' ? 'chấp nhận' : 'từ chối'} đơn xin nghỉ phép.`;
            if (reviewModal.decision === 'Approved' && data.extendedDays > 0) {
                msg += ` Cycle ${data.affectedCycleNumber} đã được gia hạn thêm +${data.extendedDays} ngày.`;
            }
            showAlert(msg, 'success');
            setReviewModal(null);
            setReviewNote('');
            await fetchRequests();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to review request.', 'error');
        } finally {
            setSubmittingReview(false);
        }
    };

    if (loading) {
        return <LoadingState fullScreen message="Loading request forms..." />;
    }

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-8 space-y-6">
            {/* Header */}
            <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
                        <FileText className="w-7 h-7 text-indigo-600" />
                        Request Form — Teacher Leave Management
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        {isOwner
                            ? 'Review teacher leave requests, approve schedule extensions, and manage makeup sessions.'
                            : 'Track the status of your submitted leave requests and schedule adjustments.'}
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => router.push(`/dashboard/hub/${hub_id}/class_schedule`)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors cursor-pointer self-start md:self-auto"
                >
                    <Calendar className="w-4 h-4" />
                    <span>Go to Class Schedule</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                </button>
            </div>

            {/* KPI Cards */}
            <div className="max-w-7xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Requests</p>
                    <p className="text-2xl font-extrabold text-slate-900 mt-1">{stats.total}</p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Pending Review</p>
                    <p className="text-2xl font-extrabold text-amber-700 mt-1">{stats.pending}</p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Approved</p>
                    <p className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.approved}</p>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-600">Rejected</p>
                    <p className="text-2xl font-extrabold text-rose-700 mt-1">{stats.rejected}</p>
                </div>
            </div>

            {/* Filter Toolbar + Table */}
            <div className="max-w-7xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                        {(['All', 'Pending', 'Approved', 'Rejected'] as StatusFilter[]).map((tab) => (
                            <button
                                key={tab}
                                type="button"
                                onClick={() => setStatusFilter(tab)}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    statusFilter === tab
                                        ? 'bg-white text-indigo-700 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {tab}
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search teacher, class, reason..."
                            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>
                </div>

                {filteredRequests.length === 0 ? (
                    <div className="py-16 text-center text-slate-400">
                        <FileText className="w-12 h-12 mx-auto mb-3 text-slate-200" />
                        <p className="text-base font-semibold text-slate-600">No Leave Requests Found</p>
                        <p className="text-xs mt-1">
                            Teachers can submit leave requests directly from Class Schedule by clicking any scheduled class session.
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">
                        {filteredRequests.map((item) => (
                            <div key={item.LeaveRequestId} className="p-5 hover:bg-slate-50/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div className="space-y-2.5 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <HeaderAvatar name={item.TeacherName} />
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-bold text-slate-900">{item.TeacherName}</span>
                                                <span className="text-xs text-slate-400">•</span>
                                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                                                    <BookOpen className="w-3 h-3" />
                                                    {item.ClassName}
                                                </span>
                                                {item.Status === 'Pending' && (
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                                        <Clock className="w-3 h-3" /> Pending
                                                    </span>
                                                )}
                                                {item.Status === 'Approved' && (
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <CheckCircle2 className="w-3 h-3" /> Approved
                                                    </span>
                                                )}
                                                {item.Status === 'Rejected' && (
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                                        <XCircle className="w-3 h-3" /> Rejected
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-400 mt-0.5">
                                                Submitted {new Date(item.CreatedDate).toLocaleString()}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                                        <span className="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg font-medium">
                                            <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                            Leave: <strong>{item.LeaveDate}</strong> ({item.DayOfWeek})
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg font-medium">
                                            <Clock className="w-3.5 h-3.5 text-slate-500" />
                                            {item.StartTime} - {item.EndTime}
                                        </span>

                                        {item.CompensationType === 'ExtendCycle' ? (
                                            <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-800 border border-indigo-200 px-2.5 py-1 rounded-lg font-semibold">
                                                <CalendarPlus className="w-3.5 h-3.5 text-indigo-600" />
                                                Dời lịch học (+1 buổi)
                                                {item.Status === 'Approved' && item.ExtendedDays > 0 && (
                                                    <span className="ml-1 text-[10px] bg-indigo-600 text-white px-1.5 py-0.2 rounded-full">
                                                        Cycle {item.AffectedCycleNumber} +{item.ExtendedDays}d
                                                    </span>
                                                )}
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-semibold">
                                                <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                                                Đề xuất dạy bù
                                                {item.ProposedMakeupDate && (
                                                    <span className="font-mono text-[11px]">
                                                        ({item.ProposedMakeupDate} {item.ProposedMakeupStartTime || ''}-{item.ProposedMakeupEndTime || ''})
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </div>

                                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                                        <span className="font-semibold text-slate-800">Reason: </span>
                                        {item.Reason}
                                    </div>

                                    {item.ReviewNote && (
                                        <div className="text-xs text-slate-600 bg-blue-50/60 border border-blue-200/70 rounded-xl px-3.5 py-2">
                                            <span className="font-semibold text-blue-900">
                                                Owner Note ({item.ReviewerName || 'Owner'}):{' '}
                                            </span>
                                            {item.ReviewNote}
                                        </div>
                                    )}
                                </div>

                                {/* Owner Review Actions */}
                                {isOwner && item.Status === 'Pending' && (
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setReviewNote('');
                                                setReviewModal({ item, decision: 'Approved' });
                                            }}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
                                        >
                                            <Check className="w-4 h-4" />
                                            Approve
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setReviewNote('');
                                                setReviewModal({ item, decision: 'Rejected' });
                                            }}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                                        >
                                            <X className="w-4 h-4" />
                                            Reject
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Review Confirmation Modal */}
            {reviewModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => setReviewModal(null)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">
                            {reviewModal.decision === 'Approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
                        </h3>
                        <p className="text-xs text-slate-600">
                            Teacher <strong>{reviewModal.item.TeacherName}</strong> requested leave for{' '}
                            <strong>{reviewModal.item.ClassName}</strong> on{' '}
                            <strong>{reviewModal.item.LeaveDate}</strong> ({reviewModal.item.StartTime} - {reviewModal.item.EndTime}).
                        </p>

                        {reviewModal.decision === 'Approved' && reviewModal.item.CompensationType === 'ExtendCycle' && (
                            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                                Approving this request will <strong>disable</strong> the session on Class Schedule and automatically <strong>extend the current cycle &amp; class end date</strong> by +1 scheduled session.
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Review Note (Optional)
                            </label>
                            <textarea
                                rows={3}
                                value={reviewNote}
                                onChange={(e) => setReviewNote(e.target.value)}
                                placeholder="Add a note for the teacher..."
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setReviewModal(null)}
                                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmReview}
                                disabled={submittingReview}
                                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl cursor-pointer disabled:opacity-50 ${
                                    reviewModal.decision === 'Approved'
                                        ? 'bg-emerald-600 hover:bg-emerald-700'
                                        : 'bg-rose-600 hover:bg-rose-700'
                                }`}
                            >
                                {submittingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                Confirm {reviewModal.decision}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
