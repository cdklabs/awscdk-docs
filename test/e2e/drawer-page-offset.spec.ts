import { expect, test, type Locator, type Page } from '@playwright/test';
import { API_OVERVIEW, QUEUE_PAGE, SKILLS_PAGE, SQS_OVERVIEW_PAGE } from './fixture.js';

/**
 * Below 960px: the content starts 16px under the Focus mode strip, and the Explorer drawer and its rail follow the
 * page when something pushes it right, as a browser extension with a side panel does.
 *
 * The push is a style sheet added after load, the way such an extension adds it.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';

const sidebar = (page: Page) => page.locator('.VPSidebar');
const rail = (page: Page) => page.locator('.ExplorerRail');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

async function open(page: Page, width: number, path = QUEUE_PAGE) {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

/** Opens the Explorer with the compass button in the local bar and waits for the slide-in to end at `x`. */
async function openDrawer(page: Page, x: number) {
  // The button is server-rendered, so a click before hydration hits no handler. Copy Markdown sets `data-ready` in
  // onMounted, which marks the page as hydrated.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await page.locator('.VPLocalNav button.menu').click();
  await expect(rail(page)).toBeVisible();
  await expect.poll(async () => (await boxOf(sidebar(page))).x).toBe(x);
}

test.describe('the space under the Focus mode strip', () => {
  const PAGES = [
    { name: 'a type page', path: QUEUE_PAGE, first: '.type-breadcrumb' },
    { name: 'a README page', path: SQS_OVERVIEW_PAGE, first: '.vp-doc > div > :first-child' },
    { name: 'the overview', path: API_OVERVIEW, first: '.vp-doc > div > :first-child' },
    { name: 'the skills page', path: SKILLS_PAGE, first: '.vp-doc > div > :first-child' },
  ];

  for (const width of [375, 390, 430, 600, 768]) {
    for (const { name, path, first } of PAGES) {
      test(`on ${name} at ${width}px the content starts 16px under the strip`, async ({ page }) => {
        await open(page, width, path);
        const strip = await boxOf(page.locator('.focus-mode-strip'));
        const content = await boxOf(page.locator(first).first());
        expect(strip.y + strip.height).toBe(172);
        expect(content.y).toBe(188);
      });
    }
  }

  // From 960px to 1279px the strip keeps the page's full 48px under it.
  for (const width of [1024, 1100]) {
    for (const { name, path, first } of PAGES) {
      test(`on ${name} at ${width}px the content starts 48px under the strip`, async ({ page }) => {
        await open(page, width, path);
        const strip = await boxOf(page.locator('.focus-mode-strip'));
        expect((await boxOf(page.locator(first).first())).y).toBe(strip.y + strip.height + 48);
      });
    }
  }

  test('at 375px with Focus mode on the strip stays pinned and the breadcrumb starts 16px under it', async ({
    page,
  }) => {
    await open(page, 375);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true').click();
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
    const strip = page.locator('.focus-mode-strip');
    await expect(strip).toHaveCSS('position', 'sticky');
    const box = await boxOf(strip);
    expect((await boxOf(page.locator('.type-breadcrumb'))).y).toBe(box.y + box.height + 16);
  });
});

