import { db } from '../db';
import { themeDb } from '../db/themeDb';
import { getSavedSession, hasCompletedOnboarding } from './authService';
import { restoreUserData } from './cloudSyncService';
import { pullCloudTasks } from './taskSyncService';
import { fetchMarketplaceTheme } from './themeDownloadService';
import {
  applyTheme,
  DEFAULT_THEME_ID,
  hydrateCustomThemes,
  installAndCacheCustomTheme,
  isOfficialThemeId
} from '../themes';

const CANARY_LS_KEY = 'skweladabaw_idb_canary_v1';
const CANARY_META_KEY = 'storage_canary';

export interface StorageGuardReport {
  persisted: boolean;
  evicted: boolean;
  recovered: boolean;
}

let inFlightGuardPromise: Promise<StorageGuardReport> | null = null;

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch (err) {
    console.debug('[iosStorageGuard] storage.persist() note:', err);
  }
  return false;
}

export async function markStorageCanary(uid: string): Promise<void> {
  if (!uid) return;
  const nowIso = new Date().toISOString();
  const payload = { uid, establishedAt: nowIso };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CANARY_LS_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore localStorage quota issues
  }
  try {
    await db.syncMeta.put({
      key: CANARY_META_KEY,
      value: payload,
      updatedAt: nowIso
    });
  } catch {
    // Ignore IDB write issues
  }
}

export async function resetStorageCanary(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CANARY_LS_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    await db.syncMeta.delete(CANARY_META_KEY);
  } catch {
    // Ignore
  }
}

async function restoreEvictedCustomThemeIfNeeded(): Promise<void> {
  await hydrateCustomThemes().catch(() => []);
  if (typeof localStorage === 'undefined') return;

  const activeThemeId = localStorage.getItem('skweladabaw_theme') || DEFAULT_THEME_ID;
  if (!activeThemeId || isOfficialThemeId(activeThemeId)) {
    return;
  }

  try {
    const existing = await themeDb.customThemes.get(activeThemeId);
    if (!existing && (typeof navigator === 'undefined' || navigator.onLine)) {
      const remoteTheme = await fetchMarketplaceTheme(activeThemeId);
      await installAndCacheCustomTheme(remoteTheme);
      await hydrateCustomThemes();
      applyTheme(activeThemeId);
    } else if (existing) {
      applyTheme(activeThemeId);
    }
  } catch (err) {
    console.debug('[iosStorageGuard] Custom theme re-hydration note:', err);
  }
}

/**
 * Protects against iOS Safari 7-day / disk-pressure IndexedDB eviction:
 * 1. Requests navigator.storage.persist().
 * 2. Tracks a paired canary across localStorage + Dexie db.syncMeta.
 * 3. When an authenticated session exists and IndexedDB was partially or fully evicted,
 *    automatically restores cloud user data via restoreUserData(uid) + hydrateCustomThemes().
 */
export async function runIosStorageGuard(): Promise<StorageGuardReport> {
  if (inFlightGuardPromise) {
    return inFlightGuardPromise;
  }

  const exec = (async (): Promise<StorageGuardReport> => {
    const persisted = await requestPersistentStorage();
    const session = getSavedSession();

    if (!session.isLoggedIn || !session.uid || !hasCompletedOnboarding()) {
      await hydrateCustomThemes().catch(() => []);
      return { persisted, evicted: false, recovered: false };
    }

    const uid = session.uid;
    const lsCanaryRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(CANARY_LS_KEY) : null;
    const hasHydrated =
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(`skweladabaw_has_hydrated_${uid}`) === 'true';
    const explicitEmptySchedules =
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(`skweladabaw_explicit_empty_schedules_${uid}`) === 'true';

    let idbCanary: unknown = undefined;
    let schedCount = 0;
    let taskCount = 0;
    let profileCount = 0;

    try {
      const [canaryRec, sCount, tCount, pCount] = await Promise.all([
        db.syncMeta.get(CANARY_META_KEY),
        db.schedules.count(),
        db.tasks.count(),
        db.userProfile.count()
      ]);
      idbCanary = canaryRec?.value;
      schedCount = sCount;
      taskCount = tCount;
      profileCount = pCount;
    } catch {
      idbCanary = undefined;
    }

    let lsCanaryUid: string | null = null;
    if (lsCanaryRaw) {
      try {
        const parsed = JSON.parse(lsCanaryRaw);
        lsCanaryUid = typeof parsed?.uid === 'string' ? parsed.uid : null;
      } catch {
        lsCanaryUid = null;
      }
    }

    // Detect partial or complete IndexedDB eviction while auth session & localStorage persisted:
    // - Case A: localStorage canary exists for this UID, but db.syncMeta canary vanished
    // - Case B: account previously hydrated from cloud, yet all core IndexedDB tables are empty
    const canaryMissingAfterSeed = Boolean(lsCanaryRaw && (!lsCanaryUid || lsCanaryUid === uid) && !idbCanary);
    const tablesWipedAfterHydration =
      hasHydrated &&
      !explicitEmptySchedules &&
      schedCount === 0 &&
      taskCount === 0 &&
      profileCount === 0;

    let customThemeEvicted = false;
    if (typeof localStorage !== 'undefined') {
      const activeThemeId = localStorage.getItem('skweladabaw_theme');
      if (activeThemeId && !isOfficialThemeId(activeThemeId)) {
        try {
          const rec = await themeDb.customThemes.get(activeThemeId);
          if (!rec) customThemeEvicted = true;
        } catch {
          customThemeEvicted = true;
        }
      }
    }

    const evicted = canaryMissingAfterSeed || tablesWipedAfterHydration || customThemeEvicted;

    if (!evicted) {
      // Seed canary cleanly on first upgrade to v7 or first authenticated boot
      if (!idbCanary || !lsCanaryRaw || lsCanaryUid !== uid) {
        await markStorageCanary(uid);
      }
      return { persisted, evicted: false, recovered: false };
    }

    let recovered = false;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      const restoreRes = await restoreUserData(uid, undefined, true).catch(() => ({
        restored: false,
        scheduleCount: 0,
        taskCount: 0
      }));
      await pullCloudTasks().catch(() => {});
      await restoreEvictedCustomThemeIfNeeded();

      if (restoreRes.restored) {
        recovered = true;
        await markStorageCanary(uid);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('skweladabaw_storage_recovered', {
              detail: { uid, scheduleCount: restoreRes.scheduleCount, taskCount: restoreRes.taskCount }
            })
          );
        }
      }
    } else {
      await hydrateCustomThemes().catch(() => []);
    }

    return { persisted, evicted: true, recovered };
  })();

  inFlightGuardPromise = exec;
  try {
    return await exec;
  } finally {
    inFlightGuardPromise = null;
  }
}
