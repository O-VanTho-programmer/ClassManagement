'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Edit, Loader2, RefreshCw, ShieldAlert, ShieldCheck, ShieldOff, Sparkles, AlertTriangle } from 'lucide-react';
import LoadingState from '../QueryState/LoadingState';
import ErrorState from '../QueryState/ErrorState';
import IconButton from '../IconButton/IconButton';
import Button from '../Button/Button';
import { addStudentHomeworkQuestion } from '@/lib/api/addStudentHomeworkQuestion';
import { saveGrade } from '@/lib/api/HomeworkSubmission/saveGrade';
import { useQueryClient } from '@tanstack/react-query';
import { useAlert } from '../AlertProvider/AlertContext';
import api from '@/lib/axios';

interface GradingJobSummary {
    jobId: number;
    status: 'Queued' | 'Running' | 'Completed' | 'Skipped' | 'Failed';
    pendingCount: number;
    totalBatches: number;
    completedBatches: number;
    failedBatches: number;
    queueProvider: string;
    gradedCount: number;
    needsReviewCount: number;
    errorMessage?: string | null;
}

interface TableDetailStudentSubmissionsProps {
    studentSubmissionsList: StudentWithHomework[],
    handleOpenGrader: (submission: StudentWithHomework) => void,
    isLoading: boolean,
    isError: boolean,
    error?: string | null,
    total_question: number,
    students_homework_questions: StudentHomeworkQuestions[],
    answerKey: string,
    class_homework_id: string,
}

