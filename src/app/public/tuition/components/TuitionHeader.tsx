'use client';

import React from 'react';
import { Wallet } from 'lucide-react';

export type PaymentStep = 'select_student' | 'select_classes' | 'scan_vietqr' | 'digital_receipt';

interface TuitionHeaderProps {
    currentStep: PaymentStep;
    hubName?: string;
}

export default function TuitionHeader({ currentStep, hubName }: TuitionHeaderProps) {
    return (
        <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-xl sticky top-0 z-30 px-6 py-4 shadow-xs">
            <div className="max-w-5xl mx-auto flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-md shadow-blue-500/20 text-white">
                        <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                        <span className="text-lg font-bold tracking-tight text-slate-900 flex items-center gap-1.5">
                            TutorDesk <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold border border-blue-200">Payment Gate</span>
                        </span>
                        <p className="text-xs text-slate-500">
                            {hubName ? `Official Checkout • ${hubName}` : 'Official Student Tuition Checkout'}
                        </p>
                    </div>
                </div>

                {/* Step indicator */}
                <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-500">
                    <span className={`px-3 py-1 rounded-full transition-all ${currentStep === 'select_student' ? 'bg-blue-600 text-white font-semibold shadow-xs shadow-blue-500/20' : 'bg-slate-100 text-slate-600 border border-slate-200/60'}`}>
                        1. Select Student
                    </span>
                    <span className="text-slate-300 font-bold">→</span>
                    <span className={`px-3 py-1 rounded-full transition-all ${currentStep === 'select_classes' ? 'bg-blue-600 text-white font-semibold shadow-xs shadow-blue-500/20' : 'bg-slate-100 text-slate-600 border border-slate-200/60'}`}>
                        2. Choose Classes
                    </span>
                    <span className="text-slate-300 font-bold">→</span>
                    <span className={`px-3 py-1 rounded-full transition-all ${currentStep === 'scan_vietqr' ? 'bg-blue-600 text-white font-semibold shadow-xs shadow-blue-500/20' : 'bg-slate-100 text-slate-600 border border-slate-200/60'}`}>
                        3. VietQR
                    </span>
                    <span className="text-slate-300 font-bold">→</span>
                    <span className={`px-3 py-1 rounded-full transition-all ${currentStep === 'digital_receipt' ? 'bg-emerald-600 text-white font-semibold shadow-xs shadow-emerald-500/20' : 'bg-slate-100 text-slate-600 border border-slate-200/60'}`}>
                        4. Receipt
                    </span>
                </div>
            </div>
        </header>
    );
}
