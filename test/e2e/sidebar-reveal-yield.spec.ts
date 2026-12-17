import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';
import { SCROLL_DURATION_MS } from '../../docs/.vitepress/theme/smooth-scroll.js';

// On a deep-link load the sidebar animates its active entry into view. The reader's own scroll or filter query during
// that animation wins: the animation stops instead of pulling the sidebar back to the entry.
test.describe('sidebar reveal on load', () => {
  const sidebarScrollTop = (page: Page) =>
    page.evaluate(() => document.querySelector('aside.VPSidebar')!.scrollTop);

  const activeInSidebarView = (page: Page) =>
    page.evaluate(() => {
      const container = document.querySelector('aside.VPSidebar')!;
      const link = document.querySelector<HTMLElement>('.api-sidebar a.api-sidebar-link.active');
      if (!link?.offsetParent) return false;
      const l = link.getBoundingClientRect();
      const c = container.getBoundingClientRect();
      const header = document.querySelector('.sidebar-header');
      const visibleTop = header ? Math.max(c.top, header.getBoundingClientRect().bottom) : c.top;
      return l.height > 0 && l.top >= visibleTop && l.bottom <= c.bottom;
    });

  test.beforeEach(async ({ page }) => {
    // A short viewport puts the Queue entry far below the fold, so the reveal has a long way to go.
    await page.setViewportSize({ width: 1280, height: 480 });
  });

  test('brings the active entry into view when the reader does not scroll', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    await expect.poll(() => activeInSidebarView(page)).toBe(true);
    expect(await sidebarScrollTop(page)).toBeGreaterThan(0);
  });

  for (const input of ['wheel', 'PageDown', 'filter'] as const) {
    const does = input === 'filter' ? 'types a filter query' : `scrolls the sidebar with ${input}`;
    test(`stops when the reader ${does} during the reveal`, async ({ page }) => {
      // Hold every animation frame from the sidebar's first scroll on, so the reveal stays mid-way until the test has
      // scrolled. Frames are held, not dropped: each runs once released.
      await page.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window);
        const held: FrameRequestCallback[] = [];
        const gate = { holding: false, since: 0, top: 0 };
        Object.assign(window, {
          __revealGate: gate,
          __releaseFrames: () => {
            gate.holding = false;
            for (const cb of held.splice(0)) raf(cb);
          },
        });
        window.requestAnimationFrame = (cb) => raf((now) => (gate.holding ? held.push(cb) : cb(now)));
        document.addEventListener(
          'scroll',
          (event) => {
            const target = event.target as Element;
            if (gate.since || !target.matches?.('aside.VPSidebar')) return;
            gate.holding = true;
            gate.since = performance.now();
            gate.top = target.scrollTop;
          },
          { capture: true },
        );
      });
      await page.goto(QUEUE_PAGE);
      // Poll on a timer: the default frame polling would be held too.
      await page.waitForFunction(() => (window as any).__revealGate.holding, null, { polling: 50 });
      const revealTop: number = await page.evaluate(() => (window as any).__revealGate.top);

      if (input === 'wheel') {
        const sidebar = await page.locator('aside.VPSidebar').boundingBox();
        await page.mouse.move(sidebar!.x + sidebar!.width / 2, sidebar!.y + sidebar!.height / 2);
        await page.mouse.wheel(0, 200);
      } else if (input === 'PageDown') {
        // A keyboard reader's focus sits on a sidebar row, so the key reaches the sidebar through that row.
        await page.evaluate(() =>
          document.querySelector<HTMLElement>('.api-sidebar a.api-sidebar-link.active')!.focus({ preventScroll: true }),
        );
        await page.keyboard.press('PageDown');
      } else {
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queue');
      }
      // A new filter query starts the list at the top.
      if (input === 'filter') await expect.poll(() => sidebarScrollTop(page)).toBe(0);
      else await expect.poll(() => sidebarScrollTop(page)).toBeGreaterThan(revealTop + 100);

      // Release only once the reveal's whole duration has passed, so a reveal that ignores the reader would jump
      // straight to its end on the first released frame.
      const readerTop = await page.evaluate(async (duration) => {
        const gate = (window as any).__revealGate;
        const left = gate.since + duration - performance.now();
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, left)));
        const top = document.querySelector('aside.VPSidebar')!.scrollTop;
        (window as any).__releaseFrames();
        return top;
      }, SCROLL_DURATION_MS);
      // Two frames after the release: the first runs the held reveal step, the second lets its scroll land.
      const after = await page.evaluate(async () => {
        const frame = () => new Promise(requestAnimationFrame);
        await frame();
        await frame();
        return document.querySelector('aside.VPSidebar')!.scrollTop;
      });
      expect(after).toBe(readerTop);
    });
  }
});
