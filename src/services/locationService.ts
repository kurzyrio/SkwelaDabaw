/**
 * SkwelaDabaw - Unified Device Orientation & Location Services Helper
 *
 * Provides smoothed compass heading, native Android Google Play Services 1-tap
 * "Turn on Location Accuracy" resolution, Fused GPS acquisition, Web/PWA fallback,
 * deduplicated in-flight requests, and unified local caching.
 */

import { Capacitor } from '@capacitor/core';
import { WidgetBridge } from './widgetService';

export const USER_LOCATION_STORAGE_KEY = 'skweladabaw_user_location';

export interface LocationDiagnostic {
  isPermitted: boolean;
  isGpsEnabled: boolean;
  canAskAgain?: boolean;
  errorCode?: number;
  message?: string;
}

export type LocationAcquisitionStatus =
  | 'ok'
  | 'denied'
  | 'permanently_denied'
  | 'gps_off'
  | 'timeout'
  | 'unsupported';

export interface LocationAcquisitionResult {
  status: LocationAcquisitionStatus;
  lat?: number;
  lng?: number;
  accuracy?: number;
  message?: string;
}

export interface CachedUserLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  updatedAt: number;
}

/**
 * Circular Exponential Moving Average for jitter-free heading rotation
 */
function smoothHeading(prev: number, curr: number, factor = 0.25): number {
  const diff = ((curr - prev + 180) % 360) - 180;
  return (prev + diff * factor + 360) % 360;
}

/**
 * Subscribes to device orientation to deliver real-time compass heading (0° = North, 90° = East).
 */
export function subscribeToDeviceHeading(callback: (heading: number) => void): () => void {
  let lastHeading = 0;
  let hasValidReading = false;

  const handleOrientation = (e: DeviceOrientationEvent) => {
    let heading: number | null = null;

    if (typeof (e as any).webkitCompassHeading === 'number') {
      heading = (e as any).webkitCompassHeading;
    } else if (e.alpha !== null && e.alpha !== undefined) {
      heading = (360 - e.alpha) % 360;
    }

    if (heading !== null && !isNaN(heading)) {
      if (!hasValidReading) {
        lastHeading = heading;
        hasValidReading = true;
      } else {
        lastHeading = smoothHeading(lastHeading, heading);
      }
      callback(Math.round(lastHeading));
    }
  };

  if ('ondeviceorientationabsolute' in window) {
    (window as any).addEventListener('deviceorientationabsolute', handleOrientation as any, { passive: true });
  } else if ('DeviceOrientationEvent' in window) {
    (window as any).addEventListener('deviceorientation', handleOrientation as any, { passive: true });
  }

  return () => {
    if ('ondeviceorientationabsolute' in window) {
      (window as any).removeEventListener('deviceorientationabsolute', handleOrientation as any);
    }
    (window as any).removeEventListener('deviceorientation', handleOrientation as any);
  };
}

/**
 * Persists the latest verified GPS coordinates to the single unified storage key.
 */
