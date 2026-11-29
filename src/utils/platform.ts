import { Capacitor } from '@capacitor/core';

export type IosInAppBrowserName =
  | 'Messenger'
  | 'Facebook'
  | 'Instagram'
  | 'TikTok'
  | 'Chrome'
  | 'Firefox'
  | 'Edge';

/**
 * True strictly when running inside the native Android Capacitor shell.
 */
export function isAndroidNative(): boolean {
  if (typeof window === 'undefined') return false;
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * True for iPhone, iPod, and iPad (including iPadOS 13+ desktop Safari UA).
 */
export function isIosDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') return true;

  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream) {
    return true;
  }

  // iPadOS 13+ reports Macintosh / MacIntel in desktop mode but exposes multi-touch points
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  if ((platform === 'MacIntel' || /Macintosh/i.test(ua)) && maxTouchPoints > 1) {
    return true;
  }

  return false;
}

/**
 * True for iPad hardware (classic iPad UA or iPadOS desktop-mode UA).
 */
export function isIpadDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad/i.test(ua)) return true;
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  return (platform === 'MacIntel' || /Macintosh/i.test(ua)) && maxTouchPoints > 1;
}

/**
 * True when running as an installed Home Screen / standalone PWA (not Capacitor native).
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return false;

  if ((navigator as unknown as { standalone?: boolean }).standalone === true) {
    return true;
  }

  if (typeof window.matchMedia === 'function') {
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Identifies iOS in-app webviews and third-party iOS browsers where "Add to Home Screen"
 * either is unavailable or lives in a non-Safari menu.
 */
export function getIosInAppBrowserName(): IosInAppBrowserName | null {
  if (!isIosDevice()) return null;
  const ua = navigator.userAgent || '';

  // Check Messenger before generic Facebook tokens (Messenger UA often contains FBAN/FB_IAB)
  if (/FBAN\/Messenger|MessengerForiOS|MessengerLiteForiOS|FB_IAB\/MESSENGER|Orca/i.test(ua)) {
    return 'Messenger';
  }
  if (/Instagram/i.test(ua)) {
    return 'Instagram';
  }
  if (/TikTok|BytedanceWebview|musical_ly|Aweme/i.test(ua)) {
    return 'TikTok';
  }
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) {
    return 'Facebook';
  }
  if (/CriOS/i.test(ua)) {
    return 'Chrome';
  }
  if (/FxiOS/i.test(ua)) {
    return 'Firefox';
  }
  if (/EdgiOS/i.test(ua)) {
    return 'Edge';
  }

  return null;
}

/**
 * True when running inside mobile/iPadOS Safari browser (non-standalone, non-in-app).
 */
export function isIosSafariBrowser(): boolean {
  if (!isIosDevice() || isStandalonePwa() || Capacitor.isNativePlatform()) return false;
  if (getIosInAppBrowserName() !== null) return false;

  const ua = navigator.userAgent || '';
  const hasSafariToken = /Safari/i.test(ua) && /Version\//i.test(ua);
  const hasNonSafariToken = /CriOS|FxiOS|EdgiOS|OPiOS|OPT|DuckDuckGo|GSA|Line|MicroMessenger|Twitter|Snapchat/i.test(ua);

  return hasSafariToken && !hasNonSafariToken;
}

/**
 * True on Safari 18.4+ / WebKit supporting Declarative Web Push via window.pushManager.
 */
export function supportsDeclarativeWebPush(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { pushManager?: { subscribe?: unknown } };
  return (
    'pushManager' in window &&
    Boolean(win.pushManager && typeof win.pushManager.subscribe === 'function')
  );
}
