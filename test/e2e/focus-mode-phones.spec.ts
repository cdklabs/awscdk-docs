import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { CONSTRUCT_PAGE, LONG_TITLE_PAGE, NESTED_TYPE_PAGE, QUEUE_PAGE, SKILLS_PAGE } from './fixture.js';

// Focus mode below 960px: the rail stays at the window's edge, the page starts at its right edge, from 600px the
// list is a column that pushes the page, and below 600px it is the drawer that covers the window.

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';
const VIEW_KEY = 'cdk-docs-explorer-view';
const FAVORITES_KEY = 'cdk-docs:favourites';
const HEIGHT = 800;
const VIEWS = ['favorites', 'services', 'framework', 'packages', 'related'];

async function open(page: Page, width: number, stored: Record<string, string> = {}, path = QUEUE_PAGE) {
  await page.setViewportSize({ width, height: HEIGHT });
  await page.addInitScript(
    (items) => {
      // Only on the first load, so a reload keeps what the page itself stored.
      if (window.sessionStorage.getItem('seeded')) return;
      window.sessionStorage.setItem('seeded', '1');
      for (const [key, value] of items) window.localStorage.setItem(key, value);
    },
    Object.entries({ [PREVIEW_KEY]: 'on', ...stored }),
  );
  await page.goto(path);
  // Copy Markdown sets `data-ready` in onMounted, which marks the page as hydrated.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const focusSwitch = (page: Page) => page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true');
const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const railButton = (page: Page, view: string) => rail(page).locator(`button[data-view="${view}"]`);
const explorerButton = (page: Page) => page.locator('.VPLocalNav .menu');
const sidebar = (page: Page) => page.locator('.VPSidebar');
const strip = (page: Page) => page.locator('.focus-mode-strip');
const title = (page: Page) => page.locator('.vp-doc h1').first();
const html = (page: Page) => page.locator('html');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const stored = (page: Page, key: string) => page.evaluate((name) => window.localStorage.getItem(name), key);

async function expectNoSidewaysScroll(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
}

async function turnOn(page: Page) {
  await focusSwitch(page).click();
  await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
}

// The rail alone at the window's left edge, with the page beside it.
async function expectRailBesidePage(page: Page) {
  await expect(rail(page)).toBeVisible();
  expect(await boxOf(rail(page))).toEqual({ x: 0, y: 0, width: 48, height: HEIGHT });
  await expect(sidebar(page)).toBeHidden();
  await expect(page.locator('.VPBackdrop')).toHaveCount(0);
  expect((await boxOf(explorerButton(page))).x).toBe(48);
  expect((await boxOf(strip(page))).x).toBe(48);
  expect((await boxOf(title(page))).x).toBeGreaterThanOrEqual(48);
  await expectPermalinkBetween(page, 48);
}

// The title's permalink sits left of the title, in the page's own padding. It has a box while it is transparent.
async function expectPermalinkBetween(page: Page, edge: number) {
  const permalink = await boxOf(page.locator('.vp-doc h1 .header-anchor').first());
  expect(permalink.x).toBeGreaterThanOrEqual(edge);
  expect(permalink.x + permalink.width).toBeLessThanOrEqual((await boxOf(title(page))).x);
}

// What the page and the drawer are with focus mode off: the layout this change must leave alone.
async function expectPlainDrawerLayout(page: Page, width: number) {
  await expect(html(page)).not.toHaveAttribute('data-focus-mode', 'on');
  await expect(page.locator('.VPNav')).toBeVisible();
  await expect(rail(page)).toBeHidden();
  const drawerWidth = width < 600 ? width : 368;
  expect(await boxOf(sidebar(page))).toEqual({ x: -drawerWidth, y: 0, width: drawerWidth, height: HEIGHT });
  expect((await boxOf(explorerButton(page))).x).toBe(0);
  expect((await boxOf(strip(page))).x).toBe(0);
  for (const selector of ['.VPContent', '.VPLocalNav']) {
    expect(await page.locator(selector).evaluate((el) => getComputedStyle(el).paddingLeft), selector).toBe('0px');
  }
}

test.describe('focus mode below 960px keeps the rail beside the page', () => {
  for (const width of [375, 600, 768, 959]) {
    test(`at ${width}px the rail is at the window's edge and the page starts at its right edge`, async ({ page }) => {
      await open(page, width);
      await turnOn(page);
      await expect(page.locator('.VPNav')).toBeHidden();
      await expect(page.locator('.site-footer')).toBeHidden();
      await expectRailBesidePage(page);
      // The five views in the drawer's order, and no collapse toggle.
      const buttons = rail(page).getByRole('button');
      await expect(buttons).toHaveCount(5);
      expect(await buttons.evaluateAll((all) => all.map((button) => button.getAttribute('data-view')))).toEqual(VIEWS);
      for (const view of VIEWS) expect((await boxOf(railButton(page, view))).x).toBeLessThan(48);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });

    test(`at ${width}px with focus mode off the page and the drawer are the plain ones, also after a round trip`, async ({
      page,
    }) => {
      await open(page, width);
      await expectPlainDrawerLayout(page, width);
      await turnOn(page);
      await focusSwitch(page).click();
      await expectPlainDrawerLayout(page, width);
      // The drawer still slides in over the page, with the scrim, and locks the page's scroll.
      await explorerButton(page).click();
      const drawer = page.locator('.VPSidebar.open');
      await expect(drawer).toBeVisible();
      await expect.poll(async () => (await boxOf(drawer)).x).toBe(0);
      expect((await boxOf(drawer)).width).toBe(width < 600 ? width : 368);
      await expect(page.locator('.VPBackdrop')).toHaveCount(1);
      expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
      expect((await boxOf(strip(page))).x).toBe(0);
    });
  }
});

test.describe('focus mode from 600px to 959px: the list is a column that pushes the page', () => {
  // 650px: from 641px a member's default value stays on one line unless the column's rule lets it wrap, and up to
  // 659px the text beside the list is narrower than the page's longest default.
  for (const width of [600, 650, 768, 959]) {
    test(`at ${width}px the Explorer button shows the list beside the rail, without a scrim, and hides it again`, async ({
      page,
    }) => {
      await open(page, width);
      await turnOn(page);
      await expect(explorerButton(page)).toHaveAttribute('aria-expanded', 'false');
      await explorerButton(page).click();
      await expect(sidebar(page)).toBeVisible();
      expect(await boxOf(sidebar(page))).toEqual({ x: 0, y: 0, width: 368, height: HEIGHT });
      expect(await boxOf(rail(page))).toEqual({ x: 0, y: 0, width: 48, height: HEIGHT });
      await expect(explorerButton(page)).toHaveAttribute('aria-expanded', 'true');
      // The page starts where the list ends: nothing of it lies under the list.
      expect((await boxOf(explorerButton(page))).x).toBe(368);
      expect((await boxOf(strip(page))).x).toBe(368);
      expect((await boxOf(title(page))).x).toBeGreaterThanOrEqual(368);
      await expectPermalinkBetween(page, 368);
      expect(await page.locator('.VPContent').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('368px');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      // It is not the drawer: no scrim, no shadow over the page, and the page beside it still scrolls.
      await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
      await expect(page.locator('.VPBackdrop')).toHaveCount(0);
      expect(await sidebar(page).evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');
      await page.evaluate(() => window.scrollTo(0, 300));
      expect(await page.evaluate(() => window.scrollY)).toBe(300);
      await page.evaluate(() => window.scrollTo(0, 0));
      await explorerButton(page).click();
      await expect(explorerButton(page)).toHaveAttribute('aria-expanded', 'false');
      await expectRailBesidePage(page);
    });
  }

  // From 641px api-layout.css lays member rows out for a desktop page, but beside the list the text is narrower than
  // on a phone: the rows take the phone layout there.
  for (const path of [QUEUE_PAGE, LONG_TITLE_PAGE, NESTED_TYPE_PAGE, CONSTRUCT_PAGE]) {
    test(`at 650px with the list shown the member rows of ${path} stack and the page does not scroll sideways`, async ({
      page,
    }) => {
      await open(page, 650, {}, path);
      await turnOn(page);
      await explorerButton(page).click();
      await expect(sidebar(page)).toBeVisible();
      const lines = page.locator('.member-list .member-line');
      expect(await lines.count()).toBeGreaterThan(0);
      const layouts = await lines.evaluateAll((all) =>
        all.map((line) => {
          const variant = line.querySelector(':scope > .lang-variant');
          return [
            getComputedStyle(line).flexDirection,
            variant ? getComputedStyle(variant).whiteSpace : 'normal',
          ].join(' ');
        }),
      );
      expect(new Set(layouts)).toEqual(new Set(['column normal']));
      await expectNoSidewaysScroll(page, 650);
      // With the list hidden the text is as wide as the window, and the rows keep the desktop layout.
      await explorerButton(page).click();
      await expect(explorerButton(page)).toHaveAttribute('aria-expanded', 'false');
      expect(await lines.first().evaluate((line) => getComputedStyle(line).flexDirection)).toBe('row');
    });
  }

  // 600px with the list shown is the narrowest text this layout makes: 184px.
  for (const path of [QUEUE_PAGE, LONG_TITLE_PAGE, NESTED_TYPE_PAGE, CONSTRUCT_PAGE]) {
    test(`at 600px with the list shown ${path} does not scroll sideways`, async ({ page }) => {
      await open(page, 600, {}, path);
      await turnOn(page);
      await explorerButton(page).click();
      await expect(sidebar(page)).toBeVisible();
      await expectNoSidewaysScroll(page, 600);
    });
  }

  test('at 768px a rail view button opens the list on that view; the selected one closes it', async ({ page }) => {
    await open(page, 768);
    await turnOn(page);
    await railButton(page, 'framework').click();
    await expect(sidebar(page)).toBeVisible();
    await expect(html(page)).toHaveAttribute('data-explorer-view', 'framework');
    await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
    await expect(railButton(page, 'framework')).toHaveAttribute('aria-pressed', 'true');
    await expect(railButton(page, 'framework')).toHaveAttribute('aria-expanded', 'true');
    expect((await boxOf(strip(page))).x).toBe(368);
    // Another view switches the list and keeps it shown.
    await railButton(page, 'packages').click();
    await expect(page.locator('.explorer-view-name')).toHaveText('Packages');
    await expect(sidebar(page)).toBeVisible();
    // The selected view closes the list, as on the desktop rail.
    await railButton(page, 'packages').click();
    await expect(railButton(page, 'packages')).toHaveAttribute('aria-expanded', 'false');
    await expectRailBesidePage(page);
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
  });

  test('at 768px the Undo shortcut of a removed favorite works while the list column is shown, and not once it is collapsed', async ({
    page,
  }) => {
    const favorites = [
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
      { path: '/v2/docs/constructs.Construct', title: 'Construct' },
    ];
    await open(page, 768, { [VIEW_KEY]: 'favorites', [FAVORITES_KEY]: JSON.stringify(favorites) });
    await turnOn(page);
    await explorerButton(page).click();
    const view = page.locator('.favorites-section');
    const links = view.locator('.favorites-link');
    await expect(links).toHaveCount(3);
    // Below 960px a row's remove control is in its actions menu.
    const removeFirst = async () => {
      const row = view.locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
      await expect(view.locator('.favorites-toast')).toBeVisible();
      await expect(links).toHaveCount(2);
    };
    // The list is a column beside the page, not a drawer that is closed: the key the toast names is taken from
    // anywhere on the page, here from the Explorer button in the local bar.
    await removeFirst();
    await explorerButton(page).focus();
    await page.keyboard.press('Control+z');
    await expect(links).toHaveCount(3);
    await expect(view.locator('.favorites-toast')).toHaveCount(0);
    // Collapsing the column hides the toast, so its offer and its key go with it.
    await removeFirst();
    await explorerButton(page).click();
    await expect(html(page)).toHaveAttribute('data-explorer-collapsed', 'on');
    await page.keyboard.press('Control+z');
    await explorerButton(page).click();
    await expect(view.locator('.favorites-toast')).toHaveCount(0);
    await expect(links).toHaveCount(2);
  });

  // Narrowing past 600px carries the shown list into the open drawer, and the Undo offer with it.
  test('the Undo offer of a removed favorite stays when the shown column becomes the drawer at 375px', async ({
    page,
  }) => {
    const favorites = [
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
      { path: '/v2/docs/constructs.Construct', title: 'Construct' },
    ];
    await open(page, 768, { [VIEW_KEY]: 'favorites', [FAVORITES_KEY]: JSON.stringify(favorites) });
    await turnOn(page);
    await explorerButton(page).click();
    const view = page.locator('.favorites-section');
    const links = view.locator('.favorites-link');
    await expect(links).toHaveCount(3);
    const row = view.locator('.favorites-item').first();
    await row.getByRole('button', { name: /^Actions for / }).click();
    await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
    await expect(view.locator('.favorites-toast')).toBeVisible();
    await expect(links).toHaveCount(2);
    // Focus in the list, so the drawer opens for it.
    await links.first().focus();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(view.locator('.favorites-toast')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(links).toHaveCount(3);
    await expect(view.locator('.favorites-toast')).toHaveCount(0);
  });

  // A drawer that closes keeps its Undo offer, and widening past 600px turns that closed drawer into the collapsed
  // column without a change of the collapsed state. The key is refused there because the column hides the toast.
  test('the Undo shortcut is ignored beside the collapsed column that a closed drawer became at 768px', async ({
    page,
  }) => {
    const favorites = [
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
      { path: '/v2/docs/constructs.Construct', title: 'Construct' },
    ];
    await open(page, 375, { [VIEW_KEY]: 'favorites', [FAVORITES_KEY]: JSON.stringify(favorites) });
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    const view = page.locator('.favorites-section');
    const links = view.locator('.favorites-link');
    await expect(links).toHaveCount(3);
    const row = view.locator('.favorites-item').first();
    await row.getByRole('button', { name: /^Actions for / }).click();
    await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
    await expect(view.locator('.favorites-toast')).toBeVisible();
    await expect(links).toHaveCount(2);
    await page.getByRole('button', { name: 'Close sidebar' }).click();
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await page.setViewportSize({ width: 768, height: HEIGHT });
    await expect(html(page)).toHaveAttribute('data-explorer-collapsed', 'on');
    await expectRailBesidePage(page);
    await explorerButton(page).focus();
    await page.keyboard.press('Control+z');
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await expect(links).toHaveCount(2);
  });

  test('at 768px a link in the list keeps focus mode on and the list shown; a reload turns it off', async ({ page }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    const link = sidebar(page).locator('.api-sidebar-link:not(.active)').locator('visible=true').first();
    const href = (await link.getAttribute('href'))!;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expect(sidebar(page)).toBeVisible();
    expect((await boxOf(strip(page))).x).toBe(368);
    await page.reload();
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await expectPlainDrawerLayout(page, 768);
  });
});

test.describe('focus mode below 600px: the list is the drawer that covers the window', () => {
  test('at 375px the Explorer button opens the list over the window beside the rail; the close button returns to the page', async ({
    page,
  }) => {
    await open(page, 375);
    await turnOn(page);
    await explorerButton(page).click();
    const drawer = page.locator('.VPSidebar.open');
    await expect(drawer).toBeVisible();
    expect(await boxOf(drawer)).toEqual({ x: 0, y: 0, width: 375, height: HEIGHT });
    expect(await boxOf(rail(page))).toEqual({ x: 0, y: 0, width: 48, height: HEIGHT });
    // The list is beside the rail, not under it.
    expect((await boxOf(page.locator('.explorer-view-name'))).x).toBeGreaterThanOrEqual(48);
    const close = page.getByRole('button', { name: 'Close sidebar' });
    await expect(close).toBeVisible();
    await expect(close).toBeFocused();
    await close.click();
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expectRailBesidePage(page);
  });

  test('at 375px a rail view button opens the list on that view; in the open list it switches the view', async ({ page }) => {
    await open(page, 375);
    await turnOn(page);
    await railButton(page, 'packages').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(html(page)).toHaveAttribute('data-explorer-view', 'packages');
    await expect(page.locator('.explorer-view-name')).toHaveText('Packages');
    await railButton(page, 'framework').click();
    await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    // Escape closes the drawer and returns focus to the rail button that opened it.
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(railButton(page, 'packages')).toBeFocused();
    await expectRailBesidePage(page);
    // The rail is beside the page again, so the button the key press landed on shows its name.
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveText('Packages');
  });

  test('at 375px the selected rail button opens and closes the drawer and says which, and only in focus mode', async ({
    page,
  }) => {
    await open(page, 375);
    // Outside focus mode the rail is inside the drawer and has no part in opening or closing it.
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(railButton(page, 'services')).toHaveAttribute('aria-pressed', 'true');
    await expect(railButton(page, 'services')).not.toHaveAttribute('aria-expanded');
    await railButton(page, 'services').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await turnOn(page);
    await expect(railButton(page, 'services')).toHaveAttribute('aria-expanded', 'false');
    await expect(railButton(page, 'packages')).not.toHaveAttribute('aria-expanded');
    await railButton(page, 'services').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(railButton(page, 'services')).toHaveAttribute('aria-expanded', 'true');
    await expect(railButton(page, 'packages')).not.toHaveAttribute('aria-expanded');
    // In the open drawer a press on the selected view closes it, as it collapses the column from 600px.
    await railButton(page, 'services').click();
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(page.locator('.VPBackdrop')).toHaveCount(0);
    await expect(railButton(page, 'services')).toBeFocused();
    await expect(railButton(page, 'services')).toHaveAttribute('aria-expanded', 'false');
    await expectRailBesidePage(page);
    // Opened again, Escape closes it and returns focus to the button.
    await railButton(page, 'services').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(railButton(page, 'services')).toBeFocused();
    await expect(railButton(page, 'services')).toHaveAttribute('aria-expanded', 'false');
  });

  test('at 375px a link in the list keeps focus mode on and returns to the page; a reload turns it off', async ({ page }) => {
    await open(page, 375);
    await turnOn(page);
    await explorerButton(page).click();
    const link = sidebar(page).locator('.api-sidebar-link:not(.active)').locator('visible=true').first();
    const href = (await link.getAttribute('href'))!;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expectRailBesidePage(page);
    await page.reload();
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await expectPlainDrawerLayout(page, 375);
  });
});

// 320px is the width the page must reflow at. The rail takes 48px of it, so the text is narrower than with focus mode
// off.
test.describe('focus mode at 320px: the page beside the rail does not scroll sideways', () => {
  for (const path of [QUEUE_PAGE, LONG_TITLE_PAGE, NESTED_TYPE_PAGE, CONSTRUCT_PAGE]) {
    test(`${path} fits the window`, async ({ page }) => {
      await open(page, 320, {}, path);
      await turnOn(page);
      await expect(rail(page)).toBeVisible();
      expect((await boxOf(title(page))).x).toBeGreaterThanOrEqual(48);
      await expectNoSidewaysScroll(page, 320);
    });
  }

  // The fixture's longest default and type name happen to fit 224px. The full library has longer ones, so the test
  // makes one of each longer than the column: a single word must break inside the word.
  test('a default value and a type name wider than the text break inside the word', async ({ page }) => {
    await open(page, 320);
    await turnOn(page);
    const widths = await page.evaluate(() => {
      const value = document.querySelector<HTMLElement>('.member-list .member-default')!;
      value.textContent = '= DeduplicationScope.MESSAGE_GROUP_AND_EVERYTHING_ELSE';
      const name = document.querySelector<HTMLElement>('.inheritance-chain a.chain-item')!;
      name.textContent = 'ApplicationSignalsIntegrationWithAVeryLongTypeName';
      const column = document.querySelector('.vp-doc')!.getBoundingClientRect();
      return {
        column: column.width,
        value: value.getBoundingClientRect().right <= column.right + 0.5,
        name: name.getBoundingClientRect().right <= column.right + 0.5,
      };
    });
    expect(widths.column).toBeLessThanOrEqual(224);
    expect(widths, 'both stay inside the text column').toMatchObject({ value: true, name: true });
    await expectNoSidewaysScroll(page, 320);
  });
});

test.describe('focus mode below 960px: turning it off and changing the width', () => {
  for (const width of [375, 768]) {
    test(`at ${width}px turning it off restores the top bar, the footer, the view and the list`, async ({ page }) => {
      await open(page, width, { [VIEW_KEY]: 'packages' });
      const before = { title: await boxOf(title(page)), button: await boxOf(explorerButton(page)) };
      await turnOn(page);
      // Pick another view from the rail. From 600px the list stays shown; below, the drawer is closed again so the
      // switch can be reached.
      await railButton(page, 'framework').click();
      await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
      if (width < 600) await page.getByRole('button', { name: 'Close sidebar' }).click();
      else await expect(sidebar(page)).toBeVisible();
      await focusSwitch(page).click();
      await expect(page.locator('.site-footer')).toBeVisible();
      await expectPlainDrawerLayout(page, width);
      await expect(html(page)).toHaveAttribute('data-explorer-view', 'packages');
      expect(await boxOf(title(page))).toEqual(before.title);
      expect(await boxOf(explorerButton(page))).toEqual(before.button);
      // Nothing picked in focus mode was stored.
      expect(await stored(page, VIEW_KEY)).toBe('packages');
      expect(await stored(page, COLLAPSED_KEY)).toBeNull();
    });
  }

  test('a list that is shown stays shown when the window crosses 600px', async ({ page }) => {
    await open(page, 375);
    await turnOn(page);
    await railButton(page, 'framework').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    // Wider: the open drawer becomes the column, with no scrim and no scroll lock left behind.
    await page.setViewportSize({ width: 768, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(page.locator('.VPBackdrop')).toHaveCount(0);
    await expect(sidebar(page)).toBeVisible();
    await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
    expect((await boxOf(strip(page))).x).toBe(368);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
    // Narrower: the column becomes the open drawer.
    await page.setViewportSize({ width: 375, height: HEIGHT });
    const drawer = page.locator('.VPSidebar.open');
    await expect(drawer).toBeVisible();
    expect((await boxOf(drawer)).width).toBe(375);
    // The rail button the reader pressed keeps focus across both crossings.
    await page.waitForTimeout(300);
    await expect(railButton(page, 'framework')).toBeFocused();
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
  });

  test('on a page without a sidebar, crossing 600px with the list shown opens no drawer and no scrim', async ({ page }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    // Follow an in-site link to a page that has no sidebar, as a client-side navigation: focus mode stays on.
    await page.evaluate((target) => {
      const link = document.createElement('a');
      link.href = target;
      link.id = 'to-page-without-sidebar';
      link.textContent = 'Skills';
      document.querySelector('.vp-doc')!.prepend(link);
    }, SKILLS_PAGE);
    await page.locator('#to-page-without-sidebar').click();
    await expect(page).toHaveURL(new RegExp(`${SKILLS_PAGE.replace(/\./g, '\\.')}$`));
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expect(sidebar(page)).toHaveCount(0);
    // The navigation left focus on the skip link's target, which counts as the page, and narrowing with focus on the
    // page opens no drawer on any page. With focus on nothing the list is carried into the drawer.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.setViewportSize({ width: 375, height: HEIGHT });
    // The list's state follows the width as on any page; there is no drawer here to open for it.
    await expect(html(page)).toHaveAttribute('data-explorer-collapsed', 'on');
    await expect(page.locator('.VPBackdrop')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
  });

  test('at 768px turning focus mode on from the keyboard with the drawer open closes the drawer', async ({ page }) => {
    await open(page, 768);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    // The scrim covers the switch for a pointer; the keyboard still reaches it.
    await focusSwitch(page).focus();
    await page.keyboard.press('Space');
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(page.locator('.VPBackdrop')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
    await expectRailBesidePage(page);
  });
});

test.describe('focus mode below 960px in forced colors', () => {
  // The rail reserves its scrollbar's gutter in forced colors, so it is wider than its 48px.
  for (const width of [375, 768]) {
    test(`at ${width}px the page and the local bar start right of the wider rail`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await open(page, width);
      await turnOn(page);
      const railBox = await boxOf(rail(page));
      expect(railBox.width).toBeGreaterThan(48);
      const edge = railBox.x + railBox.width;
      expect((await boxOf(explorerButton(page))).x).toBeGreaterThanOrEqual(edge);
      expect((await boxOf(strip(page))).x).toBeGreaterThanOrEqual(edge);
      expect((await boxOf(title(page))).x).toBeGreaterThanOrEqual(edge);
      await expectPermalinkBetween(page, edge);
    });
  }
});

test.describe('focus mode below 960px: the "On this page" panel', () => {
  for (const [width, shown, start] of [
    [375, false, 48],
    [768, false, 48],
    [768, true, 368],
  ] as const) {
    test(`at ${width}px the panel starts 16px right of the ${shown ? 'shown list' : 'rail'}, and nothing covers it`, async ({
      page,
    }) => {
      await open(page, width);
      await turnOn(page);
      if (shown) await explorerButton(page).click();
      await page.locator('.VPLocalNavOutlineDropdown > button').click();
      const panel = page.locator('.VPLocalNavOutlineDropdown .items');
      await expect(panel).toBeVisible();
      const box = await boxOf(panel);
      expect(box.x).toBe(start + 16);
      expect(box.x + box.width).toBe(width - 16);
      // The rail and the list are fixed above the bar: a press at the panel's left edge must still reach the panel.
      const hit = await page.evaluate(
        ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.VPLocalNavOutlineDropdown .items')),
        [box.x + 2, box.y + box.height / 2],
      );
      expect(hit).toBe(true);
      await expectNoSidewaysScroll(page, width);
    });
  }
});

test.describe('focus mode below 960px names the rail buttons and keeps focus', () => {
  // With the list closed the rail sits beside the page and no row names the views: each button shows its tooltip.
  for (const width of [375, 768]) {
    test(`at ${width}px with the list closed a rail button shows its tooltip on keyboard focus`, async ({ page }) => {
      await open(page, width);
      await turnOn(page);
      await expectRailBesidePage(page);
      await railButton(page, 'services').focus();
      await page.keyboard.press('Tab');
      await expect(railButton(page, 'framework')).toBeFocused();
      const tip = page.locator('.explorer-rail-tooltip:popover-open');
      await expect(tip).toHaveCount(1);
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Framework');
      const button = await boxOf(railButton(page, 'framework'));
      expect((await boxOf(tip)).x).toBe(button.x + button.width + 8);
      await page.keyboard.press('Tab');
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveText('Packages');
    });
  }

  for (const width of [375, 768]) {
    test(`at ${width}px with the list closed a rail button shows its tooltip on hover`, async ({ page }) => {
      await open(page, width);
      await turnOn(page);
      await expectRailBesidePage(page);
      await railButton(page, 'related').hover();
      const tip = page.locator('.explorer-rail-tooltip:popover-open');
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Related');
      // The pointer leaves the button and the tooltip closes.
      await page.mouse.move(width - 10, 400);
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    });
  }

  test('at 375px the open drawer still shows no tooltip', async ({ page }) => {
    await open(page, 375);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await railButton(page, 'services').focus();
    await page.keyboard.press('Tab');
    await expect(railButton(page, 'framework')).toBeFocused();
    await expect(page.locator('.explorer-rail-tooltip:popover-open:visible')).toHaveCount(0);
  });

  // With focus mode off only the open drawer shows the rail, and it names the view in its top row.
  for (const width of [375, 768]) {
    test(`at ${width}px with focus mode off the open drawer shows no tooltip, on focus or on hover`, async ({
      page,
    }) => {
      await open(page, width);
      await explorerButton(page).click();
      await expect(page.locator('.VPSidebar.open')).toBeVisible();
      await expect.poll(async () => (await boxOf(page.locator('.VPSidebar.open'))).x).toBe(0);
      await railButton(page, 'services').focus();
      await page.keyboard.press('Tab');
      await expect(railButton(page, 'framework')).toBeFocused();
      await expect(page.locator('.explorer-rail-tooltip:popover-open:visible')).toHaveCount(0);
      // Past the 400ms a hover waits before it shows a tooltip from 960px.
      await railButton(page, 'packages').hover();
      await page.waitForTimeout(700);
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    });
  }

  // The session starts on a page without a sidebar, so the list mode's width listener is registered before the
  // drawer's close button mounts and runs first at the crossing.
  test('widening from 375px to 768px with focus on the drawer close button moves focus to the selected view', async ({
    page,
  }) => {
    await open(page, 375, {}, SKILLS_PAGE);
    await page.evaluate((target) => {
      const link = document.createElement('a');
      link.href = target;
      link.id = 'to-api-page';
      link.textContent = 'Queue';
      document.querySelector('.vp-doc')!.prepend(link);
    }, QUEUE_PAGE);
    await page.locator('#to-api-page').click();
    await expect(page).toHaveURL(new RegExp(`${QUEUE_PAGE.replace(/\./g, '\\.')}$`));
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close sidebar' })).toBeFocused();
    await page.setViewportSize({ width: 768, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(sidebar(page)).toBeVisible();
    await expect(railButton(page, 'services')).toBeFocused();
  });

  test('a list link keeps focus when the window narrows from 768px to 375px with the list shown', async ({ page }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    const link = page.locator('.VPSidebar .api-sidebar-link.active');
    await link.focus();
    await expect(link).toBeFocused();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    // Past the drawer's own focus move on opening.
    await page.waitForTimeout(300);
    await expect(link).toBeFocused();
  });

  // The closed drawer hides the list, so focus must not go back to the list control that had it before the drawer
  // opened: it goes to the selected view button, which stays in view.
  for (const [way, close] of [
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    ['Close sidebar', (page: Page) => page.getByRole('button', { name: 'Close sidebar' }).click()],
  ] as const) {
    test(`closing a drawer that opened on narrowing with ${way} moves focus from the list to the rail`, async ({
      page,
    }) => {
      await open(page, 768);
      await turnOn(page);
      await explorerButton(page).click();
      await expect(sidebar(page)).toBeVisible();
      const link = page.locator('.VPSidebar .api-sidebar-link.active');
      await link.focus();
      await page.setViewportSize({ width: 375, height: HEIGHT });
      await expect(page.locator('.VPSidebar.open')).toBeVisible();
      await page.waitForTimeout(300);
      await expect(link).toBeFocused();
      await close(page);
      await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
      await expect(link).toBeHidden();
      await expect(railButton(page, 'services')).toBeFocused();
    });
  }
});

test.describe('focus mode below 960px: crossing 600px with focus on the page', () => {
  test('narrowing from 768px to 375px with focus on a link of the page opens no drawer and keeps the focus', async ({
    page,
  }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    const link = page.locator('.vp-doc a[href]:visible').first();
    await link.focus();
    await expect(link).toBeFocused();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    // The list closes to the rail: nothing covers the page the reader is on.
    await expect(html(page)).toHaveAttribute('data-explorer-collapsed', 'on');
    await expectRailBesidePage(page);
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
    await expect(link).toBeFocused();
    // The Explorer button still opens the drawer.
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
  });

  test('narrowing from 768px to 375px with focus on the Explorer button still carries the list into the drawer', async ({
    page,
  }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await expect(explorerButton(page)).toBeFocused();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
  });
});

test.describe('focus mode below 960px: Reorder mode in Favorites ends when the list is hidden', () => {
  const seeded = {
    [VIEW_KEY]: 'favorites',
    [FAVORITES_KEY]: JSON.stringify([
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
      { path: '/v2/docs/constructs.Construct', title: 'Construct' },
    ]),
  };
  const reorderButton = (page: Page) => sidebar(page).getByRole('button', { name: 'Reorder' });
  const reorderBar = (page: Page) => sidebar(page).getByRole('group', { name: 'Reorder favorites' });
  const enterReorder = async (page: Page) => {
    await reorderButton(page).click();
    await expect(reorderBar(page)).toBeVisible();
  };
  const expectReorderOff = async (page: Page) => {
    await expect(reorderBar(page)).toHaveCount(0);
    await expect(reorderButton(page)).toBeVisible();
  };

  test('at 768px turning focus mode on over the open drawer ends Reorder mode', async ({ page }) => {
    await open(page, 768, seeded);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await enterReorder(page);
    // The scrim covers the switch for a pointer; the keyboard still reaches it.
    await focusSwitch(page).focus();
    await page.keyboard.press('Space');
    await expect(html(page)).toHaveAttribute('data-focus-mode', 'on');
    await expectRailBesidePage(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await expectReorderOff(page);
  });

  test('at 768px collapsing the list column ends Reorder mode', async ({ page }) => {
    await open(page, 768, seeded);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await enterReorder(page);
    await explorerButton(page).click();
    await expectRailBesidePage(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await expectReorderOff(page);
  });

  test('at 375px closing the drawer ends Reorder mode', async ({ page }) => {
    await open(page, 375, seeded);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await enterReorder(page);
    // Escape belongs to the mode while it is on, so the drawer is closed with its button.
    await page.getByRole('button', { name: 'Close sidebar' }).click();
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expectReorderOff(page);
  });

  test('Reorder mode stays on when the shown list crosses 600px, wider and narrower', async ({ page }) => {
    await open(page, 375, seeded);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await enterReorder(page);
    // Wider: the open drawer becomes the column.
    await page.setViewportSize({ width: 768, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(sidebar(page)).toBeVisible();
    await expect(reorderBar(page)).toBeVisible();
    // Narrower: the column becomes the open drawer. Focus is in the list, so the drawer opens.
    await reorderBar(page).getByRole('button').first().focus();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(reorderBar(page)).toBeVisible();
  });

  test('narrowing below 600px with focus on the page hides the list and ends Reorder mode', async ({ page }) => {
    await open(page, 768, seeded);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await enterReorder(page);
    await page.locator('.vp-doc a[href]:visible').first().focus();
    await page.setViewportSize({ width: 375, height: HEIGHT });
    await expectRailBesidePage(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expectReorderOff(page);
  });

  test('at 768px turning focus mode off with the list column shown ends Reorder mode', async ({ page }) => {
    await open(page, 768, seeded);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await enterReorder(page);
    await focusSwitch(page).click();
    await expect(html(page)).not.toHaveAttribute('data-focus-mode', 'on');
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expectReorderOff(page);
  });

  // A tablet has no hover, so Reorder mode is offered from 960px too. Turned to portrait with focus mode off, its
  // list becomes the closed drawer, and the mode is on in the drawer when it opens.
  test.describe('on a touch screen with focus mode off', () => {
    test.use({ hasTouch: true, isMobile: true });

    test('narrowing from 1024px to 768px keeps Reorder mode on for the drawer', async ({ page }) => {
      await open(page, 1024, seeded);
      await enterReorder(page);
      await page.setViewportSize({ width: 768, height: HEIGHT });
      await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
      // Past the moment at which a list hidden in focus mode ends the mode.
      await page.waitForTimeout(300);
      await explorerButton(page).click();
      await expect(page.locator('.VPSidebar.open')).toBeVisible();
      await expect(reorderBar(page)).toBeVisible();
    });
  });
});

test.describe('focus mode below 960px: Enter in the filter', () => {
  const filter = (page: Page) => page.locator('.VPSidebar .nav-filter-input');

  test('at 768px with the list column shown, Enter opens the match and focus returns to the filter', async ({
    page,
  }) => {
    await open(page, 768);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(sidebar(page)).toBeVisible();
    await filter(page).fill('Topic');
    await filter(page).press('Enter');
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sns\.Topic/);
    // The column is still beside the page, so the next query can be typed at once.
    await expect(sidebar(page)).toBeVisible();
    await expect(filter(page)).toBeFocused();
    await expect(filter(page)).toHaveValue('');
  });

  test('at 375px in the drawer, Enter opens the match and focus does not stay in the closed drawer', async ({
    page,
  }) => {
    await open(page, 375);
    await turnOn(page);
    await explorerButton(page).click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await filter(page).fill('Topic');
    await filter(page).press('Enter');
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sns\.Topic/);
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(filter(page)).not.toBeFocused();
  });
});

// A zoomed browser window can be a fraction of a pixel wide, and a test viewport is set in whole pixels. So the page
// runs in a frame under CSS zoom, whose own window is the frame's width: 599.5px or 959.5px at zoom 2. A pointer does
// not land where it aims under that zoom, so the tests use the keyboard on each control.
async function openInFrame(page: Page, width: number): Promise<Frame> {
  await open(page, 1280);
  await page.evaluate(
    ([path, frameWidth]) => {
      const frame = document.createElement('iframe');
      frame.title = 'Zoomed window';
      frame.src = new URL(path as string, window.location.origin).href;
      frame.style.cssText = `display:block;border:0;max-width:none;zoom:2;width:${frameWidth}px;height:600px`;
      document.body.replaceChildren(frame);
    },
    [QUEUE_PAGE, width] as const,
  );
  const frame = (await (await page.locator('iframe').elementHandle())!.contentFrame())!;
  await frame.locator('.copy-markdown[data-ready]').waitFor();
  return frame;
}

// The frame's window is between two whole pixels when it matches neither the query that ends at the lower one nor
// the query that starts at the upper one.
async function expectBetween(frame: Frame, lower: number, upper: number) {
  expect(
    await frame.evaluate(
      ([below, above]) => [window.matchMedia(below).matches, window.matchMedia(above).matches],
      [`(max-width: ${lower}px)`, `(min-width: ${upper}px)`],
    ),
  ).toEqual([false, false]);
}

test.describe('a window 599.5px wide gets the full-width drawer', () => {
  const WIDTH = 599.5;

  async function openBetween(page: Page): Promise<Frame> {
    const frame = await openInFrame(page, WIDTH);
    await expectBetween(frame, 599, 600);
    return frame;
  }

  // The drawer covers the frame's window, its close button has focus, and Enter on it closes the drawer.
  async function expectFullWidthDrawer(frame: Frame) {
    const drawer = frame.locator('.VPSidebar.open');
    await expect(drawer).toBeVisible();
    // Outside focus mode the drawer slides in, so its left edge reaches 0 a moment after it opens.
    await expect
      .poll(() =>
        drawer.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return { x: rect.x, width: rect.width };
        }),
      )
      .toEqual({ x: 0, width: WIDTH });
    const close = frame.getByRole('button', { name: 'Close sidebar' });
    await expect(close).toBeVisible();
    await expect(close).toBeFocused();
    await close.press('Enter');
    await expect(frame.locator('.VPSidebar.open')).toHaveCount(0);
  }

  test('in focus mode the Explorer button opens the drawer over the window, with its close button', async ({ page }) => {
    const frame = await openBetween(page);
    await frame.getByRole('switch', { name: 'Focus mode' }).locator('visible=true').press('Enter');
    await expect(frame.locator('html')).toHaveAttribute('data-focus-mode', 'on');
    await frame.locator('.VPLocalNav .menu').press('Enter');
    await expectFullWidthDrawer(frame);
    await expect(frame.locator('html')).toHaveAttribute('data-focus-mode', 'on');
  });

  test('with focus mode off the Menu button opens the drawer over the window, with its close button', async ({ page }) => {
    const frame = await openBetween(page);
    await frame.locator('.VPLocalNav .menu').press('Enter');
    await expectFullWidthDrawer(frame);
  });
});

// Between 959px and 960px the CSS shows a rail tooltip under neither of its two queries, so the rail opens none.
test.describe('a window 959.5px wide shows no rail tooltip', () => {
  test('keyboard focus on a rail button of the open drawer opens no tooltip', async ({ page }) => {
    const frame = await openInFrame(page, 959.5);
    await expectBetween(frame, 959, 960);
    await frame.locator('.VPLocalNav .menu').press('Enter');
    await expect(frame.locator('.VPSidebar.open')).toBeVisible();
    const services = frame.locator('.ExplorerRail button[data-view="services"]');
    await services.focus();
    await services.press('Tab');
    await expect(frame.locator('.ExplorerRail button[data-view="framework"]')).toBeFocused();
    // Past the tick the rail waits before it reads whether it shows tooltips.
    await page.waitForTimeout(200);
    await expect(frame.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
  });
});

// Between 959px and 960px no focus mode rule of the CSS applies, so the list is the drawer with the rail inside it,
// as outside focus mode: the selected rail button has no part in opening or closing it.
test.describe('a window 959.5px wide in focus mode keeps the plain drawer', () => {
  test('the selected rail button of the open drawer carries no aria-expanded and does not close the drawer', async ({
    page,
  }) => {
    const frame = await openInFrame(page, 959.5);
    await expectBetween(frame, 959, 960);
    await frame.getByRole('switch', { name: 'Focus mode' }).locator('visible=true').press('Enter');
    await expect(frame.locator('html')).toHaveAttribute('data-focus-mode', 'on');
    await frame.locator('.VPLocalNav .menu').press('Enter');
    await expect(frame.locator('.VPSidebar.open')).toBeVisible();
    const services = frame.locator('.ExplorerRail button[data-view="services"]');
    await expect(services).toHaveAttribute('aria-pressed', 'true');
    await expect(services).not.toHaveAttribute('aria-expanded');
    await services.press('Enter');
    await expect(frame.locator('.VPSidebar.open')).toBeVisible();
    await expect(services).not.toHaveAttribute('aria-expanded');
  });
});