export function saveCachedLocation(lat: number, lng: number, accuracy?: number): void {
  if (typeof localStorage === 'undefined' || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  try {
    const payload: CachedUserLocation = {
      lat,
      lng,
      ...(typeof accuracy === 'number' && Number.isFinite(accuracy) ? { accuracy } : {}),
      updatedAt: Date.now()
    };
    localStorage.setItem(USER_LOCATION_STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

/**
 * Reads the cached user location. Returns null if missing, malformed, or older than maxAgeMs.
 */
export function getFreshCachedLocation(maxAgeMs: number = 15 * 60 * 1000): CachedUserLocation | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const lat = Number(parsed?.lat);
    const lng = Number(parsed?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const updatedAt = Number(parsed?.updatedAt) || 0;
    if (maxAgeMs > 0 && updatedAt > 0 && Date.now() - updatedAt > maxAgeMs) {
      return null;
    }
    return {
      lat,
      lng,
      accuracy: typeof parsed?.accuracy === 'number' ? parsed.accuracy : undefined,
      updatedAt
    };
  } catch {
    return null;
  }
}

/**
 * Diagnoses whether device location permissions are granted and whether phone GPS is enabled.
 */
export async function diagnoseLocationStatus(): Promise<LocationDiagnostic> {
  if (Capacitor.isNativePlatform() && typeof WidgetBridge.checkLocationStatus === 'function') {
    try {
      const res = await WidgetBridge.checkLocationStatus();
      if (!res.isPermitted) {
        return {
          isPermitted: false,
          isGpsEnabled: Boolean(res.isGpsEnabled),
          canAskAgain: res.canAskAgain !== false,
          errorCode: 1,
          message: 'Location permission is needed to find your current spot.'
        };
      }
      if (!res.isGpsEnabled) {
        return {
          isPermitted: true,
          isGpsEnabled: false,
          canAskAgain: true,
          errorCode: 2,
          message: "Your device's Location (GPS) is turned off."
        };
      }
      return { isPermitted: true, isGpsEnabled: true, canAskAgain: true };
    } catch (_) {}
  }

  if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (status.state === 'denied') {
        return {
          isPermitted: false,
          isGpsEnabled: false,
          canAskAgain: false,
          errorCode: 1,
          message: 'Location permission is blocked in your browser settings.'
        };
      }
    } catch (_) {}
  }

  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        isPermitted: false,
        isGpsEnabled: false,
        canAskAgain: false,
        message: 'Geolocation is not supported on this device.'
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => resolve({ isPermitted: true, isGpsEnabled: true, canAskAgain: true }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            isPermitted: false,
            isGpsEnabled: false,
            canAskAgain: false,
            errorCode: 1,
            message: 'Location permission was denied.'
          });
        } else {
          resolve({
            isPermitted: true,
            isGpsEnabled: false,
            canAskAgain: true,
            errorCode: err.code,
            message: "Unable to read location. Verify your device's Location is turned on."
          });
        }
      },
      { timeout: 3500, enableHighAccuracy: false }
    );
  });
}

/**
 * Triggers native Android 1-tap "Turn on Location Accuracy" dialog (Google Play Services)
 * when available, returning whether Location is now enabled.
 */
export async function promptEnableDeviceLocation(): Promise<{
  enabled: boolean;
  method: 'already_on' | 'gms_dialog' | 'unavailable';
}> {
  if (Capacitor.isNativePlatform() && typeof WidgetBridge.promptEnableLocation === 'function') {
    try {
      return await WidgetBridge.promptEnableLocation();
    } catch {}
  }
  return { enabled: false, method: 'unavailable' };
}

/**
 * Triggers native Android system request to open the Location (GPS) toggle screen.
 */
export async function requestDeviceLocationOn(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      await WidgetBridge.openLocationSettings({ type: 'location' });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Triggers native Android in-app runtime location permission dialog if askable,
 * or opens App Permissions settings when permanently denied.
 */
export async function requestAppLocationPermissions(forceOpenSettings = false): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  if (!forceOpenSettings && typeof WidgetBridge.requestLocationPermission === 'function') {
    try {
      const diag = await WidgetBridge.checkLocationStatus?.();
      if (!diag || diag.canAskAgain !== false) {
        const res = await WidgetBridge.requestLocationPermission();
        if (res.granted) return true;
        if (res.canAskAgain) return false;
      }
    } catch {}
  }

  try {
    await WidgetBridge.openLocationSettings({ type: 'permission' });
    return true;
  } catch {
    return false;
  }
}

function getWebPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

let inFlightAcquisition: Promise<LocationAcquisitionResult> | null = null;

/**
 * Unified, deduplicated current-location acquisition across Native Android and Web/PWA.
 *
 * Native Android flow:
 * 1. Checks permission -> triggers native OS in-app permission dialog first (never premature Settings).
 * 2. Checks device Location master switch -> triggers native 1-tap Google Play Services
 *    "Turn on Location Accuracy" dialog directly over the app when promptToEnableGps is true.
 * 3. Acquires sub-second FusedLocationProviderClient fix (falling back to LocationManager).
 * 4. Returns accurate structured status ('ok' | 'denied' | 'permanently_denied' | 'gps_off' | 'timeout' | 'unsupported').
 */
