'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Check, AlertCircle, QrCode, RefreshCw, CheckCircle2 } from 'lucide-react';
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
                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" /> Switch Student
                </button>

                <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Enrolled Hub:</span>
                    <span className="text-xs font-semibold text-indigo-300 bg-indigo-500/10 px-2.5 py-0.5 rounded-full border border-indigo-500/20">
                        {student.hub_name}
                    </span>
                </div>
            </div>

            {/* Student Info Card */}
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-white">
                        {student.student_name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h2 className="text-lg font-bold text-white">{student.student_name}</h2>
                        <p className="text-xs text-slate-400">Select one or multiple classes to pay tuition for</p>
                    </div>
                </div>

                {unpaidInvoices.length > 0 && (
                    <button
                        onClick={handleToggleSelectAll}
                        className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition-colors px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20"
                    >
                        {selectedInvoiceIds.length === unpaidInvoices.length ? 'Deselect All' : 'Select All'}
                    </button>
                )}
            </div>

            {/* Content List */}
            {isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-400 space-y-3">
                    <RefreshCw className="w-8 h-8 animate-spin text-indigo-400" />
                    <p className="text-sm">Fetching class invoices...</p>
                </div>
            ) : isError ? (
                <div className="p-8 text-center bg-rose-500/10 rounded-2xl border border-rose-500/20 text-rose-300">
                    <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-400" />
                    <p className="font-semibold">Failed to load invoices</p>
                    <p className="text-xs mt-1">{(error as any)?.message || 'Please try again later.'}</p>
                </div>
            ) : unpaidInvoices.length === 0 ? (
                <div className="p-12 text-center bg-white/5 rounded-3xl border border-white/10 space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                        <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-bold text-white">No Outstanding Tuition!</h3>
                    <p className="text-sm text-slate-400 max-w-md mx-auto">
                        {student.student_name} currently has no unpaid class invoices. All tuition cycles are up to date.
                    </p>
                    <button
                        onClick={onBack}
                        className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-all shadow-lg shadow-indigo-600/25"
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
                                className={`p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                                    isSelected
                                        ? 'bg-indigo-600/10 border-indigo-500 shadow-md shadow-indigo-500/10'
                                        : 'bg-white/5 border-white/10 hover:bg-white/10 opacity-75'
                                }`}
                            >
                                <div className="flex items-center gap-4">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-all ${
                                        isSelected
                                            ? 'bg-indigo-600 border-indigo-500 text-white'
                                            : 'border-slate-500 bg-white/5'
                                    }`}>
                                        {isSelected && <Check className="w-4 h-4" />}
                                    </div>

                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h4 className="font-bold text-white text-base">
                                                {inv.class_name}
                                            </h4>
                                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/10 text-slate-300 font-medium">
                                                {inv.subject}
                                            </span>
                                            {inv.is_overdue === 1 && (
                                                <span className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" /> Overdue
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                                            <span>Billing Cycle: #{inv.version} ({inv.tuition_type})</span>
                                            <span>•</span>
                                            <span>Due: {inv.due_date}</span>
                                            {inv.teacher_name && (
                                                <>
                                                    <span>•</span>
                                                    <span>Teacher: {inv.teacher_name}</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="text-right">
                                    <p className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                                        ${amountNum.toLocaleString('en-US')}
                                    </p>
                                    <p className="text-[11px] text-slate-400">Tuition Fee</p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Combined Total Floating Footer */}
            {unpaidInvoices.length > 0 && (
                <div className="sticky bottom-4 z-20 p-4 rounded-2xl bg-slate-900/90 backdrop-blur-xl border border-indigo-500/30 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                        <p className="text-xs text-slate-400">
                            Selected: <span className="font-bold text-white">{selectedInvoiceIds.length}</span> of {unpaidInvoices.length} classes
                        </p>
                        <div className="flex items-baseline gap-2 mt-0.5">
                            <span className="text-xs text-slate-400 font-medium">Total Payment:</span>
                            <span className="text-2xl font-black text-indigo-400 tracking-tight">
                                ${combinedTotal.toLocaleString('en-US')}
                            </span>
                        </div>
                    </div>

                    <button
                        onClick={handleCreateOrder}
                        disabled={selectedInvoiceIds.length === 0 || createOrderMutation.isPending}
                        className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm transition-all shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2"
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
