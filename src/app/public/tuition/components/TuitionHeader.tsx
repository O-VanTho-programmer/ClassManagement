'use client';

import React from 'react';
import { Wallet } from 'lucide-react';

export type PaymentStep = 'select_student' | 'select_classes' | 'scan_vietqr' | 'digital_receipt';

interface TuitionHeaderProps {
    currentStep: PaymentStep;
}

export default function TuitionHeader({ currentStep }: TuitionHeaderProps) {
    return (
        <header className="border-b border-white/10 bg-slate-900/60 backdrop-blur-xl sticky top-0 z-30 px-6 py-4">
            <div className="max-w-5xl mx-auto flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
                        <Wallet className="w-5 h-5 text-white" />
                    </div>
                    <div>
                        <span className="text-lg font-bold tracking-tight text-white flex items-center gap-1.5">
                            TutorDesk <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">Payment Gate</span>
                        </span>
                        <p className="text-xs text-slate-400">Official Student Tuition Checkout</p>
                    </div>
                </div>

                {/* Step indicator */}
                <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-400">
                    <span className={`px-2.5 py-1 rounded-full transition-colors ${currentStep === 'select_student' ? 'bg-indigo-600 text-white font-semibold' : 'bg-white/5'}`}>
                        1. Select Student
                    </span>
                    <span>→</span>
                    <span className={`px-2.5 py-1 rounded-full transition-colors ${currentStep === 'select_classes' ? 'bg-indigo-600 text-white font-semibold' : 'bg-white/5'}`}>
                        2. Choose Classes
                    </span>
                    <span>→</span>
                    <span className={`px-2.5 py-1 rounded-full transition-colors ${currentStep === 'scan_vietqr' ? 'bg-indigo-600 text-white font-semibold' : 'bg-white/5'}`}>
                        3. VietQR
                    </span>
                    <span>→</span>
                    <span className={`px-2.5 py-1 rounded-full transition-colors ${currentStep === 'digital_receipt' ? 'bg-emerald-600 text-white font-semibold' : 'bg-white/5'}`}>
                        4. Receipt
                    </span>
                </div>
            </div>
        </header>
    );
}