export async function acquireCurrentLocation(options?: {
  promptToEnableGps?: boolean;
  timeoutMs?: number;
}): Promise<LocationAcquisitionResult> {
  if (inFlightAcquisition) {
    return inFlightAcquisition;
  }

  const promptToEnableGps = options?.promptToEnableGps !== false;
  const timeoutMs = options?.timeoutMs ?? 6500;

  const task = (async (): Promise<LocationAcquisitionResult> => {
    // 1. Native Android path (Google Play Services Fused + SettingsClient)
    if (Capacitor.isNativePlatform()) {
      try {
        let diag = await WidgetBridge.checkLocationStatus?.();

        // Step A: Request in-app OS runtime permission first if not yet granted
        if (diag && !diag.isPermitted) {
          if (diag.canAskAgain !== false && typeof WidgetBridge.requestLocationPermission === 'function') {
            const permRes = await WidgetBridge.requestLocationPermission();
            if (!permRes.granted) {
              return {
                status: permRes.canAskAgain ? 'denied' : 'permanently_denied',
                message: permRes.canAskAgain
                  ? 'Location access is required to pinpoint your stop and recommend jeeps.'
                  : 'Location permission is turned off in Android App Settings. Enable it to locate yourself.'
              };
            }
            diag = await WidgetBridge.checkLocationStatus?.();
          } else {
            return {
              status: 'permanently_denied',
              message: 'Location permission is turned off in Android App Settings. Enable it to locate yourself.'
            };
          }
        }

        // Step B: If Device Location (GPS) is turned off, trigger native 1-tap GMS dialog first!
        if (diag && !diag.isGpsEnabled) {
          if (promptToEnableGps && typeof WidgetBridge.promptEnableLocation === 'function') {
            const promptRes = await WidgetBridge.promptEnableLocation();
            if (!promptRes.enabled) {
              return {
                status: 'gps_off',
                message: "Your phone's Location (GPS) is turned off. Turn it on to see your position on the map."
              };
            }
          } else {
            return {
              status: 'gps_off',
              message: "Your phone's Location (GPS) is turned off. Turn it on to see your position on the map."
            };
          }
        }

        // Step C: Fetch native Fused / LocationManager fix
        const nativePos = await WidgetBridge.getCurrentLocation();
        if (nativePos && Number.isFinite(nativePos.lat) && Number.isFinite(nativePos.lng)) {
          saveCachedLocation(nativePos.lat, nativePos.lng, nativePos.accuracy);
          return {
            status: 'ok',
            lat: nativePos.lat,
            lng: nativePos.lng,
            accuracy: nativePos.accuracy
          };
        }

        return {
          status: 'timeout',
          message: 'Weak GPS signal right now. Step near a window or outdoors and try again.'
        };
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (msg.includes('PERMISSION_PERMANENTLY_DENIED')) {
          return {
            status: 'permanently_denied',
            message: 'Location permission is turned off in Android App Settings. Enable it to locate yourself.'
          };
        }
        if (msg.includes('PERMISSION_DENIED') || msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          return {
            status: 'denied',
            message: 'Location access is required to pinpoint your stop and recommend jeeps.'
          };
        }
        if (msg.includes('GPS_DISABLED') || msg.toLowerCase().includes('disabled')) {
          return {
            status: 'gps_off',
            message: "Your phone's Location (GPS) is turned off. Turn it on to see your position on the map."
          };
        }
        return {
          status: 'timeout',
          message: 'Unable to acquire a GPS lock right now. Move to a clearer area and try again.'
        };
      }
    }

    // 2. Web / PWA path (2-tier: high accuracy -> coarse network fallback)
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return {
        status: 'unsupported',
        message: 'Location services are not supported on this browser.'
      };
    }

    if (navigator.permissions && navigator.permissions.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        if (perm.state === 'denied') {
          return {
            status: 'permanently_denied',
            message: 'Location access is blocked for this site. Enable Location in your browser site settings, then tap Try Again.'
          };
        }
      } catch {}
    }

    try {
      const pos = await getWebPosition({
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 10000
      });
      saveCachedLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      return {
        status: 'ok',
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy
      };
    } catch (firstErr: any) {
      if (firstErr?.code === 1) {
        return {
          status: 'denied',
          message: 'Location access was denied. Allow location permission in your browser and try again.'
        };
      }

      // Secondary coarse/network fallback (much faster indoors on laptops & mobile browsers)
      try {
        const coarsePos = await getWebPosition({
          enableHighAccuracy: false,
          timeout: 4500,
          maximumAge: 60000
        });
        saveCachedLocation(coarsePos.coords.latitude, coarsePos.coords.longitude, coarsePos.coords.accuracy);
        return {
          status: 'ok',
          lat: coarsePos.coords.latitude,
          lng: coarsePos.coords.longitude,
          accuracy: coarsePos.coords.accuracy
        };
      } catch (secondErr: any) {
        if (secondErr?.code === 1) {
          return {
            status: 'denied',
            message: 'Location access was denied. Allow location permission in your browser and try again.'
          };
        }
        if (secondErr?.code === 2) {
          return {
            status: 'gps_off',
            message: 'Your device location is unavailable or turned off. Turn on Location and try again.'
          };
        }
        return {
          status: 'timeout',
          message: 'Location request timed out. Make sure GPS/Location is on and tap Try Again.'
        };
      }
    }
  })();

  inFlightAcquisition = task;
  try {
    return await task;
  } finally {
    if (inFlightAcquisition === task) {
      inFlightAcquisition = null;
    }
  }
}

