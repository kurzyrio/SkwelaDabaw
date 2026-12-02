/**
 * SkwelaDabaw Announcement Service
 *
 * Fetches on-launch popup announcements and emergency bulletins from MySQL API
 * with persistent IndexedDB payload caching, conditional server checks (known_id /
 * known_hash) to eliminate repeat downloads, and local poster Blob caching via
 * imageCacheService so announcements render immediately after splash loading.
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { DavaoAnnouncement } from '../data/davaoAnnouncements';
import { db } from '../db';
import { getFirebaseIdToken } from './cloudSyncService';
import { imageCacheService } from './imageCacheService';
import { formatServerDate } from '../utils/dateUtils';

export interface PopupAnnouncement {
  id: number;
  contentHash?: string;
  title: string;
  content: string;
  imageData?: string | null;
  cachedImageUrl?: string | null;
  actionText?: string | null;
  actionUrl?: string | null;
  category?: 'general' | 'relief' | 'suspension' | 'urgent' | 'event' | string;
  priority?: 'normal' | 'high' | 'urgent' | string;
  authorName?: string;
  createdAt?: string;
  expiresAt?: string | null;
}

const POPUP_ENDPOINT = 'https://skweladabaw.kurzyrio.site/api/announcements.php?type=popup';
const POPUP_CACHE_META_KEY = 'cached_popup_announcement_v1';
const BULLETIN_CACHE_META_KEY = 'cached_bulletin_board_v1';

function isPopupExpired(popup: PopupAnnouncement | null | undefined): boolean {
  if (!popup || !popup.expiresAt) return false;
  const normalized = popup.expiresAt.includes('T')
    ? popup.expiresAt
    : popup.expiresAt.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed <= Date.now();
}

async function readCachedPopup(): Promise<PopupAnnouncement | null> {
  try {
    const rec = await db.syncMeta.get(POPUP_CACHE_META_KEY);
    const val = rec?.value as PopupAnnouncement | undefined;
    if (!val || typeof val.id !== 'number') return null;
    if (isPopupExpired(val)) {
      await db.syncMeta.delete(POPUP_CACHE_META_KEY).catch(() => {});
      return null;
    }
    return val;
  } catch {
    return null;
  }
}

async function writeCachedPopup(popup: PopupAnnouncement): Promise<void> {
  try {
    // Strip transient runtime Blob URL before persisting to IndexedDB
    const { cachedImageUrl: _transient, ...persistable } = popup;
    await db.syncMeta.put({
      key: POPUP_CACHE_META_KEY,
      value: persistable,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    console.warn('[AnnouncementService] Failed to cache popup:', err);
  }
}

async function clearCachedPopup(): Promise<void> {
  try {
    await db.syncMeta.delete(POPUP_CACHE_META_KEY);
  } catch {}
}

/**
 * Resolves and caches a poster image URL into IndexedDB Blob storage and pre-decodes
 * the image in memory so AnnouncementPopupModal renders with zero flash.
 */