export default function TableDetailStudentSubmissions({
    studentSubmissionsList,
    handleOpenGrader,
    isLoading,
    isError,
    error,
    total_question,
    students_homework_questions,
    class_homework_id,
    answerKey,
}: TableDetailStudentSubmissionsProps) {
    const params = useParams();
    const hubId = params?.hub_id as string | undefined;
    const queryClient = useQueryClient();
    const { showAlert } = useAlert();

    const questionColumns = Array.from({ length: total_question }, (_, i) => i + 1);

    const [isEnqueueing, setIsEnqueueing] = useState<boolean>(false);
    const [gradingStudent, setGradingStudent] = useState<string[]>([]);
    const [activeJob, setActiveJob] = useState<GradingJobSummary | null>(null);
    const lastCompletedBatchesRef = useRef<number>(0);

    const fetchLatestJob = useCallback(async () => {
        if (!hubId || !class_homework_id) return null;
        try {
            const res = await api.get(`/hub/${hubId}/agent/grading_jobs?classHomeworkId=${class_homework_id}&limit=1`);
            const job: GradingJobSummary | null = res.data?.jobs?.[0] || null;
            setActiveJob(job);
            if (job) {
                const doneNow = (job.completedBatches || 0) + (job.failedBatches || 0);
                if (doneNow > lastCompletedBatchesRef.current) {
                    lastCompletedBatchesRef.current = doneNow;
                    queryClient.invalidateQueries({
                        queryKey: ['student_homework_question_by_class_homework_id', class_homework_id],
                    });
                }
            }
            return job;
        } catch {
            return null;
        }
    }, [hubId, class_homework_id, queryClient]);

    useEffect(() => {
        fetchLatestJob();
    }, [fetchLatestJob]);

    useEffect(() => {
        if (!activeJob || (activeJob.status !== 'Queued' && activeJob.status !== 'Running')) {
            return;
        }
        const timer = setInterval(() => {
            fetchLatestJob();
        }, 2500);
        return () => clearInterval(timer);
    }, [activeJob, fetchLatestJob]);

    const mapStudentSubmissionList = useMemo(() => {
        const mapStudentSubmissions = new Map<string, StudentWithHomework>();

        studentSubmissionsList.forEach((s) => {
            mapStudentSubmissions.set(s.id, s);
        });

        return mapStudentSubmissions;
    }, [studentSubmissionsList]);

    if (isLoading) {
        return <LoadingState message='Loading gradebook...' />
    }

    if (isError) {
        return <ErrorState message={error || 'Error loading gradebook'} />
    }

    const onOpenGrader = (studentId: string) => {
        const selectedStudentSubmission = mapStudentSubmissionList.get(studentId);

        if (selectedStudentSubmission === undefined) {
            return;
        }

        handleOpenGrader(selectedStudentSubmission);
    }

    const isJobActive = activeJob?.status === 'Queued' || activeJob?.status === 'Running';
    const isGrading = isEnqueueing || isJobActive;

    const handleGradeAllBatch = async (retryJobId?: number) => {
        if (!answerKey) {
            showAlert("Please set an Answer Key first.", 'warning');
            return;
        }
        if (!hubId) {
            showAlert("Unable to identify hub context.", 'error');
            return;
        }

        setIsEnqueueing(true);
        try {
            const res = await api.post(`/hub/${hubId}/agent/grading_jobs`, {
                classHomeworkId: Number(class_homework_id),
                ...(retryJobId ? { retryJobId } : {}),
            });
            const data = res.data;
            if (data?.queued) {
                lastCompletedBatchesRef.current = 0;
                showAlert(
                    `Queued ${data.pendingCount} ungraded submission(s) across ${data.totalBatches} batch(es). You can safely leave this page.`,
                    'success'
                );
                await fetchLatestJob();
            } else {
                showAlert(data?.reason || "No ungraded submissions queued.", data?.alreadyRunning ? 'info' : 'warning');
                await fetchLatestJob();
            }
        } catch (err: any) {
            showAlert(err?.response?.data?.message || "Failed to queue AI grading job.", 'error');
        } finally {
            setIsEnqueueing(false);
        }
    };

    return (
        <div className="p-8 bg-gray-50 min-h-screen">
            <div className='flex justify-between items-center mb-4'>
                <h1 className="text-2xl font-bold text-gray-900 mb-6">Homework Gradebook</h1>
                <Button style='bg-gradient-to-r from-blue-500 to-indigo-600 text-white font-medium rounded-lg hover:from-blue-600 hover:to-indigo-700 transition-all shadow-md disabled:bg-gray-400 disabled:from-gray-400 disabled:cursor-not-allowed'
                    color='blue' title={isJobActive ? 'Grading in Background...' : 'Grade All Ungraded'} onClick={() => handleGradeAllBatch()}
                    disabled={isGrading}
                    isSaving={isGrading}
                    icon={isGrading ? Loader2 : Sparkles}
                />
            </div>

            {activeJob && (
                <div
                    className={`mb-4 px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                        activeJob.status === 'Completed'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : activeJob.status === 'Failed'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    }`}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        {isJobActive ? (
                            <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                        ) : activeJob.status === 'Completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <div>
                            <div className="font-bold flex flex-wrap items-center gap-2">
                                <span>
                                    Background AI Grading (Job #{activeJob.jobId}): {activeJob.status}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-current/15 text-[10px] font-mono">
                                    Batch {Math.min(activeJob.totalBatches, activeJob.completedBatches + activeJob.failedBatches)} / {activeJob.totalBatches}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-current/15 text-[10px]">
                                    {activeJob.queueProvider === 'vercel_queue' ? 'Vercel Queue' : 'Local Queue'}
                                </span>
                            </div>
                            <p className="text-[11px] opacity-85 mt-0.5">
                                {isJobActive
                                    ? `Graded ${activeJob.gradedCount} of ${activeJob.pendingCount} ungraded submission(s). You can safely navigate to other pages — you will be notified when complete.`
                                    : `Processed ${activeJob.gradedCount} graded, ${activeJob.needsReviewCount} flagged for review${activeJob.failedBatches > 0 ? `, ${activeJob.failedBatches} batch(es) failed` : ''}.${activeJob.errorMessage ? ` (${activeJob.errorMessage})` : ''}`}
                            </p>
                        </div>
                    </div>
                    {(activeJob.status === 'Failed' || activeJob.failedBatches > 0) && (
                        <button
                            type="button"
                            disabled={isGrading}
                            onClick={() => handleGradeAllBatch(activeJob.jobId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Ungraded Batches
                        </button>
                    )}
                </div>
            )}

            <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-100">
                            <tr>
                                <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider sticky left-0 bg-gray-100 z-20 w-64 min-w-[16rem] max-w-[16rem] border-r border-gray-200">
                                    Student Name
                                </th>
                                <th className="px-4 py-3 text-center text-xs font-bold text-gray-500 uppercase tracking-wider sticky left-64 bg-gray-100 z-20 w-24 min-w-[6rem] max-w-[6rem] border-r border-gray-200 shadow-[4px_0_10px_-4px_rgba(0,0,0,0.1)]">
                                    Total
                                </th>
                                {/* Dynamic Question Columns */}
                                {questionColumns.map(qNum => (
                                    <th key={qNum} className="px-3 py-3 text-center text-xs font-medium text-gray-500 uppercase border-l border-gray-200">
                                        Q{qNum}
                                    </th>
                                ))}
                                <th className="px-6 py-3 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {students_homework_questions.map((student) => {
                                const isGradingThisStudent = gradingStudent.includes(student.student_id);
                                const submission = mapStudentSubmissionList.get(student.student_id);

                                let statusColor = "bg-gray-100 text-gray-600";
                                let statusText = student.homework_status;

                                if (isGradingThisStudent) {
                                    statusColor = "bg-indigo-50 text-indigo-600 border border-indigo-100 animate-pulse";
                                    statusText = "AI Grading...";
                                } else if (student.is_graded_by_ai) {
                                    statusColor = 'bg-purple-100 text-purple-700';
                                    statusText = 'AI Grade';
                                } else if (student.needs_review) {
                                    statusColor = 'bg-amber-100 text-amber-700 border border-amber-200';
                                    statusText = 'Need Review!';
                                } else if (student.total_score !== null) {
                                    statusColor = 'bg-green-100 text-green-700';
                                    statusText = student.timing_status === 'Overdue' ? 'Graded (Late)' : 'Graded';
                                } else {
                                    switch (student.homework_status) {
                                        case 'Missed':
                                            statusColor = 'bg-red-100 text-red-700';
                                            break;
                                        case 'Submitted':
                                            statusColor = student.timing_status === 'Overdue' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700';
                                            statusText = student.timing_status === 'Overdue' ? 'Overdue' : 'Submitted';
                                            break;
                                        case 'Pending':
                                        default:
                                            statusColor = 'bg-yellow-100 text-yellow-700';
                                            break;
                                    }
                                }

                                const rowBgColor = isGradingThisStudent ? 'bg-indigo-50' : 'bg-white hover:bg-gray-50';

                                return (
                                    <tr
                                        key={student.student_id}
                                        className={`transition-colors duration-200 ${rowBgColor}`}
                                    >
                                        {/* --- Student Name & Status --- */}
                                        <td className="px-6 py-4 whitespace-nowrap sticky left-0 bg-inherit z-10 w-64 min-w-[16rem] max-w-[16rem] border-r border-gray-200">
                                            <div className="flex flex-col">
                                                <span className="text-sm font-medium text-gray-900 overflow-hidden text-ellipsis">{student.student_name}</span>
                                                <div className="mt-1 flex items-center gap-2">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${statusColor}`}>
                                                        {statusText}
                                                    </span>
                                                    {(student.homework_status === 'Submitted' || student.total_score !== null) && submission?.security_status && (
                                                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            submission.security_status === 'Verified'   ? 'bg-emerald-50 text-emerald-600 border-emerald-100' :
                                                            submission.security_status === 'Unverified' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                                                                                          'bg-gray-50 text-gray-400 border-gray-100'
                                                        }`}>
                                                            {submission.security_status === 'Verified'   && <ShieldCheck size={10} />}
                                                            {submission.security_status === 'Unverified' && <ShieldAlert size={10} />}
                                                            {submission.security_status === 'None'       && <ShieldOff size={10} />}
                                                            {submission.security_status}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </td>

                                        <td className="px-4 py-4 text-center sticky left-64 bg-inherit z-10 w-24 min-w-[6rem] max-w-[6rem] border-r border-gray-200 shadow-[4px_0_10px_-4px_rgba(0,0,0,0.1)]">
                                            {isGradingThisStudent ? (
                                                <div className="w-10 h-6 bg-gray-200 rounded animate-pulse mx-auto" />
                                            ) : (
                                                student.total_score !== null ? (
                                                    <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-bold ${Number(student.total_score) >= 50 ? 'bg-blue-100 text-blue-800' : 'bg-red-100 text-red-800'
                                                        }`}>
                                                        {student.total_score}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-300">-</span>
                                                )
                                            )}
                                        </td>

                                        {/* --- Question Scores (Dynamic Columns) --- */}
                                        {Array.from({ length: total_question }, (_, i) => i + 1).map((qNum) => {
                                            // Find data for this specific column #
                                            const questionData = student.questions.find(q => q.question_number === qNum);

                                            return (
                                                <td key={qNum} className="px-3 py-4 text-center text-sm border-l border-gray-100">
                                                    {isGradingThisStudent ? (
                                                        <div className="w-8 h-4 bg-gray-200 rounded animate-pulse mx-auto opacity-70" />
                                                    ) : (
                                                        questionData ? (
                                                            <div className="flex flex-col items-center">
                                                                <span className="font-medium text-gray-700">{questionData.grade}</span>
                                                                <span className="text-[10px] text-gray-400">/{questionData.max_grade}</span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-gray-300 text-xs">--</span>
                                                        )
                                                    )}
                                                </td>
                                            );
                                        })}

                                        {/* --- Actions --- */}
                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            {isGradingThisStudent ? (
                                                <span className="text-indigo-500 text-xs flex items-center justify-end gap-1">
                                                    <Loader2 size={14} className="animate-spin" /> Processing
                                                </span>
                                            ) : (
                                                student.homework_status === 'Pending' || student.homework_status === 'Missed' ? (
                                                    <span className="text-gray-400 text-xs italic cursor-default">No Submission</span>
                                                ) : (
                                                    <div className="flex justify-end gap-2">
                                                        <IconButton
                                                            className='text-blue-600 hover:text-blue-900 hover:bg-blue-50'
                                                            icon={Edit}
                                                            size={18}
                                                            onClick={() => onOpenGrader(student.student_id)}
                                                        />
                                                    </div>
                                                )
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}