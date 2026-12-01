/**
 * SkwelaDabaw — Google Play Flexible In-App Updates Service
 *
 * Wraps `@capawesome/capacitor-app-update` (Google Play Core `app-update`) to:
 * 1. Prompt users natively via `AppUpdateType.FLEXIBLE` when a newer `versionCode` is live.
 * 2. Download updates silently in the background without interrupting classes or transit maps.
 * 3. Detect `InstallStatus.DOWNLOADED` both live and after returning from background/minimized state.
 * 4. Throttle "No thanks" dismissals for 48 hours per `availableVersionCode` to prevent prompt spam.
 * 5. Fail silently on offline devices, Web/iOS, local debug builds, sideloaded APKs, or non-Play stores.
 */

import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import {
  AppUpdate,
  AppUpdateAvailability,
  AppUpdateResultCode,
  FlexibleUpdateInstallStatus,
  FlexibleUpdateState
} from '@capawesome/capacitor-app-update';

export type PlayUpdateStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'downloaded'
  | 'restarting'
  | 'unsupported';

export interface PlayUpdateSnapshot {
  status: PlayUpdateStatus;
  availableVersionCode: string | null;
  downloadProgress: number | null; // 0..100 when downloading
  sessionDismissed: boolean;
}

const DISMISSED_VC_KEY = 'skwela_play_update_dismissed_vc';
const DISMISSED_UNTIL_KEY = 'skwela_play_update_dismissed_until';
const DISMISS_COOLDOWN_MS = 48 * 60 * 60 * 1000; // 48 hours
const RESUME_DEBOUNCE_MS = 15 * 1000; // 15 seconds

let state: PlayUpdateSnapshot = {
  status: 'idle',
  availableVersionCode: null,
  downloadProgress: null,
  sessionDismissed: false
};

const listeners = new Set<(snapshot: PlayUpdateSnapshot) => void>();
let nativeStateListener: PluginListenerHandle | null = null;
let isChecking = false;
let hasPromptedThisSession = false;
let lastResumeCheckAt = 0;

