'use client';

import AddStudentIntoClassModal from "@/components/AddStudentIntoClassModal/AddStudentIntoClassModal";
import { useAlert } from "@/components/AlertProvider/AlertContext";
import CardDirection, { CardDirectionProps } from "@/components/CardDirection/CardDirection";
import ClassHeader from "@/components/ClassHeader/ClassHeader";
import NewStudentInHubModal from "@/components/NewStudentInHubModal/NewStudentInHubModal";
import OverlapAlert from "@/components/OverlapAlert/OverlapAlert";
import ErrorState from "@/components/QueryState/ErrorState";
import LoadingState from "@/components/QueryState/LoadingState";
import ViewStudentList from "@/components/ViewStudentList/ViewStudentList";
import { useGetAllStudentListByHubId } from "@/hooks/useGetAllStudentListByHubId";
import { useGetClassById } from "@/hooks/useGetClassById";
import { useGetClassesByHubIdQuery } from "@/hooks/useGetClassesByHubIdQuery";
import { useGetStudentListByClassId } from "@/hooks/useGetStudentListByClassId";
import { useGetClassInvoices } from "@/hooks/useGetClassInvoices";
import { addStudentIntoClassAPI } from "@/lib/api/addStudentIntoClassAPI";
import { newStudentInHub } from "@/lib/api/newStudentInHub";
import { useQueryClient } from "@tanstack/react-query";
import { AlbumIcon, CalendarCheck, Pen, CreditCard, Calendar, Clock, MapPin, User, Users, GraduationCap, ScanFace, Send } from "lucide-react";
import TeacherClockInModal from "@/components/TeacherClockInModal/TeacherClockInModal";
import { getCurrentClassCycleRange } from "@/lib/cycleUtils";
import { dayNames } from "@/utils/dayNames";
import api from "@/lib/axios";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";


