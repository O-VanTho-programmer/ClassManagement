'use client';

import React, { useState, useEffect } from 'react';
import { ArrowLeft, Copy, Check, RefreshCw, Sparkles } from 'lucide-react';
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
                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" /> Change Selected Classes
                </button>

                <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    Live Payment Radar Active
                </div>
            </div>

            {/* Order Summary & VietQR Card */}
            <div className="bg-white/5 border border-white/10 rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl space-y-6">
                <div className="text-center space-y-1">
                    <span className="text-xs uppercase tracking-wider text-indigo-400 font-bold">
                        NAPAS 24/7 Fast Bank Transfer
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                        Scan QR to Complete Tuition
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-400">
                        Open your Mobile Banking app (Vietcombank, MB, Techcombank, etc.) and scan the QR code.
                    </p>
                </div>

                {/* VietQR Image Display */}
                <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl shadow-xl max-w-xs mx-auto border-4 border-indigo-500/20">
                    <img
                        src={order.viet_qr_url}
                        alt="VietQR Payment Code"
                        className="w-full h-auto rounded-xl object-contain"
                    />
                    <div className="mt-2 text-center">
                        <p className="text-[11px] font-bold text-slate-700">NAPAS 24/7 INTERBANK</p>
                        <p className="text-[10px] text-slate-500">Scan via any Vietnamese Banking App</p>
                    </div>
                </div>

                {/* Transfer Details with 1-Click Copy */}
                <div className="space-y-2 bg-white/5 border border-white/10 rounded-2xl p-4 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                        <span className="text-slate-400">Bank:</span>
                        <span className="font-bold text-white">{order.bank_details.bank_id} (MB Bank)</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                        <span className="text-slate-400">Account Number:</span>
                        <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-indigo-300">{order.bank_details.account_no}</span>
                            <button
                                onClick={() => handleCopy(order.bank_details.account_no, 'account_no')}
                                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                                title="Copy Account Number"
                            >
                                {copiedField === 'account_no' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                        <span className="text-slate-400">Account Name:</span>
                        <span className="font-bold text-white">{order.bank_details.account_name}</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                        <span className="text-slate-400">Amount:</span>
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-emerald-400 text-sm">${order.total_amount.toLocaleString('en-US')}</span>
                            <button
                                onClick={() => handleCopy(order.total_amount.toString(), 'amount')}
                                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                                title="Copy Amount"
                            >
                                {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center justify-between py-1.5 bg-indigo-500/10 px-2 rounded-lg border border-indigo-500/20">
                        <div>
                            <span className="text-indigo-300 font-semibold">Transfer Memo:</span>
                            <p className="text-[10px] text-indigo-400/80">Must include this exact memo code</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-amber-300 text-sm">{order.order_code}</span>
                            <button
                                onClick={() => handleCopy(order.order_code, 'order_code')}
                                className="p-1 rounded hover:bg-white/10 text-indigo-300 hover:text-white"
                                title="Copy Transfer Memo"
                            >
                                {copiedField === 'order_code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Live Status Indicator & Developer Test Button */}
                <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <RefreshCw className="w-5 h-5 animate-spin text-indigo-400" />
                        <div className="text-left">
                            <p className="text-xs font-semibold text-white">Listening for bank confirmation...</p>
                            <p className="text-[11px] text-slate-400">Page updates automatically once money is transferred.</p>
                        </div>
                    </div>

                    <button
                        onClick={handleSimulateWebhook}
                        disabled={simulateMutation.isPending}
                        className="text-xs px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 font-semibold transition-all flex items-center gap-1.5 disabled:opacity-50"
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        {simulateMutation.isPending ? 'Simulating Transfer...' : 'Simulate Bank Webhook (Test)'}
                    </button>
                </div>
            </div>
        </div>
    );
}
