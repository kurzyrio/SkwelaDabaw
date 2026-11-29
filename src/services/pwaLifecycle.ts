import { Capacitor } from '@capacitor/core';

export const TRANSIT_CACHE_NAME = 'skweladabaw-transit-v1';
const TRANSIT_PACK_META_KEY = 'skweladabaw_offline_transit_pack_meta';
const UPDATE_CHECK_MIN_INTERVAL_MS = 30 * 60 * 1000;

export const OFFLINE_TRANSIT_PACK_ASSETS: readonly string[] = [
  '/data/transport/davao-routes.geojson',
  '/data/transport/davao-routes.json',
  '/data/davaoBusRoutes.json',
  '/data/transport/davao-road-matched-patterns.json',
  '/data/transport/davao-transfer-lookup.json',
  '/data/transport/davao-pedestrian-graph.bin',
  '/data/transport/davao-stops.geojson',
  '/data/transport/davao-unsafe-segments.json',
  '/data/transport/transport-metadata.json'
];

export interface PwaUpdateState {
  needRefresh: boolean;
  offlineReady: boolean;
  checking: boolean;
}

export interface OfflineTransitPackProgress {
  completed: number;
  total: number;
  currentAsset: string;
  bytesLoaded: number;
  percent: number;
}

export interface OfflineTransitPackStatus {
  installed: boolean;
  cachedFiles: number;
  totalFiles: number;
  totalBytes: number;
  lastUpdatedAt: string | null;
}

let swRegistration: ServiceWorkerRegistration | null = null;
let isRegistered = false;
let isApplyingUpdate = false;
let lastUpdateCheckAt = 0;
let updateCheckIntervalId: ReturnType<typeof setInterval> | null = null;
let activePackDownload: Promise<OfflineTransitPackStatus> | null = null;

const updateListeners = new Set<(state: PwaUpdateState) => void>();
let currentUpdateState: PwaUpdateState = {
  needRefresh: false,
  offlineReady: false,
  checking: false
};

function notifyUpdateState(partial: Partial<PwaUpdateState>): void {
  currentUpdateState = { ...currentUpdateState, ...partial };
  for (const listener of updateListeners) {
    try {
      listener(currentUpdateState);
    } catch {
      // Ignore subscriber errors
    }
  }
  if (typeof window !== 'undefined' && currentUpdateState.needRefresh) {
    window.dispatchEvent(
      new CustomEvent('skweladabaw_pwa_update_available', {
        detail: { ...currentUpdateState }
      })
    );
  }
}

export function getPwaUpdateState(): PwaUpdateState {
  return currentUpdateState;
}

export function subscribeToPwaUpdates(listener: (state: PwaUpdateState) => void): () => void {
  updateListeners.add(listener);
  try {
    listener(currentUpdateState);
  } catch {
    // Ignore initial callback error
  }
  return () => {
    updateListeners.delete(listener);
  };
}

function attachRegistrationListeners(reg: ServiceWorkerRegistration): void {
  if (reg.waiting && navigator.serviceWorker.controller) {
    notifyUpdateState({ needRefresh: true });
  }

  reg.addEventListener('updatefound', () => {
    const installing = reg.installing;
    if (!installing) return;

    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') {
        if (navigator.serviceWorker.controller) {
          notifyUpdateState({ needRefresh: true });
        } else {
          notifyUpdateState({ offlineReady: true });
        }
      }
    });
  });
}

/**
 * Registers the Workbox Service Worker strictly in web/PWA contexts (never on Capacitor native builds).
 */
export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (Capacitor.isNativePlatform()) return;
  if (!('serviceWorker' in navigator)) return;
  if (isRegistered) return;
  isRegistered = true;

  const startRegistration = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      swRegistration = reg;
      attachRegistrationListeners(reg);

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (isApplyingUpdate) {
          isApplyingUpdate = false;
          window.location.reload();
        }
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          const now = Date.now();
          if (now - lastUpdateCheckAt >= UPDATE_CHECK_MIN_INTERVAL_MS) {
            void checkForPwaUpdate();
          }
        }
      });

      if (updateCheckIntervalId) {
        clearInterval(updateCheckIntervalId);
      }
      updateCheckIntervalId = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          void checkForPwaUpdate();
        }
      }, 60 * 60 * 1000);
    } catch (err) {
      console.warn('[pwaLifecycle] Service worker registration skipped/failed:', err);
    }
  };

  if (document.readyState === 'complete') {
    void startRegistration();
  } else {
    window.addEventListener(
      'load',
      () => {
        void startRegistration();
      },
      { once: true }
    );
  }
}

export async function checkForPwaUpdate(): Promise<boolean> {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) {
    return false;
  }

  lastUpdateCheckAt = Date.now();
  notifyUpdateState({ checking: true });

  try {
    const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
    if (!reg) {
      notifyUpdateState({ checking: false });
      return false;
    }
    swRegistration = reg;
    await reg.update();
    const hasWaiting = Boolean(reg.waiting && navigator.serviceWorker.controller);
    notifyUpdateState({ checking: false, needRefresh: hasWaiting || currentUpdateState.needRefresh });
    return hasWaiting || currentUpdateState.needRefresh;
  } catch (err) {
    console.debug('[pwaLifecycle] Update check note:', err);
    notifyUpdateState({ checking: false });
    return false;
  }
}

