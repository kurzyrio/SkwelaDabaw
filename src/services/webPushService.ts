import { getFirebaseIdToken } from './cloudSyncService';
import { getSavedSession } from './authService';
import {
  isIosDevice,
  isStandalonePwa,
  supportsDeclarativeWebPush
} from '../utils/platform';

const PUSH_SUBSCRIBE_API_URL = 'https://skweladabaw.kurzyrio.site/api/push_subscribe.php';
const VAPID_CACHE_KEY = 'skweladabaw_vapid_public_key';
const PUSH_ENABLED_KEY = 'skweladabaw_web_push_enabled';

let cachedVapidPublicKey: string | null = null;

export interface WebPushStatus {
  isStandalone: boolean;
  supported: boolean;
  isDeclarative: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  endpoint: string | null;
  serverCount?: number;
  reason?: string;
}

export interface WebPushActionResult {
  success: boolean;
  subscribed?: boolean;
  isDeclarative?: boolean;
  message?: string;
  error?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function getPushPlatformLabel(): string {
  if (isIosDevice()) {
    return supportsDeclarativeWebPush() ? 'ios_declarative' : 'ios_pwa';
  }
  return 'web_pwa';
}

function getLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
  } catch {
    return 'Asia/Manila';
  }
}

export function canUseWebPushInCurrentContext(): {
  supported: boolean;
  isStandalone: boolean;
  isDeclarative: boolean;
  reason?: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, isStandalone: false, isDeclarative: false, reason: 'Unavailable in non-browser environment.' };
  }

  const standalone = isStandalonePwa();
  const declarative = supportsDeclarativeWebPush();

  if (!standalone) {
    return {
      supported: false,
      isStandalone: false,
      isDeclarative: declarative,
      reason: isIosDevice()
        ? 'Add SkwelaDabaw to your Home Screen from Safari first to unlock Class Reminder Alerts.'
        : 'Open SkwelaDabaw as an installed app (standalone PWA) to enable Class Reminder Alerts.'
    };
  }

  if (!('Notification' in window)) {
    return {
      supported: false,
      isStandalone: true,
      isDeclarative: declarative,
      reason: 'Notifications API is unavailable on this OS version.'
    };
  }

  const hasSwPush = 'serviceWorker' in navigator && 'PushManager' in window;
  if (!declarative && !hasSwPush) {
    return {
      supported: false,
      isStandalone: true,
      isDeclarative: false,
      reason: 'Web Push requires iOS 16.4+ or a modern browser with Push API support.'
    };
  }

  return {
    supported: true,
    isStandalone: true,
    isDeclarative: declarative
  };
}

export async function fetchVapidPublicKey(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedVapidPublicKey) {
    return cachedVapidPublicKey;
  }

  if (!forceRefresh) {
    try {
      const stored = localStorage.getItem(VAPID_CACHE_KEY);
      if (stored && stored.trim().length > 20) {
        cachedVapidPublicKey = stored.trim();
        return cachedVapidPublicKey;
      }
    } catch {
      // ignore storage read issues
    }
  }

  const res = await fetch(`${PUSH_SUBSCRIBE_API_URL}?action=vapid_key`, {
    method: 'GET',
    cache: 'no-store'
  });

  if (!res.ok) {
    throw new Error(`Unable to fetch push key (HTTP ${res.status}).`);
  }

  const data = await res.json();
  const key = String(data?.publicKey || data?.vapidPublicKey || data?.applicationServerKey || '').trim();
  if (!data?.success || !key) {
    throw new Error(data?.error || 'Server returned an empty VAPID public key.');
  }

  cachedVapidPublicKey = key;
  try {
    localStorage.setItem(VAPID_CACHE_KEY, key);
  } catch {
    // ignore storage write issues
  }
  return key;
}

