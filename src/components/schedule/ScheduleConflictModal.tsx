import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Clock, Copy, MapPin, RefreshCw, X } from 'lucide-react';
import { ClassSchedule, DayOfWeek } from '../../types';
import {
  ImportBatchValidationResult,
  SingleScheduleValidationResult
} from '../../utils/scheduleConflictUtils';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

function formatTime12h(t24?: string): string {
  if (!t24) return '';
  const parts = t24.split(':');
  const h = parseInt(parts[0], 10);
  const m = parts[1] || '00';
  if (isNaN(h)) return t24;
  const p = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${p}`;
}

function formatDaysShort(days: DayOfWeek[]): string {
  return days.map((d) => (d === 'Everyday' ? 'Daily' : d.slice(0, 3))).join(', ');
}

export interface SingleScheduleConflictModalProps {
  mode: 'single';
  isOpen: boolean;
  candidate: ClassSchedule | null;
  validation: SingleScheduleValidationResult | null;
  onCancel: () => void;
  onReplaceExisting?: () => void;
  onSaveAnyway: () => void;
}

export interface BatchImportConflictModalProps {
  mode: 'import';
  isOpen: boolean;
  validation: ImportBatchValidationResult | null;
  onCancel: () => void;
  onSkipConflicts: () => void;
  onReplaceExisting: () => void;
  onImportAll: () => void;
}

export type ScheduleConflictModalProps =
  | SingleScheduleConflictModalProps
  | BatchImportConflictModalProps;

export const ScheduleConflictModal: React.FC<ScheduleConflictModalProps> = (props) => {
  const { isOpen, onCancel } = props;

  useBackHandler(isOpen, onCancel, BackPriority.POPUP, 'schedule_conflict_warning_modal');
  useBodyScrollLock(isOpen);

  if (!isOpen || typeof document === 'undefined') return null;

  if (props.mode === 'single') {
    const { candidate, validation, onReplaceExisting, onSaveAnyway } = props;
    if (!candidate || !validation) return null;

    const allIssues = [...validation.duplicates, ...validation.conflicts];
    const hasDuplicates = validation.duplicates.length > 0;
    const hasConflicts = validation.conflicts.length > 0;

    const title =
      hasDuplicates && hasConflicts
        ? 'Duplicate & Schedule Conflict'
        : hasDuplicates
          ? 'Duplicate Class Detected'
          : 'Schedule Time Conflict';

    return createPortal(
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm sheet-backdrop-enter select-none"
        onClick={onCancel}
      >
        <div
          role="dialog"
          aria-modal="true"
          className="w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden rounded-3xl bg-[var(--modal-bg)] border border-amber-500/35 shadow-2xl sheet-enter-spring"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-[var(--card-border)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                {hasDuplicates && !hasConflicts ? (
                  <Copy className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {title}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {candidate.subjectCode} • {formatTime12h(candidate.startTime)} – {formatTime12h(candidate.endTime)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close conflict dialog"
              className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--nested-bg)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Issue List */}
          <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
            {allIssues.map((issue, idx) => (
              <div
                key={`${issue.existing.id ?? issue.existing.subjectCode}-${idx}`}
                className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {issue.existing.subjectCode}
                    {issue.existing.subjectName && issue.existing.subjectName !== issue.existing.subjectCode
                      ? ` — ${issue.existing.subjectName}`
                      : ''}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                      issue.kind === 'duplicate'
                        ? 'bg-rose-500/15 text-rose-500 border border-rose-500/25'
                        : 'bg-amber-500/15 text-amber-500 border border-amber-500/25'
                    }`}
                  >
                    {issue.kind === 'duplicate' ? 'Duplicate' : 'Overlap'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>
                      {formatDaysShort(issue.sharedDays)} • {formatTime12h(issue.existing.startTime)} – {formatTime12h(issue.existing.endTime)}
                    </span>
                  </span>
                  {issue.existing.room && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>{issue.existing.room}</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="px-5 py-4 border-t border-[var(--card-border)] bg-[var(--nested-bg)]/60 space-y-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="w-full py-2.5 px-4 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold shadow-xs pressable cursor-pointer"
            >
              Go Back &amp; Edit Time
            </button>

            <div className={`grid gap-2 ${hasDuplicates && onReplaceExisting ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {hasDuplicates && onReplaceExisting && (
                <button
                  type="button"
                  onClick={onReplaceExisting}
                  className="py-2.5 px-3 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--card-hover-border)] flex items-center justify-center gap-1.5 pressable cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Replace Existing</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSaveAnyway}
                className="py-2.5 px-3 rounded-full bg-[var(--card-bg)] border border-amber-500/35 text-xs font-semibold text-amber-500 hover:bg-amber-500/10 pressable cursor-pointer"
              >
                Save Anyway
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // Batch Import Conflict Mode
  const { validation, onSkipConflicts, onReplaceExisting, onImportAll } = props;
  if (!validation) return null;

  const flaggedItems = validation.items.filter((i) => i.status !== 'clean');
  const cleanCount = validation.cleanIndices.length;
  const dupCount = validation.duplicateIndices.length;
  const conflictCount = validation.conflictIndices.length;
  const hasExistingOverlaps = validation.conflictingExistingIds.length > 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm sheet-backdrop-enter select-none"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden rounded-3xl bg-[var(--modal-bg)] border border-amber-500/35 shadow-2xl sheet-enter-spring"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--card-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                Import Conflicts Detected
              </h3>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {dupCount > 0 ? `${dupCount} duplicate${dupCount > 1 ? 's' : ''}` : ''}
                {dupCount > 0 && conflictCount > 0 ? ' • ' : ''}
                {conflictCount > 0 ? `${conflictCount} overlap${conflictCount > 1 ? 's' : ''}` : ''}
                {cleanCount > 0 ? ` • ${cleanCount} ready` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import conflict dialog"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--nested-bg)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Flagged Items */}
        <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
          {flaggedItems.map((entry) => {
            const firstMatch = entry.duplicates[0] || entry.conflicts[0];
            const intraMatch = entry.intraBatchConflicts[0];
            return (
              <div
                key={entry.index}
                className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {entry.incoming.subjectCode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                      entry.status === 'duplicate'
                        ? 'bg-rose-500/15 text-rose-500 border border-rose-500/25'
                        : 'bg-amber-500/15 text-amber-500 border border-amber-500/25'
                    }`}
                  >
                    {entry.status === 'duplicate' ? 'Duplicate' : 'Conflict'}
                  </span>
                </div>

                <div className="text-[11px] text-[var(--text-secondary)] space-y-0.5">
                  <div className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>
                      {formatDaysShort(entry.incoming.days)} • {formatTime12h(entry.incoming.startTime)} – {formatTime12h(entry.incoming.endTime)}
                    </span>
                  </div>
                  {firstMatch && (
                    <p className="text-[11px] text-amber-500 font-medium">
                      {firstMatch.kind === 'duplicate'
                        ? `Already in timetable (${firstMatch.existing.subjectCode})`
                        : `Clashes with ${firstMatch.existing.subjectCode} (${formatTime12h(firstMatch.existing.startTime)} – ${formatTime12h(firstMatch.existing.endTime)})`}
                    </p>
                  )}
                  {!firstMatch && intraMatch && (
                    <p className="text-[11px] text-amber-500 font-medium">
                      {intraMatch.kind === 'duplicate'
                        ? `Duplicate inside import list (${intraMatch.other.subjectCode})`
                        : `Overlaps imported ${intraMatch.other.subjectCode}`}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-[var(--card-border)] bg-[var(--nested-bg)]/60 space-y-2 shrink-0">
          {cleanCount > 0 && (
            <button
              type="button"
              onClick={onSkipConflicts}
              className="w-full py-2.5 px-4 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold shadow-xs pressable cursor-pointer"
            >
              Skip Conflicts &amp; Import {cleanCount} Safe
            </button>
          )}

          {hasExistingOverlaps && (
            <button
              type="button"
              onClick={onReplaceExisting}
              className="w-full py-2.5 px-4 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--card-hover-border)] flex items-center justify-center gap-1.5 pressable cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Replace Conflicting Existing Classes</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onImportAll}
              className="py-2.5 px-3 rounded-full bg-[var(--card-bg)] border border-amber-500/35 text-xs font-semibold text-amber-500 hover:bg-amber-500/10 pressable cursor-pointer"
            >
              Import All Anyway
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="py-2.5 px-3 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] pressable cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ScheduleConflictModal;