/**
 * Starts continuous high-accuracy live GPS tracking during active navigation.
 * Uses native Google Play Services FusedLocationProviderClient on Android and
 * navigator.geolocation.watchPosition on Web/PWA.
 */
export function startUnifiedLocationWatch(
  onUpdate: (coords: { lat: number; lng: number; accuracy?: number }) => void,
  onError?: (code: 'denied' | 'gps_off' | 'error') => void
): () => void {
  let stopped = false;

  if (Capacitor.isNativePlatform() && typeof WidgetBridge.startLocationWatch === 'function') {
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    Promise.resolve(
      (WidgetBridge as any).addListener('locationUpdate', (data: { lat: number; lng: number; accuracy?: number }) => {
        if (stopped || !data || !Number.isFinite(data.lat) || !Number.isFinite(data.lng)) return;
        saveCachedLocation(data.lat, data.lng, data.accuracy);
        onUpdate({ lat: data.lat, lng: data.lng, accuracy: data.accuracy });
      })
    )
      .then((handle) => {
        if (stopped) {
          handle?.remove?.().catch(() => {});
        } else {
          listenerHandle = handle;
        }
      })
      .catch(() => {});

    WidgetBridge.startLocationWatch().catch((err: any) => {
      if (stopped) return;
      const msg = String(err?.message || err || '');
      if (msg.includes('PERMISSION')) onError?.('denied');
      else if (msg.includes('GPS_DISABLED')) onError?.('gps_off');
      else onError?.('error');
    });

    return () => {
      stopped = true;
      listenerHandle?.remove?.().catch(() => {});
      WidgetBridge.stopLocationWatch?.().catch(() => {});
    };
  }

  let watchId: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (stopped) return;
          saveCachedLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
          onUpdate({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          });
        },
        (err) => {
          if (stopped) return;
          if (err.code === err.PERMISSION_DENIED) onError?.('denied');
          else if (err.code === err.POSITION_UNAVAILABLE) onError?.('gps_off');
          else onError?.('error');
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
      );
    } catch {
      onError?.('error');
    }
  }

  return () => {
    stopped = true;
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
  };
}
