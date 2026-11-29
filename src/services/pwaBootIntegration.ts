import {
  resolvePendingWebRedirectAuth,
  refreshCustomAuthTokenIfNeeded,
  saveSession,
  hasCompletedOnboarding,
  setOnboardingCompleted
} from './authService';
import type { StudentAuthSession } from './authService';
import { runIosStorageGuard } from './iosStorageGuard';
import { maybeAutoDownloadTransitPackOnWifi, registerPwaServiceWorker } from './pwaLifecycle';
import { initPwaSyncCoordinator } from './pwaSyncCoordinator';
import { checkExistingUserDetailed, saveLocalUserRecord } from './userService';

export interface PwaBootCheckResult {
  redirectSession: StudentAuthSession | null;
  needsOnboardingSetup: boolean;
  evicted: boolean;
  recovered: boolean;
  persisted: boolean;
}

let isRuntimeInitialized = false;
let cleanupFns: Array<() => void> = [];
let bootCheckPromise: Promise<PwaBootCheckResult> | null = null;

/**
 * Idempotently initializes PWA runtime services:
 * - Service Worker registration & update lifecycle (strictly web-only)
 * - Foreground sync coordinator (visibilitychange, pageshow, online, cold launch)
 * - Unmetered Wi-Fi offline transit pack pre-warming (when applicable)
 */
export function initPwaRuntime(): () => void {
  if (!isRuntimeInitialized) {
    isRuntimeInitialized = true;
    registerPwaServiceWorker();
    const stopSync = initPwaSyncCoordinator();
    cleanupFns.push(stopSync);
    void maybeAutoDownloadTransitPackOnWifi().catch(() => {});
  }

  return () => {
    for (const fn of cleanupFns) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
    cleanupFns = [];
    isRuntimeInitialized = false;
  };
}

/**
 * Idempotent startup check for App.tsx:
 * 1. Resolves any pending Firebase web signInWithRedirect() OAuth return and checks profile completeness.
 * 2. Refreshes custom email auth session tokens if approaching expiration.
 * 3. Requests persistent storage & checks/auto-recovers evicted IndexedDB state.
 */
export async function checkAuthRedirectAndEviction(): Promise<PwaBootCheckResult> {
  if (bootCheckPromise) {
    return bootCheckPromise;
  }

  bootCheckPromise = (async (): Promise<PwaBootCheckResult> => {
    let redirectSession = await resolvePendingWebRedirectAuth().catch((err) => {
      console.warn('[pwaBootIntegration] Web redirect auth check note:', err);
      return null;
    });

    let needsOnboardingSetup = false;
    if (redirectSession && redirectSession.uid) {
      try {
        const check = await checkExistingUserDetailed(redirectSession.uid, redirectSession.email || '');
        if (check.state === 'PROFILE_COMPLETE' || (check.isReturningAccount && check.user)) {
          const u = check.user;
          if (u) {
            redirectSession = {
              ...redirectSession,
              name: u.displayName || redirectSession.name,
              username: u.username || redirectSession.username,
              email: u.email || redirectSession.email,
              avatar: u.avatar || redirectSession.avatar,
              campusId: u.campusId || redirectSession.campusId,
              course: u.course || redirectSession.course,
              yearLevel: u.yearLevel || redirectSession.yearLevel,
              role: u.role || redirectSession.role,
              age: u.age ?? redirectSession.age,
              gender: u.gender ?? redirectSession.gender
            };
            saveSession(redirectSession);
            saveLocalUserRecord(u);
          }
          setOnboardingCompleted(true);
          needsOnboardingSetup = false;
        } else if (!hasCompletedOnboarding()) {
          needsOnboardingSetup = true;
        }
      } catch {
        if (!hasCompletedOnboarding()) {
          needsOnboardingSetup = true;
        }
      }
    }

    await refreshCustomAuthTokenIfNeeded().catch(() => null);

    const guard = await runIosStorageGuard().catch(() => ({
      persisted: false,
      evicted: false,
      recovered: false
    }));

    return {
      redirectSession,
      needsOnboardingSetup,
      evicted: guard.evicted,
      recovered: guard.recovered,
      persisted: guard.persisted
    };
  })();

  return bootCheckPromise;
}
