'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Check, AlertCircle, QrCode, RefreshCw, CheckCircle2, BookOpen } from 'lucide-react';
import { useGetStudentUnpaidClasses, useCreatePaymentOrder } from '@/hooks/payment/usePaymentHooks';
import { PublicStudent, PaymentOrder, UnpaidInvoiceItem } from '@/lib/api/payment/types';

interface ClassSelectionStepProps {
    student: PublicStudent;
    onBack: () => void;
    onOrderCreated: (order: PaymentOrder) => void;
}

export default function ClassSelectionStep({ student, onBack, onOrderCreated }: ClassSelectionStepProps) {
    const { data, isLoading, isError, error } = useGetStudentUnpaidClasses(student.student_id);
    const unpaidInvoices: UnpaidInvoiceItem[] = data?.unpaid_invoices || [];

    const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<number[]>([]);
    const createOrderMutation = useCreatePaymentOrder();

    // Pre-select all invoices when invoices load
    useEffect(() => {
        if (unpaidInvoices.length > 0) {
            setSelectedInvoiceIds(unpaidInvoices.map(inv => inv.invoice_id));
        }
    }, [unpaidInvoices.length]);

    const handleToggleInvoice = (invoiceId: number) => {
        setSelectedInvoiceIds(prev =>
            prev.includes(invoiceId) ? prev.filter(id => id !== invoiceId) : [...prev, invoiceId]
        );
    };

    const handleToggleSelectAll = () => {
        if (selectedInvoiceIds.length === unpaidInvoices.length) {
            setSelectedInvoiceIds([]);
        } else {
            setSelectedInvoiceIds(unpaidInvoices.map(inv => inv.invoice_id));
        }
    };

    const combinedTotal = useMemo(() => {
        return unpaidInvoices
            .filter(inv => selectedInvoiceIds.includes(inv.invoice_id))
            .reduce((sum, inv) => sum + Number(inv.amount), 0);
    }, [unpaidInvoices, selectedInvoiceIds]);

    const handleCreateOrder = () => {
        if (selectedInvoiceIds.length === 0) return;

        createOrderMutation.mutate({
            studentId: student.student_id,
            invoiceIds: selectedInvoiceIds
        }, {
            onSuccess: (res) => {
                if (res.order) {
                    onOrderCreated(res.order);
                }
            },
            onError: (err: any) => {
                const message = err.response?.data?.message || err.message || 'Failed to create payment order';
                alert(message);
            }
        });
    };

    return (
        <div className="max-w-3xl mx-auto w-full space-y-6">
            {/* Top Navigation */}
            <div className="flex items-center justify-between">
                <button
                    onClick={onBack}
                    className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-blue-600 font-semibold transition-colors group cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                    Switch Student
                </button>

                <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Enrolled Hub:</span>
                    <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                        {student.hub_name}
                    </span>
                </div>
            </div>

            {/* Student Info Card */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-white shadow-sm shadow-blue-500/20 text-base">
                        {student.student_name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h2 className="text-lg font-bold text-slate-900">{student.student_name}</h2>
                        <p className="text-xs text-slate-500">Select one or multiple classes to bundle for tuition payment</p>
                    </div>
                </div>

                {unpaidInvoices.length > 0 && (
                    <button
                        onClick={handleToggleSelectAll}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-100 transition-colors px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 cursor-pointer"
                    >
                        {selectedInvoiceIds.length === unpaidInvoices.length ? 'Deselect All' : 'Select All'}
                    </button>
                )}
            </div>

            {/* Content List */}
            {isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-500 space-y-3 bg-white/60 rounded-2xl border border-slate-200/60 backdrop-blur-sm">
                    <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
                    <p className="text-sm font-medium">Fetching class invoices...</p>
                </div>
            ) : isError ? (
                <div className="p-8 text-center bg-rose-50 rounded-2xl border border-rose-200 text-rose-700 space-y-1">
                    <AlertCircle className="w-8 h-8 mx-auto text-rose-500" />
                    <p className="font-bold">Failed to load invoices</p>
                    <p className="text-xs text-rose-600">{(error as any)?.message || 'Please try again later.'}</p>
                </div>
            ) : unpaidInvoices.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200 shadow-xs">
                        <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900">No Outstanding Tuition!</h3>
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                        {student.student_name} currently has no unpaid class invoices. All tuition cycles are up to date.
                    </p>
                    <button
                        onClick={onBack}
                        className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-all shadow-md shadow-blue-500/20 cursor-pointer"
                    >
                        Select Another Student
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {unpaidInvoices.map((inv) => {
                        const isSelected = selectedInvoiceIds.includes(inv.invoice_id);
                        const amountNum = Number(inv.amount);

                        return (
                            <div
                                key={inv.invoice_id}
                                onClick={() => handleToggleInvoice(inv.invoice_id)}
                                className={`p-4 sm:p-5 rounded-2xl border-2 transition-all duration-150 cursor-pointer flex items-center justify-between ${
                                    isSelected
                                        ? 'bg-blue-50/70 border-blue-600 shadow-sm shadow-blue-500/10'
                                        : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/50 shadow-xs'
                                }`}
                            >
                                <div className="flex items-center gap-4">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-all ${
                                        isSelected
                                            ? 'bg-blue-600 border-blue-600 text-white'
                                            : 'border-slate-300 bg-white'
                                    }`}>
                                        {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                                    </div>

                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h4 className="font-bold text-slate-900 text-base">
                                                {inv.class_name}
                                            </h4>
                                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold border border-slate-200/60">
                                                {inv.subject}
                                            </span>
                                            {inv.is_overdue === 1 && (
                                                <span className="text-[11px] px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" /> Overdue
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-500 mt-1 flex-wrap">
                                            <span>Billing Cycle: #{inv.version} ({inv.tuition_type})</span>
                                            <span className="text-slate-300">•</span>
                                            <span>Due: {inv.due_date}</span>
                                            {inv.teacher_name && (
                                                <>
                                                    <span className="text-slate-300">•</span>
                                                    <span>Teacher: {inv.teacher_name}</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="text-right pl-3 shrink-0">
                                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                                        ${amountNum.toLocaleString('en-US')}
                                    </p>
                                    <p className="text-[11px] text-slate-400 font-medium">Tuition Fee</p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Combined Total Floating Footer */}
            {unpaidInvoices.length > 0 && (
                <div className="sticky bottom-4 z-20 p-4 sm:p-5 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-xl shadow-blue-900/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                        <p className="text-xs text-slate-500">
                            Selected: <span className="font-bold text-slate-900">{selectedInvoiceIds.length}</span> of {unpaidInvoices.length} classes
                        </p>
                        <div className="flex items-baseline gap-2 mt-0.5">
                            <span className="text-xs text-slate-500 font-medium">Total Payment:</span>
                            <span className="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight">
                                ${combinedTotal.toLocaleString('en-US')}
                            </span>
                        </div>
                    </div>

                    <button
                        onClick={handleCreateOrder}
                        disabled={selectedInvoiceIds.length === 0 || createOrderMutation.isPending}
                        className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm transition-all shadow-md shadow-blue-600/25 flex items-center justify-center gap-2 cursor-pointer"
                    >
                        {createOrderMutation.isPending ? (
                            <>
                                <RefreshCw className="w-4 h-4 animate-spin" />
                                Generating VietQR...
                            </>
                        ) : (
                            <>
                                <QrCode className="w-4 h-4" />
                                Proceed to VietQR Checkout
                            </>
                        )}
                    </button>
                </div>
            )}
        </div>
    );
}