async function getActivePushSubscription(): Promise<{
  subscription: PushSubscription | null;
  usedDeclarative: boolean;
}> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { subscription: null, usedDeclarative: false };
  }

  // Safari 18.4+ Declarative Web Push via window.pushManager
  if (supportsDeclarativeWebPush()) {
    try {
      const winPush = (window as unknown as { pushManager: PushManager }).pushManager;
      const existing = await winPush.getSubscription();
      if (existing) {
        return { subscription: existing, usedDeclarative: true };
      }
    } catch {
      // Fall through to service worker registration pushManager
    }
  }

  // Fallback for iOS 16.4–18.3 and standard browsers
  if ('serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.pushManager) {
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          return { subscription: existing, usedDeclarative: false };
        }
      }
    } catch {
      // ignore lookup error
    }
  }

  return { subscription: null, usedDeclarative: supportsDeclarativeWebPush() };
}

export async function getWebPushStatus(): Promise<WebPushStatus> {
  const ctx = canUseWebPushInCurrentContext();
  const permission: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';

  if (!ctx.supported) {
    return {
      isStandalone: ctx.isStandalone,
      supported: false,
      isDeclarative: ctx.isDeclarative,
      permission,
      subscribed: false,
      endpoint: null,
      reason: ctx.reason
    };
  }

  const { subscription, usedDeclarative } = await getActivePushSubscription();
  const endpoint = subscription?.endpoint || null;

  let serverCount: number | undefined;
  const session = getSavedSession();
  if (session.isLoggedIn && navigator.onLine) {
    try {
      const token = await getFirebaseIdToken();
      if (token) {
        const res = await fetch(`${PUSH_SUBSCRIBE_API_URL}?action=status`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store'
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data?.count === 'number') {
            serverCount = data.count;
          }
          if (data?.publicKey) {
            cachedVapidPublicKey = String(data.publicKey);
          }
        }
      }
    } catch {
      // keep local status if offline
    }
  }

  return {
    isStandalone: ctx.isStandalone,
    supported: true,
    isDeclarative: usedDeclarative,
    permission,
    subscribed: Boolean(subscription && permission === 'granted'),
    endpoint,
    serverCount
  };
}

/**
 * Strictly user-triggered Web Push opt-in inside standalone PWA.
 * Requests Notification permission, subscribes via `window.pushManager` (Safari 18.4+
 * Declarative Web Push) or Service Worker `pushManager`, and registers with `/api/push_subscribe.php`.
 */
