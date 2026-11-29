import { db } from '../db';
import {
  getSavedSession,
  hasCompletedOnboarding,
  refreshCustomAuthTokenIfNeeded
} from './authService';
import {
  hasPendingLocalSync,
  restoreUserData,
  syncLocalDataToCloud
} from './cloudSyncService';
import { flushPendingSync, pullCloudTasks } from './taskSyncService';
import { enqueueSyncOperation } from './userScope';

const PULL_THROTTLE_MS = 15_000;
const SYNC_OP_TIMEOUT_MS = 12_000;
const BACKOFF_DELAYS_MS = [2000, 5000, 15000, 30000] as const;
const LAST_PULL_META_KEY = 'pwa_last_pull_at';

export type SyncTriggerReason =
  | 'cold_launch'
  | 'visibilitychange'
  | 'pageshow'
  | 'online'
  | 'backoff_retry'
  | 'manual';

export interface ForegroundSyncResult {
  pushed: boolean;
  pulled: boolean;
  skippedReason?: string;
}

let isInitialized = false;
let inFlightSync: Promise<ForegroundSyncResult> | null = null;
let lastPullAtMs = 0;
let wasOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
let backoffIndex = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let rerunRequested: { reason: SyncTriggerReason; forcePull?: boolean; offlineToOnline?: boolean } | null = null;