test.describe('the Explorer drawer under a page push below 960px', () => {
  const PUSHES = [
    { width: 375, push: 24 },
    { width: 390, push: 24 },
    { width: 430, push: 24 },
    { width: 600, push: 120 },
    { width: 768, push: 200 },
  ];

  for (const { width, push } of PUSHES) {
    test(`html margin-left ${push}px at ${width}px: the drawer and rail start at the push`, async ({ page }) => {
      await open(page, width);
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await openDrawer(page, push);
      const drawer = await boxOf(sidebar(page));
      expect(drawer.width).toBe(width < 600 ? width - push : 368);
      const r = await boxOf(rail(page));
      expect([r.x, r.width]).toEqual([push, 48]);
      if (width < 600) {
        const close = await boxOf(page.locator('.explorer-close'));
        expect(close.x + close.width).toBeLessThanOrEqual(width);
      }
    });
  }

  for (const { width, push } of [
    { width: 375, push: 24 },
    { width: 768, push: 200 },
  ]) {
    test(`html width and margin-left auto with ${push}px at ${width}px: the drawer and rail start at the push`, async ({
      page,
    }) => {
      await open(page, width);
      await page.addStyleTag({ content: `html { width: calc(100% - ${push}px); margin-left: auto; }` });
      await openDrawer(page, push);
      expect((await boxOf(sidebar(page))).width).toBe(width < 600 ? width - push : 368);
      const r = await boxOf(rail(page));
      expect([r.x, r.width]).toEqual([push, 48]);
    });
  }

  for (const width of [375, 390, 430, 600, 768]) {
    test(`with no push at ${width}px the drawer and rail start at x=0`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page, 0);
      expect((await boxOf(sidebar(page))).width).toBe(width < 600 ? width : 368);
      expect((await boxOf(rail(page))).x).toBe(0);
    });
  }

  test('while the drawer slides in under a 24px push at 768px its rail stays at the drawer left edge', async ({ page }) => {
    await open(page, 768);
    // A slow slide, so the drawer is sampled while still transformed.
    await page.addStyleTag({
      content: 'html { margin-left: 24px; } .VPSidebar { transition: transform 4s linear, opacity 4s linear !important; }',
    });
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await page.locator('.VPLocalNav button.menu').click();
    // Freeze the slide 1s in, so a slow runner samples the same point.
    const edges = await page.evaluate(async () => {
      const drawer = document.querySelector('.VPSidebar')!;
      let slide: Animation | undefined;
      for (let frame = 0; frame < 60 && !slide; frame++) {
        slide = drawer.getAnimations().find((a) => (a as CSSTransition).transitionProperty === 'transform');
        if (!slide) await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      if (!slide) throw new Error('the drawer has no transform transition');
      slide.pause();
      slide.currentTime = 1000;
      return {
        drawer: drawer.getBoundingClientRect().left,
        rail: document.querySelector('.ExplorerRail')!.getBoundingClientRect().left,
        transform: getComputedStyle(drawer).transform,
      };
    });
    // Still sliding: the drawer has not reached the push yet.
    expect(edges.transform).not.toBe('none');
    expect(edges.drawer).toBeLessThan(24);
    expect(edges.rail).toBeCloseTo(edges.drawer, 0);
  });

  test('a drawer closed under a 24px push at 375px keeps its rail at the drawer left edge', async ({ page }) => {
    await open(page, 375);
    await page.addStyleTag({ content: 'html { margin-left: 24px; } *, *::before, *::after { transition: none !important; }' });
    await openDrawer(page, 24);
    await page.locator('.explorer-close').click();
    await expect(sidebar(page)).not.toHaveClass(/\bopen\b/);
    const edges = await page.evaluate(() => ({
      rail: document.querySelector('.ExplorerRail')!.getBoundingClientRect().left,
      drawer: document.querySelector('.VPSidebar')!.getBoundingClientRect().left,
    }));
    expect(edges.rail).toBe(edges.drawer);
  });

  for (const [width, push] of [[375, 100], [768, 500]]) {
    test(`with the preview off under a ${push}px push at ${width}px the drawer stays in the window`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(QUEUE_PAGE);
      const accept = page.getByRole('button', { name: 'Accept' });
      if (await accept.count()) await accept.first().click();
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await page.locator('.copy-markdown[data-ready]').waitFor();
      await page.locator('.VPLocalNav button.menu').click();
      await expect.poll(async () => (await boxOf(sidebar(page))).x).toBe(push);
      const drawer = await boxOf(sidebar(page));
      expect(drawer.x + drawer.width).toBeLessThanOrEqual(width - 64);
      expect(drawer.width).toBe(Math.min(width - push - 64, 320));
    });
  }

  test('with the preview on under a 400px push at 700px the drawer ends 64px from the right edge', async ({ page }) => {
    await open(page, 700);
    await page.addStyleTag({ content: 'html { margin-left: 400px; }' });
    await openDrawer(page, 400);
    const drawer = await boxOf(sidebar(page));
    expect(drawer.x + drawer.width).toBe(700 - 64);
    expect((await boxOf(rail(page))).x).toBe(400);
  });

  test('a drawer closed under a 24px push at 375px takes no tap in the strip it overlaps', async ({ page }) => {
    await open(page, 375);
    await page.addStyleTag({ content: 'html { margin-left: 24px; }' });
    await expect(sidebar(page)).not.toHaveClass(/\bopen\b/);
    // The closed drawer does overlap the point, so the check below tests something.
    const box = await page.evaluate(() => {
      const r = document.querySelector('.VPSidebar')!.getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    expect(box.left).toBeLessThan(12);
    expect(box.right).toBeGreaterThan(12);
    const inDrawer = await page.evaluate(() => !!document.elementFromPoint(12, 400)?.closest('.VPSidebar'));
    expect(inDrawer).toBe(false);
  });

  test('with the preview off and no push at 375px the drawer is the window less 64px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(QUEUE_PAGE);
    const accept = page.getByRole('button', { name: 'Accept' });
    if (await accept.count()) await accept.first().click();
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await page.locator('.VPLocalNav button.menu').click();
    await expect.poll(async () => (await boxOf(sidebar(page))).x).toBe(0);
    expect((await boxOf(sidebar(page))).width).toBe(311);
  });

  test('a closed drawer under a 24px push at 375px is hidden and its rail is out of the tab order', async ({ page }) => {
    await open(page, 375);
    await page.addStyleTag({ content: 'html { margin-left: 24px; }' });
    await expect(sidebar(page)).not.toHaveClass(/\bopen\b/);
    await expect(sidebar(page)).toHaveCSS('opacity', '0');
    await expect(rail(page)).toHaveCSS('visibility', 'hidden');
  });
});
