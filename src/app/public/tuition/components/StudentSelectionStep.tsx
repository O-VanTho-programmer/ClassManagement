'use client';

import React, { useState, useEffect } from 'react';
import { Search, User, Building2, Clock, CheckCircle2, ArrowRight, RefreshCw } from 'lucide-react';
import { useGetPublicStudents } from '@/hooks/payment/usePaymentHooks';
import { PublicStudent } from '@/lib/api/payment/types';

interface StudentSelectionStepProps {
    onSelectStudent: (student: PublicStudent) => void;
}

export default function StudentSelectionStep({ onSelectStudent }: StudentSelectionStepProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedQuery(searchTerm);
        }, 300);
        return () => clearTimeout(handler);
    }, [searchTerm]);

    const { data: students = [], isLoading } = useGetPublicStudents(debouncedQuery);

    return (
        <div className="max-w-2xl mx-auto w-full space-y-6">
            <div className="text-center space-y-2">
                <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                    Who is paying tuition today?
                </h1>
                <p className="text-slate-400 text-sm sm:text-base">
                    Select or search for the student profile to view and purchase enrolled classes.
                </p>
            </div>

            {/* Search Input */}
            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by student name or student ID..."
                    className="w-full pl-12 pr-4 py-3.5 bg-white/5 hover:bg-white/10 focus:bg-white/10 border border-white/10 focus:border-indigo-500 rounded-2xl text-white placeholder:text-slate-500 outline-none transition-all shadow-inner text-sm sm:text-base"
                />
            </div>

            {/* Student List */}
            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {isLoading ? (
                    <div className="py-12 flex flex-col items-center justify-center text-slate-400 space-y-3">
                        <RefreshCw className="w-8 h-8 animate-spin text-indigo-400" />
                        <p className="text-sm">Finding student records...</p>
                    </div>
                ) : students.length === 0 ? (
                    <div className="p-8 text-center bg-white/5 rounded-2xl border border-white/5 text-slate-400">
                        <User className="w-10 h-10 mx-auto mb-2 text-slate-500 opacity-60" />
                        <p className="font-semibold text-slate-300">No students found</p>
                        <p className="text-xs text-slate-500 mt-1">Try another search keyword or verify the student registration.</p>
                    </div>
                ) : (
                    students.map((s) => {
                        const hasUnpaid = Number(s.unpaid_invoices_count) > 0;
                        return (
                            <button
                                key={s.student_id}
                                onClick={() => onSelectStudent(s)}
                                className="w-full text-left p-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-500/50 transition-all flex items-center justify-between group shadow-sm hover:shadow-indigo-500/10"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-indigo-500/20 to-purple-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-300 font-bold text-lg group-hover:scale-105 transition-transform">
                                        {s.student_name.charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-white group-hover:text-indigo-300 transition-colors">
                                            {s.student_name}
                                        </h3>
                                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                                            <span className="flex items-center gap-1">
                                                <Building2 className="w-3.5 h-3.5" />
                                                {s.hub_name}
                                            </span>
                                            <span>•</span>
                                            <span>ID: #{s.student_id}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    {hasUnpaid ? (
                                        <div className="text-right">
                                            <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300 font-medium">
                                                <Clock className="w-3 h-3" />
                                                {s.unpaid_invoices_count} Unpaid
                                            </span>
                                            <p className="text-xs font-semibold text-slate-300 mt-1">
                                                ${Number(s.total_unpaid_amount).toLocaleString('en-US')}
                                            </p>
                                        </div>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-medium">
                                            <CheckCircle2 className="w-3 h-3" />
                                            All Settled
                                        </span>
                                    )}
                                    <ArrowRight className="w-5 h-5 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all" />
                                </div>
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );
}