function isAndroidNativeEnv(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function emitState(patch: Partial<PlayUpdateSnapshot>): void {
  state = { ...state, ...patch };
  const snapshot = { ...state };
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getPlayUpdateSnapshot(): PlayUpdateSnapshot {
  return { ...state };
}

export function subscribePlayUpdateState(
  listener: (snapshot: PlayUpdateSnapshot) => void
): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

function isWithinDismissCooldown(availableVersionCode?: string): boolean {
  if (!availableVersionCode) return false;
  try {
    const dismissedVc = localStorage.getItem(DISMISSED_VC_KEY);
    const dismissedUntilRaw = localStorage.getItem(DISMISSED_UNTIL_KEY);
    if (!dismissedVc || !dismissedUntilRaw) return false;

    const availNum = parseInt(availableVersionCode, 10);
    const dismissedNum = parseInt(dismissedVc, 10);
    // If Play Store shipped a newer versionCode than the one dismissed, immediately clear cooldown
    if (Number.isFinite(availNum) && Number.isFinite(dismissedNum) && availNum > dismissedNum) {
      localStorage.removeItem(DISMISSED_VC_KEY);
      localStorage.removeItem(DISMISSED_UNTIL_KEY);
      return false;
    }

    if (dismissedVc !== availableVersionCode) return false;
    const untilMs = parseInt(dismissedUntilRaw, 10);
    return Number.isFinite(untilMs) && Date.now() < untilMs;
  } catch {
    return false;
  }
}

function recordDismissCooldown(availableVersionCode?: string): void {
  if (!availableVersionCode) return;
  try {
    localStorage.setItem(DISMISSED_VC_KEY, availableVersionCode);
    localStorage.setItem(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
  } catch {
    // Ignore storage failures
  }
}

async function detachNativeListener(): Promise<void> {
  if (nativeStateListener) {
    try {
      await nativeStateListener.remove();
    } catch {
      // Ignore cleanup failures
    }
    nativeStateListener = null;
  }
}

async function ensureNativeDownloadListener(): Promise<void> {
  if (nativeStateListener || !isAndroidNativeEnv()) return;
  try {
    nativeStateListener = await AppUpdate.addListener(
      'onFlexibleUpdateStateChange',
      (updateState: FlexibleUpdateState) => {
        const installStatus = updateState.installStatus;

        if (
          installStatus === FlexibleUpdateInstallStatus.PENDING ||
          installStatus === FlexibleUpdateInstallStatus.DOWNLOADING
        ) {
          let pct: number | null = null;
          if (
            typeof updateState.bytesDownloaded === 'number' &&
            typeof updateState.totalBytesToDownload === 'number' &&
            updateState.totalBytesToDownload > 0
          ) {
            pct = Math.min(
              100,
              Math.max(0, Math.round((updateState.bytesDownloaded / updateState.totalBytesToDownload) * 100))
            );
          }
          emitState({ status: 'downloading', downloadProgress: pct });
        } else if (installStatus === FlexibleUpdateInstallStatus.DOWNLOADED) {
          emitState({
            status: 'downloaded',
            downloadProgress: 100,
            sessionDismissed: false
          });
        } else if (installStatus === FlexibleUpdateInstallStatus.INSTALLING) {
          emitState({ status: 'restarting' });
        } else if (
          installStatus === FlexibleUpdateInstallStatus.INSTALLED ||
          installStatus === FlexibleUpdateInstallStatus.FAILED ||
          installStatus === FlexibleUpdateInstallStatus.CANCELED
        ) {
          emitState({ status: 'idle', downloadProgress: null });
          detachNativeListener().catch(() => {});
        }
      }
    );
  } catch {
    // Expected on non-Play devices; ignore silently
  }
}

export interface CheckPlayUpdateOptions {
  trigger: 'launch' | 'resume' | 'manual';
  forcePrompt?: boolean;
}

/**
 * Evaluate Google Play Flexible In-App Updates safely.
 * - On `resume`: always re-checks `InstallStatus.DOWNLOADED` first (catches background download completion).
 * - On `launch` / `manual`: prompts via native Play sheet if available, allowed, and not in 48h cooldown.
 */
export async function checkPlayFlexibleUpdate(
  options: CheckPlayUpdateOptions = { trigger: 'launch' }
): Promise<PlayUpdateSnapshot> {
  if (!isAndroidNativeEnv()) {
    if (state.status !== 'unsupported') {
      emitState({ status: 'unsupported' });
    }
    return getPlayUpdateSnapshot();
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getPlayUpdateSnapshot();
  }

  if (isChecking || state.status === 'restarting') {
    return getPlayUpdateSnapshot();
  }

  const now = Date.now();
  if (options.trigger === 'resume' && now - lastResumeCheckAt < RESUME_DEBOUNCE_MS) {
    return getPlayUpdateSnapshot();
  }
  if (options.trigger === 'resume') {
    lastResumeCheckAt = now;
  }

  isChecking = true;
  if (state.status === 'idle') {
    emitState({ status: 'checking' });
  }

  try {
    const info = await AppUpdate.getAppUpdateInfo();
    const availVc = info.availableVersionCode || null;

    // 1. Highest priority: download finished while app was minimized / backgrounded
    if (info.installStatus === FlexibleUpdateInstallStatus.DOWNLOADED) {
      emitState({
        status: 'downloaded',
        availableVersionCode: availVc,
        downloadProgress: 100,
        sessionDismissed: false
      });
      return getPlayUpdateSnapshot();
    }

    // 2. If already downloading in background, attach listener and track quietly
    if (
      info.installStatus === FlexibleUpdateInstallStatus.DOWNLOADING ||
      info.installStatus === FlexibleUpdateInstallStatus.PENDING
    ) {
      await ensureNativeDownloadListener();
      emitState({ status: 'downloading', availableVersionCode: availVc });
      return getPlayUpdateSnapshot();
    }

    // 3. Evaluate whether a new flexible update should be prompted
    const isAvailable = info.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE;
    const isFlexibleAllowed = Boolean(info.flexibleUpdateAllowed);

    if (!isAvailable || !isFlexibleAllowed) {
      emitState({ status: 'idle', availableVersionCode: null, downloadProgress: null });
      return getPlayUpdateSnapshot();
    }

    const shouldSkipPrompt =
      !options.forcePrompt &&
      (hasPromptedThisSession || isWithinDismissCooldown(availVc || undefined));

    if (shouldSkipPrompt) {
      emitState({ status: 'idle', availableVersionCode: availVc });
      return getPlayUpdateSnapshot();
    }

    // Attach listener before triggering the native Google Play sheet
    await ensureNativeDownloadListener();
    hasPromptedThisSession = true;

    const result = await AppUpdate.startFlexibleUpdate();
    if (result.code === AppUpdateResultCode.OK) {
      emitState({ status: 'downloading', availableVersionCode: availVc, downloadProgress: 0 });
    } else if (result.code === AppUpdateResultCode.CANCELED) {
      // User tapped "No thanks" — record 48h cooldown for this versionCode
      recordDismissCooldown(availVc || undefined);
      await detachNativeListener();
      emitState({ status: 'idle', availableVersionCode: availVc, downloadProgress: null });
    } else {
      await detachNativeListener();
      emitState({ status: 'idle', availableVersionCode: availVc, downloadProgress: null });
    }

    return getPlayUpdateSnapshot();
  } catch {
    // Graceful silent fallback for non-Play Store installs (local debug, sideloaded APK, AppGallery, offline)
    await detachNativeListener();
    emitState({ status: 'idle', downloadProgress: null });
    return getPlayUpdateSnapshot();
  } finally {
    isChecking = false;
  }
}

/**
 * Trigger Google Play to install the downloaded flexible update and cleanly restart the app.
 */
export async function completePlayFlexibleUpdate(): Promise<void> {
  if (!isAndroidNativeEnv()) return;
  emitState({ status: 'restarting' });
  try {
    await AppUpdate.completeFlexibleUpdate();
  } catch {
    // Restore banner if Play Core rejected completion unexpectedly
    emitState({ status: 'downloaded' });
  }
}

/**
 * Hide the post-download Restart banner for the current foreground session.
 * It will cleanly resurface on the next app resume if the downloaded update is still pending.
 */
export function dismissPlayRestartBannerForSession(): void {
  emitState({ sessionDismissed: true });
}
