import { ClassSchedule, DayOfWeek } from '../types';

const ALL_WEEKDAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];

export type ScheduleIssueKind = 'duplicate' | 'conflict';

export interface ScheduleConflictDetail {
  kind: ScheduleIssueKind;
  existing: ClassSchedule;
  sharedDays: DayOfWeek[];
  reason: string;
}

export interface SingleScheduleValidationResult {
  isInvalidTimeRange: boolean;
  duplicates: ScheduleConflictDetail[];
  conflicts: ScheduleConflictDetail[];
  hasIssues: boolean;
}

export interface ImportItemAnalysis {
  index: number;
  incoming: ClassSchedule;
  duplicates: ScheduleConflictDetail[];
  conflicts: ScheduleConflictDetail[];
  intraBatchConflicts: {
    kind: ScheduleIssueKind;
    otherIndex: number;
    other: ClassSchedule;
    sharedDays: DayOfWeek[];
  }[];
  status: 'clean' | 'duplicate' | 'conflict';
}

export interface ImportBatchValidationResult {
  items: ImportItemAnalysis[];
  cleanIndices: number[];
  duplicateIndices: number[];
  conflictIndices: number[];
  hasIssues: boolean;
  conflictingExistingIds: number[];
}

/**
 * Normalize HH:mm or 12-hour time strings (e.g., "08:00", "1:30 PM") to minutes since midnight.
 */
export function parseScheduleTimeToMinutes(timeStr?: string): number {
  if (!timeStr || typeof timeStr !== 'string') return -1;
  const trimmed = timeStr.trim().toUpperCase();
  const isPm = trimmed.includes('PM');
  const isAm = trimmed.includes('AM');
  const cleaned = trimmed.replace(/AM|PM/g, '').trim();
  const parts = cleaned.split(':');
  if (parts.length < 2) return -1;

  let hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1].replace(/\D/g, ''), 10);
  if (isNaN(hours) || isNaN(minutes) || minutes < 0 || minutes > 59) return -1;

  if (isPm && hours < 12) hours += 12;
  else if (isAm && hours === 12) hours = 0;

  if (hours < 0 || hours > 23) return -1;
  return hours * 60 + minutes;
}

/**
 * Expand 'Everyday' into all 7 weekdays and deduplicate.
 */
export function expandScheduleDays(days?: DayOfWeek[] | string): DayOfWeek[] {
  if (!days) return [];
  const rawList = Array.isArray(days) ? days : String(days).split(',');
  const out: DayOfWeek[] = [];

  for (const item of rawList) {
    const norm = String(item).trim().toLowerCase();
    if (!norm) continue;
    if (norm === 'everyday' || norm === 'daily') {
      for (const wd of ALL_WEEKDAYS) {
        if (!out.includes(wd)) out.push(wd);
      }
      continue;
    }
    const matched = ALL_WEEKDAYS.find((d) => d.toLowerCase() === norm);
    if (matched && !out.includes(matched)) {
      out.push(matched);
    }
  }
  return out;
}

export function getSharedScheduleDays(
  aDays?: DayOfWeek[] | string,
  bDays?: DayOfWeek[] | string
): DayOfWeek[] {
  const a = expandScheduleDays(aDays);
  const bSet = new Set(expandScheduleDays(bDays));
  return a.filter((d) => bSet.has(d));
}

