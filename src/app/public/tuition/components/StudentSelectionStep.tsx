'use client';

import React, { useState, useEffect } from 'react';
import { Search, User, Building2, Clock, CheckCircle2, ArrowRight, RefreshCw, GraduationCap } from 'lucide-react';
import { useGetPublicStudents } from '@/hooks/payment/usePaymentHooks';
import { PublicStudent } from '@/lib/api/payment/types';

interface StudentSelectionStepProps {
    hubId?: string;
    onSelectStudent: (student: PublicStudent) => void;
    onHubLoaded?: (hubName: string) => void;
}

export default function StudentSelectionStep({ hubId, onSelectStudent, onHubLoaded }: StudentSelectionStepProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedQuery(searchTerm);
        }, 300);
        return () => clearTimeout(handler);
    }, [searchTerm]);

    const { data, isLoading } = useGetPublicStudents(debouncedQuery, hubId);
    const students = data?.students || [];
    const hubInfo = data?.hub;

    useEffect(() => {
        if (hubInfo?.hub_name && onHubLoaded) {
            onHubLoaded(hubInfo.hub_name);
        }
    }, [hubInfo?.hub_name, onHubLoaded]);

    return (
        <div className="max-w-2xl mx-auto w-full space-y-6">
            <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 text-xs font-semibold mb-1 shadow-xs">
                    {hubInfo ? (
                        <>
                            <Building2 className="w-3.5 h-3.5" />
                            {hubInfo.hub_name}
                        </>
                    ) : (
                        <>
                            <GraduationCap className="w-3.5 h-3.5" />
                            Student Verification
                        </>
                    )}
                </div>
                <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                    Who is paying tuition today?
                </h1>
                <p className="text-slate-600 text-sm sm:text-base">
                    {hubInfo 
                        ? `Select or search for the student enrolled in ${hubInfo.hub_name} to view and settle invoices.` 
                        : "Search by student name or student ID to review outstanding class invoices and settle payments."
                    }
                </p>
            </div>

            {/* Search Input */}
            <div className="relative group">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none" />
                <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={hubInfo ? `Search students in ${hubInfo.hub_name}...` : "Search by student name or student ID (e.g., John Doe or #1)..."}
                    className="w-full pl-12 pr-4 py-3.5 bg-white border border-slate-200 hover:border-slate-300 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 rounded-2xl text-slate-900 placeholder:text-slate-400 outline-none transition-all shadow-sm text-sm sm:text-base"
                />
            </div>

            {/* Student List */}
            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {isLoading ? (
                    <div className="py-16 flex flex-col items-center justify-center text-slate-500 space-y-3 bg-white/60 rounded-2xl border border-slate-200/60 backdrop-blur-sm">
                        <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
                        <p className="text-sm font-medium">Searching student records...</p>
                    </div>
                ) : students.length === 0 ? (
                    <div className="p-10 text-center bg-white rounded-2xl border border-slate-200/80 shadow-sm text-slate-500 space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                            <User className="w-6 h-6" />
                        </div>
                        <p className="font-bold text-slate-800 text-base">No students found</p>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto">
                            {hubInfo 
                                ? `No students matched in ${hubInfo.hub_name}. Check the spelling or ID.` 
                                : "No matching records found. Verify the student name or ID entered in the search bar."}
                        </p>
                    </div>
                ) : (
                    students.map((s) => {
                        const hasUnpaid = Number(s.unpaid_invoices_count) > 0;
                        return (
                            <button
                                key={s.student_id}
                                onClick={() => onSelectStudent(s)}
                                className="w-full text-left p-4 sm:p-5 rounded-2xl bg-white hover:bg-blue-50/40 border border-slate-200/80 hover:border-blue-300 transition-all duration-200 flex items-center justify-between group shadow-sm hover:shadow-md hover:shadow-blue-500/5 cursor-pointer"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200/80 flex items-center justify-center text-blue-700 font-extrabold text-lg group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-xs">
                                        {s.student_name.charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors text-base">
                                            {s.student_name}
                                        </h3>
                                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                            <span className="flex items-center gap-1 font-medium">
                                                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                                {s.hub_name}
                                            </span>
                                            <span className="text-slate-300">•</span>
                                            <span className="font-mono text-slate-400">ID: #{s.student_id}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    {hasUnpaid ? (
                                        <div className="text-right">
                                            <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 font-semibold shadow-xs">
                                                <Clock className="w-3 h-3" />
                                                {s.unpaid_invoices_count} Unpaid
                                            </span>
                                            <p className="text-xs font-bold text-slate-900 mt-1">
                                                ${Number(s.total_unpaid_amount).toLocaleString('en-US')}
                                            </p>
                                        </div>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold shadow-xs">
                                            <CheckCircle2 className="w-3 h-3" />
                                            All Settled
                                        </span>
                                    )}
                                    <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-1 transition-all" />
                                </div>
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );
}
