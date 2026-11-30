/**
 * Coach Marks / Spotlight Persistence & Version-Aware Trigger Service
 *
 * Dual-layer persistence:
 * 1. Synchronous `localStorage` for instant zero-flicker reads across Android, iOS PWA, and Web.
 * 2. Native Android `SharedPreferences("SkwelaCoachMarks")` via WidgetBridge for durable retention across updates.
 *
 * Key conventions:
 * - `coachmark_seen_<screen_name>_v<version>`       : Marks a screen's tour at `<version>` completed/skipped.
 * - `coachmark_step_seen_<screen>_<step>_v<ver>`    : Marks an individual step seen (enables update-only incremental steps).
 * - `coachmark_last_app_version_code`               : Last observed `CURRENT_VERSION_CODE`.
 * - `coachmark_first_install_version_code`          : Initial `CURRENT_VERSION_CODE` recorded on device.
 */

import { Capacitor } from '@capacitor/core';
import { CURRENT_VERSION_CODE } from './updateService';
import { WidgetBridge } from './widgetService';
import {
  COACH_MARK_TOURS,
  ALL_COACH_MARK_SCREEN_IDS,
  CoachMarkScreenId,
  CoachMarkScreenTour,
  CoachMarkStep
} from '../data/coachMarkTours';

const KEY_PREFIX = 'coachmark_';
const LAST_VERSION_KEY = 'coachmark_last_app_version_code';
const FIRST_VERSION_KEY = 'coachmark_first_install_version_code';

export function getScreenSeenKey(screenId: string, version: number): string {
  return `coachmark_seen_${screenId}_v${version}`;
}

export function getStepSeenKey(screenId: string, stepId: string, stepVersion: number): string {
  return `coachmark_step_seen_${screenId}_${stepId}_v${stepVersion}`;
}

function safeReadLocal(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocal(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Storage quota or private browsing fallback
  }
}

function safeRemoveLocal(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

function mirrorEntriesToNative(entries: Record<string, string>): void {
  if (!Capacitor.isNativePlatform() || !WidgetBridge.setCoachMarkPrefs) return;
  WidgetBridge.setCoachMarkPrefs({ entries }).catch(() => {});
}

let hydrationPromise: Promise<void> | null = null;
let hydrated = false;
let resolvedVersionCode: number = CURRENT_VERSION_CODE;

export function isCoachMarkStorageHydrated(): boolean {
  return hydrated;
}

export function getEffectiveAppVersionCode(): number {
  return resolvedVersionCode;
}

/**
 * Hydrate localStorage from Android SharedPreferences on boot and record app version transitions.
 * Never resets already-completed tours from unchanged screens.
 */
export function hydrateCoachMarkStorage(): Promise<void> {
  if (hydrationPromise) return hydrationPromise;

  hydrationPromise = (async () => {
    try {
      const nativeEntriesToBackfill: Record<string, string> = {};

      if (Capacitor.isNativePlatform() && WidgetBridge.getCoachMarkPrefs) {
        const res = await WidgetBridge.getCoachMarkPrefs().catch(() => null);
        if (res?.success) {
          if (typeof res.versionCode === 'number' && res.versionCode > 0) {
            resolvedVersionCode = Math.max(CURRENT_VERSION_CODE, res.versionCode);
          }
          if (res.entries) {
            // Merge SharedPreferences -> localStorage so previously completed tours survive WebView resets
            for (const [key, val] of Object.entries(res.entries)) {
              if (key.startsWith(KEY_PREFIX) && val && !safeReadLocal(key)) {
                safeWriteLocal(key, val);
              }
            }
          }
          // Backfill any localStorage keys missing from native SharedPreferences
          try {
            if (typeof localStorage !== 'undefined') {
              for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(KEY_PREFIX)) {
                  const localVal = localStorage.getItem(k);
                  if (localVal && (!res.entries || res.entries[k] !== localVal)) {
                    nativeEntriesToBackfill[k] = localVal;
                  }
                }
              }
            }
          } catch {
            // Ignore iteration errors
          }
        }
      }

      const currentCodeStr = String(resolvedVersionCode);
      const firstInstall = safeReadLocal(FIRST_VERSION_KEY);
      if (!firstInstall) {
        safeWriteLocal(FIRST_VERSION_KEY, currentCodeStr);
        nativeEntriesToBackfill[FIRST_VERSION_KEY] = currentCodeStr;
      }

      const lastSeenVersion = safeReadLocal(LAST_VERSION_KEY);
      if (lastSeenVersion !== currentCodeStr) {
        safeWriteLocal(LAST_VERSION_KEY, currentCodeStr);
        nativeEntriesToBackfill[LAST_VERSION_KEY] = currentCodeStr;
      }

      if (Object.keys(nativeEntriesToBackfill).length > 0) {
        mirrorEntriesToNative(nativeEntriesToBackfill);
      }
    } finally {
      hydrated = true;
    }
  })();

  return hydrationPromise;
}

export function hasSeenScreenTour(screenId: string, tourVersion: number): boolean {
  return safeReadLocal(getScreenSeenKey(screenId, tourVersion)) === '1';
}

export function hasSeenStep(screenId: string, stepId: string, stepVersion: number): boolean {
  return safeReadLocal(getStepSeenKey(screenId, stepId, stepVersion)) === '1';
}

