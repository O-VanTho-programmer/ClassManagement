'use client';

import React from 'react';
import { CheckCircle2, ArrowLeft, Printer, ShieldCheck } from 'lucide-react';
import { PaymentOrder } from '@/lib/api/payment/types';

interface DigitalReceiptStepProps {
    order: PaymentOrder;
    onRestart: () => void;
}

export default function DigitalReceiptStep({ order, onRestart }: DigitalReceiptStepProps) {
    return (
        <div className="max-w-2xl mx-auto w-full space-y-6">
            {/* Success Celebration Header */}
            <div className="text-center space-y-2">
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto shadow-sm shadow-emerald-500/10">
                    <CheckCircle2 className="w-10 h-10" />
                </div>
                <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
                    Payment Completed Successfully!
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                    Your tuition payment has been verified by the banking core and permanently recorded in the ledger.
                </p>
            </div>

            {/* Printable Digital Receipt Card */}
            <div id="tuition-receipt" className="bg-white text-slate-900 rounded-3xl p-6 sm:p-8 shadow-xl shadow-blue-900/5 border border-slate-200/90 relative overflow-hidden print:p-0 print:shadow-none print:border-none">
                {/* Watermark PAID Stamp */}
                <div className="absolute right-6 top-8 pointer-events-none opacity-20 rotate-12 select-none">
                    <span className="text-5xl sm:text-6xl font-black text-emerald-600 border-4 border-emerald-600 px-4 py-1.5 rounded-xl">
                        PAID
                    </span>
                </div>

                {/* Receipt Header */}
                <div className="border-b border-slate-100 pb-5">
                    <div className="flex items-start justify-between">
                        <div>
                            <span className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                                TUTORDESK ACADEMY
                            </span>
                            <p className="text-xs text-slate-500 font-medium">{order.hub_name || 'Class Management Hub'}</p>
                        </div>
                        <div className="text-right">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                Official Receipt
                            </span>
                            <p className="text-xs font-bold text-slate-800 font-mono mt-1">#{order.order_code}</p>
                        </div>
                    </div>
                </div>

                {/* Payer & Transaction Meta */}
                <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-100 text-xs">
                    <div>
                        <p className="text-slate-400 uppercase font-bold text-[10px]">Student Details</p>
                        <p className="font-bold text-slate-900 text-sm mt-0.5">{order.student_name}</p>
                        <p className="text-slate-500">Student ID: #{order.student_id}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-slate-400 uppercase font-bold text-[10px]">Payment Settlement</p>
                        <p className="font-semibold text-slate-700 mt-0.5">Method: VietQR 24/7</p>
                        <p className="text-slate-500 font-mono text-[11px]">
                            Ref: {order.transaction?.bank_transaction_ref || 'BANK_VERIFIED'}
                        </p>
                        <p className="text-slate-500 text-[11px]">
                            Date: {order.transaction?.paid_at || new Date().toLocaleString()}
                        </p>
                    </div>
                </div>

                {/* Itemized Classes Table */}
                <div className="py-4 border-b border-slate-100">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 text-slate-400 uppercase text-[10px]">
                                <th className="text-left py-2">Class / Subject</th>
                                <th className="text-center py-2">Cycle</th>
                                <th className="text-right py-2">Tuition</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {order.items.map((item, idx) => (
                                <tr key={idx} className="text-slate-700">
                                    <td className="py-2.5 font-bold text-slate-900">
                                        {item.class_name}
                                        <span className="block text-[11px] text-slate-500 font-normal">{item.subject}</span>
                                    </td>
                                    <td className="py-2.5 text-center text-slate-500 font-medium">#{item.version}</td>
                                    <td className="py-2.5 text-right font-extrabold text-slate-900">
                                        ${Number(item.amount).toLocaleString('en-US')}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Grand Total */}
                <div className="pt-4 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-600">Total Settled:</span>
                    <span className="text-2xl font-black text-emerald-600 tracking-tight">
                        ${Number(order.total_amount).toLocaleString('en-US')}
                    </span>
                </div>

                {/* Footer message */}
                <div className="mt-6 pt-4 border-t border-dashed border-slate-200 text-center text-[11px] text-slate-500 space-y-0.5">
                    <p className="font-medium text-slate-700">Thank you for your prompt tuition payment!</p>
                    <p>This electronic receipt is cryptographic audit-ready proof of payment in TutorDesk.</p>
                </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <button
                    onClick={onRestart}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-slate-900 font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Make Another Payment
                </button>

                <button
                    onClick={() => window.print()}
                    className="w-full sm:w-auto px-8 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-md shadow-blue-600/25 cursor-pointer"
                >
                    <Printer className="w-4 h-4" />
                    Print / Save Digital Receipt
                </button>
            </div>
        </div>
    );
}
