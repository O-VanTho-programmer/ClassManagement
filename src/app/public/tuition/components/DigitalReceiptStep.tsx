'use client';

import React from 'react';
import { CheckCircle2, ArrowLeft, Printer } from 'lucide-react';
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
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-xl shadow-emerald-500/10">
                    <CheckCircle2 className="w-10 h-10" />
                </div>
                <h2 className="text-3xl font-black text-white tracking-tight">
                    Payment Completed Successfully!
                </h2>
                <p className="text-xs sm:text-sm text-slate-400">
                    Your tuition payment has been verified by the banking core and confirmed.
                </p>
            </div>

            {/* Printable Digital Receipt Card */}
            <div id="tuition-receipt" className="bg-white text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden print:p-0 print:shadow-none">
                {/* Watermark PAID Stamp */}
                <div className="absolute right-6 top-8 pointer-events-none opacity-15 rotate-12 select-none">
                    <span className="text-6xl sm:text-7xl font-black text-emerald-700 border-8 border-emerald-700 px-4 py-2 rounded-2xl">
                        PAID
                    </span>
                </div>

                {/* Receipt Header */}
                <div className="border-b border-slate-200 pb-6">
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-xl font-black text-slate-900 tracking-tight">TUTORDESK ACADEMY</h3>
                            <p className="text-xs text-slate-500">{order.hub_name || 'Class Management Hub'}</p>
                        </div>
                        <div className="text-right">
                            <span className="text-xs uppercase tracking-wider font-bold text-slate-400">Official Receipt</span>
                            <p className="text-sm font-bold text-slate-800 font-mono">#{order.order_code}</p>
                        </div>
                    </div>
                </div>

                {/* Payer & Transaction Meta */}
                <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-200 text-xs">
                    <div>
                        <p className="text-slate-400 uppercase font-semibold text-[10px]">Student Details</p>
                        <p className="font-bold text-slate-800 text-sm">{order.student_name}</p>
                        <p className="text-slate-500">Student ID: #{order.student_id}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-slate-400 uppercase font-semibold text-[10px]">Payment Details</p>
                        <p className="font-semibold text-slate-700">Method: VietQR Transfer</p>
                        <p className="text-slate-500 font-mono text-[11px]">
                            Ref: {order.transaction?.bank_transaction_ref || 'BANK_VERIFIED'}
                        </p>
                        <p className="text-slate-500 text-[11px]">
                            Date: {order.transaction?.paid_at || new Date().toLocaleString()}
                        </p>
                    </div>
                </div>

                {/* Itemized Classes Table */}
                <div className="py-4 border-b border-slate-200">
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
                                    <td className="py-2.5 font-semibold">
                                        {item.class_name}
                                        <span className="block text-[11px] text-slate-400 font-normal">{item.subject}</span>
                                    </td>
                                    <td className="py-2.5 text-center text-slate-500">#{item.version}</td>
                                    <td className="py-2.5 text-right font-bold text-slate-900">
                                        ${Number(item.amount).toLocaleString('en-US')}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Grand Total */}
                <div className="pt-4 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-600">Total Paid:</span>
                    <span className="text-2xl font-black text-emerald-600">
                        ${Number(order.total_amount).toLocaleString('en-US')}
                    </span>
                </div>

                {/* Footer message */}
                <div className="mt-6 pt-4 border-t border-dashed border-slate-200 text-center text-[11px] text-slate-400">
                    <p>Thank you for your prompt tuition payment!</p>
                    <p>This digital receipt serves as official proof of payment in the TutorDesk system.</p>
                </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <button
                    onClick={onRestart}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Make Another Payment
                </button>

                <button
                    onClick={() => window.print()}
                    className="w-full sm:w-auto px-8 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25"
                >
                    <Printer className="w-4 h-4" />
                    Print / Save Digital Receipt
                </button>
            </div>
        </div>
    );
}
