import React, { useEffect, useState, useRef, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check } from 'lucide-react';
import type { ActiveCoachMarkSession } from '../../contexts/CoachMarkContext';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';

export interface CoachMarkOverlayProps {
  session: ActiveCoachMarkSession | null;
  remainingToursCount: number;
  resolveTargetElement: (targetId: string | string[]) => HTMLElement | null;
  onNext: () => void;
  onSkip: () => void;
  onSkipAll: () => void;
  onTargetUnavailable: () => void;
}

interface CutoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

interface ViewportBox {
  w: number;
  h: number;
  visibleW: number;
  visibleH: number;
  offsetTop: number;
  offsetLeft: number;
}

function getViewportSize(): ViewportBox {
  if (typeof window === 'undefined') {
    return { w: 390, h: 844, visibleW: 390, visibleH: 844, offsetTop: 0, offsetLeft: 0 };
  }
  const layoutW = Math.round(document.documentElement.clientWidth || window.innerWidth || 390);
  const layoutH = Math.round(document.documentElement.clientHeight || window.innerHeight || 844);
  const vv = window.visualViewport;
  return {
    w: layoutW,
    h: layoutH,
    visibleW: Math.round(vv?.width || layoutW),
    visibleH: Math.round(vv?.height || layoutH),
    offsetTop: Math.round(vv?.offsetTop || 0),
    offsetLeft: Math.round(vv?.offsetLeft || 0)
  };
}

function hasFixedAncestor(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const pos = window.getComputedStyle(node).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    node = node.parentElement;
  }
  return false;
}

function computeCutoutFromElement(
  el: HTMLElement,
  shape: 'rounded' | 'circle' | 'pill' = 'rounded',
  padding = 6
): CutoutRect {
  const raw = el.getBoundingClientRect();
  const vp = getViewportSize();

  if (shape === 'circle') {
    const size = Math.max(raw.width, raw.height) + padding * 2;
    const cx = raw.left + raw.width / 2;
    const cy = raw.top + raw.height / 2;
    const clampedSize = Math.min(size, Math.min(vp.w, vp.h) - 16);
    const x = Math.max(4, Math.min(vp.w - clampedSize - 4, cx - clampedSize / 2));
    const y = Math.max(4, Math.min(vp.h - clampedSize - 4, cy - clampedSize / 2));
    return {
      x,
      y,
      w: clampedSize,
      h: clampedSize,
      r: clampedSize / 2
    };
  }

  const x = Math.max(4, raw.left - padding);
  const y = Math.max(4, raw.top - padding);
  const right = Math.min(vp.w - 4, raw.right + padding);
  const bottom = Math.min(vp.h - 4, raw.bottom + padding);
  const w = Math.max(24, right - x);
  const h = Math.max(24, bottom - y);

  let r = 16;
  if (shape === 'pill') {
    r = Math.min(w, h) / 2;
  } else {
    const computedRadius = parseFloat(window.getComputedStyle(el).borderRadius || '0');
    if (Number.isFinite(computedRadius) && computedRadius > 0) {
      r = Math.min(Math.max(computedRadius + 4, 12), Math.min(w, h) / 2, 28);
    }
  }

  return { x, y, w, h, r };
}

