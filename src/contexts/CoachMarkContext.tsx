import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef
} from 'react';
import {
  COACH_MARK_TOURS,
  CoachMarkScreenId,
  CoachMarkScreenTour,
  CoachMarkStep
} from '../data/coachMarkTours';
import {
  hydrateCoachMarkStorage,
  getPendingStepsForTour,
  markScreenTourSeen,
  markStepSeen,
  markAllCurrentToursSeen,
  resetAllCoachMarks,
  resetScreenCoachMark,
  getCoachMarkProgress
} from '../services/coachMarkService';
import { useProcessingOverlay } from './ProcessingOverlayContext';
import { CoachMarkOverlay } from '../components/common/CoachMarkOverlay';

export interface ActiveCoachMarkSession {
  screenId: CoachMarkScreenId;
  tourVersion: number;
  allTourSteps: CoachMarkStep[];
  steps: CoachMarkStep[];
  currentIndex: number;
  isManualReplay: boolean;
}

export interface UseScreenCoachMarksOptions {
  /** Set false while screen is still loading async data or showing an inline modal */
  enabled?: boolean;
  /** Delay in ms to allow route transitions and layout animations to settle (default: 450ms) */
  delayMs?: number;
  /** Optional custom tour steps overriding the central catalog */
  customSteps?: CoachMarkStep[];
  /** Optional custom tour version when supplying customSteps */
  customVersion?: number;
}

export interface CoachMarkContextValue {
  activeSession: ActiveCoachMarkSession | null;
  isTourActive: boolean;
  /** Start a screen's tour (automatically skips if already seen unless `force: true`) */
  startTour: (
    screenId: CoachMarkScreenId,
    options?: {
      force?: boolean;
      customSteps?: CoachMarkStep[];
      customVersion?: number;
    }
  ) => boolean;
  /** Advance to the next step or complete the tour on the final step */
  nextStep: () => void;
  /** Skip the current screen's tour and mark it completed so it will not reappear */
  skipCurrentTour: () => void;
  /** Skip all remaining unseen tours for the current app version */
  skipAllTours: () => void;
  /** Dismiss without marking seen (used on unmount / navigation interruption) */
  dismissSilently: (onlyForScreenId?: CoachMarkScreenId) => void;
  /** Reset all seen flags so tutorials replay on next screen visit (for Settings) */
  replayAllTutorials: () => void;
  /** Reset a single screen's seen flags and optionally launch it immediately */
  replayScreenTutorial: (screenId: CoachMarkScreenId, startImmediately?: boolean) => void;
  /** Register an imperative ref target in addition to `data-coachmark` DOM discovery */
  registerTarget: (targetId: string, element: HTMLElement | null) => void;
  /** Resolve the best visible DOM element for a step targetId */
  resolveTargetElement: (targetId: string | string[]) => HTMLElement | null;
  /** Progress count for Settings UI & Skip All visibility */
  progress: { completed: number; total: number; remaining: number };
  /** Internal: subscribe to hydration + block state for hook auto-triggers */
  isReadyToAutoTrigger: boolean;
  /** Internal: monotonic counter bumped when user resets tutorials */
  replayGeneration: number;
}

const CoachMarkContext = createContext<CoachMarkContextValue | null>(null);

function isElementVisibleInDom(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    parseFloat(style.opacity || '1') <= 0.01
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 1 && rect.height > 1;
}

export interface CoachMarkProviderProps {
  children: React.ReactNode;
  /** True while splash, onboarding, maintenance, or blocking global modals are visible */
  isBlocked?: boolean;
}