export async function applyPwaUpdate(): Promise<void> {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) {
    return;
  }

  const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
  if (reg?.waiting) {
    isApplyingUpdate = true;
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    // Safety fallback if controllerchange does not fire within 1500ms
    setTimeout(() => {
      if (isApplyingUpdate) {
        isApplyingUpdate = false;
        window.location.reload();
      }
    }, 1500);
    return;
  }

  if (currentUpdateState.needRefresh) {
    window.location.reload();
  }
}

interface StoredTransitPackMeta {
  totalBytes: number;
  cachedFiles: number;
  lastUpdatedAt: string;
}

function readStoredPackMeta(): StoredTransitPackMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TRANSIT_PACK_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.lastUpdatedAt === 'string') {
      return parsed as StoredTransitPackMeta;
    }
  } catch {
    // Ignore parse failures
  }
  return null;
}

export async function getOfflineTransitPackStatus(): Promise<OfflineTransitPackStatus> {
  const totalFiles = OFFLINE_TRANSIT_PACK_ASSETS.length;
  const meta = readStoredPackMeta();

  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return {
      installed: false,
      cachedFiles: 0,
      totalFiles,
      totalBytes: 0,
      lastUpdatedAt: null
    };
  }

  try {
    const cache = await caches.open(TRANSIT_CACHE_NAME);
    const matches = await Promise.all(OFFLINE_TRANSIT_PACK_ASSETS.map((url) => cache.match(url)));
    let cachedFiles = 0;
    let measuredBytes = 0;
    for (const res of matches) {
      if (res) {
        cachedFiles += 1;
        const len = Number(res.headers.get('content-length') || 0);
        if (Number.isFinite(len) && len > 0) {
          measuredBytes += len;
        }
      }
    }

    const totalBytes = measuredBytes > 0 ? measuredBytes : (cachedFiles === totalFiles && meta ? meta.totalBytes : 0);
    return {
      installed: cachedFiles === totalFiles,
      cachedFiles,
      totalFiles,
      totalBytes,
      lastUpdatedAt: cachedFiles > 0 ? meta?.lastUpdatedAt || null : null
    };
  } catch {
    return {
      installed: false,
      cachedFiles: 0,
      totalFiles,
      totalBytes: 0,
      lastUpdatedAt: null
    };
  }
}

/**
 * Downloads and persists all core Davao transit route datasets & pedestrian graph
 * into the CacheStorage bucket shared with Workbox SW and transitCacheService.
 */
export async function downloadOfflineTransitPack(
  onProgress?: (progress: OfflineTransitPackProgress) => void
): Promise<OfflineTransitPackStatus> {
  if (activePackDownload) {
    return activePackDownload;
  }

  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return getOfflineTransitPackStatus();
  }

  const run = (async (): Promise<OfflineTransitPackStatus> => {
    const total = OFFLINE_TRANSIT_PACK_ASSETS.length;
    const cache = await caches.open(TRANSIT_CACHE_NAME);
    let completed = 0;
    let bytesLoaded = 0;

    for (const assetPath of OFFLINE_TRANSIT_PACK_ASSETS) {
      const response = await fetch(assetPath, {
        method: 'GET',
        credentials: 'same-origin'
      });

      if (!response.ok) {
        throw new Error(`Failed to download ${assetPath} (HTTP ${response.status})`);
      }

      const clonedForSize = response.clone();
      await cache.put(assetPath, response);

      const headerLen = Number(clonedForSize.headers.get('content-length') || 0);
      if (Number.isFinite(headerLen) && headerLen > 0) {
        bytesLoaded += headerLen;
      } else {
        const buf = await clonedForSize.arrayBuffer();
        bytesLoaded += buf.byteLength;
      }

      completed += 1;
      onProgress?.({
        completed,
        total,
        currentAsset: assetPath,
        bytesLoaded,
        percent: Math.round((completed / total) * 100)
      });
    }

    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(
        TRANSIT_PACK_META_KEY,
        JSON.stringify({
          totalBytes: bytesLoaded,
          cachedFiles: completed,
          lastUpdatedAt: nowIso
        } satisfies StoredTransitPackMeta)
      );
    } catch {
      // Ignore quota errors on metadata write
    }

    return {
      installed: completed === total,
      cachedFiles: completed,
      totalFiles: total,
      totalBytes: bytesLoaded,
      lastUpdatedAt: nowIso
    };
  })();

  activePackDownload = run;
  try {
    return await run;
  } finally {
    activePackDownload = null;
  }
}

export async function clearOfflineTransitPack(): Promise<void> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return;
  try {
    await caches.delete(TRANSIT_CACHE_NAME);
    localStorage.removeItem(TRANSIT_PACK_META_KEY);
  } catch (err) {
    console.warn('[pwaLifecycle] Failed to clear transit pack cache:', err);
  }
}

/**
 * Optionally pre-warms the offline transit pack only when explicitly on an unmetered Wi-Fi network
 * with Save-Data disabled and the pack is not yet cached.
 */
export async function maybeAutoDownloadTransitPackOnWifi(): Promise<void> {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
  if (typeof navigator === 'undefined' || !navigator.onLine) return;

  const conn = (navigator as Navigator & {
    connection?: { type?: string; saveData?: boolean };
  }).connection;

  if (!conn || conn.saveData || conn.type !== 'wifi') {
    return;
  }

  const status = await getOfflineTransitPackStatus();
  if (!status.installed) {
    await downloadOfflineTransitPack().catch(() => {});
  }
}
