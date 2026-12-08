import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

/**
 * The fixed top bar, sidebar and Explorer rail follow the page when something pushes it right, as a browser extension
 * with a side panel does, and the top bar lays itself out for the space left instead of the window.
 *
 * The push is a style sheet added after load, the way such an extension adds it.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';

const rail = (page: Page) => page.locator('nav[aria-label="Sidebar views"]');
const sidebar = (page: Page) => page.locator('.VPSidebar');
const nav = (page: Page) => page.locator('.VPNav');

async function open(page: Page, width: number, path = QUEUE_PAGE, preview = true) {
  await page.setViewportSize({ width, height: 800 });
  if (preview) await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  await expect(preview ? rail(page) : sidebar(page)).toBeVisible();
}

async function lefts(page: Page) {
  return Promise.all([rail(page), sidebar(page), nav(page)].map(async (l) => (await l.boundingBox())!.x));
}

/** The top bar ends at the window edge and nothing in it runs past the window; the gear keeps its 32px inset. */
async function expectBarFits(page: Page, width: number) {
  const box = (await nav(page).boundingBox())!;
  expect(box.x + box.width).toBe(width);
  const rights = await page.evaluate(() =>
    [...document.querySelectorAll('.VPNavBar .content-body > *')].map((el) => el.getBoundingClientRect().right),
  );
  expect(rights.length).toBeGreaterThan(0);
  for (const right of rights) expect(right).toBeLessThanOrEqual(width);
  const gear = (await page.locator('.VPNavBar .settings-trigger').boundingBox())!;
  expect(gear.x + gear.width).toBeLessThanOrEqual(width - 32);
}

test.describe('fixed layout without a push', () => {
  for (const width of [1280, 1580]) {
    test(`the top bar, sidebar and rail start at x=0 at ${width}px`, async ({ page }) => {
      await open(page, width);
      expect(await lefts(page)).toEqual([0, 0, 0]);
      const box = (await nav(page).boundingBox())!;
      expect(box.x + box.width).toBe(width);
    });
  }

  // The container gate (bar at most 100vw - 24px) stays off for anything narrower than 24px, such as a classic
  // scrollbar. Headless Chromium has no scrollbar width, so a small push stands in for one on each side of the
  // gate: in an 1100px window a 1083px bar keeps the window's layout (no "TS" tab) and a 1075px bar takes its own
  // 1099px tier.
  for (const { push, ts } of [
    { push: 17, ts: false },
    { push: 25, ts: true },
  ]) {
    test(`a ${push}px push at 1100px ${ts ? 'takes' : 'keeps off'} the bar's own tiers`, async ({ page }) => {
      await open(page, 1100);
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await expect.poll(() => lefts(page)).toEqual([push, push, push]);
      const abbr = page.locator('.VPNavBar .language-abbr[data-lang="ts"]');
      await (ts ? expect(abbr).toBeVisible() : expect(abbr).toBeHidden());
    });
  }
});