function withTimeout<T>(promise: Promise<T>, timeoutMs = SYNC_OP_TIMEOUT_MS, label = 'sync'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`[pwaSyncCoordinator] ${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function clearRetryTimer(): void {
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function scheduleJitteredRetry(): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  clearRetryTimer();
  const baseMs = BACKOFF_DELAYS_MS[Math.min(backoffIndex, BACKOFF_DELAYS_MS.length - 1)];
  const jitterFactor = 0.85 + Math.random() * 0.3; // +/- 15% jitter
  const delayMs = Math.round(baseMs * jitterFactor);
  backoffIndex = Math.min(backoffIndex + 1, BACKOFF_DELAYS_MS.length - 1);

  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void runForegroundSync('backoff_retry', { forcePull: true });
    }
  }, delayMs);
}

async function readLastPullTimestamp(): Promise<number> {
  if (lastPullAtMs > 0) return lastPullAtMs;
  try {
    const rec = await db.syncMeta.get(LAST_PULL_META_KEY);
    if (rec && typeof rec.value === 'number' && Number.isFinite(rec.value)) {
      lastPullAtMs = rec.value;
      return lastPullAtMs;
    }
  } catch {
    // Ignore IDB read issues
  }
  return 0;
}

async function writeLastPullTimestamp(tsMs: number): Promise<void> {
  lastPullAtMs = tsMs;
  try {
    await db.syncMeta.put({
      key: LAST_PULL_META_KEY,
      value: tsMs,
      updatedAt: new Date(tsMs).toISOString()
    });
  } catch {
    // Ignore IDB write issues
  }
}

async function countPendingDexieTasks(): Promise<number> {
  try {
    return await db.tasks
      .where('sync_status')
      .anyOf(['pending_create', 'pending_update', 'pending_delete'])
      .count();
  } catch {
    return 0;
  }
}

/**
 * Serialized foreground sync coordinator enforcing strict Push-First before Pull:
 * 1. Serializes preflight through `enqueueSyncOperation()` (never nesting `enqueueSyncOperation` calls).
 * 2. Refreshes custom email auth token if near expiry.
 * 3. Pushes local mutations (`syncLocalDataToCloud` + `flushPendingSync`) BEFORE any pull.
 * 4. Throttles background pulls to 15s unless local data was dirty or transitioning offline -> online.
 * 5. Bounds every network operation to 12s and retries failures via jittered backoff [2s, 5s, 15s, 30s].
 */
export async function runForegroundSync(
  reason: SyncTriggerReason = 'manual',
  options?: { forcePull?: boolean; offlineToOnline?: boolean }
): Promise<ForegroundSyncResult> {
  if (inFlightSync) {
    if (options?.forcePull || options?.offlineToOnline) {
      rerunRequested = {
        reason,
        forcePull: options?.forcePull || rerunRequested?.forcePull,
        offlineToOnline: options?.offlineToOnline || rerunRequested?.offlineToOnline
      };
    }
    return inFlightSync;
  }

  const exec = (async (): Promise<ForegroundSyncResult> => {
    try {
      const session = getSavedSession();
      if (!session.isLoggedIn || !session.uid || !hasCompletedOnboarding()) {
        return { pushed: false, pulled: false, skippedReason: 'unauthenticated' };
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        wasOffline = true;
        return { pushed: false, pulled: false, skippedReason: 'offline' };
      }

      // Drain any prior sync operations on the shared queue before inspecting dirty state
      const preflight = await enqueueSyncOperation(async () => {
        const [dirty, pendingTaskCount, recordedPullAt] = await Promise.all([
          hasPendingLocalSync(session.uid),
          countPendingDexieTasks(),
          readLastPullTimestamp()
        ]);
        return {
          isDirty: dirty || pendingTaskCount > 0,
          recordedPullAt
        };
      });

      // Keep custom Email+Password JWT valid across long background sleeps
      await withTimeout(
        refreshCustomAuthTokenIfNeeded().catch(() => null),
        SYNC_OP_TIMEOUT_MS,
        'refreshCustomAuthTokenIfNeeded'
      ).catch(() => null);

      let pushed = false;
      if (preflight.isDirty) {
        await withTimeout(flushPendingSync(), SYNC_OP_TIMEOUT_MS, 'flushPendingSync').catch((err) => {
          console.warn(`[pwaSyncCoordinator] flushPendingSync (${reason}) warning:`, err);
        });

        const remainingPendingTasks = await countPendingDexieTasks();
        const cloudPushOk = await withTimeout(
          syncLocalDataToCloud(session),
          SYNC_OP_TIMEOUT_MS,
          'syncLocalDataToCloud'
        ).catch((err) => {
          console.warn(`[pwaSyncCoordinator] syncLocalDataToCloud (${reason}) warning:`, err);
          return false;
        });

        pushed = Boolean(cloudPushOk && remainingPendingTasks === 0);
        if (!pushed) {
          // Strict Push-First: never pull over unpushed dirty local state
          scheduleJitteredRetry();
          return { pushed: false, pulled: false, skippedReason: 'push_incomplete' };
        }
      }

      const elapsedSincePull = Date.now() - preflight.recordedPullAt;
      const shouldPull =
        Boolean(options?.forcePull) ||
        Boolean(options?.offlineToOnline) ||
        preflight.isDirty ||
        elapsedSincePull >= PULL_THROTTLE_MS;

      if (!shouldPull) {
        backoffIndex = 0;
        clearRetryTimer();
        return { pushed, pulled: false, skippedReason: 'throttled' };
      }

      const restoreRes = await withTimeout(
        restoreUserData(session.uid, undefined, true),
        SYNC_OP_TIMEOUT_MS,
        'restoreUserData'
      ).catch((err) => {
        console.warn(`[pwaSyncCoordinator] restoreUserData (${reason}) warning:`, err);
        return { restored: false, scheduleCount: 0, taskCount: 0 };
      });

      await withTimeout(pullCloudTasks(), SYNC_OP_TIMEOUT_MS, 'pullCloudTasks').catch((err) => {
        console.warn(`[pwaSyncCoordinator] pullCloudTasks (${reason}) warning:`, err);
      });

      if (!restoreRes.restored) {
        scheduleJitteredRetry();
        return { pushed, pulled: false, skippedReason: 'pull_failed' };
      }

      await writeLastPullTimestamp(Date.now());
      backoffIndex = 0;
      clearRetryTimer();
      return { pushed, pulled: true };
    } catch (err) {
      console.warn(`[pwaSyncCoordinator] Unexpected error (${reason}):`, err);
      scheduleJitteredRetry();
      return { pushed: false, pulled: false, skippedReason: 'error' };
    }
  })();

  inFlightSync = exec;
  try {
    return await exec;
  } finally {
    inFlightSync = null;
    if (rerunRequested) {
      const next = rerunRequested;
      rerunRequested = null;
      void runForegroundSync(next.reason, {
        forcePull: next.forcePull,
        offlineToOnline: next.offlineToOnline
      });
    }
  }
}

export function initPwaSyncCoordinator(): () => void {
  if (typeof window === 'undefined' || isInitialized) {
    return () => {};
  }
  isInitialized = true;

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void runForegroundSync('visibilitychange');
    }
  };

  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      void runForegroundSync('pageshow');
    }
  };

  const onOnline = () => {
    const transitioned = wasOffline || true;
    wasOffline = false;
    backoffIndex = 0;
    clearRetryTimer();
    void runForegroundSync('online', { offlineToOnline: transitioned, forcePull: true });
  };

  const onOffline = () => {
    wasOffline = true;
    clearRetryTimer();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  // Trigger cold-launch foreground sync after microtask yield
  queueMicrotask(() => {
    void runForegroundSync('cold_launch');
  });

  return () => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    clearRetryTimer();
    isInitialized = false;
  };
}
