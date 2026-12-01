import { useState, useEffect, useRef } from 'react';
import { db } from '../db';
import { ClassSchedule, DayOfWeek } from '../types';
import { playEagleSound, isAudioEnabled } from '../utils/audio';

export interface ActiveAlarmAlert {
  id: string;
  subjectCode: string;
  subjectName: string;
  room?: string;
  building?: string;
  startTime: string;
  minutesLeft: number;
  isRoutine?: boolean;
  notes?: string;
}

const DAY_NAME_MAP: DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

export function useScheduleAlarm() {
  const [activeAlert, setActiveAlert] = useState<ActiveAlarmAlert | null>(null);
  const alertedIdsRef = useRef<Set<string>>(new Set());
  const alertQueueRef = useRef<ActiveAlarmAlert[]>([]);

  useEffect(() => {
    let isCancelled = false;

    const checkAlarms = async () => {
      if (isCancelled) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      try {
        const now = new Date();
        const currentDay = DAY_NAME_MAP[now.getDay()];
        const currentHour = now.getHours();
        const currentMin = now.getMinutes();
        const currentTotalMinutes = currentHour * 60 + currentMin;
        const dateKey = `${now.toISOString().split('T')[0]}`;

        const [schedules, routines] = await Promise.all([
          db.schedules.toArray(),
          db.dayReminders.toArray()
        ]);
        if (isCancelled) return;

        const todaySchedules = schedules.filter((s) => {
          const rem = (s.reminderMinutes !== undefined && s.reminderMinutes !== null) ? s.reminderMinutes : 0;
          return s.days.includes(currentDay) && rem > 0;
        });

        const newlyTriggered: ActiveAlarmAlert[] = [];
        for (const schedule of todaySchedules) {
          const [sHourStr, sMinStr] = schedule.startTime.split(':');
          const sHour = parseInt(sHourStr, 10);
          const sMin = parseInt(sMinStr, 10);
          if (isNaN(sHour) || isNaN(sMin)) continue;

          const startTotalMinutes = sHour * 60 + sMin;
          const diffMinutes = startTotalMinutes - currentTotalMinutes;
          const alertWindow = (schedule.reminderMinutes !== undefined && schedule.reminderMinutes !== null)
            ? schedule.reminderMinutes
            : 0;

          // Trigger if within the reminder window and class hasn't started yet
          if (diffMinutes > 0 && diffMinutes <= alertWindow && alertWindow > 0) {
            const alertKey = `${dateKey}-${schedule.id}-${schedule.startTime}`;
            if (!alertedIdsRef.current.has(alertKey)) {
              alertedIdsRef.current.add(alertKey);
              newlyTriggered.push({
                id: alertKey,
                subjectCode: schedule.subjectCode,
                subjectName: schedule.subjectName,
                room: schedule.room,
                building: schedule.building,
                startTime: schedule.startTime,
                minutesLeft: diffMinutes
              });
            }
          }
        }

        // Foreground & Web/PWA fallback alerts for Weekly / Daily Routine alarms
        const todayRoutines = routines.filter(
          (r) => r.enabled && (r.dayOfWeek === 'Everyday' || r.dayOfWeek === currentDay)
        );
        for (const routine of todayRoutines) {
          if (!routine.time) continue;
          const [rHourStr, rMinStr] = routine.time.split(':');
          const rHour = parseInt(rHourStr, 10);
          const rMin = parseInt(rMinStr, 10);
          if (isNaN(rHour) || isNaN(rMin)) continue;

          const routineMinutes = rHour * 60 + rMin;
          if (currentTotalMinutes === routineMinutes) {
            const routineKey = `routine-${dateKey}-${routine.id ?? routine.uuid ?? routine.title}-${routine.time}`;
            if (!alertedIdsRef.current.has(routineKey)) {
              alertedIdsRef.current.add(routineKey);
              newlyTriggered.push({
                id: routineKey,
                subjectCode: routine.dayOfWeek === 'Everyday' ? 'Daily Routine' : `${routine.dayOfWeek} Routine`,
                subjectName: routine.title,
                startTime: routine.time,
                minutesLeft: 0,
                isRoutine: true,
                notes: routine.notes
              });
            }
          }
        }

        if (newlyTriggered.length > 0 && !isCancelled) {
          if (isAudioEnabled()) {
            playEagleSound('alert');
          }
          alertQueueRef.current.push(...newlyTriggered);
          setActiveAlert((prev) => prev ?? (alertQueueRef.current.shift() || null));
        }
      } catch (err) {
        console.debug('Schedule alarm check error:', err);
      }
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        checkAlarms();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    // Initial check after 3 seconds, then every 30 seconds while visible
    const initialTimer = setTimeout(checkAlarms, 3000);
    const interval = setInterval(checkAlarms, 30000);

    return () => {
      isCancelled = true;
      clearTimeout(initialTimer);
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  const dismissAlert = () => {
    setActiveAlert(() => alertQueueRef.current.shift() || null);
  };

  return {
    activeAlert,
    dismissAlert
  };
}
