'use client';

import { useGetClassesByHubIdQuery } from '@/hooks/useGetClassesByHubIdQuery';
import CalendarSchedule, {
  CalendarClickMeta,
  ScheduleClockInRecord,
  ScheduleLeaveRequest,
} from '@/components/CalendarSchedule/CalendarSchedule';
import LeaveRequestModal, { SelectedLeaveSession } from '@/components/LeaveRequestModal/LeaveRequestModal';
import TeacherClockInModal from '@/components/TeacherClockInModal/TeacherClockInModal';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import LoadingState from '@/components/QueryState/LoadingState';
import ErrorState from '@/components/QueryState/ErrorState';
import api from '@/lib/axios';
import type { ClassData } from '@/types/ClassData';
import { CalendarOff, ExternalLink, ScanFace, X } from 'lucide-react';

interface PopoverState {
  classData: ClassData;
  meta: CalendarClickMeta;
}

export default function ClassSchedulePage() {
  const { hub_id } = useParams();
  const router = useRouter();
  const {
    data: classList = [],
    isLoading: isLoadingClassList,
    isError: isErrorClassList,
    error: errorClassList,
  } = useGetClassesByHubIdQuery(hub_id as string);

  const [leaveRequests, setLeaveRequests] = useState<ScheduleLeaveRequest[]>([]);
  const [clockIns, setClockIns] = useState<ScheduleClockInRecord[]>([]);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [modalSession, setModalSession] = useState<SelectedLeaveSession | null>(null);
  const [clockInSession, setClockInSession] = useState<SelectedLeaveSession | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const fetchScheduleMeta = useCallback(async () => {
    if (!hub_id) return;
    try {
      const [leaveRes, clockInRes] = await Promise.all([
        api.get(`/hub/${hub_id}/leave-requests?scope=schedule`),
        api.get(`/hub/${hub_id}/clock-in?scope=schedule`),
      ]);
      setLeaveRequests(leaveRes.data?.requests || []);
      setClockIns(clockInRes.data?.clockIns || []);
    } catch (err) {
      console.error('Failed to fetch schedule metadata:', err);
    }
  }, [hub_id]);

  useEffect(() => {
    fetchScheduleMeta();
  }, [fetchScheduleMeta]);

  // Close floating side menu on outside click or Escape
  useEffect(() => {
    if (!popover) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [popover]);

  if (isLoadingClassList) return <LoadingState fullScreen message="Loading your class..." />;
  if (isErrorClassList)
    return (
      <ErrorState
        fullScreen
        title="Error Loading Class"
        message={errorClassList?.message || 'Something went wrong while loading your class. Please try again.'}
        onRetry={() => window.location.reload()}
      />
    );

  const handleEventClick = (classData: ClassData, meta?: CalendarClickMeta) => {
    if (!meta) return;
    setPopover({ classData, meta });
  };

  // Compute safe fixed position next to the clicked session block
  const getPopoverStyle = (): React.CSSProperties => {
    if (!popover) return {};
    const { rect } = popover.meta;
    const menuWidth = 240;
    const menuHeight = 185;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;

    let left = rect.right + 10;
    if (left + menuWidth > viewportW - 12) {
      left = Math.max(12, rect.left - menuWidth - 10);
    }
    let top = rect.top;
    if (top + menuHeight > viewportH - 12) {
      top = Math.max(12, viewportH - menuHeight - 12);
    }
    return { position: 'fixed', top, left, width: menuWidth, zIndex: 45 };
  };

  return (
    <div className="relative p-2 sm:p-4">
      <CalendarSchedule
        onEventClick={handleEventClick}
        classes={classList}
        leaveRequests={leaveRequests}
        clockIns={clockIns}
      />

      {/* Contextual Side Popover Menu next to clicked session */}
      {popover && (
        <div
          ref={popoverRef}
          style={getPopoverStyle()}
          className="bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{popover.classData.name}</p>
              <p className="text-[11px] text-slate-500 font-medium">
                {popover.meta.dateStr} • {popover.meta.session.startTime} - {popover.meta.session.endTime}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-1.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                setClockInSession({
                  classData: popover.classData,
                  session: popover.meta.session,
                  date: popover.meta.date,
                  dateStr: popover.meta.dateStr,
                });
                setPopover(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer text-left"
            >
              <ScanFace className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Clock In</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModalSession({
                  classData: popover.classData,
                  session: popover.meta.session,
                  date: popover.meta.date,
                  dateStr: popover.meta.dateStr,
                });
                setPopover(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer text-left"
            >
              <CalendarOff className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Request Leave</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const classId = popover.classData.id;
                setPopover(null);
                router.push(`/dashboard/hub/${hub_id}/classes/${classId}`);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-left"
            >
              <ExternalLink className="w-4 h-4 text-slate-500 shrink-0" />
              <span>View Class Details</span>
            </button>
          </div>
        </div>
      )}

      {/* Leave Request Form Modal */}
      <LeaveRequestModal
        isOpen={!!modalSession}
        onClose={() => setModalSession(null)}
        hubId={hub_id as string}
        selectedSession={modalSession}
        onSuccess={fetchScheduleMeta}
      />

      {/* Teacher Clock-In Modal */}
      <TeacherClockInModal
        isOpen={!!clockInSession}
        onClose={() => setClockInSession(null)}
        hubId={hub_id as string}
        classData={clockInSession?.classData || null}
        session={clockInSession?.session || null}
        sessionDateStr={clockInSession?.dateStr || null}
        onSuccess={fetchScheduleMeta}
      />
    </div>
  );
}
