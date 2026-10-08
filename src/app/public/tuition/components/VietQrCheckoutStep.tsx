'use client';

import React, { useState, useEffect } from 'react';
import { ArrowLeft, Copy, Check, RefreshCw, Sparkles, ShieldCheck } from 'lucide-react';
import { useGetPaymentOrderStatus, useSimulateBankingWebhook } from '@/hooks/payment/usePaymentHooks';
import { PaymentOrder } from '@/lib/api/payment/types';

interface VietQrCheckoutStepProps {
    order: PaymentOrder;
    onBack: () => void;
    onPaymentCompleted: (completedOrder: PaymentOrder) => void;
}

export default function VietQrCheckoutStep({ order, onBack, onPaymentCompleted }: VietQrCheckoutStepProps) {
    const [copiedField, setCopiedField] = useState<string | null>(null);

    // React Query polling hook: Automatically polls every 3 seconds while in this step
    const { data } = useGetPaymentOrderStatus(order.order_code, order.status !== 'Completed');
    const simulateMutation = useSimulateBankingWebhook();

    useEffect(() => {
        if (data?.order && data.order.status === 'Completed') {
            onPaymentCompleted(data.order);
        }
    }, [data?.order?.status, onPaymentCompleted]);

    const handleCopy = (text: string, field: string) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const handleSimulateWebhook = () => {
        simulateMutation.mutate(order.order_code, {
            onSuccess: (res) => {
                if (res.webhook_result?.status === 'success' || res.status === 'already_completed') {
                    // Refetch status immediately will trigger completion
                }
            },
            onError: (err: any) => {
                alert(err.response?.data?.message || err.message || 'Simulation failed');
            }
        });
    };

    return (
        <div className="max-w-2xl mx-auto w-full space-y-6">
            <div className="flex items-center justify-between">
                <button
                    onClick={onBack}
                    className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-blue-600 font-semibold transition-colors group cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                    Change Selected Classes
                </button>

                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-3 py-1 rounded-full shadow-xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Live Radar Active
                </div>
            </div>

            {/* Order Summary & VietQR Card */}
            <div className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-xl shadow-blue-900/5 space-y-6">
                <div className="text-center space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-blue-600 font-bold px-3 py-0.5 rounded-full bg-blue-50 border border-blue-200/60">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        NAPAS 24/7 Instant Interbank
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight pt-1">
                        Scan QR to Settle Tuition
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                        Open your Mobile Banking app (Vietcombank, MB, Techcombank, etc.) and scan the dynamic QR code below.
                    </p>
                </div>

                {/* VietQR Image Display */}
                <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl shadow-md max-w-xs mx-auto border-2 border-blue-100">
                    <img
                        src={order.viet_qr_url}
                        alt="VietQR Payment Code"
                        className="w-full h-auto rounded-xl object-contain"
                    />
                    <div className="mt-2 text-center">
                        <p className="text-[11px] font-extrabold text-slate-800 tracking-wider">NAPAS 24/7 INTERBANK</p>
                        <p className="text-[10px] text-slate-500 font-medium">Auto-recon verified via bank webhook</p>
                    </div>
                </div>

                {/* Transfer Details with 1-Click Copy */}
                <div className="space-y-2 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60">
                        <span className="text-slate-500 font-medium">Beneficiary Bank:</span>
                        <span className="font-bold text-slate-900">{order.bank_details.bank_id} (MB Bank)</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60">
                        <span className="text-slate-500 font-medium">Account Number:</span>
                        <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-blue-700 text-sm tracking-wide">{order.bank_details.account_no}</span>
                            <button
                                onClick={() => handleCopy(order.bank_details.account_no, 'account_no')}
                                className="p-1 rounded-md hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                                title="Copy Account Number"
                            >
                                {copiedField === 'account_no' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60">
                        <span className="text-slate-500 font-medium">Account Name:</span>
                        <span className="font-bold text-slate-900 uppercase">{order.bank_details.account_name}</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60">
                        <span className="text-slate-500 font-medium">Tuition Amount:</span>
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-emerald-600 text-base">${order.total_amount.toLocaleString('en-US')}</span>
                            <button
                                onClick={() => handleCopy(order.total_amount.toString(), 'amount')}
                                className="p-1 rounded-md hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                                title="Copy Amount"
                            >
                                {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center justify-between py-2 px-3 bg-blue-50/80 rounded-xl border border-blue-200/80 mt-1">
                        <div>
                            <span className="text-blue-900 font-bold block">Transfer Memo / Order Code:</span>
                            <p className="text-[10px] text-blue-600">Must include this exact memo code in your transfer</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="font-mono font-extrabold text-blue-700 text-sm tracking-wider">{order.order_code}</span>
                            <button
                                onClick={() => handleCopy(order.order_code, 'order_code')}
                                className="p-1.5 rounded-md hover:bg-blue-100 text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                                title="Copy Transfer Memo"
                            >
                                {copiedField === 'order_code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Live Status Indicator & Developer Test Button */}
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                        <div className="text-left">
                            <p className="text-xs font-bold text-slate-800">Listening for bank webhook confirmation...</p>
                            <p className="text-[11px] text-slate-500">Page updates automatically within seconds after funds transfer.</p>
                        </div>
                    </div>

                    <button
                        onClick={handleSimulateWebhook}
                        disabled={simulateMutation.isPending}
                        className="text-xs px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200 text-amber-800 font-bold transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
                    >
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        {simulateMutation.isPending ? 'Simulating Transfer...' : 'Simulate Bank Webhook (Test)'}
                    </button>
                </div>
            </div>
        </div>
    );
}
