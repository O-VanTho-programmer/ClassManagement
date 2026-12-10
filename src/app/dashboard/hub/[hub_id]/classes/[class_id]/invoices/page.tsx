'use client';

import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    CreditCard,
    ArrowLeft,
    DollarSign,
    CheckCircle2,
    Clock,
    AlertCircle,
    User,
    Calendar,
    CalendarRange,
    BookOpen,
    QrCode,
    ExternalLink,
    Layers,
    Filter,
    Check,
    ChevronDown,
    Mail,
    Loader2
} from 'lucide-react';

import { useGetClassById } from '@/hooks/useGetClassById';
import { useGetClassInvoices } from '@/hooks/useGetClassInvoices';
import { useUpdateInvoiceStatus } from '@/hooks/useUpdateInvoiceStatus';
import { getAllClassCycles, CycleSummary } from '@/lib/cycleUtils';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import api from '@/lib/axios';

import LoadingState from '@/components/QueryState/LoadingState';
import ErrorState from '@/components/QueryState/ErrorState';
import HeaderAvatar from '@/components/HeaderAvatar/HeaderAvatar';
import SearchBar from '@/components/SearchBar/SearchBar';

type FilterType = 'all' | 'paid' | 'unpaid' | 'overdue';

export default function ClassInvoices() {
    const { hub_id, class_id } = useParams();
    const router = useRouter();
    const { showAlert } = useAlert();
    const [searchTerm, setSearchTerm] = useState('');
    const [activeFilter, setActiveFilter] = useState<FilterType>('all');
    const [selectedCycle, setSelectedCycle] = useState<number | 'all'>('all');
    const [sendingEmailId, setSendingEmailId] = useState<number | null>(null);

    const { data: classData, isLoading: isLoadingClass } = useGetClassById(class_id as string);
    const { data: invoices = [], isLoading: isLoadingInvoices, isError, error } = useGetClassInvoices(class_id as string);
    const updateMutation = useUpdateInvoiceStatus();

    const handleSendInvoiceEmail = async (invoiceId: number, studentName: string) => {
        setSendingEmailId(invoiceId);
        try {
            const res = await api.post(`/hub/${hub_id}/invoices/${invoiceId}/send-email`);
            const data = res.data;
            const previewInfo = data.previewUrl ? ` (Preview: ${data.previewUrl})` : '';
            showAlert(`Sent VietQR invoice email for ${studentName} to ${data.recipients?.join(', ')}${previewInfo}`, 'success');
        } catch (err: any) {
            const msg = err?.response?.data?.message || 'Failed to send invoice email.';
            showAlert(msg, 'error');
        } finally {
            setSendingEmailId(null);
        }
    };

    const handleToggleStatus = (invoiceId: number, currentPaidStatus: number) => {
        updateMutation.mutate({
            classId: class_id as string,
            invoiceId,
            isPaid: currentPaidStatus === 0
        });
    };

    // Calculate all available cycles and their exact date ranges
    const allCycles = useMemo<CycleSummary[]>(() => {
        const classStart = classData?.rawStartDate || classData?.startDate;
        const classEnd = classData?.rawEndDate || classData?.endDate;
        const tuitionType = classData?.tuitionType || 'Monthly';
        const billingInterval = classData?.billingIntervalMonths || 1;
        const extensions = classData?.cycleExtensions || [];

        return getAllClassCycles(
            invoices,
            classStart,
            classEnd,
            tuitionType,
            billingInterval,
            extensions
        );
    }, [invoices, classData]);

    // Active cycle summary if a specific cycle is selected
    const currentCycleInfo = useMemo(() => {
        if (selectedCycle === 'all') return null;
        return allCycles.find(c => c.cycleNumber === selectedCycle) || null;
    }, [allCycles, selectedCycle]);

    // Calculate billing summary stats (dynamic to selected cycle)
    const stats = useMemo(() => {
        let totalBilled = 0;
        let totalCollected = 0;
        let totalOutstanding = 0;
        let overdueCount = 0;
        const now = new Date();

        const targetInvoices = selectedCycle === 'all'
            ? invoices
            : invoices.filter(inv => inv.version === selectedCycle);

        targetInvoices.forEach(inv => {
            const amount = Number(inv.amount) || 0;
            totalBilled += amount;
            if (inv.is_paid === 1) {
                totalCollected += amount;
            } else {
                totalOutstanding += amount;
                if (new Date(inv.due_date) < now) {
                    overdueCount++;
                }
            }
        });

        const rate = totalBilled > 0 ? (totalCollected / totalBilled) * 100 : 0;

        return {
            totalBilled: totalBilled.toLocaleString('en-US'),
            totalCollected: totalCollected.toLocaleString('en-US'),
            totalOutstanding: totalOutstanding.toLocaleString('en-US'),
            totalCount: targetInvoices.length,
            overdueCount,
            paymentRate: rate.toFixed(1)
        };
    }, [invoices, selectedCycle]);

    // Status counts within the currently selected cycle
    const statusCounts = useMemo(() => {
        const now = new Date();
        const cycleInvoices = selectedCycle === 'all'
            ? invoices
            : invoices.filter(inv => inv.version === selectedCycle);

        let paid = 0;
        let unpaid = 0;
        let overdue = 0;

        cycleInvoices.forEach(inv => {
            if (inv.is_paid === 1) {
                paid++;
            } else {
                unpaid++;
                if (new Date(inv.due_date) < now) {
                    overdue++;
                }
            }
        });

        return {
            all: cycleInvoices.length,
            paid,
            unpaid,
            overdue
        };
    }, [invoices, selectedCycle]);

    // Filtering logic (Search + Status + Cycle)
    const filteredInvoices = useMemo(() => {
        const now = new Date();
        return invoices.filter(inv => {
            // Cycle / Term filter
            if (selectedCycle !== 'all' && inv.version !== selectedCycle) {
                return false;
            }

            // Search filter
            const matchesSearch = inv.student_name.toLowerCase().includes(searchTerm.toLowerCase());
            if (!matchesSearch) return false;

            // Status filter
            if (activeFilter === 'paid') return inv.is_paid === 1;
            if (activeFilter === 'unpaid') return inv.is_paid === 0;
            if (activeFilter === 'overdue') return inv.is_paid === 0 && new Date(inv.due_date) < now;

            return true;
        });
    }, [invoices, selectedCycle, searchTerm, activeFilter]);

    if (isLoadingClass || isLoadingInvoices) {
        return <LoadingState fullScreen message="Loading tuition invoices..." />;
    }

    if (isError) {
        return (
            <ErrorState
                fullScreen
                title="Error Loading Invoices"
                message={error?.message || "Failed to load tuition records. Please try again."}
                onRetry={() => window.location.reload()}
            />
        );
    }

    return (
        <div className="flex flex-col h-full bg-slate-50/50 font-sans text-slate-900">
            {/* Header Section */}
            <div className="bg-white border-b border-slate-200 px-6 sm:px-8 py-5 shrink-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => router.push(`/dashboard/hub/${hub_id}/classes/${class_id}`)}
                            className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-colors"
                            title="Back to Class"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold uppercase tracking-wider mb-0.5">
                                <BookOpen className="w-3.5 h-3.5" />
                                Class: {classData?.name || 'Loading...'}
                            </div>
                            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                                <CreditCard className="w-6 h-6 text-blue-600" />
                                Tuition & Billing Invoices
                            </h1>
                        </div>
                    </div>

                    <a
                        href={`/public/tuition/${hub_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl border border-blue-200 transition-all shadow-sm shrink-0 self-start sm:self-auto"
                    >
                        <QrCode className="w-4 h-4 text-blue-600" />
                        Open Student Payment Gate
                        <ExternalLink className="w-3.5 h-3.5 opacity-60" />
                    </a>
                </div>

                {/* Metrics Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                    {/* Billed */}
                    <div className="bg-white border border-slate-150 rounded-xl p-4 shadow-sm flex items-center gap-4">
                        <div className="p-3 bg-blue-50 text-blue-600 rounded-lg">
                            <DollarSign className="w-6 h-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-slate-400 text-xs font-medium">Total Billed</p>
                                {selectedCycle !== 'all' && (
                                    <span className="text-[10px] bg-blue-100 text-blue-700 font-semibold px-1.5 py-0.2 rounded">
                                        C{selectedCycle}
                                    </span>
                                )}
                            </div>
                            <p className="text-lg font-bold text-slate-800">${stats.totalBilled}</p>
                        </div>
                    </div>

                    {/* Collected */}
                    <div className="bg-white border border-slate-150 rounded-xl p-4 shadow-sm flex items-center gap-4">
                        <div className="p-3 bg-emerald-50 text-emerald-600 rounded-lg">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-slate-400 text-xs font-medium">Collected</p>
                                {selectedCycle !== 'all' && (
                                    <span className="text-[10px] bg-emerald-100 text-emerald-700 font-semibold px-1.5 py-0.2 rounded">
                                        C{selectedCycle}
                                    </span>
                                )}
                            </div>
                            <p className="text-lg font-bold text-slate-800">${stats.totalCollected}</p>
                        </div>
                    </div>

                    {/* Outstanding */}
                    <div className="bg-white border border-slate-150 rounded-xl p-4 shadow-sm flex items-center gap-4">
                        <div className="p-3 bg-amber-50 text-amber-600 rounded-lg">
                            <Clock className="w-6 h-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-slate-400 text-xs font-medium">Outstanding</p>
                                {selectedCycle !== 'all' && (
                                    <span className="text-[10px] bg-amber-100 text-amber-700 font-semibold px-1.5 py-0.2 rounded">
                                        C{selectedCycle}
                                    </span>
                                )}
                            </div>
                            <p className="text-lg font-bold text-slate-800">${stats.totalOutstanding}</p>
                        </div>
                    </div>

                    {/* Payment Rate */}
                    <div className="bg-white border border-slate-150 rounded-xl p-4 shadow-sm flex items-center gap-4">
                        <div className="p-3 bg-blue-50 text-blue-600 rounded-lg">
                            <AlertCircle className="w-6 h-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-slate-400 text-xs font-medium">Payment Rate</p>
                                {selectedCycle !== 'all' && (
                                    <span className="text-[10px] bg-blue-100 text-blue-700 font-semibold px-1.5 py-0.2 rounded">
                                        C{selectedCycle}
                                    </span>
                                )}
                            </div>
                            <p className="text-lg font-bold text-slate-800">{stats.paymentRate}%</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div className="p-6 md:p-8 flex-1 overflow-hidden flex flex-col">
                {/*Filter Toolbar: SearchBar + Cycle Selection Field + Status Tabs */}

                <div className="flex items-center gap-4 mb-4">
                    {/* Term / Cycle Selection Field */}
                    <div className="flex items-center gap-2 bg-white border border-slate-200 hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 rounded-xl px-3 py-1.5 shadow-2xs transition-all">
                        <Layers className="w-4 h-4 text-blue-600 shrink-0" />
                        <label htmlFor="cycle-select" className="text-xs font-semibold text-slate-500 whitespace-nowrap cursor-pointer">
                            Term / Cycle:
                        </label>
                        <div className="relative flex items-center">
                            <select
                                id="cycle-select"
                                value={selectedCycle}
                                onChange={(e) => setSelectedCycle(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                                className="appearance-none bg-transparent pr-7 text-xs sm:text-sm font-bold text-slate-800 focus:outline-none cursor-pointer"
                            >
                                <option value="all">All Cycles ({allCycles.length} Total)</option>
                                {allCycles.map(c => (
                                    <option key={c.cycleNumber} value={c.cycleNumber}>
                                        Cycle {c.cycleNumber} (Term {c.cycleNumber}) • {c.formattedRangeShort}{c.isCurrent ? ' ★ Active' : ''}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-0 pointer-events-none" />
                        </div>
                        {currentCycleInfo?.isCurrent && (
                            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Active
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4 shrink-0">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        {/* Search Input */}
                        <SearchBar
                            search_width_style="medium"
                            onChange={(e) => setSearchTerm(e.target.value)}
                            value={searchTerm}
                            placeholder={selectedCycle === 'all' ? "Search student in all cycles..." : `Search in Cycle ${selectedCycle}...`}
                        />
                    </div>

                    {/* Filter Tabs with Dynamic Counts */}
                    <div className="flex border border-slate-200 bg-slate-100/50 p-1 rounded-lg shrink-0">
                        {(['all', 'paid', 'unpaid', 'overdue'] as FilterType[]).map((filter) => {
                            const count = statusCounts[filter];
                            return (
                                <button
                                    key={filter}
                                    onClick={() => setActiveFilter(filter)}
                                    className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-md capitalize transition-all flex items-center gap-1.5 ${activeFilter === filter
                                        ? 'bg-white text-blue-600 shadow-sm'
                                        : 'text-slate-500 hover:text-slate-800'
                                        }`}
                                >
                                    <span>{filter}</span>
                                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeFilter === filter ? 'bg-blue-50 text-blue-600' : 'bg-slate-200 text-slate-500'
                                        }`}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* 2. TERM DETAILS & DATE RANGE BANNER */}
                {currentCycleInfo ? (
                    <div className="bg-gradient-to-r from-blue-50/80 via-indigo-50/30 to-white border border-blue-200 rounded-xl p-4 sm:p-5 mb-5 shadow-xs">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            {/* Left: Cycle title, exact date range, and due date */}
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-blue-600 text-white tracking-wide">
                                        {currentCycleInfo.shortLabel}
                                    </span>
                                    <h3 className="text-base font-bold text-slate-800">
                                        {currentCycleInfo.label} Overview
                                    </h3>
                                    {currentCycleInfo.isCurrent ? (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                            Current Active Billing Cycle
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                            Cycle Record
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                                    {/* Date range */}
                                    <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs">
                                        <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                                        <span className="font-semibold text-slate-600">Term Date Range:</span>
                                        <span className="font-bold text-slate-900">{currentCycleInfo.formattedRange}</span>
                                        <span className="text-slate-400 font-mono text-[11px]">({currentCycleInfo.formattedRangeShort})</span>
                                        {currentCycleInfo.extendedDays > 0 && (
                                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                                +{currentCycleInfo.extendedDays}d extended (Leave)
                                            </span>
                                        )}
                                    </div>

                                    {/* Due date */}
                                    {currentCycleInfo.dueDate && (
                                        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs">
                                            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                                            <span className="font-semibold text-slate-600">Payment Due:</span>
                                            <span className="font-bold text-slate-900">{currentCycleInfo.dueDate}</span>
                                        </div>
                                    )}

                                    {/* Standard tuition */}
                                    {classData?.tuition && (
                                        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs">
                                            <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
                                            <span className="font-semibold text-slate-600">Tuition Rate:</span>
                                            <span className="font-bold text-slate-900">
                                                ${Number(classData.tuition).toLocaleString('en-US')} / {classData.tuitionType}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Right: Cycle Student Status & Collection Rate */}
                            <div className="bg-white rounded-xl border border-blue-100 p-4 shadow-xs flex flex-col justify-between min-w-[270px] shrink-0">
                                <div className="flex items-center justify-between text-xs mb-1.5">
                                    <span className="font-semibold text-slate-600">Cycle Collection Progress</span>
                                    <span className="font-bold text-blue-700">
                                        {currentCycleInfo.paidCount}/{currentCycleInfo.totalStudents} Students Paid
                                    </span>
                                </div>

                                {/* Progress bar */}
                                <div className="w-full bg-slate-100 rounded-full h-2.5 mb-2.5 overflow-hidden">
                                    <div
                                        className={`h-2.5 rounded-full transition-all duration-500 ${currentCycleInfo.collectionRate === 100
                                            ? 'bg-emerald-500'
                                            : currentCycleInfo.collectionRate > 0
                                                ? 'bg-blue-500'
                                                : 'bg-slate-300'
                                            }`}
                                        style={{ width: `${currentCycleInfo.collectionRate}%` }}
                                    />
                                </div>

                                <div className="flex items-center justify-between text-xs font-semibold">
                                    <span className="inline-flex items-center gap-1 text-emerald-600">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        {currentCycleInfo.paidCount} Paid (${currentCycleInfo.totalCollected.toLocaleString('en-US')})
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-amber-600">
                                        <Clock className="w-3.5 h-3.5" />
                                        {currentCycleInfo.unpaidCount} Unpaid (${currentCycleInfo.totalOutstanding.toLocaleString('en-US')})
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="bg-slate-100/70 border border-slate-200 rounded-xl p-3.5 sm:p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                        <div className="flex flex-wrap items-center gap-2">
                            <CalendarRange className="w-4 h-4 text-blue-600 shrink-0" />
                            <span className="font-bold text-slate-800">Showing All Billing Cycles</span>
                            <span className="text-slate-300">•</span>
                            <span>Course Duration: <strong className="text-slate-700">{classData?.startDate || 'N/A'} – {classData?.endDate || 'N/A'}</strong></span>
                            <span className="text-slate-300">•</span>
                            <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-semibold">
                                {allCycles.length} Total {allCycles.length === 1 ? 'Cycle' : 'Cycles'}
                            </span>
                        </div>
                        <div className="text-slate-500 text-[11px]">
                            Select a specific cycle from the dropdown above to view its exact term dates and invoice statuses.
                        </div>
                    </div>
                )}

                {/* 4. Table Container */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex-1 flex flex-col overflow-hidden">
                    {filteredInvoices.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-400 py-12">
                            <CreditCard className="w-12 h-12 mb-4 text-slate-200" />
                            <p className="text-lg font-medium text-slate-600">No Invoices Found</p>
                            <p className="text-sm">
                                {selectedCycle !== 'all'
                                    ? `No invoices match your filters for Cycle ${selectedCycle}.`
                                    : 'Try modifying your search query or filters.'}
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto flex-1">
                            <table className="w-full border-collapse">
                                <thead className="sticky top-0 z-20 bg-slate-50 shadow-sm border-b border-slate-200">
                                    <tr>
                                        <th className="text-left px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Student Info
                                        </th>
                                        <th className="text-center px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Billing Cycle
                                        </th>
                                        <th className="text-right px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Amount
                                        </th>
                                        <th className="text-center px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Due Date
                                        </th>
                                        <th className="text-center px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Payment Status
                                        </th>
                                        <th className="text-center px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Toggle Paid
                                        </th>
                                        <th className="text-center px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                            Send Email
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredInvoices.map((invoice) => {
                                        const isOverdue = invoice.is_paid === 0 && new Date(invoice.due_date) < new Date();

                                        return (
                                            <tr key={invoice.invoice_id} className="hover:bg-slate-50/50 transition-colors">
                                                {/* Student Profile */}
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <HeaderAvatar name={invoice.student_name} />
                                                        <div>
                                                            <div className="text-sm font-semibold text-slate-900">
                                                                {invoice.student_name}
                                                            </div>
                                                            <div className="text-xs text-slate-400">
                                                                ID: {invoice.student_id}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>

                                                {/* Billing Cycle / Version */}
                                                <td className="px-6 py-4 text-center">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${selectedCycle === invoice.version
                                                        ? 'bg-blue-100 text-blue-800 font-semibold'
                                                        : 'bg-slate-100 text-slate-700'
                                                        }`}>
                                                        Cycle {invoice.version}
                                                    </span>
                                                </td>

                                                {/* Amount */}
                                                <td className="px-6 py-4 text-right font-mono font-semibold text-slate-700">
                                                    ${(Number(invoice.amount) || 0).toLocaleString('en-US')}
                                                </td>

                                                {/* Due Date */}
                                                <td className="px-6 py-4 text-center text-sm text-slate-500">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                                        {invoice.due_date}
                                                    </div>
                                                </td>

                                                {/* Status Badge */}
                                                <td className="px-6 py-4 text-center">
                                                    {invoice.is_paid === 1 ? (
                                                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                            Paid
                                                        </span>
                                                    ) : isOverdue ? (
                                                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 animate-pulse">
                                                            Overdue
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                                            Unpaid
                                                        </span>
                                                    )}
                                                </td>

                                                {/* Toggle Switch */}
                                                <td className="px-6 py-4 text-center">
                                                    <button
                                                        onClick={() => handleToggleStatus(invoice.invoice_id, invoice.is_paid)}
                                                        disabled={updateMutation.isPending}
                                                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${invoice.is_paid === 1 ? 'bg-emerald-500' : 'bg-slate-200 hover:bg-slate-300'
                                                            }`}
                                                        title={invoice.is_paid === 1 ? "Mark as Unpaid" : "Mark as Paid"}
                                                    >
                                                        <span
                                                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${invoice.is_paid === 1 ? 'translate-x-5' : 'translate-x-0'
                                                                }`}
                                                        />
                                                    </button>
                                                </td>

                                                {/* Send Invoice VietQR Email */}
                                                <td className="px-6 py-4 text-center">
                                                    {invoice.is_paid === 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSendInvoiceEmail(invoice.invoice_id, invoice.student_name)}
                                                            disabled={sendingEmailId === invoice.invoice_id}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50 cursor-pointer"
                                                            title="Send VietQR Invoice Email to Parent"
                                                        >
                                                            {sendingEmailId === invoice.invoice_id ? (
                                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                            ) : (
                                                                <Mail className="w-3.5 h-3.5" />
                                                            )}
                                                            <span>Send Email</span>
                                                        </button>
                                                    ) : (
                                                        <span className="text-xs text-slate-400">Settled</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
