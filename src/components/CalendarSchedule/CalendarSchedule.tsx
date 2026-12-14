import { ClassData } from "@/types/ClassData";
import { dayNames } from "@/utils/dayNames";
import getStartSundayOfWeek from "@/utils/getStartSundayOfWeek";
import getWeekDays from "@/utils/getWeekDays";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import React, { useMemo, useState } from "react";

export interface ScheduleLeaveRequest {
    LeaveRequestId: number;
    ClassId: number;
    ClassName?: string;
    LeaveDate: string;
    DayOfWeek?: string;
    StartTime: string;
    EndTime: string;
    Reason?: string;
    Status: "Pending" | "Approved" | "Rejected";
    CompensationType: "ExtendCycle" | "MakeupSession";
    ProposedMakeupDate?: string | null;
    ProposedMakeupStartTime?: string | null;
    ProposedMakeupEndTime?: string | null;
}

export interface CalendarClickMeta {
    session: ClassData["schedule"][0];
    date: Date;
    dateStr: string;
    rect: DOMRect;
}

export interface ScheduleClockInRecord {
    ClockInId: number;
    ClassId: number;
    TeacherUserId: number;
    SessionDate: string;
    SessionStartTime: string;
    Status: "OnTime" | "Late";
}

type CalendarScheduleProps = {
    classes: ClassData[];
    onEventClick: (classData: ClassData, meta?: CalendarClickMeta) => void;
    isLoading?: boolean;
    leaveRequests?: ScheduleLeaveRequest[];
    clockIns?: ScheduleClockInRecord[];
};

interface ProcessedEvent {
    event: ClassData;
    session: ClassData["schedule"][0];
    rowSpan: number;
    isMakeup?: boolean;
    makeupInfo?: ScheduleLeaveRequest;
}

const DEFAULT_START_HOUR = 7; // 7 AM
const DEFAULT_END_HOUR = 20; // 8 PM

// Generates an array of 30-minute time slots (e.g., "07:00", "07:30", ... "20:00")
const generate30MinTimeSlots = (startH: number, endH: number): string[] => {
    const slots: string[] = [];
    for (let h = startH; h <= endH; h++) {
        slots.push(`${h.toString().padStart(2, "0")}:00`);
        if (h < endH) {
            slots.push(`${h.toString().padStart(2, "0")}:30`);
        }
    }
    return slots;
};

const add30Minutes = (time: string): string => {
    const [hour, minute] = time.split(":").map(Number);
    if (minute === 30) {
        return `${(hour + 1).toString().padStart(2, "0")}:00`;
    }
    return `${hour.toString().padStart(2, "0")}:30`;
};

const timeToMinutes = (time: string): number => {
    if (typeof time !== "string" || !time.includes(":")) return DEFAULT_START_HOUR * 60;
    const [hour, minute] = time.split(":").map(Number);
    return (Number.isFinite(hour) ? hour : DEFAULT_START_HOUR) * 60 + (Number.isFinite(minute) ? minute : 0);
};

const floorTo30MinSlot = (time: string): string => {
    const total = timeToMinutes(time);
    const h = Math.floor(total / 60);
    const m = total % 60 >= 30 ? 30 : 0;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const formatHeaderDate = (date: Date): { day: string; date: string } => {
    return {
        day: date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(),
        date: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    };
};

const isSameDay = (d1: Date, d2: Date): boolean => {
    return (
        d1.getFullYear() === d2.getFullYear() &&
        d1.getMonth() === d2.getMonth() &&
        d1.getDate() === d2.getDate()
    );
};

const formatLocalYMD = (date: Date): string => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
};