async function resolveAndPredecodePoster(
  imageData?: string | null,
  decodeTimeoutMs = 1200
): Promise<string | null> {
  if (!imageData) return null;

  let resolvedSrc = imageData;
  if (imageData.startsWith('http://') || imageData.startsWith('https://')) {
    const cachedBlobUrl = await imageCacheService.getImageUrl(imageData).catch(() => null);
    if (cachedBlobUrl) {
      resolvedSrc = cachedBlobUrl;
    }
  }

  if (typeof Image !== 'undefined' && resolvedSrc) {
    try {
      await Promise.race([
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            if (typeof img.decode === 'function') {
              img.decode().then(() => resolve()).catch(() => resolve());
            } else {
              resolve();
            }
          };
          img.onerror = () => resolve();
          img.src = resolvedSrc;
        }),
        new Promise<void>((resolve) => setTimeout(resolve, decodeTimeoutMs))
      ]);
    } catch {}
  }

  return resolvedSrc;
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<any | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.get({
        url,
        headers: { Accept: 'application/json' },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs
      });
      if (response.status === 200 && response.data) {
        return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      }
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });
      if (response.ok) {
        return await response.json();
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * Splash-integrated announcement loader with persistent local caching.
 * Flow:
 *   1. Reads cached announcement from IndexedDB.
 *   2. If online, sends lightweight conditional check (known_id + known_hash):
 *      - notModified: reuses local cache & cached poster Blob (~5ms, 0 image bytes downloaded).
 *      - new/updated popup: downloads, persists to IndexedDB, caches poster Blob & pre-decodes it.
 *      - no active popup: clears stale cache and returns null.
 *   3. If offline or slow network, gracefully serves valid unexpired cached announcement.
 */
export async function prepareLaunchAnnouncement(
  onStageChange?: (stage: 'checking' | 'downloading' | 'cached' | 'done') => void,
  timeoutMs = 2800
): Promise<PopupAnnouncement | null> {
  onStageChange?.('checking');
  const cached = await readCachedPopup();

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline) {
    if (cached && !isAnnouncementSnoozed(cached.id)) {
      onStageChange?.('cached');
      const resolvedUrl = await resolveAndPredecodePoster(cached.imageData, 800);
      onStageChange?.('done');
      return { ...cached, cachedImageUrl: resolvedUrl };
    }
    onStageChange?.('done');
    return null;
  }

  // Build conditional check URL so unchanged announcements never re-download payloads/images
  const params: string[] = [`t=${Date.now()}`];
  if (cached?.id && cached.contentHash) {
    params.push(`known_id=${encodeURIComponent(String(cached.id))}`);
    params.push(`known_hash=${encodeURIComponent(cached.contentHash)}`);
  }
  const url = `${POPUP_ENDPOINT}&${params.join('&')}`;

  const body = await fetchJsonWithTimeout(url, timeoutMs);

  if (body && body.success) {
    // 1. Server confirmed cached popup is still latest -> zero download!
    if (body.notModified && cached) {
      if (isAnnouncementSnoozed(cached.id)) {
        onStageChange?.('done');
        return null;
      }
      onStageChange?.('cached');
      const resolvedUrl = await resolveAndPredecodePoster(cached.imageData, 900);
      onStageChange?.('done');
      return { ...cached, cachedImageUrl: resolvedUrl };
    }

    // 2. Server returned a new or updated popup -> cache payload + poster Blob immediately
    if (body.hasPopup && body.popup) {
      const fresh = body.popup as PopupAnnouncement;
      onStageChange?.('downloading');
      await writeCachedPopup(fresh);

      if (isAnnouncementSnoozed(fresh.id)) {
        // Still warm poster cache in background without delaying startup
        if (fresh.imageData?.startsWith('http')) {
          imageCacheService.getImageUrl(fresh.imageData).catch(() => {});
        }
        onStageChange?.('done');
        return null;
      }

      const resolvedUrl = await resolveAndPredecodePoster(fresh.imageData, 1500);
      onStageChange?.('done');
      return { ...fresh, cachedImageUrl: resolvedUrl };
    }

    // 3. Server confirmed no active popup -> clear stale cache
    if (body.hasPopup === false) {
      await clearCachedPopup();
      onStageChange?.('done');
      return null;
    }
  }

  // Network timeout / server unreachable fallback -> serve valid unexpired local cache
  if (cached && !isAnnouncementSnoozed(cached.id)) {
    onStageChange?.('cached');
    const resolvedUrl = await resolveAndPredecodePoster(cached.imageData, 800);
    onStageChange?.('done');
    return { ...cached, cachedImageUrl: resolvedUrl };
  }

  onStageChange?.('done');
  return null;
}

/**
 * Legacy helper retained for manual checks — routes through cached prepareLaunchAnnouncement.
 */
export async function fetchActivePopupAnnouncement(): Promise<PopupAnnouncement | null> {
  return prepareLaunchAnnouncement(undefined, 5000);
}

/**
 * Check if the announcement was snoozed or dismissed today (within 24 hours)
 */
export function isAnnouncementSnoozed(id: number): boolean {
  try {
    const snoozedUntilStr = localStorage.getItem(`skwela_popup_snoozed_${id}`);
    if (!snoozedUntilStr) return false;
    const snoozedUntil = parseInt(snoozedUntilStr, 10);
    return Date.now() < snoozedUntil;
  } catch {
    return false;
  }
}

/**
 * Snooze an announcement for a designated period (default: 24 hours)
 */
export function snoozeAnnouncement(id: number, hours: number = 24): void {
  try {
    const until = Date.now() + hours * 60 * 60 * 1000;
    localStorage.setItem(`skwela_popup_snoozed_${id}`, until.toString());
  } catch {}
}

/**
 * Mark announcement dismissed for current session/day
 */
export function dismissAnnouncement(id: number): void {
  snoozeAnnouncement(id, 12);
}

/**
 * Reads cached campus bulletin announcements from IndexedDB for instant offline hydration
 */
export async function getCachedBulletins(): Promise<DavaoAnnouncement[]> {
  try {
    const rec = await db.syncMeta.get(BULLETIN_CACHE_META_KEY);
    if (rec && Array.isArray(rec.value)) {
      return rec.value as DavaoAnnouncement[];
    }
  } catch {}
  return [];
}

/**
 * Fetch all active campus bulletin announcements from MySQL and persist to local cache
 */
