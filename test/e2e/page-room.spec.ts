import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE, VERSIONS_PAGE } from './fixture.js';

/**
 * When a browser extension pushes the page right, the text column, the outline, the "On this page" bar, the sidebar
 * width and the footer take the layout of a window as wide as the room the page has, not the window's.
 *
 * Each case opens a page at the room's width with no push, then the same page in the wider window with the push, and
 * compares the boxes relative to the page's left edge.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';

/** x relative to the page's left edge, width and horizontal padding of each part; "none" when not shown. */
function boxes(page: Page) {
  return page.evaluate(() => {
    const left = document.querySelector('.Layout')!.getBoundingClientRect().left;
    const box = (selector: string) => {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) return 'missing';
      const style = getComputedStyle(el);
      if (style.display === 'none') return 'none';
      const r = el.getBoundingClientRect();
      return `x=${Math.round(r.left - left)} w=${Math.round(r.width)} pad=${style.paddingLeft}/${style.paddingRight}`;
    };
    return {
      sidebar: box('.VPSidebar'),
      content: box('.VPContent'),
      column: box('.VPDoc .content-container'),
      outline: box('.VPDoc .aside'),
      localNav: box('.VPLocalNav'),
      footer: box('.site-footer'),
    };
  });
}

async function open(page: Page, width: number, path: string, storage: Record<string, string>) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
  }, storage);
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  // The server-rendered local nav is `.empty` until VitePress hydrates and fills its headers; wait for that, so the
  // two runs compare the hydrated bar.
  if (path === TOPIC_PAGE) await page.locator('.VPLocalNav:not(.empty)').waitFor({ state: 'attached' });
}

async function expectRoomLayout(
  page: Page,
  width: number,
  push: number,
  { path = TOPIC_PAGE, storage = {}, style = `html { margin-left: ${push}px; }` } = {},
) {
  await open(page, width - push, path, storage);
  const real = await boxes(page);
  await open(page, width, path, storage);
  await page.addStyleTag({ content: style });
  await expect.poll(() => boxes(page)).toEqual(real);
}

test.describe('page layout under a page push', () => {
  const CASES = [
    { width: 1580, push: 550 },
    { width: 1280, push: 300 },
    { width: 1920, push: 550 },
    { width: 1440, push: 400 },
    { width: 2200, push: 700 },
    { width: 2560, push: 500 },
  ];
  for (const { width, push } of CASES) {
    test(`html margin-left ${push}px at ${width}px: the type page is laid out as a ${width - push}px window`, async ({
      page,
    }) => {
      await expectRoomLayout(page, width, push);
    });
  }

  for (const style of [
    'body { margin-left: 550px; }',
    'body { padding-left: 550px; }',
    'html { width: calc(100% - 550px); margin-left: auto; }',
  ]) {
    test(`${style} at 1580px: the type page is laid out as a 1030px window`, async ({ page }) => {
      await expectRoomLayout(page, 1580, 550, { style });
    });
  }

  // Rooms of 1030px, 1370px and 1500px: the three widths at which a page without a sidebar changes layout. It has the
  // page frame's widths from 960px, so the room restates nothing for it and it must still lay out as a real window.
  for (const { width, push } of [
    { width: 1580, push: 550 },
    { width: 1920, push: 550 },
    { width: 2200, push: 700 },
  ]) {
    test(`html margin-left ${push}px at ${width}px: the versions page is laid out as a ${width - push}px window`, async ({
      page,
    }) => {
      await expectRoomLayout(page, width, push, { path: VERSIONS_PAGE });
    });
  }

  for (const [name, storage] of [
    ['on', { [PREVIEW_KEY]: 'on' }],
    ['on and collapsed', { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'on' }],
  ] as const) {
    test(`with the Explorer preview ${name}, a 550px push at 1580px gives the 1030px layout`, async ({ page }) => {
      await expectRoomLayout(page, 1580, 550, { storage });
    });
  }

  test('with a 550px push at 1580px the "On this page" dropdown opens as in a 1030px window', async ({ page }) => {
    const panel = async () => {
      const button = page.locator('.VPLocalNavOutlineDropdown > button');
      await button.focus();
      await page.keyboard.press('Enter');
      const items = page.locator('.VPLocalNavOutlineDropdown .items');
      await expect(items).toBeVisible();
      // The panel slides down as it opens; measure it once the slide is over. Vue can drop the transition classes
      // before the slide ends, so wait for both the classes and the running transitions to be gone.
      await expect
        .poll(() => items.evaluate((el) => !/flyout-enter/.test(el.className) && el.getAnimations().length === 0))
        .toBe(true);
      return items.evaluate((el) => {
        const left = document.querySelector('.Layout')!.getBoundingClientRect().left;
        const r = el.getBoundingClientRect();
        return [Math.round(r.left - left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      });
    };
    await open(page, 1030, TOPIC_PAGE, {});
    const real = await panel();
    await open(page, 1580, TOPIC_PAGE, {});
    await page.addStyleTag({ content: 'html { margin-left: 550px; }' });
    await expect(page.locator('.VPLocalNav')).toBeVisible();
    expect(await panel()).toEqual(real);
    // Tab moves into the open panel, and Escape closes it.
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('.VPLocalNavOutlineDropdown .items')),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPLocalNavOutlineDropdown .items .outline-link').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPLocalNavOutlineDropdown .items')).toBeHidden();
  });

  test('after scrolling 900px with a 550px push, the top bar, sidebar and outline stay in place', async ({ page }) => {
    await open(page, 1920, TOPIC_PAGE, {});
    await page.addStyleTag({ content: 'html { margin-left: 550px; }' });
    await expectPinnedAfterScroll(page);
  });
});