export default function Class() {

    const { hub_id, class_id } = useParams();
    const { showAlert } = useAlert();
    const router = useRouter();

    const { data: classList = [], isLoading: isLoadingClassList, isError: isErrorClassList, error: errorClassList } = useGetClassesByHubIdQuery(hub_id as string);
    const { data: classData, isLoading: isLoadingClass, isError: isErrorClass, error: errorClass } = useGetClassById(class_id as string);
    const { data: studentDatas, isLoading: isLoadingStudent, isError: isErrorStudent, error: errorStudent } = useGetStudentListByClassId(class_id as string);
    const { data: allStudentList, isLoading: isLoadingAllStudentList, isError: isErrorAllStudentList, error: errorAllStudentList } = useGetAllStudentListByHubId(hub_id as string);
    const { data: invoices = [] } = useGetClassInvoices(class_id as string);


    const [overlapClasses, setOverlapClasses] = useState<FormattedOverlap | null>(null);
    const [openOverlapAlert, setOpenOverlapAlert] = useState<boolean>(false);

    const [openAddStudentIntoClassModal, setOpenAddStudentIntoClassModal] = useState(false);
    const [openNewStudentInHubModal, setOpenNewStudentInHubModal] = useState(false);
    const [openClockInModal, setOpenClockInModal] = useState(false);
    const [onlineSessions, setOnlineSessions] = useState<any[]>([]);
    const [watchRecordingUrl, setWatchRecordingUrl] = useState<string | null>(null);
    const [telegramChatId, setTelegramChatId] = useState<string>('');
    const [autoSendOnlineLink, setAutoSendOnlineLink] = useState<boolean>(false);
    const [telegramConfigured, setTelegramConfigured] = useState<boolean>(false);
    const [savingTelegram, setSavingTelegram] = useState<boolean>(false);
    const [testingTelegram, setTestingTelegram] = useState<boolean>(false);

    useEffect(() => {
        let cancelled = false;
        const loadTelegramSettings = async () => {
            try {
                const res = await api.get(`/hub/${hub_id}/classes/${class_id}/telegram`);
                if (cancelled) return;
                setTelegramChatId(res.data?.telegramChatId || '');
                setAutoSendOnlineLink(Boolean(res.data?.autoSendOnlineLink));
                setTelegramConfigured(Boolean(res.data?.telegramConfigured));
            } catch {
                // Ignore if user lacks view permission or endpoint not ready
            }
        };
        loadTelegramSettings();
        return () => {
            cancelled = true;
        };
    }, [hub_id, class_id]);

    const handleSaveTelegram = async () => {
        setSavingTelegram(true);
        try {
            const res = await api.put(`/hub/${hub_id}/classes/${class_id}/telegram`, {
                telegramChatId: telegramChatId.trim(),
                autoSendOnlineLink,
            });
            setTelegramChatId(res.data?.telegramChatId || '');
            setAutoSendOnlineLink(Boolean(res.data?.autoSendOnlineLink));
            showAlert('Telegram integration settings saved.', 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to save Telegram settings.', 'error');
        } finally {
            setSavingTelegram(false);
        }
    };

    const handleSendTelegramTest = async () => {
        setTestingTelegram(true);
        try {
            const res = await api.post(`/hub/${hub_id}/classes/${class_id}/telegram`, {
                telegramChatId: telegramChatId.trim(),
            });
            showAlert(res.data?.message || 'Test message sent to Telegram group!', 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to send Telegram test message.', 'error');
        } finally {
            setTestingTelegram(false);
        }
    };

    useEffect(() => {
        let cancelled = false;
        const loadOnlineSessions = async () => {
            try {
                const res = await api.get(`/hub/${hub_id}/clock-in?classId=${class_id}`);
                if (cancelled) return;
                const list = (res.data?.clockIns || []).filter(
                    (c: any) => Boolean(c.IsOnline) || c.RecordingUrl
                );
                setOnlineSessions(list);
            } catch {
                // Non-critical card; ignore errors
            }
        };
        loadOnlineSessions();
        return () => {
            cancelled = true;
        };
    }, [hub_id, class_id, openClockInModal]);

    // Resolve today's active/upcoming session or next scheduled session for Clock In
    const resolvedClockInTarget = useMemo(() => {
        if (!classData?.schedule || classData.schedule.length === 0) {
            return { session: null, dateStr: null };
        }
        const now = new Date();
        const todayIdx = now.getDay();
        const formatYMD = (d: Date) => {
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            return `${yyyy}-${mm}-${dd}`;
        };

        for (let offset = 0; offset < 7; offset++) {
            const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
            const targetDay = dayNames[(todayIdx + offset) % 7];
            const matches = classData.schedule.filter(
                (s) => s.day.trim().toLowerCase() === targetDay.toLowerCase()
            );
            if (matches.length > 0) {
                const dateStr = formatYMD(candidate);
                if (offset === 0) {
                    // Prefer an active or upcoming session today
                    const activeOrNext = matches.find((s) => {
                        const endDt = new Date(`${dateStr}T${s.endTime.slice(0, 5)}:00`);
                        return now <= endDt;
                    });
                    if (activeOrNext) return { session: activeOrNext, dateStr };
                    // If all today's sessions already ended, keep searching future days, fallback to matches[0]
                    continue;
                }
                return { session: matches[0], dateStr };
            }
        }
        return { session: classData.schedule[0], dateStr: formatYMD(now) };
    }, [classData]);

    const currentCycle = useMemo(() => {
        if (!classData) return null;
        return getCurrentClassCycleRange({
            classStartDateStr: (classData as any).rawStartDate || classData.startDate,
            classEndDateStr: (classData as any).rawEndDate || classData.endDate,
            tuitionType: classData.tuitionType,
            billingIntervalMonths: classData.billingIntervalMonths,
            extensions: (classData as any).cycleExtensions || [],
        });
    }, [classData]);

    const queryClient = useQueryClient();

    useEffect(() => {
        if (overlapClasses && Object.keys(overlapClasses).length > 0) {
            setOpenOverlapAlert(true);
        } else {
            setOpenOverlapAlert(false);
        }
    }, [overlapClasses]);

    const addStudentIntoClass = async (selectedStudentIds: string[], classId: string, enrollDate: string) => {
        try {
            const res = await addStudentIntoClassAPI(selectedStudentIds, classId, enrollDate);

            queryClient.invalidateQueries({ queryKey: ["get_student_list_by_class_id", class_id] });
            queryClient.invalidateQueries({ queryKey: ['all_student_list_by_hub_id', hub_id] });

            showAlert("Student(s) added successfully", "success");
            setOpenAddStudentIntoClassModal(false);
        } catch (error: any) {
            if (error.response?.status === 409) {
                setOverlapClasses(error.response.data.overlap_classes);
                return;
            }
        }
    }

    const newStudent = async (newStudentForm: StudentInputDto, classEnrollments: ClassEnrollmentDto[]) => {
        try {
            const newStudentIdRes = await newStudentInHub(newStudentForm, hub_id as string);

            for (const enrollment of classEnrollments) {
                await addStudentIntoClassAPI([newStudentIdRes], enrollment.classId, enrollment.enrollDate);
            }

            queryClient.invalidateQueries({ queryKey: ['all_student_list_by_hub_id', hub_id] });

            for (const enrollment of classEnrollments) {
                queryClient.invalidateQueries({ queryKey: ['get_student_list_by_class_id', enrollment.classId] });
            }

            showAlert("New student added successfully", "success");
            setOpenNewStudentInHubModal(false);
        } catch (error) {
            console.error("Error adding new student:", error);
        }
    }

    const cardData: CardDirectionProps[] = [
        {
            icon: CalendarCheck,
            title: "Attendance",
            descr: "Log and manage session attendance.",
            bg_clr: 'green',
            onClick: () => { router.push(`/dashboard/hub/${hub_id}/attendance/${class_id}/grid`); },
        },
        {
            icon: Pen,
            title: "Homework",
            descr: "Create homework tasks & view reviews.",
            bg_clr: 'blue',
            onClick: () => {
                router.push(`${class_id}/homework`);
            },
        },
        {
            icon: AlbumIcon,
            title: "Gradebooks",
            descr: "View student academic performance gradebooks.",
            bg_clr: 'red',
            onClick: () => { 
                router.push(`../grade_book/${class_id}`);
             },
        },
        {
            icon: CreditCard,
            title: "Tuition Invoices",
            descr: "Review student billing statuses & invoices.",
            bg_clr: 'yellow',
            onClick: () => { 
                router.push(`/dashboard/hub/${hub_id}/classes/${class_id}/invoices`);
             },
        },
    ];

    if (isLoadingClass) return <LoadingState fullScreen message="Loading your class..." />;
    if (isErrorClass || !classData) return (
        <ErrorState
            fullScreen
            title="Error Loading Class"
            message={errorClass?.message || "Something went wrong while loading your class. Please try again."}
            onRetry={() => window.location.reload()}
        />
    );

    return (
        <div className="space-y-6 pb-5">
            <ClassHeader
                classInfo={classData}
                actionSlot={
                    <button
                        type="button"
                        onClick={() => setOpenClockInModal(true)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors cursor-pointer"
                    >
                        <ScanFace className="w-4 h-4" />
                        <span>Clock In</span>
                    </button>
                }
            />

            <TeacherClockInModal
                isOpen={openClockInModal}
                onClose={() => setOpenClockInModal(false)}
                hubId={hub_id as string}
                classData={classData}
                session={resolvedClockInTarget.session}
                sessionDateStr={resolvedClockInTarget.dateStr}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Content */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Quick Actions Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                        {cardData.map((card, index) => (
                            <CardDirection
                                key={index}
                                title={card.title}
                                descr={card.descr}
                                bg_clr={card.bg_clr}
                                icon={card.icon}
                                onClick={card.onClick}
                            />
                        ))}
                    </div>

                    {/* Online Sessions & Recordings */}
                    {onlineSessions.length > 0 && (
                        <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                            <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase border-b border-slate-100 pb-2.5">
                                Online Sessions &amp; Recordings
                            </h3>
                            <div className="divide-y divide-slate-100">
                                {onlineSessions.slice(0, 8).map((s: any) => (
                                    <div key={s.ClockInId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                                        <div className="text-xs">
                                            <p className="font-semibold text-slate-800">
                                                {s.SessionDate} · {s.SessionStartTime} - {s.SessionEndTime}
                                            </p>
                                            <p className="text-slate-500">{s.TeacherName}</p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {s.MeetingUrl && (
                                                <a
                                                    href={s.MeetingUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold hover:bg-indigo-100"
                                                >
                                                    Open Meeting
                                                </a>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => router.push(`/dashboard/hub/${hub_id}/classes/${class_id}/live/${s.ClockInId}`)}
                                                className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100 cursor-pointer"
                                            >
                                                Recorder
                                            </button>
                                            {s.RecordingUrl && (
                                                <button
                                                    type="button"
                                                    onClick={() => setWatchRecordingUrl(s.RecordingUrl)}
                                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
                                                >
                                                    Watch Recording
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {watchRecordingUrl && (
                        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                            <div className="absolute inset-0 bg-slate-900/60" onClick={() => setWatchRecordingUrl(null)} />
                            <div className="relative bg-white rounded-xl shadow-2xl max-w-3xl w-full p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="font-bold text-slate-900 text-sm">Class Recording</h4>
                                    <button
                                        type="button"
                                        onClick={() => setWatchRecordingUrl(null)}
                                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                                    >
                                        Close
                                    </button>
                                </div>
                                <video src={watchRecordingUrl} controls autoPlay className="w-full max-h-[70vh] rounded-lg bg-black" />
                            </div>
                        </div>
                    )}

                    {/* Student List Section */}
                    <ViewStudentList
                        studentDatas={studentDatas}
                        invoices={invoices}
                        addStudentIntoClass={() => setOpenAddStudentIntoClassModal(true)}
                        newStudent={() => setOpenNewStudentInHubModal(true)}
                        isLoading={isLoadingStudent} 
                        isError={isErrorStudent} 
                        error={errorStudent} 
                    />
                </div>

                {/* Sidebar Column */}
                <div className="space-y-6">
                    {/* Schedule Card */}
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                        <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase border-b border-slate-100 pb-2.5 flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-indigo-500" />
                            Class Schedule
                        </h3>
                        <div className="space-y-2.5">
                            {classData.schedule && classData.schedule.length > 0 ? (
                                classData.schedule.map((session, index) => (
                                    <div key={index} className="flex items-center justify-between bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                        <span className="font-semibold text-slate-700 text-xs">{session.day}</span>
                                        <div className="flex items-center gap-1.5 text-slate-500 text-xs">
                                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                                            <span>{session.startTime} - {session.endTime}</span>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <p className="text-slate-400 text-xs italic">No schedule set</p>
                            )}
                        </div>
                    </div>

                    {/* Tuition Card */}
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                        <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase border-b border-slate-100 pb-2.5 flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-emerald-500" />
                            Tuition & Billing
                        </h3>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Tuition Fee</p>
                                <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                                    {classData.tuition ? `${Number(classData.tuition).toLocaleString()} VND` : "Free / Not Set"}
                                </p>
                            </div>
                            <div className="bg-emerald-50 text-emerald-700 font-bold px-2.5 py-1 rounded-md text-xs">
                                {classData.tuitionType}
                            </div>
                        </div>
                    </div>

                    {/* Academic Details Card */}
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase flex items-center gap-2">
                                <GraduationCap className="w-4 h-4 text-amber-500" />
                                Academic Period
                            </h3>
                            {currentCycle && (
                                <div className="flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                                        Cycle {currentCycle.cycleNumber}
                                    </span>
                                    {currentCycle.extendedDays > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold">
                                            +{currentCycle.extendedDays}d
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-xs text-slate-400 font-medium">Start Date</p>
                                <p className="text-sm font-semibold text-slate-700 mt-1">
                                    {currentCycle?.startDateDisplay || classData.startDate}
                                </p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-400 font-medium">End Date</p>
                                <p className="text-sm font-semibold text-slate-700 mt-1">
                                    {currentCycle?.endDateDisplay || classData.endDate || "Ongoing"}
                                </p>
                            </div>
                        </div>
                        {currentCycle && classData.startDate && (
                            <p className="text-[11px] text-slate-400 pt-1">
                                Class Launch Date: <span className="font-medium text-slate-600">{classData.startDate}</span>
                            </p>
                        )}
                        {classData.base && (
                            <div className="pt-3.5 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500">
                                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                <div>
                                    <span className="font-semibold text-slate-700 block mb-0.5">Classroom Location</span>
                                    <span className="text-slate-500">{classData.base}</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Teaching Staff Card */}
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                        <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase border-b border-slate-100 pb-2.5 flex items-center gap-2">
                            <User className="w-4 h-4 text-sky-500" />
                            Teaching Staff
                        </h3>
                        <div className="space-y-3.5">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs border border-slate-200">
                                    {classData.teacher ? classData.teacher.charAt(0).toUpperCase() : "?"}
                                </div>
                                <div>
                                    <p className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">Primary Instructor</p>
                                    <p className="text-sm font-semibold text-slate-700 mt-0.5">{classData.teacher}</p>
                                </div>
                            </div>

                            {classData.assistant && (
                                <div className="flex items-center gap-3 pt-3.5 border-t border-slate-100">
                                    <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs border border-slate-200">
                                        {classData.assistant.charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                        <p className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">Teaching Assistant</p>
                                        <p className="text-sm font-semibold text-slate-700 mt-0.5">{classData.assistant}</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Telegram Group & Online Link Auto-Dispatch Card */}
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200/70 p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase flex items-center gap-2">
                                <Send className="w-4 h-4 text-sky-500" />
                                Telegram Integration
                            </h3>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    telegramConfigured
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                            >
                                {telegramConfigured ? 'Bot Ready' : 'Token Missing'}
                            </span>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                    Telegram Group Chat ID
                                </label>
                                <input
                                    type="text"
                                    value={telegramChatId}
                                    onChange={(e) => setTelegramChatId(e.target.value)}
                                    placeholder="e.g. -1001234567890"
                                    className="w-full px-3 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                                />
                                <p className="text-[11px] text-slate-400 mt-1">
                                    Add the ClassHub bot to your class Telegram group and run <code className="bg-slate-100 px-1 rounded">/chatid</code> to get this ID.
                                </p>
                            </div>

                            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
                                <div>
                                    <span className="text-xs font-semibold text-slate-700 block">
                                        Auto-send online link (15m before class)
                                    </span>
                                    <span className="text-[11px] text-slate-400 block">
                                        Automatically dispatches a Jitsi room link before each scheduled session.
                                    </span>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={autoSendOnlineLink}
                                    onChange={(e) => setAutoSendOnlineLink(e.target.checked)}
                                    className="w-4 h-4 rounded accent-sky-600 cursor-pointer"
                                />
                            </label>

                            <div className="flex items-center gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={handleSaveTelegram}
                                    disabled={savingTelegram}
                                    className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                    {savingTelegram ? 'Saving...' : 'Save Telegram'}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSendTelegramTest}
                                    disabled={testingTelegram || !telegramChatId.trim()}
                                    className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                    {testingTelegram ? 'Sending...' : 'Test Message'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <AddStudentIntoClassModal
                allStudentList={allStudentList}
                studentsAlreadyInClass={studentDatas}
                isOpen={openAddStudentIntoClassModal}
                classId={class_id as string}
                onClose={() => setOpenAddStudentIntoClassModal(false)}
                onSubmit={addStudentIntoClass}
            />

            <NewStudentInHubModal
                availableClassDatas={classList}
                isOpen={openNewStudentInHubModal}
                onClose={() => setOpenNewStudentInHubModal(false)}
                onSubmit={newStudent}
            />

            {openOverlapAlert && (
                <OverlapAlert
                    overlapClasses={overlapClasses}
                    setOpenOverlapAlert={setOpenOverlapAlert}
                />
            )}
        </div>
    )
}