export default function CalendarSchedule({
    classes = [],
    onEventClick,
    isLoading = false,
    leaveRequests = [],
    clockIns = [],
}: CalendarScheduleProps) {
    const [currentDate, setCurrentDate] = useState(new Date());

    const startOfWeek = useMemo(() => getStartSundayOfWeek(new Date(currentDate)), [currentDate]);
    const weekDays = useMemo(() => getWeekDays(startOfWeek), [startOfWeek]);
    const today = new Date();

    const { effectiveStartHour, effectiveEndHour } = useMemo(() => {
        let minH = DEFAULT_START_HOUR;
        let maxH = DEFAULT_END_HOUR;

        for (const cls of classes) {
            if (!Array.isArray(cls.schedule)) continue;
            for (const s of cls.schedule) {
                if (s.startTime) {
                    const sh = Math.floor(timeToMinutes(s.startTime) / 60);
                    if (sh < minH) minH = Math.max(0, sh);
                }
                if (s.endTime) {
                    const em = timeToMinutes(s.endTime);
                    const eh = Math.ceil(em / 60);
                    if (eh > maxH) maxH = Math.min(24, eh);
                }
            }
        }

        for (const lr of leaveRequests) {
            if (lr.ProposedMakeupStartTime) {
                const sh = Math.floor(timeToMinutes(lr.ProposedMakeupStartTime) / 60);
                if (sh < minH) minH = Math.max(0, sh);
            }
            if (lr.ProposedMakeupEndTime) {
                const eh = Math.ceil(timeToMinutes(lr.ProposedMakeupEndTime) / 60);
                if (eh > maxH) maxH = Math.min(24, eh);
            }
        }

        return { effectiveStartHour: minH, effectiveEndHour: maxH };
    }, [classes, leaveRequests]);

    const timeSlots30Min = useMemo(
        () => generate30MinTimeSlots(effectiveStartHour, effectiveEndHour),
        [effectiveStartHour, effectiveEndHour]
    );

    const goToPreviousWeek = () => {
        setCurrentDate(
            (prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7)
        );
    };

    const goToNextWeek = () => {
        setCurrentDate(
            (prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7)
        );
    };

    // Map leave requests by ClassId-YYYY-MM-DD-HH:mm
    const leaveMap = useMemo(() => {
        const map = new Map<string, ScheduleLeaveRequest>();
        for (const lr of leaveRequests) {
            if (lr.Status === "Rejected") continue;
            const key = `${Number(lr.ClassId)}-${lr.LeaveDate}-${lr.StartTime.slice(0, 5)}`;
            map.set(key, lr);
        }
        return map;
    }, [leaveRequests]);

    const clockInMap = useMemo(() => {
        const map = new Map<string, ScheduleClockInRecord>();
        for (const ci of clockIns) {
            const key = `${Number(ci.ClassId)}-${ci.SessionDate}-${ci.SessionStartTime.slice(0, 5)}`;
            map.set(key, ci);
        }
        return map;
    }, [clockIns]);

    // Map approved makeup sessions occurring in the visible week
    const weekDateSet = useMemo(() => {
        const map = new Map<string, string>();
        weekDays.forEach((d, idx) => {
            map.set(formatLocalYMD(d), dayNames[idx]);
        });
        return map;
    }, [weekDays]);

    const { eventsMap, coveredSlots } = useMemo(() => {
        const eventsMap = new Map<string, ProcessedEvent>();
        const coveredSlots = new Set<string>();

        for (const cls of classes) {
            if (!Array.isArray(cls.schedule)) continue;

            for (const session of cls.schedule) {
                const day = session.day.trim();
                const slotStartTime = floorTo30MinSlot(session.startTime);
                const startSlotMin = timeToMinutes(slotStartTime);
                const endMin = timeToMinutes(session.endTime);
                const rowSpan = Math.max(1, Math.ceil((endMin - startSlotMin) / 30));

                const eventKey = `${day}-${slotStartTime}`;
                eventsMap.set(eventKey, { event: cls, session, rowSpan });

                let currentTime = slotStartTime;
                for (let i = 0; i < rowSpan - 1; i++) {
                    currentTime = add30Minutes(currentTime);
                    coveredSlots.add(`${day}-${currentTime}`);
                }
            }
        }

        // Also overlay approved MakeupSessions in the current week
        for (const lr of leaveRequests) {
            if (
                lr.Status === "Approved" &&
                lr.CompensationType === "MakeupSession" &&
                lr.ProposedMakeupDate &&
                lr.ProposedMakeupStartTime &&
                lr.ProposedMakeupEndTime &&
                weekDateSet.has(lr.ProposedMakeupDate)
            ) {
                const dayName = weekDateSet.get(lr.ProposedMakeupDate)!;
                const startT = lr.ProposedMakeupStartTime.slice(0, 5);
                const endT = lr.ProposedMakeupEndTime.slice(0, 5);
                const slotStartT = floorTo30MinSlot(startT);
                const rowSpan = Math.max(
                    1,
                    Math.ceil((timeToMinutes(endT) - timeToMinutes(slotStartT)) / 30)
                );

                const eventKey = `${dayName}-${slotStartT}`;
                if (!eventsMap.has(eventKey) && !coveredSlots.has(eventKey)) {
                    const matchedClass = classes.find((c) => Number(c.id) === Number(lr.ClassId));
                    const fallbackClass: ClassData = matchedClass || {
                        id: String(lr.ClassId),
                        name: lr.ClassName || `Class #${lr.ClassId}`,
                        status: "Active",
                        schedule: [],
                        studentCount: 0,
                        teacher: "",
                        subject: "",
                        tuitionType: "Monthly",
                        startDate: "",
                        endDate: "",
                    };

                    eventsMap.set(eventKey, {
                        event: fallbackClass,
                        session: { day: dayName, startTime: startT, endTime: endT },
                        rowSpan,
                        isMakeup: true,
                        makeupInfo: lr,
                    });

                    let currentTime = slotStartT;
                    for (let i = 0; i < rowSpan - 1; i++) {
                        currentTime = add30Minutes(currentTime);
                        coveredSlots.add(`${dayName}-${currentTime}`);
                    }
                }
            }
        }

        return { eventsMap, coveredSlots };
    }, [classes, leaveRequests, weekDateSet]);

    return (
        <div className="bg-white p-6 rounded-xl shadow-lg border border-gray-200">
            {/* Header: Navigation and Current Week */}
            <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-800">My Weekly Schedule</h2>
                <div className="flex items-center space-x-2">
                    <button
                        onClick={goToPreviousWeek}
                        className="cursor-pointer p-2 rounded-full text-gray-500 hover:bg-gray-100"
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <span className="text-sm font-medium text-gray-700 w-48 text-center">
                        {startOfWeek.toLocaleDateString("en-US", { month: "long", day: "numeric" })}
                        {" - "}
                        {weekDays[6].toLocaleDateString("en-US", {
                            month: "long",
                            day: "numeric",
                            year: "numeric",
                        })}
                    </span>
                    <button
                        onClick={goToNextWeek}
                        className="cursor-pointer p-2 rounded-full text-gray-500 hover:bg-gray-100"
                    >
                        <ChevronRight size={20} />
                    </button>
                </div>
            </div>

            {/* Calendar Table */}
            <div className="overflow-x-auto overflow-y-scroll max-h-[550px] relative">
                {isLoading && (
                    <div className="absolute inset-0 bg-white bg-opacity-70 flex items-center justify-center z-30">
                        <Loader2 size={32} className="animate-spin text-blue-600" />
                    </div>
                )}
                <table className="min-w-full border-collapse border border-gray-200">
                    {/* Table Head (Days) */}
                    <thead className="sticky top-0 z-20 bg-white">
                        <tr>
                            <th className="w-20 border-r border-gray-200 p-2"></th>
                            {weekDays.map((date) => {
                                const { day } = formatHeaderDate(date);
                                const isToday = isSameDay(date, today);
                                return (
                                    <th
                                        key={date.toISOString()}
                                        className={`p-2 text-center border-b border-gray-200 ${
                                            isToday ? "bg-blue-50" : "bg-white"
                                        }`}
                                    >
                                        <span className="text-xs font-medium text-gray-500">{day}</span>
                                        <span
                                            className={`block text-lg font-bold ${
                                                isToday ? "text-blue-600" : "text-gray-800"
                                            }`}
                                        >
                                            {date.getDate()}
                                        </span>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>

                    {/* Table Body (Time Slots) */}
                    <tbody>
                        {timeSlots30Min.map((time) => {
                            const isFullHour = time.endsWith(":00");
                            return (
                                <tr key={time} className="h-[30px]">
                                    {/* Time Label Column */}
                                    <td
                                        className={`p-0 align-top border-r border-gray-200 ${
                                            isFullHour ? "border-t" : ""
                                        }`}
                                    >
                                        {isFullHour && (
                                            <span className="text-xs text-gray-400 relative top-0 right-2 float-right">
                                                {time}
                                            </span>
                                        )}
                                    </td>

                                    {/* Day Columns */}
                                    {dayNames.map((day, dayIndex) => {
                                        const eventKey = `${day}-${time}`;
                                        const cellDate = weekDays[dayIndex];
                                        const cellDateStr = formatLocalYMD(cellDate);

                                        if (eventsMap.has(eventKey)) {
                                            const { event, session, rowSpan, isMakeup } = eventsMap.get(eventKey)!;
                                            const leaveKey = `${Number(event.id)}-${cellDateStr}-${session.startTime.slice(0, 5)}`;
                                            const leaveInfo = !isMakeup ? leaveMap.get(leaveKey) : undefined;
                                            const clockInInfo = !isMakeup ? clockInMap.get(leaveKey) : undefined;
                                            const isApprovedLeave = leaveInfo?.Status === "Approved";
                                            const isPendingLeave = leaveInfo?.Status === "Pending";

                                            if (isMakeup) {
                                                return (
                                                    <td
                                                        key={eventKey}
                                                        rowSpan={rowSpan}
                                                        className="border border-emerald-200 bg-emerald-50 p-0 m-0 align-top"
                                                    >
                                                        <div className="w-full h-full text-left p-2 overflow-hidden bg-emerald-100 border border-emerald-300 text-emerald-900 rounded-lg shadow-xs">
                                                            <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white mb-0.5">
                                                                Makeup
                                                            </span>
                                                            <p className="text-xs font-bold truncate">{event.name}</p>
                                                            <p className="text-xs truncate">
                                                                {session.startTime} - {session.endTime}
                                                            </p>
                                                        </div>
                                                    </td>
                                                );
                                            }

                                            if (isApprovedLeave) {
                                                return (
                                                    <td
                                                        key={eventKey}
                                                        rowSpan={rowSpan}
                                                        className="border border-slate-200 bg-slate-100 p-0 m-0 align-top"
                                                    >
                                                        <button
                                                            type="button"
                                                            disabled
                                                            title="Session cancelled due to approved leave (Disabled)"
                                                            className="w-full h-full text-left p-2 overflow-hidden bg-slate-100 border border-dashed border-slate-300 text-slate-400 rounded-lg cursor-not-allowed opacity-75"
                                                        >
                                                            <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 mb-0.5">
                                                                On Leave (Disabled)
                                                            </span>
                                                            <p className="text-xs font-bold truncate line-through">
                                                                {event.name}
                                                            </p>
                                                            <p className="text-xs truncate line-through">
                                                                {session.startTime} - {session.endTime}
                                                            </p>
                                                        </button>
                                                    </td>
                                                );
                                            }

                                            return (
                                                <td
                                                    key={eventKey}
                                                    rowSpan={rowSpan}
                                                    className={`border p-0 m-0 align-top ${
                                                        isPendingLeave
                                                            ? "border-amber-200 bg-amber-50"
                                                            : "border-blue-200 bg-blue-50"
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            const rect = e.currentTarget.getBoundingClientRect();
                                                            onEventClick(event, {
                                                                session,
                                                                date: cellDate,
                                                                dateStr: cellDateStr,
                                                                rect,
                                                            });
                                                        }}
                                                        className={`cursor-pointer w-full h-full text-left p-2 overflow-hidden border rounded-lg shadow-sm transition-colors ${
                                                            isPendingLeave
                                                                ? "bg-amber-100/90 hover:bg-amber-200/80 border-amber-300 text-amber-900"
                                                                : "bg-blue-100 hover:bg-blue-200 border-blue-300 text-blue-800"
                                                        }`}
                                                    >
                                                        {isPendingLeave && (
                                                            <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500 text-white mb-0.5">
                                                                Pending Leave
                                                            </span>
                                                        )}
                                                        {clockInInfo && (
                                                            <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white mb-0.5 ml-0.5">
                                                                Clocked In ({clockInInfo.Status === "OnTime" ? "On Time" : "Late"})
                                                            </span>
                                                        )}
                                                        <p className="text-xs font-bold truncate">{event.name}</p>
                                                        <p className="text-xs truncate">
                                                            {session.startTime} - {session.endTime}
                                                        </p>
                                                    </button>
                                                </td>
                                            );
                                        }

                                        if (coveredSlots.has(eventKey)) {
                                            return null;
                                        }

                                        return (
                                            <td
                                                key={eventKey}
                                                className={`border ${
                                                    isFullHour ? "border-t-gray-200" : "border-t-transparent"
                                                } border-b-transparent border-r-gray-200 border-l-gray-200`}
                                            ></td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
