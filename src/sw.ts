/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

const API_HOST = 'skweladabaw.kurzyrio.site';
const TRANSIT_CACHE = 'skweladabaw-transit-v1';
const MAP_TILES_CACHE = 'skweladabaw-map-tiles-v1';
const API_CACHE = 'skweladabaw-api-cache-v1';
const MEDIA_CACHE = 'skweladabaw-media-v1';
const ASSETS_CACHE = 'skweladabaw-assets-v1';

// Claim active clients once a new service worker activates after SKIP_WAITING
clientsClaim();
cleanupOutdatedCaches();

// Precache the app shell manifest injected by vite-plugin-pwa (injectManifest)
precacheAndRoute(self.__WB_MANIFEST);

// SPA navigation fallback to precached /index.html; never intercept /api/ or Firebase /__/ routes
const navigationHandler = createHandlerBoundToURL('/index.html');
registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [/^\/api\//, /^\/__\//]
  })
);

// 1. Sensitive Auth, Sync, Share, OTP, and Push endpoints -> strictly NetworkOnly
const NETWORK_ONLY_API_REGEX = /\/api\/(sync|tasks_sync|share|email_otp|email_auth|push_subscribe|user|sms_otp|chat|community|feedback|report|logs|upload_chat_media|upload_announcement_media)\.php$/i;
const networkOnlyStrategy = new NetworkOnly();

for (const method of ['GET', 'POST', 'PUT', 'DELETE'] as const) {
  registerRoute(
    ({ url }) => url.hostname === API_HOST && NETWORK_ONLY_API_REGEX.test(url.pathname),
    networkOnlyStrategy,
    method
  );
}

// 2. Local Transit GeoJSON/JSON/Binary Packs (/data/**) -> CacheFirst (30 days)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    url.pathname.startsWith('/data/'),
  new CacheFirst({
    cacheName: TRANSIT_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 30 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// 3. MapTiler, OSM, and OpenFreeMap tiles/styles -> CacheFirst (max 400 entries, 14 days)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    (url.hostname === 'api.maptiler.com' ||
      url.hostname === 'tiles.openfreemap.org' ||
      url.hostname === 'tile.openstreetmap.org' ||
      url.hostname.endsWith('.tile.openstreetmap.org')),
  new CacheFirst({
    cacheName: MAP_TILES_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 400,
        maxAgeSeconds: 14 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// 4. Read-mostly dynamic API endpoints (announcements, app_config, weather, changelog) -> NetworkFirst (3s timeout)
registerRoute(
  ({ url, request }) => {
    if (request.method !== 'GET' || url.hostname !== API_HOST) return false;
    if (/\/api\/(announcements|app_config|weather)\.php$/i.test(url.pathname)) return true;
    if (url.pathname === '/assets/changelog.json' || url.pathname === '/assets/app_config.json') return true;
    if (url.pathname === '/api/proxy.php') {
      const action = (url.searchParams.get('action') || '').toLowerCase();
      return action === 'announcements' || action === 'version';
    }
    return false;
  },
  new NetworkFirst({
    cacheName: API_CACHE,
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 7 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// 5. Avatars and user/mascot media -> StaleWhileRevalidate (max 80 entries)
registerRoute(
  ({ url, request }) => {
    if (request.method !== 'GET') return false;
    if (url.hostname === 'images.unsplash.com' || url.hostname === 'lh3.googleusercontent.com') {
      return true;
    }
    if (url.hostname === 'theme.kurzyrio.dev' && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(url.pathname)) {
      return true;
    }
    if (
      url.hostname === API_HOST &&
      (url.pathname.startsWith('/uploads/') ||
        url.pathname.startsWith('/media/') ||
        (url.pathname.startsWith('/assets/') && !url.pathname.endsWith('.json')))
    ) {
      return true;
    }
    if (
      url.origin === self.location.origin &&
      (url.pathname.startsWith('/mascot/') ||
        url.pathname.startsWith('/audio/') ||
        url.pathname.startsWith('/icons/') ||
        url.pathname.startsWith('/splash/'))
    ) {
      return true;
    }
    return false;
  },
  new StaleWhileRevalidate({
    cacheName: MEDIA_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 30 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// 6. Split lazy-loaded JS/CSS chunks not in precache -> CacheFirst (hashed immutable filenames)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    /\.(?:js|css)$/i.test(url.pathname),
  new CacheFirst({
    cacheName: ASSETS_CACHE,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 30 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// Explicit skipWaiting trigger from pwaLifecycle.ts when user accepts an app update
self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

interface DeclarativeOrStandardPushPayload {
  web_push?: number;
  title?: string;
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  navigate?: string;
  url?: string;
  data?: Record<string, unknown>;
  notification?: {
    title?: string;
    body?: string;
    icon?: string;
    badge?: string;
    tag?: string;
    navigate?: string;
    url?: string;
    silent?: boolean;
    app_badge?: string | number;
    data?: Record<string, unknown>;
  };
}

// Push listener: handles iOS 16.4-18.3, Android/Desktop browsers, and Declarative Push fallback.
// On iOS 18.4+, Declarative Web Push payloads ("web_push": 8030) are rendered natively by WebKit without waking the SW.
self.addEventListener('push', (event: PushEvent) => {
  let payload: DeclarativeOrStandardPushPayload = {};
  if (event.data) {
    try {
      payload = event.data.json() as DeclarativeOrStandardPushPayload;
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const notif = payload.notification ?? payload;
  const title = notif.title || payload.title || 'SkwelaDabaw';
  const body = notif.body || payload.body || 'You have an upcoming class or reminder.';
  const targetUrl =
    notif.navigate ||
    notif.url ||
    payload.url ||
    (typeof payload.data?.url === 'string' ? payload.data.url : undefined) ||
    '/?source=pwa&tab=schedule';

  const options: NotificationOptions = {
    body,
    icon: notif.icon || payload.icon || '/icons/icon-192.png',
    badge: notif.badge || payload.badge || '/icons/icon-192.png',
    tag: notif.tag || payload.tag || 'skweladabaw-reminder',
    data: {
      ...(payload.data || {}),
      ...(notif.data || {}),
      url: targetUrl
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

function resolveNotificationTargetUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return '/?source=pwa&tab=schedule';
  }
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return '/?source=pwa&tab=schedule';
}

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const targetUrl = resolveNotificationTargetUrl(event.notification.data?.url);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      const targetParsed = new URL(targetUrl, self.location.origin);
      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin) {
            await client.focus();
            if ('navigate' in client && typeof client.navigate === 'function' && targetParsed.origin === self.location.origin) {
              await client.navigate(targetParsed.toString()).catch(() => {});
            }
            return;
          }
        } catch {
          // Ignore malformed client URLs
        }
      }

      await self.clients.openWindow(targetUrl);
    })()
  );
});