test.describe('fixed layout under a page push', () => {
  const CASES = [
    { width: 1580, push: 300 },
    { width: 1280, push: 300 },
    { width: 1920, push: 550 },
    { width: 1580, push: 550 },
    // A window of 1920px or more with a 1440-1919px bar: --bar-max (1440px) differs from the layout max (1920px).
    { width: 2200, push: 500 },
    // The space left is under 960px: the bar takes the logo-only title row. 768px is the narrowest such bar.
    { width: 1280, push: 400 },
    { width: 1280, push: 512 },
  ];

  // Less than 768px left: the bar keeps 768px and starts under the panel; the sidebar and rail follow the push.
  for (const { width, push } of [
    { width: 1024, push: 400 },
    { width: 1100, push: 400 },
  ]) {
    test(`html margin-left ${push}px at ${width}px: the bar keeps 768px and the gear stays inside`, async ({ page }) => {
      await open(page, width);
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await expect.poll(() => lefts(page)).toEqual([push, push, width - 768]);
      await expectBarFits(page, width);
      // The language tabs start about 105px into the bar, so a cover of up to 100px hides only the logo.
      if (push + 768 - width <= 100) {
        const controls = await page.evaluate(() =>
          [...document.querySelectorAll('.VPNavBar .content-body > *')]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0)
            .map((r) => r.left),
        );
        expect(controls.length).toBeGreaterThan(0);
        for (const left of controls) expect(left).toBeGreaterThanOrEqual(push);
      }
      // A larger cover reaching the language tabs is a known limitation (see the ADR); it is not asserted, so a later
      // narrower bar tier can bring the tabs out from under the panel.
    });
  }
  for (const { width, push } of CASES) {
    test(`html margin-left ${push}px at ${width}px: the parts follow the page and the bar fits`, async ({ page }) => {
      await open(page, width);
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await expect.poll(() => lefts(page)).toEqual([push, push, push]);
      await expectBarFits(page, width);
    });
  }

  // The title lane: from 960px the bar gives the title the lane of a window as wide as the bar; under 960px the
  // title is back in the row and ends before the first control.
  const title = '.VPNavBar > .wrapper > .container > .title';
  for (const { width, push } of CASES) {
    const bar = width - push;
    test(`html margin-left ${push}px at ${width}px: ${
      bar >= 960 ? `the title sits as in a ${bar}px window` : 'the title ends before the first control'
    }`, async ({ page }) => {
      if (bar >= 960) {
        const lane = () =>
          page.evaluate((sel) => {
            const left = document.querySelector('.VPNav')!.getBoundingClientRect().left;
            const r = document.querySelector(sel)!.getBoundingClientRect();
            return [r.left - left, r.width];
          }, title);
        await open(page, bar);
        const unpushed = await lane();
        await open(page, width);
        await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
        await expect.poll(() => lefts(page)).toEqual([push, push, push]);
        expect(await lane()).toEqual(unpushed);
      } else {
        await open(page, width);
        await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
        await expect.poll(() => lefts(page)).toEqual([push, push, push]);
        const [titleRight, firstLeft, linkWidth, logoWidth] = await page.evaluate((sel) => {
          const starts = [...document.querySelectorAll('.VPNavBar .content-body > *')]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0)
            .map((r) => r.left);
          const link = document.querySelector('.VPNavBar .VPNavBarTitle .title')!;
          return [
            document.querySelector(sel)!.getBoundingClientRect().right,
            Math.min(...starts),
            link.getBoundingClientRect().width,
            link.querySelector('img, svg')!.getBoundingClientRect().width,
          ];
        }, title);
        expect(Number.isFinite(firstLeft)).toBe(true);
        expect(titleRight).toBeLessThanOrEqual(firstLeft);
        // The home link keeps a 24px target and does not clip the logo.
        expect(linkWidth).toBeGreaterThanOrEqual(24);
        expect(linkWidth).toBeGreaterThanOrEqual(logoWidth);
      }
    });
  }

  // A pushed bar places its controls as an unpushed window of the bar's width does: one bar inside each compaction
  // tier, then bars wider than 1440px for the centering inset past --bar-max and the 1920px tier.
  for (const { width, push } of [
    { width: 1280, push: 300 }, // 980px bar: 960-1023px tier
    { width: 1580, push: 550 }, // 1030px bar: 1024-1099px tier
    { width: 1500, push: 395 }, // 1105px bar: badge drop with the preview on (1100-1111px)
    { width: 1580, push: 290 }, // 1290px bar: 1280-1439px tier
    { width: 1900, push: 300 },
    { width: 2200, push: 500 },
    { width: 2560, push: 300 },
  ]) {
    const bar = width - push;
    test(`html margin-left ${push}px at ${width}px: the ${bar}px bar is laid out as a ${bar}px window`, async ({
      page,
    }) => {
      const offsets = () =>
        page.evaluate(() => {
          const left = document.querySelector('.VPNav')!.getBoundingClientRect().left;
          // Hidden controls have an empty box at x=0 and are left out.
          return [...document.querySelectorAll('.VPNavBar .content-body > *')]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0)
            .map((r) => r.left - left);
        });
      await open(page, bar);
      const unpushed = await offsets();
      expect(unpushed.length).toBeGreaterThan(0);
      await open(page, width);
      await page.addStyleTag({ content: `html { margin-left: ${push}px; }` });
      await expect.poll(() => lefts(page)).toEqual([push, push, push]);
      expect(await offsets()).toEqual(unpushed);
    });
  }

  const STYLES = [
    'body { margin-left: 300px; }',
    'body { padding-left: 300px; }',
    'html { width: calc(100% - 300px); margin-left: auto; }',
    'html { position: relative; left: 300px; }',
  ];
  for (const style of STYLES) {
    test(`${style} at 1580px`, async ({ page }) => {
      await open(page, 1580);
      await page.addStyleTag({ content: style });
      await expect.poll(() => lefts(page)).toEqual([300, 300, 300]);
      await expectBarFits(page, 1580);
    });
  }

  test('with the Explorer preview off the sidebar and bar follow the push', async ({ page }) => {
    await open(page, 1580, QUEUE_PAGE, false);
    await page.addStyleTag({ content: 'html { margin-left: 300px; }' });
    await expect
      .poll(async () => [(await sidebar(page).boundingBox())!.x, (await nav(page).boundingBox())!.x])
      .toEqual([300, 300]);
    await expectBarFits(page, 1580);
  });

  test('with the Explorer preview off a bar under 960px still fits', async ({ page }) => {
    await open(page, 1280, QUEUE_PAGE, false);
    await page.addStyleTag({ content: 'html { margin-left: 400px; }' });
    await expect.poll(async () => (await nav(page).boundingBox())!.x).toBe(400);
    await expectBarFits(page, 1280);
  });

  test('the parts stay pinned and follow the page after scrolling', async ({ page }) => {
    await open(page, 1580);
    await page.addStyleTag({ content: 'html { margin-left: 300px; }' });
    await expect.poll(() => lefts(page)).toEqual([300, 300, 300]);
    await page.mouse.move(900, 400);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await lefts(page)).toEqual([300, 300, 300]);
    expect((await nav(page).boundingBox())!.y).toBe(0);
    expect((await sidebar(page).boundingBox())!.y).toBe(64);
    expect((await rail(page).boundingBox())!.y).toBe(64);
  });

  test('at 1280px with a 300px push every bar control fits in the window', async ({ page }) => {
    await open(page, 1280);
    await page.addStyleTag({ content: 'html { margin-left: 300px; }' });
    await expect.poll(() => lefts(page)).toEqual([300, 300, 300]);
    for (const selector of ['.language-toggle', '.search', '.VPNavBarMenu', '.SettingsMenu']) {
      const right = await page.locator(`.VPNavBar ${selector}`).first().evaluate((el) => el.getBoundingClientRect().right);
      expect(right, selector).toBeLessThanOrEqual(1280);
    }
  });

  test('the home page bar follows the push and keeps the gear inside the window', async ({ page }) => {
    await page.setViewportSize({ width: 1580, height: 800 });
    await page.goto('/');
    const accept = page.getByRole('button', { name: 'Accept' });
    if (await accept.count()) await accept.first().click();
    await page.addStyleTag({ content: 'html { margin-left: 300px; }' });
    await expect.poll(async () => (await nav(page).boundingBox())!.x).toBe(300);
    const gear = (await page.locator('.VPNavBar .settings-trigger').boundingBox())!;
    expect(gear.x + gear.width).toBeLessThanOrEqual(1548);
  });

  // Below 960px the top bar is in flow and moves with the page, and the sidebar is a fixed drawer that keeps the
  // window as its reference: the anchoring rules do not apply there.
  test('below 960px the sidebar drawer stays on the window', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto(QUEUE_PAGE);
    const before = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)?.getBoundingClientRect().left ?? null;
      return r('.VPSidebar');
    });
    expect(before).not.toBeNull();
    await page.addStyleTag({ content: 'html { margin-left: 300px; }' });
    await expect.poll(async () => (await nav(page).boundingBox())!.x).toBe(300);
    const after = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)?.getBoundingClientRect().left ?? null;
      return r('.VPSidebar');
    });
    expect(after).toEqual(before);
  });
});
