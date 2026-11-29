/**
 * SkwelaDabaw — Screen Wake Lock Service
 *
 * Manages opt-in Screen Wake Lock (`navigator.wakeLock.request('screen')`) during
 * active jeepney transit rides, with automatic foreground re-acquisition on
 * `visibilitychange` / `pageshow` and graceful Low Power Mode (`NotAllowedError`) handling.
 */

export interface WakeLockAcquireResult {
  acquired: boolean;
  reason?: 'unsupported' | 'hidden' | 'not_allowed' | 'error';
  message?: string;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

const WAKE_LOCK_PREF_KEY = 'skweladabaw_keep_screen_awake_riding';

let activeSentinel: WakeLockSentinelLike | null = null;
let desiredWakeLock = false;
const statusListeners = new Set<(active: boolean, lastResult?: WakeLockAcquireResult) => void>();
let lifecycleBound = false;

function notifyStatus(active: boolean, result?: WakeLockAcquireResult): void {
  statusListeners.forEach((listener) => {
    try {
      listener(active, result);
    } catch {
      // ignore listener errors
    }
  });
}

export function isWakeLockSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as { wakeLock?: { request?: unknown } };
  return Boolean(nav.wakeLock && typeof nav.wakeLock.request === 'function');
}

export function getKeepScreenAwakePreference(): boolean {
  try {
    return localStorage.getItem(WAKE_LOCK_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setKeepScreenAwakePreference(enabled: boolean): void {
  try {
    localStorage.setItem(WAKE_LOCK_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function isWakeLockCurrentlyActive(): boolean {
  return Boolean(activeSentinel && !activeSentinel.released);
}

function ensureLifecycleListeners(): void {
  if (lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  lifecycleBound = true;

  const handleForeground = () => {
    if (desiredWakeLock && !document.hidden) {
      acquireScreenWakeLock().catch(() => {});
    }
  };

  const handleBackground = () => {
    if (document.hidden && activeSentinel) {
      releaseCurrentSentinelOnly().catch(() => {});
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      handleBackground();
    } else {
      handleForeground();
    }
  });

  window.addEventListener('pageshow', handleForeground);
  window.addEventListener('pagehide', () => {
    if (activeSentinel) {
      releaseCurrentSentinelOnly().catch(() => {});
    }
  });
}

async function releaseCurrentSentinelOnly(): Promise<void> {
  const sentinel = activeSentinel;
  activeSentinel = null;
  if (!sentinel) {
    notifyStatus(false);
    return;
  }
  try {
    if (!sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // ignore release errors
  }
  notifyStatus(false);
}

/**
 * Attempts to acquire a `'screen'` wake lock. Safe to call directly inside a user tap handler.
 */
export async function acquireScreenWakeLock(): Promise<WakeLockAcquireResult> {
  desiredWakeLock = true;
  ensureLifecycleListeners();

  if (!isWakeLockSupported()) {
    const res: WakeLockAcquireResult = {
      acquired: false,
      reason: 'unsupported',
      message: 'Keep Screen Awake is unavailable on this browser.'
    };
    notifyStatus(false, res);
    return res;
  }

  if (typeof document !== 'undefined' && document.hidden) {
    const res: WakeLockAcquireResult = {
      acquired: false,
      reason: 'hidden',
      message: 'Screen Wake Lock will activate when the app returns to foreground.'
    };
    notifyStatus(false, res);
    return res;
  }

  if (activeSentinel && !activeSentinel.released) {
    const res: WakeLockAcquireResult = { acquired: true };
    notifyStatus(true, res);
    return res;
  }

  try {
    const nav = navigator as unknown as {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    const sentinel = await nav.wakeLock.request('screen');

    // Guard against desired state turning false while request was awaiting
    if (!desiredWakeLock || (typeof document !== 'undefined' && document.hidden)) {
      await sentinel.release().catch(() => {});
      notifyStatus(false);
      return { acquired: false, reason: 'hidden' };
    }

    activeSentinel = sentinel;
    sentinel.addEventListener('release', () => {
      if (activeSentinel === sentinel) {
        activeSentinel = null;
      }
      notifyStatus(false);
    });

    const res: WakeLockAcquireResult = { acquired: true };
    notifyStatus(true, res);
    return res;
  } catch (err: unknown) {
    const errName = (err as { name?: string })?.name || '';
    const errMessage = (err as { message?: string })?.message || '';
    activeSentinel = null;

    if (errName === 'NotAllowedError') {
      const res: WakeLockAcquireResult = {
        acquired: false,
        reason: 'not_allowed',
        message: 'Low Power Mode or device settings prevented keeping the screen awake.'
      };
      notifyStatus(false, res);
      return res;
    }

    const res: WakeLockAcquireResult = {
      acquired: false,
      reason: 'error',
      message: errMessage || 'Unable to keep screen awake.'
    };
    notifyStatus(false, res);
    return res;
  }
}

/**
 * Releases the active screen wake lock and stops automatic foreground re-acquisition.
 */
export async function releaseScreenWakeLock(): Promise<void> {
  desiredWakeLock = false;
  await releaseCurrentSentinelOnly();
}

/**
 * Subscribe to live wake lock active/inactive transitions.
 */
export function subscribeWakeLockStatus(
  listener: (active: boolean, lastResult?: WakeLockAcquireResult) => void
): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}
