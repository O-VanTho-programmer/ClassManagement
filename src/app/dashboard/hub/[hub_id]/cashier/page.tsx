'use client';

import React, { useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    Banknote,
    CreditCard,
    Search,
    User,
    Calendar,
    CheckCircle2,
    Clock,
    AlertCircle,
    Receipt,
    Printer,
    ArrowLeft,
    ShieldCheck,
    Check,
    ChevronRight,
    Layers,
    History,
    Sparkles,
    RefreshCw,
    X,
    Building2
} from 'lucide-react';

import { useHasPermission } from '@/hooks/useHasPermission';
import { PERMISSIONS } from '@/lib/permissionConstants';
import { useGetPublicStudents, useGetStudentUnpaidClasses } from '@/hooks/payment/usePaymentHooks';
import { useUser } from '@/context/UserContext';
import HeaderAvatar from '@/components/HeaderAvatar/HeaderAvatar';
import LoadingState from '@/components/QueryState/LoadingState';
import api from '@/lib/axios';

interface ReceiptData {
    transactionId: number;
    orderCode: string;
    paidAt: string;
    paymentMethod: string;
    studentId: number;
    studentName: string;
    totalAmount: number;
    tenderedAmount: number;
    changeDue: number;
    cashierNotes: string;
    cashierName: string;
    invoices: {
        invoiceId: number;
        classId: number;
        className: string;
        subject: string;
        cycle: number;
        amount: number | string;
    }[];
}

interface RecentTransaction {
    transaction_id: number;
    order_code: string;
    student_id: number;
    student_name: string;
    amount: number | string;
    payment_method: string;
    cashier_notes: string | null;
    paid_at: string;
    status: string;
    class_names: string;
}

