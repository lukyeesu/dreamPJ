import { useEffect, useRef } from 'react';

const MOBILE_BREAKPOINT_PX = 768;
const REVEAL_EVENT_NAME = 'f2u:mobile-chrome-reveal';
const BLOCKING_OVERLAY_SELECTOR =
  '#app-header-mobile-search > *, #app-header-filter-drawer > *, [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const IGNORED_SCROLL_CONTAINER_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="listbox"], #mobile-bottom-nav, #app-header-filter-drawer';

/**
 * Pure, testable scroll-direction state machine for mobile chrome hide/reveal.
 * Clamps scroll coordinates to [0, maxScroll] to eliminate iOS Safari rubber-band overscroll false flips.
 */
export function createScrollChromeTracker({
  hideThreshold = 16,
  showThreshold = 8,
  topRevealOffset = 24,
  minHideScrollTop = 48,
  minScrollableDistance = 72,
} = {}) {
  let hidden = false;
  let lastY = 0;
  let accumDown = 0;
  let accumUp = 0;

  const clampY = (rawY, maxScroll) => {
    const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
    const safeRaw = Number.isFinite(rawY) ? rawY : 0;
    return Math.max(0, Math.min(safeRaw, safeMax));
  };

  function reset(currentY = 0) {
    hidden = false;
    accumDown = 0;
    accumUp = 0;
    lastY = Number.isFinite(currentY) ? Math.max(0, currentY) : 0;
    return false;
  }

  function update({ rawY = 0, maxScroll = 0, locked = false } = {}) {
    const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
    const y = clampY(rawY, safeMax);

    if (locked || safeMax < minScrollableDistance) {
      hidden = false;
      accumDown = 0;
      accumUp = 0;
      lastY = y;
      return false;
    }

    if (y <= topRevealOffset) {
      hidden = false;
      accumDown = 0;
      accumUp = 0;
      lastY = y;
      return false;
    }

    const delta = y - lastY;
    if (Math.abs(delta) < 1) {
      return hidden;
    }

    lastY = y;

    if (delta > 0) {
      accumDown += delta;
      accumUp = 0;
      if (!hidden && y >= minHideScrollTop && accumDown >= hideThreshold) {
        hidden = true;
        accumDown = 0;
      }
    } else {
      accumUp += -delta;
      accumDown = 0;
      if (hidden && accumUp >= showThreshold) {
        hidden = false;
        accumUp = 0;
      }
    }

    return hidden;
  }

  return { update, reset };
}

function getWindowScrollY() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  return window.scrollY || document.documentElement?.scrollTop || 0;
}

function getWindowMaxScroll() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  return Math.max(0, (document.documentElement?.scrollHeight || 0) - window.innerHeight);
}

function isRootScrollTarget(target) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  return (
    target === window ||
    target === document ||
    target === document.documentElement ||
    target === document.body
  );
}

function isEligibleInnerScroller(target) {
  if (!target || typeof target !== 'object' || target.nodeType !== 1) return false;
  if (typeof target.closest !== 'function') return false;
  if (!target.closest('#main-scroll-container')) return false;
  if (target.closest(IGNORED_SCROLL_CONTAINER_SELECTOR)) return false;

  const scrollHeight = Number(target.scrollHeight) || 0;
  const clientHeight = Number(target.clientHeight) || 0;
  return scrollHeight > clientHeight + 24;
}

function hasBlockingOverlay() {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector(BLOCKING_OVERLAY_SELECTOR));
}

function scheduleFrame(callback) {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    const id = globalThis.requestAnimationFrame(callback);
    return () => {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(id);
      }
    };
  }
  const id = setTimeout(callback, 0);
  return () => clearTimeout(id);
}

/**
 * Zero-rerender mobile scroll-chrome controller.
 * Directly updates `document.documentElement.dataset.mobileChromeHidden` inside a
 * rAF-coalesced passive capture scroll listener so React never re-renders during scroll.
 */
export function useMobileScrollChrome({
  enabled = true,
  locked = false,
  resetKey = '',
  isDraggingRef = null,
} = {}) {
  const isDraggingRefHolder = useRef(isDraggingRef);
  isDraggingRefHolder.current = isDraggingRef;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return undefined;
    }

    const rootEl = document.documentElement;
    const setDomHidden = (nextHidden) => {
      const value = nextHidden ? 'true' : 'false';
      if (rootEl.dataset.mobileChromeHidden !== value) {
        rootEl.dataset.mobileChromeHidden = value;
      }
    };

    setDomHidden(false);

    if (!enabled || locked) {
      return () => {
        setDomHidden(false);
      };
    }

    const windowTracker = createScrollChromeTracker();
    windowTracker.reset(getWindowScrollY());

    let innerTrackers = new WeakMap();
    let cancelPendingFrame = null;
    let pendingTarget = null;

    const revealAndReset = () => {
      if (cancelPendingFrame) {
        cancelPendingFrame();
        cancelPendingFrame = null;
      }
      pendingTarget = null;
      windowTracker.reset(getWindowScrollY());
      innerTrackers = new WeakMap();
      setDomHidden(false);
    };

    const handleResize = () => {
      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) {
        revealAndReset();
      }
    };

    const flushScroll = () => {
      cancelPendingFrame = null;
      const target = pendingTarget;
      pendingTarget = null;

      if (!target) return;

      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) {
        revealAndReset();
        return;
      }

      const isLockedNow =
        Boolean(isDraggingRefHolder.current?.current?.isDragging) || hasBlockingOverlay();

      if (isRootScrollTarget(target)) {
        const hidden = windowTracker.update({
          rawY: getWindowScrollY(),
          maxScroll: getWindowMaxScroll(),
          locked: isLockedNow,
        });
        setDomHidden(hidden);
        return;
      }

      if (isEligibleInnerScroller(target)) {
        let tracker = innerTrackers.get(target);
        if (!tracker) {
          tracker = createScrollChromeTracker();
          innerTrackers.set(target, tracker);
        }
        const rawY = Number(target.scrollTop) || 0;
        const maxScroll = Math.max(0, (Number(target.scrollHeight) || 0) - (Number(target.clientHeight) || 0));
        const hidden = tracker.update({
          rawY,
          maxScroll,
          locked: isLockedNow,
        });
        setDomHidden(hidden);
      }
    };

    const handleScroll = (event) => {
      const target = event?.target;
      if (!isRootScrollTarget(target) && !isEligibleInnerScroller(target)) {
        return;
      }
      pendingTarget = target;
      if (!cancelPendingFrame) {
        cancelPendingFrame = scheduleFrame(flushScroll);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener(REVEAL_EVENT_NAME, revealAndReset);

    return () => {
      if (cancelPendingFrame) {
        cancelPendingFrame();
        cancelPendingFrame = null;
      }
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('resize', handleResize);
      window.removeEventListener(REVEAL_EVENT_NAME, revealAndReset);
      setDomHidden(false);
    };
  }, [enabled, locked, resetKey]);
}

export default useMobileScrollChrome;