export async function fetchAllAnnouncements(campusId?: string): Promise<DavaoAnnouncement[]> {
  const url = `https://skweladabaw.kurzyrio.site/api/announcements.php?campus_id=${encodeURIComponent(campusId || 'all')}&limit=50&t=${Date.now()}`;

  try {
    const body = await fetchJsonWithTimeout(url, 8000);
    const rows = body && body.success && Array.isArray(body.announcements) ? body.announcements : [];

    if (rows.length > 0) {
      const mapped = rows.map((r: any): DavaoAnnouncement => {
        let urgency: 'high' | 'normal' | 'info' = 'normal';
        if (r.priority === 'emergency' || r.priority === 'urgent') urgency = 'high';
        else if (r.category === 'scholarship') urgency = 'info';

        return {
          id: `cloud-${r.id}`,
          title: r.title,
          category: r.category || 'campus',
          source: r.authorName || 'SkwelaDabaw Admin',
          sourceAvatar: '📢',
          targetCampus: r.campusId || 'all',
          date: formatServerDate(r.createdAt, { month: 'short', day: 'numeric' }, 'Recent'),
          urgency,
          summary: r.content,
          fullContent: r.content,
          tags: [r.category || 'Official', r.campusId && r.campusId !== 'all' ? r.campusId : 'Davao'],
          imageData: r.imageData || undefined,
          isPopup: Boolean(r.isPopup),
          externalLink: r.actionUrl || undefined,
          isPinned: Boolean(r.isPopup || r.priority === 'emergency')
        };
      });

      // Persist bulletin feed locally and warm poster blobs in IndexedDB
      db.syncMeta
        .put({
          key: BULLETIN_CACHE_META_KEY,
          value: mapped,
          updatedAt: new Date().toISOString()
        })
        .catch(() => {});

      mapped.forEach((item: DavaoAnnouncement) => {
        if (item.imageData && item.imageData.startsWith('http')) {
          imageCacheService.getImageUrl(item.imageData).catch(() => {});
        }
      });

      return mapped;
    }
  } catch (err) {
    console.warn('Failed to fetch announcements from cloud:', err);
  }

  return getCachedBulletins();
}

/**
 * Upload announcement poster image in resilient chunks to bypass server buffer limits
 */
export async function uploadAnnouncementPoster(
  rawBase64: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  let b64 = rawBase64;
  if (b64.includes('base64,')) {
    b64 = b64.split('base64,')[1];
  }
  b64 = b64.replace(/\s/g, '');

  const CHUNK_SIZE = 9500;
  const totalChunks = Math.ceil(b64.length / CHUNK_SIZE);
  const uploadId = 'ann_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
  const apiUrl = 'https://skweladabaw.kurzyrio.site/api/upload_announcement_media.php';
  const token = await getFirebaseIdToken();

  let finalUrl = '';

  for (let i = 0; i < totalChunks; i++) {
    const chunk = b64.substring(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    const payload = {
      uploadId,
      chunkIndex: i,
      totalChunks,
      chunk,
      token: token || undefined,
      user_email: 'support@kurzyrio.site',
    };

    let resData: any = null;

    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.post({
        url: apiUrl,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        data: payload,
        connectTimeout: 10000,
        readTimeout: 10000,
      });
      resData = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } else {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload),
      });
      resData = await response.json();
    }

    if (!resData || !resData.success) {
      throw new Error(resData?.error || 'Failed to upload announcement poster chunk.');
    }

    if (resData.url) {
      finalUrl = resData.url;
    }

    if (onProgress) {
      onProgress(Math.round(((i + 1) / totalChunks) * 100));
    }
  }

  if (!finalUrl) {
    throw new Error('Upload completed but server returned no URL');
  }

  return finalUrl;
}

/**
 * Publish a new campus announcement to MySQL
 */
export async function publishAnnouncement(data: {
  title: string;
  content: string;
  category: string;
  priority?: string;
  imageData?: string | null;
  isPopup?: boolean;
  campusId?: string;
  authorName?: string;
  actionText?: string;
  actionUrl?: string;
}): Promise<{ success: boolean; id?: number; error?: string }> {
  if (data.imageData && typeof data.imageData === 'string' && data.imageData.startsWith('data:image/')) {
    try {
      const publicUrl = await uploadAnnouncementPoster(data.imageData);
      data.imageData = publicUrl;
    } catch (err: any) {
      console.warn('Chunked poster upload fallback:', err);
    }
  }

  const url = 'https://skweladabaw.kurzyrio.site/api/announcements.php';
  const token = await getFirebaseIdToken();

  const payload = {
    ...data,
    token: token || undefined,
    idToken: token || undefined,
  };

  try {
    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.post({
        url,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        data: payload,
        connectTimeout: 15000,
        readTimeout: 15000
      });

      const resData = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      if (response.status === 200 && resData && resData.success) {
        return { success: true, id: resData.id };
      }
      return { success: false, error: resData?.error || `Server HTTP ${response.status}` };
    } else {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const resData = await response.json();
      if (response.ok && resData && resData.success) {
        return { success: true, id: resData.id };
      }
      return { success: false, error: resData?.error || `Server HTTP ${response.status}` };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error' };
  }
}
