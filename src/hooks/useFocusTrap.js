import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

/**
 * Traps Tab/Shift+Tab keyboard focus inside a modal container while open,
 * handles Escape dismissal when onEscape is provided, and restores focus
 * back to the previously focused element on close.
 */
export function useFocusTrap(containerRef, isOpen, onEscape) {
  const previousFocusRef = useRef(null);
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const getFocusable = () => {
      const root = containerRef?.current;
      if (!root) return [];
      return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
        if (!(el instanceof HTMLElement)) return false;
        return !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true';
      });
    };

    const raf =
      typeof globalThis.requestAnimationFrame === 'function'
        ? globalThis.requestAnimationFrame.bind(globalThis)
        : (cb) => setTimeout(cb, 0);
    const cancelRaf =
      typeof globalThis.cancelAnimationFrame === 'function'
        ? globalThis.cancelAnimationFrame.bind(globalThis)
        : (id) => clearTimeout(id);

    // Move initial focus inside dialog if focus is currently outside
    const focusTimer = raf(() => {
      const root = containerRef?.current;
      if (!root) return;
      if (root.contains(document.activeElement)) return;
      const autoFocusEl = root.querySelector('[autofocus], [data-autofocus="true"]');
      if (autoFocusEl instanceof HTMLElement) {
        autoFocusEl.focus();
        return;
      }
      const focusables = getFocusable();
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        root.focus?.();
      }
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && typeof onEscapeRef.current === 'function') {
        onEscapeRef.current(event);
        return;
      }

      if (event.key !== 'Tab') return;
      const focusables = getFocusable();
      if (focusables.length === 0) {
        event.preventDefault();
        containerRef?.current?.focus?.();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !containerRef?.current?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !containerRef?.current?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelRaf(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [containerRef, isOpen]);
}

export default useFocusTrap;