/**
 * Compute which steps should be presented for a screen tour:
 * - If `force` is true (manual replay), returns all steps.
 * - If the screen's current `tour.version` was already seen, returns `[]` (never repeats).
 * - Otherwise, returns only steps whose `step.version` hasn't been seen yet:
 *     - Fresh installs see all steps.
 *     - App updates that bump a screen's version only show new/modified steps without replaying unchanged ones.
 */
export function getPendingStepsForTour(
  tour: Pick<CoachMarkScreenTour, 'screenId' | 'version' | 'steps'>,
  options?: { force?: boolean }
): CoachMarkStep[] {
  if (options?.force) {
    return tour.steps;
  }

  if (hasSeenScreenTour(tour.screenId, tour.version)) {
    return [];
  }

  const unseenSteps = tour.steps.filter((step) => {
    const stepVer = step.version ?? tour.version;
    return !hasSeenStep(tour.screenId, step.id, stepVer);
  });

  return unseenSteps;
}

/**
 * Mark a screen's tour (and all its steps at their current versions) as completed/seen.
 */
export function markScreenTourSeen(
  tour: Pick<CoachMarkScreenTour, 'screenId' | 'version' | 'steps'>
): void {
  const entries: Record<string, string> = {};
  const screenKey = getScreenSeenKey(tour.screenId, tour.version);
  safeWriteLocal(screenKey, '1');
  entries[screenKey] = '1';

  for (const step of tour.steps) {
    const stepVer = step.version ?? tour.version;
    const stepKey = getStepSeenKey(tour.screenId, step.id, stepVer);
    safeWriteLocal(stepKey, '1');
    entries[stepKey] = '1';
  }

  // Also suppress legacy static PageIntroGuide auto-popups for matching keys
  const legacyKey = `skweladabaw_intro_seen_${tour.screenId}`;
  safeWriteLocal(legacyKey, 'true');

  mirrorEntriesToNative(entries);
}

/**
 * Mark an individual step as seen as the user advances through a walkthrough.
 */
export function markStepSeen(screenId: string, step: CoachMarkStep, defaultVersion: number): void {
  const stepVer = step.version ?? defaultVersion;
  const stepKey = getStepSeenKey(screenId, step.id, stepVer);
  safeWriteLocal(stepKey, '1');
  mirrorEntriesToNative({ [stepKey]: '1' });
}

/**
 * Skip All: marks every currently registered screen tour (at its current version) as completed
 * so the user won't be prompted on other screens during this app version, while still allowing
 * brand-new screens or bumped feature versions in future app updates.
 */
export function markAllCurrentToursSeen(): void {
  const entries: Record<string, string> = {};

  for (const screenId of ALL_COACH_MARK_SCREEN_IDS) {
    const tour = COACH_MARK_TOURS[screenId];
    const screenKey = getScreenSeenKey(tour.screenId, tour.version);
    safeWriteLocal(screenKey, '1');
    entries[screenKey] = '1';

    for (const step of tour.steps) {
      const stepVer = step.version ?? tour.version;
      const stepKey = getStepSeenKey(tour.screenId, step.id, stepVer);
      safeWriteLocal(stepKey, '1');
      entries[stepKey] = '1';
    }
  }

  mirrorEntriesToNative(entries);
}

/**
 * Reset all coach mark completion flags so tutorials replay cleanly on every screen visit.
 * Preserves `coachmark_first_install_version_code` and `coachmark_last_app_version_code`.
 */
export function resetAllCoachMarks(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('coachmark_seen_') || k.startsWith('coachmark_step_seen_'))
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => safeRemoveLocal(k));
    }
  } catch {
    // Ignore
  }

  if (Capacitor.isNativePlatform() && WidgetBridge.clearCoachMarkPrefs) {
    WidgetBridge.clearCoachMarkPrefs({ prefix: 'coachmark_seen_' }).catch(() => {});
    WidgetBridge.clearCoachMarkPrefs({ prefix: 'coachmark_step_seen_' }).catch(() => {});
  }
}

/**
 * Reset a single screen's coach marks so that screen replays on next trigger.
 */
export function resetScreenCoachMark(screenId: CoachMarkScreenId): void {
  const screenPrefix = `coachmark_seen_${screenId}_`;
  const stepPrefix = `coachmark_step_seen_${screenId}_`;
  try {
    if (typeof localStorage !== 'undefined') {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith(screenPrefix) || k.startsWith(stepPrefix))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => safeRemoveLocal(k));
    }
  } catch {
    // Ignore
  }

  if (Capacitor.isNativePlatform() && WidgetBridge.clearCoachMarkPrefs) {
    WidgetBridge.clearCoachMarkPrefs({ prefix: screenPrefix }).catch(() => {});
    WidgetBridge.clearCoachMarkPrefs({ prefix: stepPrefix }).catch(() => {});
  }
}

/**
 * Return how many screen walkthroughs remain unseen (useful for Settings UI and Skip All visibility).
 */
export function getCoachMarkProgress(): { completed: number; total: number; remaining: number } {
  const total = ALL_COACH_MARK_SCREEN_IDS.length;
  let completed = 0;
  for (const id of ALL_COACH_MARK_SCREEN_IDS) {
    const tour = COACH_MARK_TOURS[id];
    if (hasSeenScreenTour(tour.screenId, tour.version)) {
      completed += 1;
    }
  }
  return { completed, total, remaining: Math.max(0, total - completed) };
}