/** The fixed top bar, sidebar and outline keep their place on the window after a 900px scroll. */
async function expectPinnedAfterScroll(page: Page) {
  const outline = page.locator('.VPDoc .aside-container');
  const sidebar = page.locator('.VPSidebar');
  await expect(outline).toBeVisible();
  const outlineBefore = (await outline.boundingBox())!.y;
  const sidebarBefore = (await sidebar.boundingBox())!.y;
  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(900);
  expect((await page.locator('.VPNav').boundingBox())!.y).toBe(0);
  expect((await sidebar.boundingBox())!.y).toBe(sidebarBefore);
  expect((await outline.boundingBox())!.y).toBe(outlineBefore);
}

test.describe('page layout without a push', () => {
  // The container rules are gated off with no push, so the window's media queries alone place the page. Turning the
  // container off and giving the body back VitePress's `width: 100%` gives the layout of a build without
  // page-room.css; the boxes must not change.
  // `.Layout` is a container from 960px only. At 375px the sidebar drawer and the nav screen are fixed with no size
  // container above them, so after a scroll they must still open on the window.
  test('at 375px the drawer and the nav screen open on the window after scrolling', async ({ page }) => {
    await open(page, 375, TOPIC_PAGE, {});
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(900);
    await page.locator('.VPLocalNav .menu').click();
    await expect(page.locator('.VPSidebar')).toBeInViewport();
    expect((await page.locator('.VPSidebar').boundingBox())!.y).toBeLessThanOrEqual(64);
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar')).not.toBeInViewport();
    await page.locator('.VPNavBarHamburger').click();
    await expect(page.locator('.VPNavScreen')).toBeInViewport();
    expect((await page.locator('.VPNavScreen').boundingBox())!.y).toBeLessThanOrEqual(64);
  });

  // From 960px `.Layout` is a container for every visitor, pushed or not; the fixed parts inside it stay on the window.
  test('at 1280px with no push the top bar, sidebar and outline stay at the top after scrolling', async ({ page }) => {
    await open(page, 1280, TOPIC_PAGE, {});
    await expectPinnedAfterScroll(page);
  });

  for (const width of [375, 1000, 1280, 1500, 2200]) {
    test(`at ${width}px the type page keeps the window's layout`, async ({ page }) => {
      await open(page, width, TOPIC_PAGE, {});
      const withRules = await boxes(page);
      await page.addStyleTag({ content: '.Layout { container: none !important; } body { width: 100% !important; }' });
      await expect.poll(() => boxes(page)).toEqual(withRules);
    });
  }
});
