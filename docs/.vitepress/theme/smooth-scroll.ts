/**
 * Shared scroll animation for the sidebar's "Locate current page" reveal and the
 * floating "back to top" control. Framework-free (no Vue, no DOM queries at
 * import time) so the maths is unit-testable in plain Node.
 *
 * Hand-rolled rather than `scrollTo({ behavior: "smooth" })`: native smooth
 * scrolling exposes no duration knob and (in Blink) scales duration with
 * distance, so a jump across the full API index falls outside the responsive
 * band. A requestAnimationFrame loop pins the duration regardless of distance.
 */

/** One duration for every scroll-motion affordance in the theme. */
export const SCROLL_DURATION_MS = 300;

/**
 * Input on the scroller or inside it that means the reader takes over: a wheel, a pointer press, a scroll key, or an
 * edit (typing in the sidebar filter, which starts the list at the top).
 */
const READER_SCROLL_EVENTS = ['wheel', 'pointerdown', 'keydown', 'input'] as const;
/** Keys that scroll or move focus. Others, such as Shift, Escape or Enter, leave the animation running. */
const READER_SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab']);

// Browser globals typed structurally so this module also compiles (and
// unit-tests) under the node tsconfig, which loads no DOM lib.
const g = globalThis as {
  matchMedia?: (query: string) => { matches: boolean };
  requestAnimationFrame?: (cb: (now: number) => void) => number;
};

/**
 * Ease-out cubic: fast start, gentle settle. A navigation aid should read as
 * immediate, so most of the distance is covered in the first half.
 */
export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** The one place the reduced-motion preference is read. */
export function prefersReducedMotion(): boolean {
  return g.matchMedia !== undefined
    && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Animate `el.scrollTop` to `top` over `durationMs`, or set it immediately when
 * the user prefers reduced motion (WCAG 2.3.3) — reduced motion still moves, it
 * just does not animate.
 *
 * `el` is anything with a settable `scrollTop`: the sidebar's inner scroller, or
 * `document.documentElement` for the window. The animation stops at the reader's
 * first wheel, pointer press, key that scrolls or moves focus, or edit, on or
 * inside `el`, so a later frame never undoes what the reader did.
 */
export function animateScrollTop(
  el: { scrollTop: number; addEventListener?: EventTarget['addEventListener'] },
  top: number,
  durationMs: number = SCROLL_DURATION_MS,
): void {
  const from = el.scrollTop;
  const delta = top - from;
  if (delta === 0) return;
  const raf = g.requestAnimationFrame;
  if (prefersReducedMotion() || durationMs <= 0 || raf === undefined) {
    el.scrollTop = top;
    return;
  }
  const readerScroll = new AbortController();
  for (const type of READER_SCROLL_EVENTS) {
    el.addEventListener?.(
      type,
      (event) => {
        if (type !== 'keydown' || READER_SCROLL_KEYS.has((event as { key?: string }).key ?? '')) readerScroll.abort();
      },
      { passive: true, signal: readerScroll.signal },
    );
  }
  const start = performance.now();
  const step = (now: number): void => {
    if (readerScroll.signal.aborted) return;
    const t = Math.min((now - start) / durationMs, 1);
    el.scrollTop = from + delta * easeOutCubic(t);
    if (t < 1) raf(step);
    else readerScroll.abort();
  };
  raf(step);
}
