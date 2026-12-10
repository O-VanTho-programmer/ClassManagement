'use client';

import React, { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { 
    CreditCard, 
    QrCode, 
    ExternalLink, 
    Copy, 
    Check, 
    Search, 
    Building2, 
    User, 
    Clock, 
    CheckCircle2, 
    BookOpen, 
    ArrowUpRight,
    Sparkles,
    ShieldCheck,
    Wallet
} from 'lucide-react';
import { useGetPublicStudents } from '@/hooks/payment/usePaymentHooks';
import { useGetClassSimpleByHubId } from '@/hooks/useGetClassSimpleByHubId';

export default function HubTuitionDashboardPage() {
    const params = useParams();
    const hubId = params?.hub_id as string;

    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState<'all' | 'unpaid' | 'settled'>('all');
    const [copied, setCopied] = useState(false);
    const [showQrModal, setShowQrModal] = useState(false);

    // Queries
    const { data: studentsData, isLoading: isLoadingStudents } = useGetPublicStudents('', hubId);
    const { data: classes = [], isLoading: isLoadingClasses } = useGetClassSimpleByHubId(hubId);

    const students = studentsData?.students || [];
    const hubInfo = studentsData?.hub;

    // Public Tuition URL
    const publicTuitionUrl = typeof window !== 'undefined' 
        ? `${window.location.origin}/public/tuition/${hubId}` 
        : `/public/tuition/${hubId}`;

    const handleCopyLink = () => {
        navigator.clipboard.writeText(publicTuitionUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    };

    // Metrics
    const metrics = useMemo(() => {
        let totalUnpaidStudents = 0;
        let totalSettledStudents = 0;
        let totalOutstandingAmount = 0;

        students.forEach((s) => {
            const unpaidCount = Number(s.unpaid_invoices_count) || 0;
            const unpaidAmount = Number(s.total_unpaid_amount) || 0;

            if (unpaidCount > 0) {
                totalUnpaidStudents += 1;
                totalOutstandingAmount += unpaidAmount;
            } else {
                totalSettledStudents += 1;
            }
        });

        return {
            totalStudents: students.length,
            totalUnpaidStudents,
            totalSettledStudents,
            totalOutstandingAmount: totalOutstandingAmount.toLocaleString('en-US')
        };
    }, [students]);

    // Filtered Students
    const filteredStudents = useMemo(() => {
        return students.filter((s) => {
            const matchesSearch = 
                s.student_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.student_id.toString().includes(searchTerm);

            if (!matchesSearch) return false;

            const hasUnpaid = (Number(s.unpaid_invoices_count) || 0) > 0;
            if (filterStatus === 'unpaid') return hasUnpaid;
            if (filterStatus === 'settled') return !hasUnpaid;

            return true;
        });
    }, [students, searchTerm, filterStatus]);

    // Public QR Code URL for easy scanning
    const qrCodeImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(publicTuitionUrl)}&color=1e40af`;

    return (
        <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
                <div>
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600 mb-1">
                        <Building2 className="w-4 h-4" />
                        <span>{hubInfo?.hub_name || 'Educational Hub'} • Financial Center</span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
                        <CreditCard className="w-7 h-7 text-blue-600" />
                        Tuition & Student Invoicing
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Manage course fee settlements, review pending invoices, and share your hub&apos;s public payment gate with parents.
                    </p>
                </div>

                <div className="flex items-center gap-2.5">
                    <button
                        onClick={handleCopyLink}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-xs transition-colors cursor-pointer"
                    >
                        {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-500" />}
                        {copied ? 'Link Copied!' : 'Copy Portal URL'}
                    </button>
                    <a
                        href={`/public/tuition/${hubId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-sm hover:shadow transition-all"
                    >
                        <QrCode className="w-4 h-4" />
                        Open Student Payment Gate
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                    </a>
                </div>
            </div>

            {/* Public Tuition Gate Hero Card */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white p-6 sm:p-8 shadow-md">
                <div className="absolute top-0 right-0 -mt-10 -mr-10 w-60 h-60 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                    <div className="space-y-3 max-w-2xl">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-white text-xs font-semibold backdrop-blur-xs">
                            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                            Passwordless Tuition Settlement
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                            Public Tuition Portal for {hubInfo?.hub_name || 'Your Hub'}
                        </h2>
                        <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
                            Share this dedicated link with students and parents. They can securely look up invoices, choose courses, and make payments via VietQR with zero login friction.
                        </p>
                        
                        {/* URL Bar */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                            <div className="flex-1 bg-white/10 backdrop-blur-md rounded-xl border border-white/20 px-3.5 py-2.5 text-xs sm:text-sm font-mono truncate select-all text-white">
                                {publicTuitionUrl}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    onClick={handleCopyLink}
                                    className="px-3.5 py-2.5 bg-white text-blue-700 hover:bg-blue-50 text-xs font-bold rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                                    {copied ? 'Copied' : 'Copy'}
                                </button>
                                <button
                                    onClick={() => setShowQrModal(true)}
                                    className="px-3.5 py-2.5 bg-white/20 hover:bg-white/30 text-white text-xs font-bold rounded-xl transition-all border border-white/30 flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <QrCode className="w-4 h-4" />
                                    Show QR
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="hidden lg:flex flex-col items-center justify-center bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 text-center min-w-[220px]">
                        <div className="bg-white p-2 rounded-xl shadow-inner mb-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img 
                                src={qrCodeImageUrl} 
                                alt="Tuition Gate QR Code" 
                                className="w-32 h-32 rounded-lg"
                            />
                        </div>
                        <p className="text-xs font-bold text-white">Scan with Camera</p>
                        <p className="text-[11px] text-blue-200">Opens tuition portal directly</p>
                    </div>
                </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Total Enrolled</span>
                        <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                            <User className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-slate-900">{metrics.totalStudents}</div>
                    <p className="text-xs text-slate-500 mt-1">Students enrolled in {hubInfo?.hub_name || 'this hub'}</p>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Pending Invoices</span>
                        <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                            <Clock className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-amber-600">{metrics.totalUnpaidStudents}</div>
                    <p className="text-xs text-slate-500 mt-1">Students with outstanding fees</p>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Settled Students</span>
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                            <CheckCircle2 className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-emerald-600">{metrics.totalSettledStudents}</div>
                    <p className="text-xs text-slate-500 mt-1">All class invoices fully paid</p>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Outstanding Volume</span>
                        <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                            <Wallet className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="text-2xl font-black text-slate-900">
                        {metrics.totalOutstandingAmount} <span className="text-xs font-semibold text-slate-400">VND</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">Total pending tuition receivable</p>
                </div>
            </div>

            {/* Classes Invoicing Quick Access */}
            {classes.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                        <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-blue-600" />
                            Class Invoice Ledgers ({classes.length} Classes)
                        </h3>
                        <span className="text-xs text-slate-500">Jump directly to per-class billing</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {classes.map((cls) => (
                            <Link
                                key={cls.id}
                                href={`/dashboard/hub/${hubId}/classes/${cls.id}/invoices`}
                                className="p-3.5 rounded-xl border border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/30 transition-all flex items-center justify-between group"
                            >
                                <div className="min-w-0 pr-2">
                                    <h4 className="font-semibold text-slate-900 text-xs sm:text-sm truncate group-hover:text-blue-600 transition-colors">
                                        {cls.name}
                                    </h4>
                                    <span className="text-[11px] text-slate-500">Class ID: #{cls.id}</span>
                                </div>
                                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
                            </Link>
                        ))}
                    </div>
                </div>
            )}

            {/* Students Tuition Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <h3 className="font-bold text-slate-900 text-base">Students Tuition Ledger</h3>
                        <p className="text-xs text-slate-500">Real-time tuition status across all classes for this hub</p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        {/* Status Filters */}
                        <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-600">
                            <button
                                onClick={() => setFilterStatus('all')}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filterStatus === 'all' ? 'bg-white text-blue-600 shadow-xs' : 'hover:text-slate-900'}`}
                            >
                                All ({students.length})
                            </button>
                            <button
                                onClick={() => setFilterStatus('unpaid')}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filterStatus === 'unpaid' ? 'bg-white text-amber-600 shadow-xs' : 'hover:text-slate-900'}`}
                            >
                                Unpaid ({metrics.totalUnpaidStudents})
                            </button>
                            <button
                                onClick={() => setFilterStatus('settled')}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${filterStatus === 'settled' ? 'bg-white text-emerald-600 shadow-xs' : 'hover:text-slate-900'}`}
                            >
                                Settled ({metrics.totalSettledStudents})
                            </button>
                        </div>

                        {/* Search Input */}
                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Search by student name or ID..."
                                className="w-full sm:w-64 pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:border-blue-500 outline-none transition-all"
                            />
                        </div>
                    </div>
                </div>

                {isLoadingStudents ? (
                    <div className="py-20 text-center text-slate-400 text-sm">
                        Loading student tuition records...
                    </div>
                ) : filteredStudents.length === 0 ? (
                    <div className="py-16 text-center text-slate-400 space-y-2">
                        <User className="w-8 h-8 mx-auto text-slate-300" />
                        <p className="text-sm font-semibold text-slate-600">No students found matching your criteria</p>
                        <p className="text-xs text-slate-400">Try adjusting your search query or filter</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/60 text-slate-500 text-[11px] uppercase tracking-wider font-semibold">
                                    <th className="py-3 px-5">Student</th>
                                    <th className="py-3 px-5">Student ID</th>
                                    <th className="py-3 px-5">Unpaid Invoices</th>
                                    <th className="py-3 px-5">Outstanding Amount</th>
                                    <th className="py-3 px-5">Status</th>
                                    <th className="py-3 px-5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredStudents.map((s) => {
                                    const hasUnpaid = Number(s.unpaid_invoices_count) > 0;
                                    return (
                                        <tr key={s.student_id} className="hover:bg-slate-50/70 transition-colors">
                                            <td className="py-3.5 px-5">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-bold text-sm shrink-0">
                                                        {s.student_name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <div className="font-bold text-slate-900">{s.student_name}</div>
                                                        <div className="text-[11px] text-slate-400">
                                                            {s.date_of_birth ? new Date(s.date_of_birth).toLocaleDateString() : 'N/A'}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-5 font-mono text-slate-500">
                                                #{s.student_id}
                                            </td>
                                            <td className="py-3.5 px-5">
                                                {hasUnpaid ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold text-xs border border-amber-200">
                                                        <Clock className="w-3 h-3" />
                                                        {s.unpaid_invoices_count} term(s)
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-xs border border-emerald-200">
                                                        <CheckCircle2 className="w-3 h-3" />
                                                        0 terms
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-5 font-semibold text-slate-900">
                                                {Number(s.total_unpaid_amount).toLocaleString('en-US')} VND
                                            </td>
                                            <td className="py-3.5 px-5">
                                                {hasUnpaid ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100/70 text-amber-800">
                                                        Payment Due
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100/70 text-emerald-800">
                                                        <ShieldCheck className="w-3 h-3" />
                                                        All Settled
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-5 text-right">
                                                <a
                                                    href={`/public/tuition/${hubId}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                                                >
                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                    Public Portal
                                                </a>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* QR Code Modal */}
            {showQrModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 mx-auto">
                            <QrCode className="w-6 h-6" />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-slate-900 text-lg">Hub Public Payment Gate</h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Show this QR code to parents or students to open their tuition payment page.
                            </p>
                        </div>
                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 inline-block shadow-inner">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img 
                                src={qrCodeImageUrl} 
                                alt="Tuition Portal QR Code" 
                                className="w-48 h-48 mx-auto rounded-xl"
                            />
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 bg-slate-100 p-2 rounded-xl truncate">
                            {publicTuitionUrl}
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                            <button
                                onClick={handleCopyLink}
                                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                                {copied ? 'Copied Link!' : 'Copy Portal Link'}
                            </button>
                            <button
                                onClick={() => setShowQrModal(false)}
                                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