export default function CashierPortalPage() {
    const params = useParams();
    const router = useRouter();
    const hubId = params?.hub_id as string;
    const currentUser = useUser();

    // Permission check
    const { hasPermission: canManageTuition, isLoading: isLoadingPerm } = useHasPermission(
        hubId,
        PERMISSIONS.TUITION_MANAGEMENT
    );

    // Tab state: 'counter' | 'history'
    const [activeTab, setActiveTab] = useState<'counter' | 'history'>('counter');

    // Student Search & Selection
    const [searchStudent, setSearchStudent] = useState('');
    const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

    // Selected Invoices for Payment
    const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<number[]>([]);

    // Payment Form state
    const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank Transfer (Offline)'>('Cash');
    const [tenderedAmount, setTenderedAmount] = useState<string>('');
    const [cashierNotes, setCashierNotes] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);

    // Receipt Modal state
    const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);

    // Recent Transactions query
    const [recentTransactions, setRecentTransactions] = useState<RecentTransaction[]>([]);
    const [isLoadingRecent, setIsLoadingRecent] = useState(false);

    // Queries
    const { data: studentsData, isLoading: isLoadingStudents, refetch: refetchStudents } = useGetPublicStudents('', hubId);
    const { data: unpaidClassesData, isLoading: isLoadingUnpaid, refetch: refetchUnpaid } = useGetStudentUnpaidClasses(selectedStudentId);

    const students = studentsData?.students || [];
    const hubInfo = studentsData?.hub;

    // Filter students by search term
    const filteredStudents = useMemo(() => {
        return students.filter(s => {
            const matchesSearch =
                s.student_name.toLowerCase().includes(searchStudent.toLowerCase()) ||
                s.student_id.toString().includes(searchStudent);
            return matchesSearch;
        });
    }, [students, searchStudent]);

    // Active selected student object
    const selectedStudent = useMemo(() => {
        return students.find(s => s.student_id === selectedStudentId) || null;
    }, [students, selectedStudentId]);

    const unpaidInvoices = unpaidClassesData?.unpaid_invoices || [];

    // Auto-select all invoices when student changes
    const handleSelectStudent = (id: number) => {
        setSelectedStudentId(id);
        setSelectedInvoiceIds([]);
        setTenderedAmount('');
        setCashierNotes('');
        setSubmitError(null);
    };

    // Toggle single invoice
    const handleToggleInvoice = (invId: number) => {
        setSelectedInvoiceIds(prev =>
            prev.includes(invId) ? prev.filter(id => id !== invId) : [...prev, invId]
        );
    };

    // Select/Deselect All invoices
    const handleSelectAllInvoices = () => {
        if (selectedInvoiceIds.length === unpaidInvoices.length) {
            setSelectedInvoiceIds([]);
        } else {
            setSelectedInvoiceIds(unpaidInvoices.map(inv => inv.invoice_id));
        }
    };

    // Calculate total payable amount for selected invoices
    const totalSelectedAmount = useMemo(() => {
        return unpaidInvoices
            .filter(inv => selectedInvoiceIds.includes(inv.invoice_id))
            .reduce((sum, inv) => sum + Number(inv.amount), 0);
    }, [unpaidInvoices, selectedInvoiceIds]);

    // Change Due calculation
    const changeDue = useMemo(() => {
        const tenderedNum = Number(tenderedAmount);
        if (!tenderedNum || tenderedNum < totalSelectedAmount) return 0;
        return tenderedNum - totalSelectedAmount;
    }, [tenderedAmount, totalSelectedAmount]);

    // Fetch Recent Transactions
    const fetchRecentTransactions = async () => {
        setIsLoadingRecent(true);
        try {
            const res = await api.get(`/hub/${hubId}/cashier/recent-transactions`);
            setRecentTransactions(res.data?.transactions || []);
        } catch (err) {
            console.error("Error fetching recent transactions:", err);
        } finally {
            setIsLoadingRecent(false);
        }
    };

    const handleTabChange = (tab: 'counter' | 'history') => {
        setActiveTab(tab);
        if (tab === 'history') {
            fetchRecentTransactions();
        }
    };

    // Settle Payment
    const handleConfirmPayment = async () => {
        if (!selectedStudentId || selectedInvoiceIds.length === 0) return;

        setIsSubmitting(true);
        setSubmitError(null);

        try {
            const res = await api.post(`/hub/${hubId}/cashier/collect-tuition`, {
                studentId: selectedStudentId,
                invoiceIds: selectedInvoiceIds,
                paymentMethod,
                tenderedAmount: Number(tenderedAmount) || totalSelectedAmount,
                cashierNotes
            });

            if (res.data?.status === 'success') {
                setReceiptData(res.data.receipt);
                // Refresh queries
                refetchStudents();
                refetchUnpaid();
            } else {
                setSubmitError(res.data?.message || 'Failed to process payment.');
            }
        } catch (err: any) {
            console.error("Cashier Payment Error:", err);
            setSubmitError(err.response?.data?.message || 'Server error processing payment.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // Print Receipt Handler
    const handlePrintReceipt = () => {
        window.print();
    };

    // Close Receipt and reset for next payment
    const handleFinishReceipt = () => {
        setReceiptData(null);
        setSelectedInvoiceIds([]);
        setTenderedAmount('');
        setCashierNotes('');
    };

    if (isLoadingPerm) {
        return <LoadingState fullScreen message="Verifying cashier permissions..." />;
    }

    // Permission Guard
    if (!canManageTuition) {
        return (
            <div className="max-w-4xl mx-auto px-4 py-16 text-center font-sans">
                <div className="bg-white border border-rose-200 rounded-2xl p-8 shadow-sm">
                    <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold text-slate-800 mb-2">Access Denied: Cashier Permission Required</h2>
                    <p className="text-slate-600 max-w-lg mx-auto mb-6 text-sm">
                        You do not have the <span className="font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded">Tuition Management (TUITION_MANAGEMENT)</span> permission
                        required to access the in-person Cashier Counter. Please contact your Hub Administrator to grant access.
                    </p>
                    <button
                        onClick={() => router.push(`/dashboard/hub/${hubId}`)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-sm rounded-xl transition-all shadow-sm"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Return to Hub Dashboard
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 font-sans text-slate-900">
            {/* Header Section */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
                        <Banknote className="w-7 h-7" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                Cashier Desk
                            </span>
                            <span className="text-xs text-slate-400">•</span>
                            <span className="text-xs text-slate-500 font-medium flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                {hubInfo?.hub_name || 'TutorDesk Hub'}
                            </span>
                        </div>
                        <h1 className="text-2xl font-bold text-slate-800 mt-0.5 flex items-center gap-2">
                            Cashier Counter & In-Person Settlement
                        </h1>
                    </div>
                </div>

                {/* Tab Switcher */}
                <div className="flex bg-slate-100/80 p-1 rounded-xl border border-slate-200/80 shrink-0 self-start md:self-auto">
                    <button
                        onClick={() => handleTabChange('counter')}
                        className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'counter'
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                    >
                        <Receipt className="w-4 h-4" />
                        Cashier Counter
                    </button>
                    <button
                        onClick={() => handleTabChange('history')}
                        className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'history'
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                    >
                        <History className="w-4 h-4" />
                        Recent Transactions
                    </button>
                </div>
            </div>

            {/* TAB 1: CASHIER COUNTER */}
            {activeTab === 'counter' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* LEFT PANEL: Student Search & Selection (col-span-5) */}
                    <div className="lg:col-span-5 space-y-4">
                        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col h-[680px]">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                    <User className="w-4 h-4 text-blue-600" />
                                    1. Select Student
                                </h3>
                                <span className="text-xs text-slate-500 font-medium">
                                    {filteredStudents.length} Students
                                </span>
                            </div>

                            {/* Search Input */}
                            <div className="relative mb-3">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    value={searchStudent}
                                    onChange={(e) => setSearchStudent(e.target.value)}
                                    placeholder="Search by student name or ID..."
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                />
                            </div>

                            {/* Student List */}
                            <div className="flex-1 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100">
                                {isLoadingStudents ? (
                                    <div className="py-12 text-center text-xs text-slate-400">Loading student directory...</div>
                                ) : filteredStudents.length === 0 ? (
                                    <div className="py-12 text-center text-xs text-slate-400">No students match your search.</div>
                                ) : (
                                    filteredStudents.map(st => {
                                        const isSelected = selectedStudentId === st.student_id;
                                        const hasUnpaid = Number(st.unpaid_invoices_count) > 0;

                                        return (
                                            <div
                                                key={st.student_id}
                                                onClick={() => handleSelectStudent(st.student_id)}
                                                className={`p-3.5 rounded-xl cursor-pointer transition-all flex items-center justify-between gap-3 ${isSelected
                                                        ? 'bg-blue-50/80 border-2 border-blue-500 shadow-xs'
                                                        : 'hover:bg-slate-50 border border-transparent'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <HeaderAvatar name={st.student_name} />
                                                    <div className="min-w-0">
                                                        <h4 className="text-sm font-bold text-slate-800 truncate">
                                                            {st.student_name}
                                                        </h4>
                                                        <p className="text-xs text-slate-400 font-mono">
                                                            ID: #{st.student_id}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    {hasUnpaid ? (
                                                        <>
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                                                                {st.unpaid_invoices_count} Unpaid
                                                            </span>
                                                            <p className="text-xs font-bold text-slate-700 mt-1 font-mono">
                                                                ${Number(st.total_unpaid_amount).toLocaleString('en-US')}
                                                            </p>
                                                        </>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                                            <Check className="w-3 h-3" />
                                                            Settled
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>

                    {/* RIGHT PANEL: Invoices & Payment Settlement (col-span-7) */}
                    <div className="lg:col-span-7 space-y-5">
                        {!selectedStudent ? (
                            <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-xs text-center flex flex-col items-center justify-center min-h-[500px]">
                                <div className="p-4 bg-slate-50 text-slate-400 rounded-2xl mb-4 border border-slate-100">
                                    <Receipt className="w-12 h-12 text-slate-300" />
                                </div>
                                <h3 className="text-lg font-bold text-slate-700 mb-1">No Student Selected</h3>
                                <p className="text-xs text-slate-500 max-w-sm mb-4">
                                    Select a student from the list on the left to review their outstanding cycle invoices and record an in-person cash payment.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-5">
                                {/* Student Snapshot Card */}
                                <div className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center font-bold text-lg text-white">
                                            {selectedStudent.student_name.charAt(0)}
                                        </div>
                                        <div>
                                            <div className="text-xs font-semibold text-blue-200 uppercase tracking-wider">
                                                Selected Student
                                            </div>
                                            <h3 className="text-xl font-extrabold text-white">
                                                {selectedStudent.student_name}
                                            </h3>
                                            <p className="text-xs text-blue-100">Student ID: #{selectedStudent.student_id}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-right shrink-0">
                                        <p className="text-[11px] text-blue-200 uppercase font-medium">Unpaid Balance</p>
                                        <p className="text-lg font-extrabold text-white font-mono">
                                            ${Number(selectedStudent.total_unpaid_amount).toLocaleString('en-US')}
                                        </p>
                                    </div>
                                </div>

                                {/* Unpaid Invoices Selection */}
                                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                                        <div>
                                            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                                <Layers className="w-4 h-4 text-blue-600" />
                                                2. Select Invoices to Collect
                                            </h4>
                                            <p className="text-xs text-slate-400">
                                                Choose which billing cycles the student or parent is settling today.
                                            </p>
                                        </div>

                                        {unpaidInvoices.length > 0 && (
                                            <button
                                                onClick={handleSelectAllInvoices}
                                                className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-200 transition-all"
                                            >
                                                {selectedInvoiceIds.length === unpaidInvoices.length ? 'Deselect All' : 'Select All'}
                                            </button>
                                        )}
                                    </div>

                                    {isLoadingUnpaid ? (
                                        <div className="py-8 text-center text-xs text-slate-400">Loading student invoices...</div>
                                    ) : unpaidInvoices.length === 0 ? (
                                        <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                                            <p className="text-sm font-bold text-slate-700">All Settled!</p>
                                            <p className="text-xs text-slate-500">This student currently has zero outstanding tuition invoices.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2.5">
                                            {unpaidInvoices.map((inv) => {
                                                const isChecked = selectedInvoiceIds.includes(inv.invoice_id);

                                                return (
                                                    <div
                                                        key={inv.invoice_id}
                                                        onClick={() => handleToggleInvoice(inv.invoice_id)}
                                                        className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${isChecked
                                                                ? 'bg-blue-50/70 border-blue-400 shadow-xs ring-1 ring-blue-400/30'
                                                                : 'bg-white border-slate-200 hover:border-slate-300'
                                                            }`}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <input
                                                                type="checkbox"
                                                                checked={isChecked}
                                                                onChange={() => { }} // handled by row click
                                                                className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 pointer-events-none"
                                                            />
                                                            <div>
                                                                <div className="flex items-center gap-2">
                                                                    <h5 className="text-sm font-bold text-slate-800">
                                                                        {inv.class_name}
                                                                    </h5>
                                                                    <span className="px-2 py-0.2 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800">
                                                                        Cycle {inv.version}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                                                                    <span>Subject: {inv.subject}</span>
                                                                    <span>•</span>
                                                                    <span className="flex items-center gap-1">
                                                                        <Calendar className="w-3 h-3 text-slate-400" />
                                                                        Due: {inv.due_date}
                                                                    </span>
                                                                    {inv.is_overdue === 1 && (
                                                                        <span className="text-[10px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded">
                                                                            Overdue
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="text-right font-mono font-bold text-slate-800 text-base">
                                                            ${Number(inv.amount).toLocaleString('en-US')}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Payment Settlement Box */}
                                {unpaidInvoices.length > 0 && (
                                    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                                        <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2 pb-2 border-b border-slate-100">
                                            <Banknote className="w-4 h-4 text-emerald-600" />
                                            3. Settle Payment
                                        </h4>

                                        {/* Total Summary Row */}
                                        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                                            <div>
                                                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                                    Selected ({selectedInvoiceIds.length} {selectedInvoiceIds.length === 1 ? 'Invoice' : 'Invoices'})
                                                </p>
                                                <p className="text-xs text-slate-400">Total payable balance</p>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-2xl font-extrabold text-slate-900 font-mono">
                                                    ${totalSelectedAmount.toLocaleString('en-US')}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Payment Method Selector */}
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                                Payment Method
                                            </label>
                                            <div className="grid grid-cols-3 gap-2.5">
                                                {(['Cash', 'Bank Transfer (Offline)'] as const).map(method => (
                                                    <button
                                                        key={method}
                                                        type="button"
                                                        onClick={() => setPaymentMethod(method)}
                                                        className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-center ${paymentMethod === method
                                                                ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-xs ring-1 ring-emerald-500/30'
                                                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                                            }`}
                                                    >
                                                        {method}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Cash Calculator (if cash selected) */}
                                        {paymentMethod === 'Cash' && (
                                            <div className="p-4 bg-emerald-50/50 border border-emerald-200/80 rounded-xl space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                                                        Cash Tendered by Customer
                                                    </label>
                                                    <button
                                                        type="button"
                                                        onClick={() => setTenderedAmount(totalSelectedAmount.toString())}
                                                        className="text-[11px] font-bold text-emerald-700 hover:underline"
                                                    >
                                                        Exact Amount (${totalSelectedAmount.toLocaleString('en-US')})
                                                    </button>
                                                </div>

                                                <div className="relative">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-slate-400 font-bold">$</span>
                                                    <input
                                                        type="number"
                                                        value={tenderedAmount}
                                                        onChange={(e) => setTenderedAmount(e.target.value)}
                                                        placeholder={totalSelectedAmount.toString()}
                                                        className="w-full bg-white border border-emerald-300 rounded-xl pl-8 pr-3 py-2 font-mono text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                                                    />
                                                </div>

                                                {/* Change Due Display */}
                                                <div className="flex items-center justify-between text-xs pt-1 border-t border-emerald-200/60 font-medium">
                                                    <span className="text-emerald-800">Change to Return:</span>
                                                    <span className="font-mono font-bold text-emerald-900 text-sm">
                                                        ${changeDue.toLocaleString('en-US')}
                                                    </span>
                                                </div>
                                            </div>
                                        )}

                                        {/* Notes input */}
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                Cashier Notes / Receipt Memo (Optional)
                                            </label>
                                            <input
                                                type="text"
                                                value={cashierNotes}
                                                onChange={(e) => setCashierNotes(e.target.value)}
                                                placeholder="e.g. Paid in full by mother, receipt issued at counter"
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                            />
                                        </div>

                                        {submitError && (
                                            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center gap-2">
                                                <AlertCircle className="w-4 h-4 shrink-0" />
                                                {submitError}
                                            </div>
                                        )}

                                        {/* Settle Action Button */}
                                        <button
                                            type="button"
                                            onClick={handleConfirmPayment}
                                            disabled={selectedInvoiceIds.length === 0 || isSubmitting}
                                            className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2 ${selectedInvoiceIds.length === 0 || isSubmitting
                                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20 active:scale-[0.99]'
                                                }`}
                                        >
                                            {isSubmitting ? (
                                                <span className="flex items-center gap-2">
                                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                                    Processing In-Person Payment...
                                                </span>
                                            ) : (
                                                <>
                                                    <CheckCircle2 className="w-5 h-5" />
                                                    Confirm & Settle Payment (${totalSelectedAmount.toLocaleString('en-US')})
                                                </>
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 2: RECENT IN-PERSON TRANSACTIONS */}
            {activeTab === 'history' && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div>
                            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                                <History className="w-5 h-5 text-blue-600" />
                                Recent In-Person Cashier Transactions
                            </h3>
                            <p className="text-xs text-slate-400">
                                History of offline tuition payments collected at this hub counter.
                            </p>
                        </div>
                        <button
                            onClick={fetchRecentTransactions}
                            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-all"
                            title="Refresh"
                        >
                            <RefreshCw className={`w-4 h-4 ${isLoadingRecent ? 'animate-spin' : ''}`} />
                        </button>
                    </div>

                    {isLoadingRecent ? (
                        <div className="py-12 text-center text-xs text-slate-400">Loading recent cashier transactions...</div>
                    ) : recentTransactions.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                            No recent offline cashier transactions recorded for this hub yet.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left">
                                <thead>
                                    <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50/50">
                                        <th className="py-3 px-4">Receipt / Order</th>
                                        <th className="py-3 px-4">Student</th>
                                        <th className="py-3 px-4">Classes Paid</th>
                                        <th className="py-3 px-4">Method</th>
                                        <th className="py-3 px-4 text-right">Amount</th>
                                        <th className="py-3 px-4 text-center">Date & Time</th>
                                        <th className="py-3 px-4 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {recentTransactions.map(tx => (
                                        <tr key={tx.transaction_id} className="hover:bg-slate-50/50 transition-colors">
                                            <td className="py-3 px-4 font-mono font-bold text-blue-700">
                                                {tx.order_code}
                                            </td>
                                            <td className="py-3 px-4 font-semibold text-slate-800">
                                                {tx.student_name}
                                                <span className="text-[10px] text-slate-400 block font-normal">
                                                    ID: #{tx.student_id}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                                                {tx.class_names || 'Tuition'}
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    {tx.payment_method}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">
                                                ${Number(tx.amount).toLocaleString('en-US')}
                                            </td>
                                            <td className="py-3 px-4 text-center text-slate-500">
                                                {tx.paid_at}
                                            </td>
                                            <td className="py-3 px-4 text-center">
                                                <button
                                                    onClick={() => {
                                                        setReceiptData({
                                                            transactionId: tx.transaction_id,
                                                            orderCode: tx.order_code,
                                                            paidAt: tx.paid_at,
                                                            paymentMethod: tx.payment_method,
                                                            studentId: tx.student_id,
                                                            studentName: tx.student_name,
                                                            totalAmount: Number(tx.amount),
                                                            tenderedAmount: Number(tx.amount),
                                                            changeDue: 0,
                                                            cashierNotes: tx.cashier_notes || '',
                                                            cashierName: currentUser?.name || 'Cashier',
                                                            invoices: [{
                                                                invoiceId: 0,
                                                                classId: 0,
                                                                className: tx.class_names,
                                                                subject: 'Tuition Fee',
                                                                cycle: 1,
                                                                amount: tx.amount
                                                            }]
                                                        });
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-all border border-blue-200"
                                                >
                                                    <Printer className="w-3.5 h-3.5" />
                                                    View Receipt
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* DIGITAL RECEIPT MODAL */}
            {receiptData && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
                    <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        {/* Modal Header */}
                        <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-6 relative">
                            <button
                                onClick={handleFinishReceipt}
                                className="absolute right-4 top-4 p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-all"
                            >
                                <X className="w-5 h-5" />
                            </button>

                            <div className="flex items-center gap-2 mb-1">
                                <CheckCircle2 className="w-5 h-5 text-emerald-200" />
                                <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                                    Official Tuition Receipt
                                </span>
                            </div>
                            <h3 className="text-2xl font-extrabold text-white">Payment Received</h3>
                            <p className="text-xs text-emerald-100 mt-1">
                                Order Reference: <span className="font-mono font-bold text-white">{receiptData.orderCode}</span>
                            </p>
                        </div>

                        {/* Receipt Body */}
                        <div id="printable-receipt" className="p-6 space-y-4 text-xs font-sans">
                            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                                <div>
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">TutorDesk Hub</p>
                                    <p className="font-bold text-slate-800 text-sm">{hubInfo?.hub_name || 'TutorDesk Elite Academy'}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Date & Time</p>
                                    <p className="font-medium text-slate-700">{new Date(receiptData.paidAt).toLocaleString()}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 pb-3 border-b border-slate-100">
                                <div>
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Student Name</p>
                                    <p className="font-bold text-slate-900 text-sm">{receiptData.studentName}</p>
                                    <p className="text-slate-400 font-mono text-[11px]">ID: #{receiptData.studentId}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">Payment Method</p>
                                    <p className="font-bold text-emerald-700 text-sm">{receiptData.paymentMethod}</p>
                                    <p className="text-slate-500 text-[11px]">Cashier: {receiptData.cashierName}</p>
                                </div>
                            </div>

                            {/* Line items table */}
                            <div>
                                <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-2">Paid Classes & Cycles</p>
                                <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-100">
                                    {receiptData.invoices.map((inv, idx) => (
                                        <div key={idx} className="flex justify-between items-center text-slate-700">
                                            <div>
                                                <p className="font-bold text-slate-900">{inv.className}</p>
                                                <p className="text-[11px] text-slate-400">Cycle {inv.cycle} • {inv.subject}</p>
                                            </div>
                                            <p className="font-mono font-bold text-slate-900">${Number(inv.amount).toLocaleString('en-US')}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Totals */}
                            <div className="space-y-1.5 pt-2 border-t border-slate-200">
                                <div className="flex justify-between items-center text-slate-600">
                                    <span>Total Amount:</span>
                                    <span className="font-mono font-extrabold text-slate-900 text-base">${receiptData.totalAmount.toLocaleString('en-US')}</span>
                                </div>
                                {receiptData.paymentMethod === 'Cash' && receiptData.tenderedAmount > 0 && (
                                    <>
                                        <div className="flex justify-between items-center text-slate-500">
                                            <span>Cash Tendered:</span>
                                            <span className="font-mono font-semibold">${receiptData.tenderedAmount.toLocaleString('en-US')}</span>
                                        </div>
                                        <div className="flex justify-between items-center text-emerald-700 font-semibold">
                                            <span>Change Returned:</span>
                                            <span className="font-mono font-bold">${receiptData.changeDue.toLocaleString('en-US')}</span>
                                        </div>
                                    </>
                                )}
                            </div>

                            {receiptData.cashierNotes && (
                                <div className="p-2.5 bg-slate-50 rounded-lg text-slate-600 text-[11px] border border-slate-100">
                                    <span className="font-bold text-slate-700">Note:</span> {receiptData.cashierNotes}
                                </div>
                            )}

                            <div className="text-center pt-2 text-[10px] text-slate-400">
                                Thank you for your payment! Please retain this receipt for your records.
                            </div>
                        </div>

                        {/* Modal Footer Actions */}
                        <div className="bg-slate-50 p-4 border-t border-slate-200 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={handlePrintReceipt}
                                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs rounded-xl transition-all shadow-xs"
                            >
                                <Printer className="w-4 h-4 text-slate-500" />
                                Print Receipt
                            </button>
                            <button
                                type="button"
                                onClick={handleFinishReceipt}
                                className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all shadow-sm"
                            >
                                <Check className="w-4 h-4" />
                                Done & Next Student
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
