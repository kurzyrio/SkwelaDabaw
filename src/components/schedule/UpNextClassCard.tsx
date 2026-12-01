import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bus, Check, Clock, MapPin } from 'lucide-react';
import { db } from '../../db';
import { ClassSchedule, TaskItem } from '../../types';
import { toggleTaskDone } from '../../services/taskSyncService';
import { formatTime12h } from './ScheduleManager';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

function parseTimeToMinutes(timeStr?: string): number {
  if (!timeStr || !timeStr.includes(':')) return -1;
  const upper = timeStr.trim().toUpperCase();
  const isPm = upper.includes('PM');
  const isAm = upper.includes('AM');
  const cleaned = upper.replace(/AM|PM/g, '').trim();
  const [hPart, mPart] = cleaned.split(':');
  let h = parseInt(hPart, 10);
  const m = parseInt((mPart || '0').replace(/\D/g, ''), 10);
  if (isNaN(h) || isNaN(m)) return -1;
  if (isPm && h < 12) h += 12;
  else if (isAm && h === 12) h = 0;
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

function matchesToday(days: ClassSchedule['days'] | string, todayName: string): boolean {
  if (!days) return false;
  const target = todayName.toLowerCase();
  const list = Array.isArray(days) ? days : String(days).split(',');
  return list.some((d) => {
    const norm = String(d).trim().toLowerCase();
    return norm === target || norm === 'everyday';
  });
}

function formatCountdown(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatLocalDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function priorityRank(priority?: TaskItem['priority']): number {
  if (priority === 'high') return 0;
  if (priority === 'medium') return 1;
  return 2;
}

export const UpNextClassCard: React.FC = () => {
  const schedules = useLiveQuery(() => db.schedules.toArray(), []) || [];
  const rawTasks = useLiveQuery(() => db.tasks.toArray(), []) || [];

  const [now, setNow] = useState<Date>(() => new Date());
  const [recentlyToggledUuid, setRecentlyToggledUuid] = useState<string | null>(null);
  const recentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 15s live tick strictly paused when page/PWA is hidden
  useEffect(() => {
    if (typeof document === 'undefined') return;

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startTick = () => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        if (!document.hidden) {
          setNow(new Date());
        }
      }, 15000);
    };

    const stopTick = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopTick();
      } else {
        setNow(new Date());
        startTick();
      }
    };

    if (!document.hidden) {
      startTick();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopTick();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recentTimerRef.current) {
        clearTimeout(recentTimerRef.current);
      }
    };
  }, []);

  const todayName = DAY_NAMES[now.getDay()];
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const todayStr = formatLocalDateYmd(now);

  const { ongoingClass, upNextClass, hasAnyClassToday } = useMemo(() => {
    const todayClasses = schedules
      .filter((s) => matchesToday(s.days, todayName))
      .map((s) => ({
        item: s,
        startMin: parseTimeToMinutes(s.startTime),
        endMin: parseTimeToMinutes(s.endTime)
      }))
      .filter((entry) => entry.startMin >= 0 && entry.endMin > entry.startMin)
      .sort((a, b) => a.startMin - b.startMin);

    const ongoing = todayClasses.find(
      (entry) => currentMinutes >= entry.startMin && currentMinutes < entry.endMin
    ) || null;

    const upNext = todayClasses.find((entry) => entry.startMin > currentMinutes) || null;

    return {
      ongoingClass: ongoing,
      upNextClass: upNext,
      hasAnyClassToday: todayClasses.length > 0
    };
  }, [schedules, todayName, currentMinutes]);

  const primaryClass = ongoingClass?.item || upNextClass?.item || null;

  const featuredTask = useMemo(() => {
    const activeTasks = rawTasks.filter((t) => t.sync_status !== 'pending_delete');

    if (recentlyToggledUuid) {
      const recentMatch = activeTasks.find((t) => t.uuid === recentlyToggledUuid);
      if (recentMatch) return recentMatch;
    }

    const pendingTasks = activeTasks.filter((t) => !Boolean(t.is_completed ?? t.completed));
    if (pendingTasks.length === 0) return null;

    const targetSubject = primaryClass?.subjectCode?.trim().toLowerCase() || '';

    const scored = [...pendingTasks].sort((a, b) => {
      const aSubjectMatch = targetSubject && (a.subjectCode || '').trim().toLowerCase() === targetSubject ? 0 : 1;
      const bSubjectMatch = targetSubject && (b.subjectCode || '').trim().toLowerCase() === targetSubject ? 0 : 1;
      if (aSubjectMatch !== bSubjectMatch) return aSubjectMatch - bSubjectMatch;

      const aIsTodayOrPast = a.dueDate && a.dueDate <= todayStr ? 0 : 1;
      const bIsTodayOrPast = b.dueDate && b.dueDate <= todayStr ? 0 : 1;
      if (aIsTodayOrPast !== bIsTodayOrPast) return aIsTodayOrPast - bIsTodayOrPast;

      const dateCmp = (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      if (dateCmp !== 0) return dateCmp;

      return priorityRank(a.priority) - priorityRank(b.priority);
    });

    return scored[0] || null;
  }, [rawTasks, recentlyToggledUuid, primaryClass?.subjectCode, todayStr]);

  // Hide card when user has neither any schedules nor any relevant tasks yet
  if (schedules.length === 0 && !featuredTask) {
    return null;
  }

  const handleToggleFeaturedTask = () => {
    if (!featuredTask) return;
    const willBeDone = !Boolean(featuredTask.is_completed ?? featuredTask.completed);
    if (recentTimerRef.current) {
      clearTimeout(recentTimerRef.current);
      recentTimerRef.current = null;
    }
    if (willBeDone) {
      setRecentlyToggledUuid(featuredTask.uuid);
      recentTimerRef.current = setTimeout(() => {
        setRecentlyToggledUuid(null);
      }, 1800);
    } else {
      setRecentlyToggledUuid(null);
    }

    // Fire immediately for 0ms perceived latency
    toggleTaskDone(featuredTask).catch((err) => {
      console.warn('[UpNextClassCard] Task toggle error:', err);
    });
  };

  const handleNavigateJeep = () => {
    window.dispatchEvent(new CustomEvent('skweladabaw_navigate_tab', { detail: 'jeep' }));
  };

  let progressPct = 0;
  let minutesLeft = 0;
  let minutesUntil = 0;

  if (ongoingClass) {
    const duration = Math.max(1, ongoingClass.endMin - ongoingClass.startMin);
    minutesLeft = Math.max(1, ongoingClass.endMin - currentMinutes);
    progressPct = Math.min(100, Math.max(0, Math.round(((currentMinutes - ongoingClass.startMin) / duration) * 100)));
  } else if (upNextClass) {
    minutesUntil = Math.max(1, upNextClass.startMin - currentMinutes);
  }

  const activeItem = ongoingClass?.item || upNextClass?.item || null;
  const locationText = activeItem
    ? [activeItem.room, activeItem.building].filter(Boolean).join(' • ') || 'Room TBA'
    : '';

  const isTaskDone = featuredTask ? Boolean(featuredTask.is_completed ?? featuredTask.completed) : false;

  return (
    <section
      aria-label="Up Next Class Summary"
      className="p-4 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-sm space-y-3"
    >
      {/* Top Status + Primary Class */}
      {activeItem ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                ongoingClass ? 'text-emerald-500' : 'text-sky-500'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  ongoingClass ? 'bg-emerald-500 animate-pulse' : 'bg-sky-500'
                }`}
              />
              <span>
                {ongoingClass
                  ? `NOW • ${minutesLeft}m left`
                  : `UP NEXT • in ${formatCountdown(minutesUntil)}`}
              </span>
            </span>

            <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1 shrink-0">
              <Clock className="w-3.5 h-3.5" />
              <span>
                {formatTime12h(activeItem.startTime)} - {formatTime12h(activeItem.endTime)}
              </span>
            </span>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white shrink-0"
                  style={{ backgroundColor: activeItem.color || '#2563EB' }}
                >
                  {activeItem.subjectCode}
                </span>
                <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {activeItem.subjectName}
                </h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 truncate pt-0.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{locationText}</span>
              </p>
            </div>
          </div>

          {/* Live Ongoing Progress Bar */}
          {ongoingClass && (
            <div className="w-full h-1.5 rounded-full bg-[var(--nested-bg)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: activeItem.color || '#10B981'
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              {hasAnyClassToday ? 'Schedule Complete' : 'Today'}
            </p>
            <h3 className="text-sm font-bold text-[var(--text-primary)] truncate mt-0.5">
              {hasAnyClassToday ? 'All classes finished for today' : 'No classes scheduled today'}
            </h3>
          </div>
        </div>
      )}

      {/* 0ms 1-Tap Task Checkbox + 1-Tap Jeep Route Shortcut */}
      <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {featuredTask ? (
          <button
            type="button"
            onClick={handleToggleFeaturedTask}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1 py-1 px-1.5 -mx-1.5 rounded-xl hover:bg-[var(--nested-bg)] transition-colors cursor-pointer pressable"
          >
            <span
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                isTaskDone
                  ? 'bg-[#30D158] border-[#30D158] text-white'
                  : 'border-[var(--text-secondary)]/65 bg-[var(--card-bg)] text-transparent'
              }`}
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-semibold truncate ${
                  isTaskDone
                    ? 'line-through text-[var(--text-secondary)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {featuredTask.title}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)] truncate">
                {featuredTask.subjectCode ? `${featuredTask.subjectCode} • ` : ''}
                {featuredTask.dueDate === todayStr ? 'Due today' : `Due ${featuredTask.dueDate}`}
              </p>
            </div>
          </button>
        ) : (
          <span className="text-xs text-[var(--text-secondary)]">
            No pending tasks for today
          </span>
        )}

        <button
          type="button"
          onClick={handleNavigateJeep}
          className="px-3.5 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 pressable shadow-xs cursor-pointer"
        >
          <Bus className="w-3.5 h-3.5" />
          <span>Jeep Route to Campus</span>
        </button>
      </div>
    </section>
  );
};