function normalizeCode(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatTime12hShort(timeStr?: string): string {
  const mins = parseScheduleTimeToMinutes(timeStr);
  if (mins < 0) return timeStr || '';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Compare two class schedules and determine whether they are a duplicate, a time conflict, or neither.
 */
export function compareTwoSchedules(
  candidate: ClassSchedule,
  existing: ClassSchedule
): { kind: ScheduleIssueKind; sharedDays: DayOfWeek[]; reason: string } | null {
  const sharedDays = getSharedScheduleDays(candidate.days, existing.days);
  if (sharedDays.length === 0) return null;

  const candStart = parseScheduleTimeToMinutes(candidate.startTime);
  const candEnd = parseScheduleTimeToMinutes(candidate.endTime);
  const existStart = parseScheduleTimeToMinutes(existing.startTime);
  const existEnd = parseScheduleTimeToMinutes(existing.endTime);

  const candCode = normalizeCode(candidate.subjectCode);
  const existCode = normalizeCode(existing.subjectCode);
  const sameSubjectCode = Boolean(candCode && existCode && candCode === existCode);

  const candOfr = normalizeCode(candidate.ofrCode);
  const existOfr = normalizeCode(existing.ofrCode);
  const sameOfrCode = Boolean(candOfr && existOfr && candOfr === existOfr);

  const validTimes = candStart >= 0 && candEnd > candStart && existStart >= 0 && existEnd > existStart;
  const exactSameTime = validTimes && candStart === existStart && candEnd === existEnd;
  const timesOverlap = validTimes && candStart < existEnd && candEnd > existStart;

  // 1. Exact or near duplicate: same subject/OFR code with same time (or exact same subject + same start/overlap)
  if ((sameSubjectCode || sameOfrCode) && (exactSameTime || timesOverlap)) {
    const timeLabel = `${formatTime12hShort(existing.startTime)} – ${formatTime12hShort(existing.endTime)}`;
    return {
      kind: 'duplicate',
      sharedDays,
      reason: exactSameTime
        ? `Duplicate entry (${timeLabel})`
        : `Duplicate subject with overlapping time (${timeLabel})`
    };
  }

  // 2. Time slot conflict between two different subjects on shared day(s)
  if (timesOverlap) {
    const timeLabel = `${formatTime12hShort(existing.startTime)} – ${formatTime12hShort(existing.endTime)}`;
    return {
      kind: 'conflict',
      sharedDays,
      reason: `Overlaps with ${existing.subjectCode} (${timeLabel})`
    };
  }

  return null;
}

/**
 * Validate a single schedule being created or edited against all existing schedules.
 */
export function detectSingleScheduleIssues(
  candidate: ClassSchedule,
  existingSchedules: ClassSchedule[],
  ignoreId?: number,
  ignoreUuid?: string
): SingleScheduleValidationResult {
  const candStart = parseScheduleTimeToMinutes(candidate.startTime);
  const candEnd = parseScheduleTimeToMinutes(candidate.endTime);
  const isInvalidTimeRange = candStart < 0 || candEnd < 0 || candEnd <= candStart;

  const duplicates: ScheduleConflictDetail[] = [];
  const conflicts: ScheduleConflictDetail[] = [];

  for (const existing of existingSchedules) {
    if (ignoreId !== undefined && existing.id === ignoreId) continue;
    if (ignoreUuid && existing.uuid && existing.uuid === ignoreUuid) continue;

    const match = compareTwoSchedules(candidate, existing);
    if (!match) continue;

    const detail: ScheduleConflictDetail = {
      kind: match.kind,
      existing,
      sharedDays: match.sharedDays,
      reason: match.reason
    };

    if (match.kind === 'duplicate') {
      duplicates.push(detail);
    } else {
      conflicts.push(detail);
    }
  }

  return {
    isInvalidTimeRange,
    duplicates,
    conflicts,
    hasIssues: isInvalidTimeRange || duplicates.length > 0 || conflicts.length > 0
  };
}

/**
 * Analyze a batch of incoming schedules (QR, AI OCR, JSON, CSV) against existing schedules
 * and against other items inside the same import batch.
 */
export function detectImportBatchIssues(
  incomingSchedules: ClassSchedule[],
  existingSchedules: ClassSchedule[]
): ImportBatchValidationResult {
  const items: ImportItemAnalysis[] = [];
  const cleanIndices: number[] = [];
  const duplicateIndices: number[] = [];
  const conflictIndices: number[] = [];
  const conflictingExistingIdSet = new Set<number>();

  for (let i = 0; i < incomingSchedules.length; i++) {
    const incoming = incomingSchedules[i];
    const duplicates: ScheduleConflictDetail[] = [];
    const conflicts: ScheduleConflictDetail[] = [];
    const intraBatchConflicts: ImportItemAnalysis['intraBatchConflicts'] = [];

    for (const existing of existingSchedules) {
      const match = compareTwoSchedules(incoming, existing);
      if (!match) continue;
      const detail: ScheduleConflictDetail = {
        kind: match.kind,
        existing,
        sharedDays: match.sharedDays,
        reason: match.reason
      };
      if (match.kind === 'duplicate') {
        duplicates.push(detail);
      } else {
        conflicts.push(detail);
      }
      if (existing.id !== undefined) {
        conflictingExistingIdSet.add(existing.id);
      }
    }

    // Intra-batch check against earlier rows so duplicate/overlapping imports are also flagged
    for (let j = 0; j < i; j++) {
      const earlier = incomingSchedules[j];
      const match = compareTwoSchedules(incoming, earlier);
      if (!match) continue;
      intraBatchConflicts.push({
        kind: match.kind,
        otherIndex: j,
        other: earlier,
        sharedDays: match.sharedDays
      });
    }

    const hasDup =
      duplicates.length > 0 ||
      intraBatchConflicts.some((c) => c.kind === 'duplicate');
    const hasConflict =
      conflicts.length > 0 ||
      intraBatchConflicts.some((c) => c.kind === 'conflict');

    let status: ImportItemAnalysis['status'] = 'clean';
    if (hasDup) {
      status = 'duplicate';
      duplicateIndices.push(i);
    } else if (hasConflict) {
      status = 'conflict';
      conflictIndices.push(i);
    } else {
      cleanIndices.push(i);
    }

    items.push({
      index: i,
      incoming,
      duplicates,
      conflicts,
      intraBatchConflicts,
      status
    });
  }

  return {
    items,
    cleanIndices,
    duplicateIndices,
    conflictIndices,
    hasIssues: duplicateIndices.length > 0 || conflictIndices.length > 0,
    conflictingExistingIds: Array.from(conflictingExistingIdSet)
  };
}