export const CoachMarkProvider: React.FC<CoachMarkProviderProps> = ({
  children,
  isBlocked = false
}) => {
  const { isOpen: isProcessingOpen } = useProcessingOverlay();
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [activeSession, setActiveSession] = useState<ActiveCoachMarkSession | null>(null);
  const [progress, setProgress] = useState(() => getCoachMarkProgress());
  const [replayGeneration, setReplayGeneration] = useState<number>(0);

  const registeredTargetsRef = useRef<Map<string, HTMLElement>>(new Map());
  const activeSessionRef = useRef<ActiveCoachMarkSession | null>(null);
  activeSessionRef.current = activeSession;

  // Hydrate SharedPreferences -> localStorage once on startup before any auto-trigger runs
  useEffect(() => {
    let mounted = true;
    hydrateCoachMarkStorage()
      .then(() => {
        if (mounted) {
          setProgress(getCoachMarkProgress());
          setIsHydrated(true);
        }
      })
      .catch(() => {
        if (mounted) setIsHydrated(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const effectivelyBlocked = isBlocked || isProcessingOpen;

  // If a higher-priority global modal or maintenance screen appears, dismiss cleanly without marking seen
  useEffect(() => {
    if (effectivelyBlocked && activeSessionRef.current) {
      setActiveSession(null);
    }
  }, [effectivelyBlocked]);

  const registerTarget = useCallback((targetId: string, element: HTMLElement | null) => {
    if (element) {
      registeredTargetsRef.current.set(targetId, element);
    } else {
      registeredTargetsRef.current.delete(targetId);
    }
  }, []);

  const resolveTargetElement = useCallback((targetId: string | string[]): HTMLElement | null => {
    if (typeof document === 'undefined') return null;
    const candidates = Array.isArray(targetId) ? targetId : [targetId];

    for (const id of candidates) {
      const reg = registeredTargetsRef.current.get(id);
      if (reg && isElementVisibleInDom(reg)) {
        return reg;
      }

      const nodes = document.querySelectorAll<HTMLElement>(`[data-coachmark="${CSS.escape(id)}"]`);
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (isElementVisibleInDom(node)) {
          return node;
        }
      }
    }

    return null;
  }, []);

  const refreshProgress = useCallback(() => {
    setProgress(getCoachMarkProgress());
  }, []);

  const startTour = useCallback(
    (
      screenId: CoachMarkScreenId,
      options?: {
        force?: boolean;
        customSteps?: CoachMarkStep[];
        customVersion?: number;
      }
    ): boolean => {
      if (effectivelyBlocked && !options?.force) return false;
      if (activeSessionRef.current && !options?.force) return false;

      const baseTour: CoachMarkScreenTour | undefined = COACH_MARK_TOURS[screenId];
      const stepsSource = options?.customSteps || baseTour?.steps || [];
      const version = options?.customVersion ?? baseTour?.version ?? 1;

      if (stepsSource.length === 0) return false;

      const pendingSteps = getPendingStepsForTour(
        { screenId, version, steps: stepsSource },
        { force: Boolean(options?.force) }
      );
      if (pendingSteps.length === 0) return false;

      // Filter strictly to steps whose target is currently mounted & visible in DOM
      const resolvableSteps = pendingSteps.filter((step) =>
        Boolean(resolveTargetElement(step.targetId))
      );

      if (resolvableSteps.length === 0) {
        return false;
      }

      setActiveSession({
        screenId,
        tourVersion: version,
        allTourSteps: stepsSource,
        steps: resolvableSteps,
        currentIndex: 0,
        isManualReplay: Boolean(options?.force)
      });
      return true;
    },
    [effectivelyBlocked, resolveTargetElement]
  );

  const nextStep = useCallback(() => {
    const current = activeSessionRef.current;
    if (!current) return;

    const currentStep = current.steps[current.currentIndex];
    if (currentStep) {
      markStepSeen(current.screenId, currentStep, current.tourVersion);
    }

    // Find next resolvable step (gracefully skips any target that disappeared dynamically)
    let nextIdx = current.currentIndex + 1;
    while (nextIdx < current.steps.length) {
      const candidate = current.steps[nextIdx];
      if (resolveTargetElement(candidate.targetId)) {
        break;
      }
      markStepSeen(current.screenId, candidate, current.tourVersion);
      nextIdx += 1;
    }

    if (nextIdx >= current.steps.length) {
      markScreenTourSeen({
        screenId: current.screenId,
        version: current.tourVersion,
        steps: current.allTourSteps
      });
      setActiveSession(null);
      refreshProgress();
    } else {
      setActiveSession({
        ...current,
        currentIndex: nextIdx
      });
    }
  }, [resolveTargetElement, refreshProgress]);

  const skipCurrentTour = useCallback(() => {
    const current = activeSessionRef.current;
    if (!current) return;

    markScreenTourSeen({
      screenId: current.screenId,
      version: current.tourVersion,
      steps: current.allTourSteps
    });
    setActiveSession(null);
    refreshProgress();
  }, [refreshProgress]);

  const skipAllTours = useCallback(() => {
    const current = activeSessionRef.current;
    if (current) {
      markScreenTourSeen({
        screenId: current.screenId,
        version: current.tourVersion,
        steps: current.allTourSteps
      });
    }
    markAllCurrentToursSeen();
    setActiveSession(null);
    refreshProgress();
  }, [refreshProgress]);

  const dismissSilently = useCallback((onlyForScreenId?: CoachMarkScreenId) => {
    const current = activeSessionRef.current;
    if (!current) return;
    if (onlyForScreenId && current.screenId !== onlyForScreenId) return;
    setActiveSession(null);
  }, []);

  const replayAllTutorials = useCallback(() => {
    setActiveSession(null);
    resetAllCoachMarks();
    refreshProgress();
    setReplayGeneration((g) => g + 1);
  }, [refreshProgress]);

  const replayScreenTutorial = useCallback(
    (screenId: CoachMarkScreenId, startImmediately = false) => {
      resetScreenCoachMark(screenId);
      refreshProgress();
      setReplayGeneration((g) => g + 1);
      if (startImmediately) {
        setTimeout(() => {
          startTour(screenId, { force: true });
        }, 120);
      }
    },
    [refreshProgress, startTour]
  );

  const isReadyToAutoTrigger = isHydrated && !effectivelyBlocked;

  return (
    <CoachMarkContext.Provider
      value={{
        activeSession,
        isTourActive: Boolean(activeSession),
        startTour,
        nextStep,
        skipCurrentTour,
        skipAllTours,
        dismissSilently,
        replayAllTutorials,
        replayScreenTutorial,
        registerTarget,
        resolveTargetElement,
        progress,
        isReadyToAutoTrigger,
        replayGeneration
      }}
    >
      {children}
      <CoachMarkOverlay
        session={activeSession}
        remainingToursCount={progress.remaining}
        resolveTargetElement={resolveTargetElement}
        onNext={nextStep}
        onSkip={skipCurrentTour}
        onSkipAll={skipAllTours}
        onTargetUnavailable={nextStep}
      />
    </CoachMarkContext.Provider>
  );
};

export function useCoachMarks(): CoachMarkContextValue {
  const ctx = useContext(CoachMarkContext);
  if (!ctx) {
    throw new Error('useCoachMarks must be used within a CoachMarkProvider');
  }
  return ctx;
}

/**
 * Reusable screen hook: drop into any screen component to automatically launch its
 * first-time / updated spotlight walkthrough after layout & page animations settle.
 */
export function useScreenCoachMarks(
  screenId: CoachMarkScreenId,
  options?: UseScreenCoachMarksOptions
): {
  replayThisScreen: () => void;
  isActiveOnThisScreen: boolean;
} {
  const {
    activeSession,
    startTour,
    dismissSilently,
    replayScreenTutorial,
    isReadyToAutoTrigger,
    replayGeneration
  } = useCoachMarks();

  const enabled = options?.enabled ?? true;
  const delayMs = options?.delayMs ?? 450;
  const customSteps = options?.customSteps;
  const customVersion = options?.customVersion;

  useEffect(() => {
    if (!enabled || !isReadyToAutoTrigger) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const attemptStart = (allowRetry: boolean) => {
      if (cancelled) return;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (cancelled) return;
          const started = startTour(screenId, {
            customSteps,
            customVersion
          });
          // Retry once briefly if async data or lazy sub-widgets are still painting
          if (!started && allowRetry) {
            retryTimer = setTimeout(() => attemptStart(false), 380);
          }
        });
      });
    };

    const settleTimer = setTimeout(() => {
      attemptStart(true);
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(settleTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [
    screenId,
    enabled,
    delayMs,
    isReadyToAutoTrigger,
    replayGeneration,
    startTour,
    customSteps,
    customVersion
  ]);

  // Dismiss silently if this screen unmounts while its tour is showing
  useEffect(() => {
    return () => {
      dismissSilently(screenId);
    };
  }, [screenId, dismissSilently]);

  const replayThisScreen = useCallback(() => {
    replayScreenTutorial(screenId, true);
  }, [replayScreenTutorial, screenId]);

  return {
    replayThisScreen,
    isActiveOnThisScreen: activeSession?.screenId === screenId
  };
}