export const CoachMarkOverlay: React.FC<CoachMarkOverlayProps> = ({
  session,
  remainingToursCount,
  resolveTargetElement,
  onNext,
  onSkip,
  onSkipAll,
  onTargetUnavailable
}) => {
  const maskId = useId();
  const [viewport, setViewport] = useState<ViewportBox>(getViewportSize);
  const [cutout, setCutout] = useState<CutoutRect | null>(null);
  const [displayCutout, setDisplayCutout] = useState<CutoutRect | null>(null);
  const [tooltipHeight, setTooltipHeight] = useState<number>(172);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const activeElementRef = useRef<HTMLElement | null>(null);
  const displayCutoutRef = useRef<CutoutRect | null>(null);
  const lastStepIdRef = useRef<string | null>(null);
  displayCutoutRef.current = displayCutout;

  const isActive = Boolean(session);
  const step = session ? session.steps[session.currentIndex] : null;
  const stepNumber = session ? session.currentIndex + 1 : 0;
  const totalSteps = session ? session.steps.length : 0;
  const isFinalStep = session ? session.currentIndex >= session.steps.length - 1 : false;

  // Intercept Android hardware back press while coach mark spotlight is visible
  useBackHandler(
    isActive,
    () => {
      onSkip();
    },
    BackPriority.POPUP + 10,
    'coachmark_spotlight_overlay'
  );

  // Keyboard support (Enter/Space/ArrowRight -> Next, Escape -> Skip)
  useEffect(() => {
    if (!isActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, onNext, onSkip]);

  // Observe tooltip height changes for precise above/below clamping
  useEffect(() => {
    const node = tooltipRef.current;
    if (!node || !isActive) return;

    const measureCard = () => {
      const rect = node.getBoundingClientRect();
      if (rect.height > 0) {
        setTooltipHeight(Math.ceil(rect.height));
      }
    };

    measureCard();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measureCard);
      ro.observe(node);
      return () => ro.disconnect();
    }
  }, [isActive, step?.id]);

  // Measure target rect, auto-scroll off-screen targets into view, and track rotation/resize/scroll
  const measureActiveTarget = useCallback(() => {
    if (!step) return;
    const el = resolveTargetElement(step.targetId);
    activeElementRef.current = el;
    if (!el) return;

    const vp = getViewportSize();
    setViewport(vp);
    setCutout(computeCutoutFromElement(el, step.shape || 'rounded', step.padding ?? 6));
  }, [step, resolveTargetElement]);

  useEffect(() => {
    if (!session || !step) {
      setCutout(null);
      activeElementRef.current = null;
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let initialSettleTimer: ReturnType<typeof setTimeout> | null = null;
    let missingRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const attachObserversAndMeasure = (el: HTMLElement) => {
      if (cancelled) return;
      activeElementRef.current = el;
      const vp = getViewportSize();
      setViewport(vp);

      const raw = el.getBoundingClientRect();
      const topSafe = 68;
      const bottomSafe = 96;
      const isOffScreen =
        !hasFixedAncestor(el) &&
        (raw.top < topSafe ||
          raw.bottom > vp.visibleH - bottomSafe ||
          raw.left < 4 ||
          raw.right > vp.visibleW - 4);

      if (isOffScreen) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        } catch {
          try {
            el.scrollIntoView();
          } catch {
            // Ignore scroll failures
          }
        }
        // Re-measure after smooth scroll finishes settling
        settleTimer = setTimeout(() => {
          if (!cancelled && el.isConnected) {
            setViewport(getViewportSize());
            setCutout(computeCutoutFromElement(el, step.shape || 'rounded', step.padding ?? 6));
          }
        }, 320);
      }

      // Immediately render current position so transition begins smoothly
      setCutout(computeCutoutFromElement(el, step.shape || 'rounded', step.padding ?? 6));

      // Secondary settle re-measure after route enter animations or layout transitions complete
      initialSettleTimer = setTimeout(() => {
        if (!cancelled && el.isConnected) {
          setViewport(getViewportSize());
          setCutout(computeCutoutFromElement(el, step.shape || 'rounded', step.padding ?? 6));
        }
      }, 160);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (cancelled) return;
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(measureActiveTarget);
        });
        resizeObserver.observe(el);
      }
    };

    const el = resolveTargetElement(step.targetId);
    if (el) {
      attachObserversAndMeasure(el);
    } else {
      // One graceful retry for late-mounting targets, then skip step cleanly
      missingRetryTimer = setTimeout(() => {
        if (cancelled) return;
        const retryEl = resolveTargetElement(step.targetId);
        if (retryEl) {
          attachObserversAndMeasure(retryEl);
        } else {
          onTargetUnavailable();
        }
      }, 200);
    }

    const scheduleRemeasure = () => {
      if (cancelled) return;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measureActiveTarget);
    };

    window.addEventListener('resize', scheduleRemeasure);
    window.addEventListener('orientationchange', scheduleRemeasure);
    window.addEventListener('scroll', scheduleRemeasure, { capture: true, passive: true });
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', scheduleRemeasure);
      vv.addEventListener('scroll', scheduleRemeasure);
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
      if (initialSettleTimer) clearTimeout(initialSettleTimer);
      if (missingRetryTimer) clearTimeout(missingRetryTimer);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', scheduleRemeasure);
      window.removeEventListener('orientationchange', scheduleRemeasure);
      window.removeEventListener('scroll', scheduleRemeasure, { capture: true });
      if (vv) {
        vv.removeEventListener('resize', scheduleRemeasure);
        vv.removeEventListener('scroll', scheduleRemeasure);
      }
    };
  }, [session, step, resolveTargetElement, measureActiveTarget, onTargetUnavailable]);

  // Frame-locked smooth interpolation between steps (instant on first paint, scroll, or resize)
  useEffect(() => {
    if (!cutout || !step) {
      setDisplayCutout(null);
      lastStepIdRef.current = null;
      return;
    }

    const from = displayCutoutRef.current;
    const isStepTransition = Boolean(from && lastStepIdRef.current && lastStepIdRef.current !== step.id);
    lastStepIdRef.current = step.id;

    if (!isStepTransition || !from) {
      setDisplayCutout(cutout);
      return;
    }

    let animId = 0;
    const durationMs = 200;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayCutout({
        x: from.x + (cutout.x - from.x) * eased,
        y: from.y + (cutout.y - from.y) * eased,
        w: from.w + (cutout.w - from.w) * eased,
        h: from.h + (cutout.h - from.h) * eased,
        r: from.r + (cutout.r - from.r) * eased
      });
      if (t < 1) {
        animId = requestAnimationFrame(tick);
      }
    };

    animId = requestAnimationFrame(tick);
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [cutout, step]);

  if (!isActive || !session || !step || !displayCutout || typeof document === 'undefined') {
    return null;
  }

  // Compute smart tooltip card anchor coordinates with strict visual viewport clamping
  const activeRect = cutout || displayCutout;
  const horizontalMargin = 14;
  const verticalGap = 14;
  const visLeft = viewport.offsetLeft;
  const visTop = viewport.offsetTop;
  const visW = viewport.visibleW;
  const visH = viewport.visibleH;
  const safeTop = visTop + 18;
  const safeBottom = 20;
  const cardWidth = Math.min(340, Math.max(248, visW - horizontalMargin * 2));

  const targetCenterX = activeRect.x + activeRect.w / 2;
  const cardLeft = Math.max(
    visLeft + horizontalMargin,
    Math.min(visLeft + visW - cardWidth - horizontalMargin, targetCenterX - cardWidth / 2)
  );

  const spaceBelow = visTop + visH - safeBottom - (activeRect.y + activeRect.h) - verticalGap;
  const spaceAbove = activeRect.y - safeTop - verticalGap;

  let anchorSide: 'below' | 'above' | 'floating' = 'below';
  const preferred = step.placement || 'auto';

  if (preferred === 'top' && spaceAbove >= tooltipHeight) {
    anchorSide = 'above';
  } else if (preferred === 'bottom' && spaceBelow >= tooltipHeight) {
    anchorSide = 'below';
  } else if (spaceBelow >= tooltipHeight) {
    anchorSide = 'below';
  } else if (spaceAbove >= tooltipHeight) {
    anchorSide = 'above';
  } else if (spaceBelow >= spaceAbove && spaceBelow >= 120) {
    anchorSide = 'below';
  } else if (spaceAbove >= 120) {
    anchorSide = 'above';
  } else {
    anchorSide = 'floating';
  }

  let cardTop: number;
  if (anchorSide === 'below') {
    cardTop = Math.min(
      visTop + visH - tooltipHeight - safeBottom,
      activeRect.y + activeRect.h + verticalGap
    );
  } else if (anchorSide === 'above') {
    cardTop = Math.max(safeTop, activeRect.y - tooltipHeight - verticalGap);
  } else {
    // Tall target occupying most of viewport: float cleanly at bottom inside safe area
    cardTop = Math.max(safeTop, visTop + visH - tooltipHeight - safeBottom - 8);
  }

  // Clamp caret pointer horizontally inside the card
  const caretLeft = Math.max(20, Math.min(cardWidth - 28, targetCenterX - cardLeft - 6));
  const showSkipAll = remainingToursCount > 1;

  const blockBackgroundEvent = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${step.title} — Step ${stepNumber} of ${totalSteps}`}
      className="fixed inset-0 z-[99990] select-none touch-none"
      onClick={blockBackgroundEvent}
      onMouseDown={blockBackgroundEvent}
      onPointerDown={blockBackgroundEvent}
    >
      {/* 1. Semi-transparent dark backdrop (#B8000000) with crisp SVG spotlight cutout */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-none"
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.w} height={viewport.h} fill="white" />
            <rect
              x={displayCutout.x}
              y={displayCutout.y}
              width={displayCutout.w}
              height={displayCutout.h}
              rx={displayCutout.r}
              ry={displayCutout.r}
              fill="black"
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.w}
          height={viewport.h}
          fill="rgba(0, 0, 0, 0.72)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* 2. Subtle high-contrast focus ring + tappable spotlight hit-zone to advance */}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onNext();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label={`${step.title}. Tap highlighted area to continue.`}
        className="fixed cursor-pointer bg-transparent focus:outline-none"
        style={{
          left: displayCutout.x,
          top: displayCutout.y,
          width: displayCutout.w,
          height: displayCutout.h,
          borderRadius: displayCutout.r,
          border: '2px solid rgba(56, 189, 248, 0.92)',
          boxShadow: '0 0 0 4px rgba(56, 189, 248, 0.2), 0 8px 28px rgba(0, 0, 0, 0.28)'
        }}
      />

      {/* 3. Compact high-contrast tooltip card anchored near the cutout */}
      <div
        ref={tooltipRef}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed z-[99991] rounded-2xl bg-[var(--modal-bg)] border border-[var(--card-border)] text-[var(--text-primary)] shadow-[0_20px_50px_rgba(0,0,0,0.45)] p-4 space-y-3"
        style={{
          left: cardLeft,
          top: cardTop,
          width: cardWidth,
          transition: 'left 220ms cubic-bezier(0.22, 1, 0.36, 1), top 220ms cubic-bezier(0.22, 1, 0.36, 1)'
        }}
      >
        {/* Directional Caret */}
        {anchorSide === 'below' && (
          <div
            aria-hidden="true"
            className="absolute -top-[6px] w-3 h-3 rotate-45 bg-[var(--modal-bg)] border-l border-t border-[var(--card-border)]"
            style={{ left: caretLeft }}
          />
        )}
        {anchorSide === 'above' && (
          <div
            aria-hidden="true"
            className="absolute -bottom-[6px] w-3 h-3 rotate-45 bg-[var(--modal-bg)] border-r border-b border-[var(--card-border)]"
            style={{ left: caretLeft }}
          />
        )}

        {/* Step Indicator Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-sky-500/15 text-sky-500 border border-sky-500/25">
              {stepNumber} of {totalSteps}
            </span>
            {totalSteps > 1 && (
              <div className="flex items-center gap-1" aria-hidden="true">
                {session.steps.map((s, idx) => (
                  <span
                    key={s.id}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === session.currentIndex
                        ? 'w-4 bg-sky-500'
                        : idx < session.currentIndex
                        ? 'w-1.5 bg-sky-500/45'
                        : 'w-1.5 bg-[var(--card-border)]'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {showSkipAll && (
            <button
              type="button"
              onClick={onSkipAll}
              className="text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-1.5 py-0.5 rounded-lg hover:bg-[var(--nested-bg)] transition-colors cursor-pointer"
            >
              Skip All
            </button>
          )}
        </div>

        {/* Concise Title & Explanation */}
        <div className="space-y-1">
          <h3 className="text-[15px] font-bold text-[var(--text-primary)] tracking-tight leading-snug">
            {step.title}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {step.description}
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onSkip}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-colors cursor-pointer pressable"
          >
            Skip
          </button>

          <button
            type="button"
            onClick={onNext}
            className="px-4 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold flex items-center gap-1.5 shadow-sm hover:opacity-90 transition-all cursor-pointer pressable"
          >
            <span>{isFinalStep ? 'Done' : 'Next'}</span>
            {isFinalStep ? (
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CoachMarkOverlay;