export async function enableWebPushReminders(): Promise<WebPushActionResult> {
  const ctx = canUseWebPushInCurrentContext();
  if (!ctx.supported) {
    return {
      success: false,
      error: ctx.reason || 'Web Push requires an installed standalone PWA.'
    };
  }

  const session = getSavedSession();
  if (!session.isLoggedIn || !session.uid) {
    return {
      success: false,
      error: 'Please sign in to your SkwelaDabaw account to register Class Reminder Alerts.'
    };
  }

  const token = await getFirebaseIdToken();
  if (!token) {
    return {
      success: false,
      error: 'Session credentials unavailable. Please sign in again and retry.'
    };
  }

  try {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return {
        success: false,
        error: isIosDevice()
          ? 'Notifications are disabled. Enable notifications in iOS Settings > SkwelaDabaw > Notifications.'
          : 'Notification permission was denied. Please allow notifications in your browser settings.'
      };
    }

    const vapidKey = await fetchVapidPublicKey();
    const applicationServerKey = urlBase64ToUint8Array(vapidKey);

    let subscription: PushSubscription | null = null;
    let isDeclarative = false;

    if (supportsDeclarativeWebPush()) {
      try {
        const winPush = (window as unknown as { pushManager: PushManager }).pushManager;
        subscription = await winPush.getSubscription();
        if (!subscription) {
          subscription = await winPush.subscribe({
            userVisibleOnly: true,
            applicationServerKey
          });
        }
        isDeclarative = true;
      } catch (declErr) {
        console.warn('[webPushService] window.pushManager subscribe fallback to SW:', declErr);
      }
    }

    if (!subscription && 'serviceWorker' in navigator && 'PushManager' in window) {
      const reg = await navigator.serviceWorker.ready;
      subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey
        });
      }
      isDeclarative = false;
    }

    if (!subscription) {
      return {
        success: false,
        error: 'Could not create a browser push subscription on this device.'
      };
    }

    const subJson = typeof subscription.toJSON === 'function' ? subscription.toJSON() : {};
    const p256dh =
      subJson?.keys?.p256dh ||
      arrayBufferToBase64Url(typeof subscription.getKey === 'function' ? subscription.getKey('p256dh') : null);
    const auth =
      subJson?.keys?.auth ||
      arrayBufferToBase64Url(typeof subscription.getKey === 'function' ? subscription.getKey('auth') : null);

    if (!subscription.endpoint || !p256dh || !auth) {
      return {
        success: false,
        error: 'Push subscription is missing encryption keys (p256dh/auth).'
      };
    }

    const response = await fetch(PUSH_SUBSCRIBE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        action: 'subscribe',
        endpoint: subscription.endpoint,
        keys: { p256dh, auth },
        supportsDeclarative: isDeclarative,
        platform: getPushPlatformLabel(),
        timezone: getLocalTimezone()
      })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      return {
        success: false,
        error: data?.error || `Server failed to save push subscription (HTTP ${response.status}).`
      };
    }

    try {
      localStorage.setItem(PUSH_ENABLED_KEY, 'true');
    } catch {}

    return {
      success: true,
      subscribed: true,
      isDeclarative: Boolean(data?.supportsDeclarative ?? isDeclarative),
      message: isDeclarative
        ? 'Class Reminder Alerts enabled (Declarative Web Push).'
        : 'Class Reminder Alerts enabled.'
    };
  } catch (err: unknown) {
    const msg = (err as { message?: string })?.message || 'Failed to enable Web Push alerts.';
    return {
      success: false,
      error: msg
    };
  }
}

export async function disableWebPushReminders(): Promise<WebPushActionResult> {
  try {
    const { subscription } = await getActivePushSubscription();
    const endpoint = subscription?.endpoint;
    const token = await getFirebaseIdToken().catch(() => null);

    if (token) {
      await fetch(PUSH_SUBSCRIBE_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'unsubscribe',
          endpoint: endpoint || undefined,
          all: !endpoint
        })
      }).catch(() => {});
    }

    if (subscription) {
      await subscription.unsubscribe().catch(() => {});
    }

    try {
      localStorage.setItem(PUSH_ENABLED_KEY, 'false');
    } catch {}

    return {
      success: true,
      subscribed: false,
      message: 'Class Reminder Push Alerts turned off.'
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: (err as { message?: string })?.message || 'Unable to disable Web Push alerts.'
    };
  }
}

export async function sendTestWebPush(): Promise<WebPushActionResult> {
  const ctx = canUseWebPushInCurrentContext();
  if (!ctx.supported) {
    return {
      success: false,
      error: ctx.reason || 'Test Web Push is only available inside the installed standalone PWA.'
    };
  }

  const token = await getFirebaseIdToken();
  if (!token) {
    return {
      success: false,
      error: 'Please sign in first to send a test push alert.'
    };
  }

  try {
    const { subscription } = await getActivePushSubscription();
    if (!subscription) {
      return {
        success: false,
        error: 'Enable Class Reminder Alerts first before sending a test push.'
      };
    }

    const response = await fetch(PUSH_SUBSCRIBE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        action: 'test',
        endpoint: subscription.endpoint
      })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      return {
        success: false,
        error: data?.error || `Test push failed (HTTP ${response.status}).`
      };
    }

    if (typeof data.sent === 'number' && data.sent === 0) {
      return {
        success: false,
        error: 'No active push endpoint accepted the test alert. Try re-enabling alerts.'
      };
    }

    return {
      success: true,
      message: 'Test alert dispatched! Watch your notification center.'
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: (err as { message?: string })?.message || 'Unable to send test push alert.'
    };
  }
}
