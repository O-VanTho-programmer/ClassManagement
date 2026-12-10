'use client';

import React, { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, ArrowRight, RefreshCw, GraduationCap } from 'lucide-react';
import TuitionHeader from './components/TuitionHeader';
import { useGetPublicHubs } from '@/hooks/payment/usePaymentHooks';

function TuitionHubSelectorContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryHubId = searchParams.get('hubId') || searchParams.get('hub_id');

    const { data: hubs = [], isLoading } = useGetPublicHubs();

    // Auto-redirect if hubId query param is present
    useEffect(() => {
        if (queryHubId) {
            router.replace(`/public/tuition/${queryHubId}`);
        }
    }, [queryHubId, router]);

    // Auto-redirect if only one hub exists in the system
    useEffect(() => {
        if (!queryHubId && hubs.length === 1) {
            router.replace(`/public/tuition/${hubs[0].hub_id}`);
        }
    }, [hubs, queryHubId, router]);

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/30 text-slate-900 flex flex-col justify-between selection:bg-blue-500 selection:text-white">
            <TuitionHeader currentStep="select_student" />

            <main className="max-w-2xl mx-auto w-full p-4 sm:p-6 md:p-8 flex-1 flex flex-col justify-center space-y-6">
                <div className="text-center space-y-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 text-xs font-semibold mb-1 shadow-xs">
                        <GraduationCap className="w-3.5 h-3.5" />
                        Select Educational Hub
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                        Choose your teaching hub
                    </h1>
                    <p className="text-slate-600 text-sm sm:text-base">
                        Select the branch or teaching hub your student is enrolled in to access tuition invoices.
                    </p>
                </div>

                {isLoading ? (
                    <div className="py-16 flex flex-col items-center justify-center text-slate-500 space-y-3 bg-white/60 rounded-2xl border border-slate-200/60 backdrop-blur-sm">
                        <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
                        <p className="text-sm font-medium">Loading available teaching hubs...</p>
                    </div>
                ) : hubs.length === 0 ? (
                    <div className="p-10 text-center bg-white rounded-2xl border border-slate-200/80 shadow-sm text-slate-500 space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                            <Building2 className="w-6 h-6" />
                        </div>
                        <p className="font-bold text-slate-800 text-base">No active hubs found</p>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto">
                            No active teaching hubs found. Please contact the administrator or verify your hub setup.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {hubs.map((hub) => (
                            <button
                                key={hub.hub_id}
                                onClick={() => router.push(`/public/tuition/${hub.hub_id}`)}
                                className="w-full text-left p-4 sm:p-5 rounded-2xl bg-white hover:bg-blue-50/40 border border-slate-200/80 hover:border-blue-300 transition-all duration-200 flex items-center justify-between group shadow-sm hover:shadow-md hover:shadow-blue-500/5 cursor-pointer"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200/80 flex items-center justify-center text-blue-700 font-extrabold text-lg group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-xs">
                                        <Building2 className="w-6 h-6" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors text-base">
                                            {hub.hub_name}
                                        </h3>
                                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                            {hub.description || 'Teaching Hub & Class Academy'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">
                                        Open Hub
                                    </span>
                                    <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-1 transition-all" />
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </main>

            <footer className="border-t border-slate-200/80 bg-white/60 backdrop-blur-sm py-4 px-6 text-center text-xs text-slate-500">
                <p>© {new Date().getFullYear()} TutorDesk Class Management. All tuition payments processed via Interbank NAPAS 24/7.</p>
            </footer>
        </div>
    );
}

export default function TuitionHubSelector() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
            </div>
        }>
            <TuitionHubSelectorContent />
        </Suspense>
    );
}
