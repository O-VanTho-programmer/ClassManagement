'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, ScanFace, ShieldAlert, UserCheck } from 'lucide-react';
import api from '@/lib/axios';
import LoadingState from '@/components/QueryState/LoadingState';
import TeacherFaceRegistryModal, { TeacherFaceItem } from '@/components/FaceSecurity/TeacherFaceRegistryModal';

export default function TeacherFaceSecurityPage() {
    const { hub_id } = useParams();
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [teachers, setTeachers] = useState<TeacherFaceItem[]>([]);
    const [currentUserId, setCurrentUserId] = useState<number | null>(null);
    const [canManageAll, setCanManageAll] = useState(false);
    const [selectedTeacher, setSelectedTeacher] = useState<TeacherFaceItem | null>(null);

    const fetchRegistry = useCallback(async () => {
        if (!hub_id) return;
        setLoading(true);
        try {
            const res = await api.get(`/hub/${hub_id}/teachers/face-registry`);
            setTeachers(res.data?.teachers || []);
            setCurrentUserId(res.data?.currentUserId || null);
            setCanManageAll(Boolean(res.data?.canManageAll));
        } catch (err) {
            console.error('Failed to fetch teacher face registry:', err);
        } finally {
            setLoading(false);
        }
    }, [hub_id]);

    useEffect(() => {
        fetchRegistry();
    }, [fetchRegistry]);

    if (loading) {
        return <LoadingState fullScreen message="Loading teacher biometric profiles..." />;
    }

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-8 space-y-6">
            <div className="max-w-5xl mx-auto space-y-4">
                <button
                    type="button"
                    onClick={() => router.push(`/dashboard/hub/${hub_id}/teacher`)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Teacher Management
                </button>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
                            <ScanFace className="w-7 h-7 text-indigo-600" />
                            Teacher Face Biometrics
                        </h1>
                        <p className="text-sm text-slate-500 mt-1">
                            Register Face ID profiles so teachers can clock in securely using facial verification before each class session.
                        </p>
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Teacher</th>
                                <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Hub Role</th>
                                <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Biometric Status</th>
                                <th className="px-6 py-3.5 text-right text-xs font-bold text-slate-500 uppercase tracking-wider">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                            {teachers.map((t) => {
                                const isSelf = currentUserId === t.id;
                                const canEditThis = isSelf || canManageAll;
                                return (
                                    <tr key={t.id} className="hover:bg-slate-50/70">
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="flex items-center gap-3">
                                                {t.face_img_url ? (
                                                    <img
                                                        src={t.face_img_url}
                                                        alt={t.name}
                                                        className="w-10 h-10 rounded-full object-cover border border-slate-200"
                                                    />
                                                ) : (
                                                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-sm">
                                                        {t.name.charAt(0)}
                                                    </div>
                                                )}
                                                <div>
                                                    <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                                        {t.name}
                                                        {isSelf && (
                                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                                                You
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-slate-500">{t.email}</div>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="px-6 py-4 whitespace-nowrap text-xs font-semibold text-slate-700">
                                            {t.role_hub || 'Teacher'}
                                        </td>

                                        <td className="px-6 py-4 whitespace-nowrap">
                                            {t.is_registered ? (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                    Face ID Registered
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                                    <ShieldAlert className="w-3.5 h-3.5" />
                                                    Not Registered
                                                </span>
                                            )}
                                        </td>

                                        <td className="px-6 py-4 whitespace-nowrap text-right">
                                            {canEditThis ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedTeacher(t)}
                                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer"
                                                >
                                                    <UserCheck className="w-3.5 h-3.5" />
                                                    {t.is_registered ? 'Update Face ID' : 'Register Face ID'}
                                                </button>
                                            ) : (
                                                <span className="text-xs text-slate-400">Self-registration only</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            <TeacherFaceRegistryModal
                teacher={selectedTeacher}
                hubId={hub_id as string}
                isOpen={!!selectedTeacher}
                onClose={() => setSelectedTeacher(null)}
                onSuccess={fetchRegistry}
            />
        </div>
    );
}
