import React, { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, Plus, Trash2, X, Clock, CalendarDays, Check, Pencil, AlertTriangle } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { db } from '../../db';
import { DayReminderItem, DayOfWeek } from '../../types';
import {
  scheduleDayReminder,
  scheduleAllDayReminders,
  cancelDayReminder,
  checkNotificationPermission,
  requestNotificationPermission
} from '../../services/notificationService';
import { CustomTimePicker } from '../common/CustomTimePicker';
import { queueCloudSync, syncLocalDataToCloud } from '../../services/cloudSyncService';
import { generateSyncUUID, recordSyncDeletion } from '../../services/userScope';
import { syncRoutinesToWidgets } from '../../services/widgetService';
import { getSavedSession } from '../../services/authService';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';

const DAYS_OF_WEEK: DayOfWeek[] = [
  'Everyday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];

export const DayReminderManager: React.FC = () => {
  const [isAdding, setIsAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Tuesday');
  const [time, setTime] = useState('07:00');
  const [notes, setNotes] = useState('');
  const [editingReminder, setEditingReminder] = useState<DayReminderItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasNotifPermission, setHasNotifPermission] = useState<boolean>(true);
  const isDeletingRef = useRef(false);
  const { withProcessing } = useProcessingOverlay();

  const reminders = useLiveQuery(() => db.dayReminders.toArray(), []) || [];

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const refreshPerm = () => {
      checkNotificationPermission()
        .then((granted) => setHasNotifPermission(granted))
        .catch(() => {});
    };
    refreshPerm();
    const handleVis = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        refreshPerm();
      }
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission().catch(() => false);
    setHasNotifPermission(granted);
    if (granted) {
      await scheduleAllDayReminders(reminders);
    }
  };

  useEffect(() => {
    if (reminders && reminders.length >= 0) {
      syncRoutinesToWidgets(reminders);
    }
  }, [reminders]);

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !time) return;

    await withProcessing(
      {
        message: 'Saving Routine • Please wait',
        submessage: 'Scheduling alarm and syncing routine',
        minVisibleMs: 220
      },
      async () => {
        if (Capacitor.isNativePlatform()) {
          const granted = await checkNotificationPermission().catch(() => false);
          if (!granted) {
            const reqGranted = await requestNotificationPermission().catch(() => false);
            setHasNotifPermission(reqGranted);
          } else {
            setHasNotifPermission(true);
          }
        }

        const now = new Date().toISOString();
        const reminderData: DayReminderItem = {
          uuid: generateSyncUUID('routine'),
          title: title.trim(),
          dayOfWeek: selectedDay,
          time,
          enabled: true,
          notes: notes.trim() || undefined,
          createdAt: now,
          updatedAt: now,
          syncStatus: 'pending'
        };

        const reminderId = (await db.dayReminders.add(reminderData)) as number;
        await scheduleDayReminder({ ...reminderData, id: reminderId });
        await syncRoutineCache();
        queueCloudSync();
      }
    );

    setTitle('');
    setNotes('');
    setTime('07:00');
    setIsAdding(false);
  };

  const syncRoutineCache = async () => {
    try {
      const allRoutines = await db.dayReminders.toArray();
      const session = getSavedSession();
      if (session?.uid && typeof localStorage !== 'undefined') {
        localStorage.setItem(`skweladabaw_cached_routines_${session.uid}`, JSON.stringify(allRoutines));
      }
    } catch (_) {}
  };

  const toggleReminder = async (reminder: DayReminderItem) => {
    if (!reminder.id) return;
    const nextEnabled = !reminder.enabled;
    await db.dayReminders.update(reminder.id, {
      enabled: nextEnabled,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending'
    });

    if (nextEnabled) {
      if (Capacitor.isNativePlatform()) {
        const granted = await checkNotificationPermission().catch(() => false);
        if (!granted) {
          const reqGranted = await requestNotificationPermission().catch(() => false);
          setHasNotifPermission(reqGranted);
        }
      }
      await scheduleDayReminder({ ...reminder, enabled: true });
    } else {
      await cancelDayReminder(reminder.id);
    }
    await syncRoutineCache();
    queueCloudSync();
  };

  const deleteReminder = async (id: number) => {
    if (!id || isDeletingRef.current) return;
    isDeletingRef.current = true;
    setIsDeleting(true);
    try {
      await withProcessing(
        {
          message: 'Deleting Routine • Please wait',
          submessage: 'Removing routine and updating alarms',
          minVisibleMs: 250
        },
        async () => {
          const session = getSavedSession();
          const uid = session?.isLoggedIn && session?.uid ? session.uid : undefined;
          const existing = await db.dayReminders.get(id);
          if (existing?.uuid) {
            recordSyncDeletion('routines', existing.uuid, uid, existing.updatedAt || existing.createdAt);
          }
          await db.dayReminders.delete(id);
          await cancelDayReminder(id).catch(() => {});
          await syncRoutineCache();
          queueCloudSync(undefined, true);
          const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
          if (session?.isLoggedIn && session?.uid && isOnline) {
            let timer: ReturnType<typeof setTimeout> | null = null;
            try {
              await Promise.race([
                syncLocalDataToCloud(session).catch((err) => {
                  console.warn('Routine delete cloud sync note:', err);
                }),
                new Promise<void>((r) => {
                  timer = setTimeout(r, 4000);
                })
              ]);
            } catch (_) {
              // Offline-safe fallback
            } finally {
              if (timer) clearTimeout(timer);
            }
          }
        }
      );
    } catch (err) {
      console.error('Failed to delete routine:', err);
    } finally {
      isDeletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const handleOpenEditReminder = (item: DayReminderItem) => {
    setEditingReminder(item);
    setTitle(item.title);
    setSelectedDay(item.dayOfWeek);
    setTime(item.time);
    setNotes(item.notes || '');
    setIsAdding(false);
  };

  const handleSaveEditReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReminder?.id || !title.trim() || !time) return;

    const targetId = editingReminder.id;
    const updatedData: DayReminderItem = {
      ...editingReminder,
      uuid: editingReminder.uuid || generateSyncUUID('routine'),
      title: title.trim(),
      dayOfWeek: selectedDay,
      time,
      notes: notes.trim() || undefined,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending'
    };

    await withProcessing(
      {
        message: 'Updating Routine • Please wait',
        submessage: 'Updating alarm schedule and syncing',
        minVisibleMs: 220
      },
      async () => {
        await db.dayReminders.update(targetId, updatedData);

        if (updatedData.enabled) {
          await scheduleDayReminder(updatedData);
        } else {
          await cancelDayReminder(targetId);
        }
        await syncRoutineCache();
        queueCloudSync();
      }
    );

    setEditingReminder(null);
    setTitle('');
    setNotes('');
    setTime('07:00');
  };

  const formatTimeDisplay = (time24: string) => {
    const [h, m] = time24.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return time24;
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 === 0 ? 12 : h % 12;
    const displayM = m < 10 ? `0${m}` : `${m}`;
    return `${displayH}:${displayM} ${period}`;
  };

  return (
    <div className="space-y-4 animate-fade-in select-none">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-[var(--text-primary)]" />
            <span>Weekly Day Routine Alarms</span>
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Recurring alarms for uniform, gear, thesis, and weekly schedules
          </p>
        </div>

        <button
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold flex items-center gap-1.5 pressable shadow-sm"
        >
          {isAdding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{isAdding ? 'Cancel' : 'New Routine'}</span>
        </button>
      </div>

      {/* Native Notification Permission Guard Banner */}
      {Capacitor.isNativePlatform() && !hasNotifPermission && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <p className="text-xs font-medium text-[var(--text-primary)]">
              Notifications are off. Enable alerts so routine alarms ring on time.
            </p>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold shrink-0 pressable cursor-pointer"
          >
            Enable
          </button>
        </div>
      )}

      {/* Edit Routine Inset Form */}
      {editingReminder && (
        <form
          onSubmit={handleSaveEditReminder}
          className="p-4 sm:p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--btn-primary-bg)] space-y-3.5 animate-slide-up shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5 text-sky-400" />
              <span>Edit Weekly Routine Alarm</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingReminder(null);
                setTitle('');
                setNotes('');
              }}
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">Routine Description *</label>
              <span className={`text-[10px] font-mono ${title.length >= 90 ? 'text-amber-400 font-bold' : 'text-[var(--text-tertiary)]'}`}>
                {title.length}/100
              </span>
            </div>
            <input
              type="text"
              required
              maxLength={100}
              placeholder="e.g. Wear PE uniform, Bring laboratory kit"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 100))}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5 text-[var(--text-primary)]" />
              <span>Day of the Week</span>
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 bg-[var(--nested-bg)] p-1 rounded-2xl border border-[var(--card-border)]">
              {DAYS_OF_WEEK.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`py-1.5 text-xs font-semibold rounded-xl transition-all ${
                    selectedDay === d
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {d === 'Everyday' ? 'Daily' : d.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <CustomTimePicker
            label="Alarm Time"
            required
            value={time}
            outputFormat="24h"
            onChange={(newTime) => setTime(newTime)}
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">Notes Optional</label>
              <span className={`text-[10px] font-mono ${notes.length >= 450 ? 'text-amber-400 font-bold' : 'text-[var(--text-tertiary)]'}`}>
                {notes.length}/500
              </span>
            </div>
            <input
              type="text"
              maxLength={500}
              placeholder="Additional reminder note..."
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 500))}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingReminder(null);
                setTitle('');
                setNotes('');
              }}
              className="flex-1 py-2.5 rounded-full bg-[var(--nested-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold text-xs border border-[var(--card-border)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm pressable"
            >
              Update Routine
            </button>
          </div>
        </form>
      )}

      {/* Add Routine Inset Form */}
      {isAdding && (
        <form
          onSubmit={handleCreateReminder}
          className="p-4 sm:p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3.5 animate-slide-up shadow-md"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">Routine Description *</label>
              <span className={`text-[10px] font-mono ${title.length >= 90 ? 'text-amber-400 font-bold' : 'text-[var(--text-tertiary)]'}`}>
                {title.length}/100
              </span>
            </div>
            <input
              type="text"
              required
              maxLength={100}
              placeholder="e.g. Wear PE uniform, Bring laboratory kit, Rotc shoes"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 100))}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)] placeholder-[var(--text-secondary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5 text-[var(--text-primary)]" />
              <span>Day of the Week</span>
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 bg-[var(--nested-bg)] p-1 rounded-2xl border border-[var(--card-border)]">
              {DAYS_OF_WEEK.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`py-1.5 text-xs font-semibold rounded-xl transition-all ${
                    selectedDay === d
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {d === 'Everyday' ? 'Daily' : d.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <CustomTimePicker
            label="Alarm Time"
            required
            value={time}
            outputFormat="24h"
            onChange={(newTime) => setTime(newTime)}
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">Notes Optional</label>
              <span className={`text-[10px] font-mono ${notes.length >= 450 ? 'text-amber-400 font-bold' : 'text-[var(--text-tertiary)]'}`}>
                {notes.length}/500
              </span>
            </div>
            <input
              type="text"
              maxLength={500}
              placeholder="Additional reminder note..."
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 500))}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-[var(--input-text)] placeholder-[var(--text-secondary)]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm pressable"
          >
            Save Routine Alarm
          </button>
        </form>
      )}

      {/* Routine Cards List */}
      <div className="space-y-2">
        {reminders.length === 0 ? (
          <div className="p-8 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] text-center text-xs text-[var(--text-secondary)] space-y-1">
            <Bell className="w-5 h-5 text-[var(--text-primary)] mx-auto mb-2 opacity-60" />
            <p className="font-semibold text-[var(--text-primary)]">No weekly routine alarms set</p>
            <p>Set a reminder like Wear PE uniform every Tuesday at 7:00 AM</p>
          </div>
        ) : (
          reminders.map((item) => (
            <div
              key={item.id}
              className={`p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] transition-all flex items-center justify-between gap-3 ${
                !item.enabled ? 'opacity-50' : ''
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-[var(--nested-bg)] text-[var(--text-primary)] border border-[var(--card-border)] text-[10px] font-bold">
                    {item.dayOfWeek === 'Everyday' ? 'Every Day' : `Every ${item.dayOfWeek}`}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {formatTimeDisplay(item.time)}
                  </span>
                </div>

                <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {item.title}
                </p>

                {item.notes && (
                  <p className="text-xs text-[var(--text-secondary)]">{item.notes}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleReminder(item)}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors relative ${
                    item.enabled ? 'bg-[#30D158]' : 'bg-[var(--nested-bg)] border border-[var(--card-border)]'
                  }`}
                  aria-label={item.enabled ? 'Disable routine alarm' : 'Enable routine alarm'}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      item.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenEditReminder(item)}
                  className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-colors pressable"
                  aria-label="Edit routine"
                  title="Edit routine"
                >
                  <Pencil className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => item.id && deleteReminder(item.id)}
                  className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[#FF453A] hover:bg-[var(--nested-bg)] transition-colors pressable disabled:opacity-50"
                  aria-label="Delete routine"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
