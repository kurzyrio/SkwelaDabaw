import { useEffect, useRef } from 'react';
import { isAndroidNative } from '../utils/platform';

export interface UseIosEdgeSwipeBackOptions {
  enabled: boolean;
  onBack: () => void;
  edgeWidthPx?: number;
  minDistancePx?: number;
  maxVerticalDriftPx?: number;
  targetRef?: React.RefObject<HTMLElement | null>;
}

const EXCLUDED_TOUCH_SELECTOR =
  '.leaflet-container, .maplibregl-map, .overflow-x-auto, [data-disable-edge-swipe="true"], input[type="range"], [role="slider"]';

/**
 * Enables a native-style 24px left-edge swipe-right gesture to navigate back on iOS/PWA subviews,
 * automatically ignoring gestures started inside interactive map canvases or horizontal scrollers.
 */
export function useIosEdgeSwipeBack({
  enabled,
  onBack,
  edgeWidthPx = 24,
  minDistancePx = 72,
  maxVerticalDriftPx = 64,
  targetRef
}: UseIosEdgeSwipeBackOptions): void {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || isAndroidNative()) return;

    const targetEl: HTMLElement | Window = targetRef?.current ?? window;
    let tracking = false;
    let cancelled = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;

    const reset = () => {
      tracking = false;
      cancelled = false;
    };

    const handleTouchStart = (e: Event) => {
      const te = e as TouchEvent;
      if (te.touches.length !== 1) {
        reset();
        return;
      }

      const touch = te.touches[0];
      if (touch.clientX < 0 || touch.clientX > edgeWidthPx) {
        reset();
        return;
      }

      const rawTarget = te.target as HTMLElement | null;
      if (rawTarget && typeof rawTarget.closest === 'function') {
        if (rawTarget.closest(EXCLUDED_TOUCH_SELECTOR)) {
          reset();
          return;
        }
      }

      tracking = true;
      cancelled = false;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
    };

    const handleTouchMove = (e: Event) => {
      if (!tracking || cancelled) return;
      const te = e as TouchEvent;
      if (te.touches.length !== 1) {
        cancelled = true;
        tracking = false;
        return;
      }

      const touch = te.touches[0];
      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);

      if (dy > maxVerticalDriftPx || (dy > 14 && dy > Math.abs(dx) * 1.15) || dx < -12) {
        cancelled = true;
        tracking = false;
      }
    };

    const handleTouchEnd = (e: Event) => {
      if (!tracking || cancelled) {
        reset();
        return;
      }

      const te = e as TouchEvent;
      const touch = te.changedTouches?.[0];
      if (!touch) {
        reset();
        return;
      }

      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);
      const elapsed = Date.now() - startTime;
      reset();

      const isQuickEdgeFlick = dx >= 44 && elapsed <= 260 && dx > dy * 1.8;
      const isFullEdgeDrag = dx >= minDistancePx && dy <= maxVerticalDriftPx && dx > dy * 1.25;

      if (isQuickEdgeFlick || isFullEdgeDrag) {
        onBackRef.current();
      }
    };

    targetEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    targetEl.addEventListener('touchmove', handleTouchMove, { passive: true });
    targetEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    targetEl.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      targetEl.removeEventListener('touchstart', handleTouchStart);
      targetEl.removeEventListener('touchmove', handleTouchMove);
      targetEl.removeEventListener('touchend', handleTouchEnd);
      targetEl.removeEventListener('touchcancel', reset);
    };
  }, [enabled, edgeWidthPx, minDistancePx, maxVerticalDriftPx, targetRef]);
}
