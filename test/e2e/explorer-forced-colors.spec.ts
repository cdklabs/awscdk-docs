import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const FAVORITES_KEY = 'cdk-docs:favourites';
const QUEUE_PATH = '/v2/docs/aws-cdk-lib.aws_sqs.Queue';

async function dismissConsent(page: Page) {
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

async function open(page: Page, stored: Record<string, string> = {}) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries as Record<string, string>)) window.localStorage.setItem(key, value);
  }, stored);
  await page.goto(QUEUE_PAGE);
  await dismissConsent(page);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });

const systemInk = (page: Page, name: 'ButtonText' | 'CanvasText' | 'LinkText') =>
  page.evaluate((color) => {
    const probe = document.createElement('span');
    probe.style.color = color;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);

const expectSystemInk = async (
  page: Page,
  locator: Locator,
  system: 'ButtonText' | 'CanvasText' | 'LinkText',
  what: string,
) => {
  const [ink, expected] = await Promise.all([
    locator.evaluate((el) => getComputedStyle(el).backgroundColor),
    systemInk(page, system),
  ]);
  expect(ink, `${what} paints in ${system}`).toBe(expected);
};

const expectInkOf = async (icon: Locator, text: Locator, what: string) => {
  const [ink, label] = await Promise.all([
    icon.evaluate((el) => getComputedStyle(el).backgroundColor),
    text.evaluate((el) => getComputedStyle(el).color),
  ]);
  expect(ink, `${what} paints in the text color beside it`).toBe(label);
};

test.describe('Explorer icons in forced colors', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the icons paint in their text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(rail(page)).toBeVisible();

    // A mask paints through background-color, which forced colors flattens to the canvas. Each glyph takes the
    // system color of the text beside it: ButtonText inside a button, CanvasText next to plain text.
    for (const name of ['Services', 'Framework', 'Packages', 'Favorites']) {
      const button = rail(page).getByRole('button', { name });
      await expectInkOf(button.locator('.explorer-rail-icon'), button.locator('.explorer-rail-label'), `${name} rail icon`);
    }
    await expectInkOf(page.locator('.nav-filter-icon'), page.locator('.nav-filter-input'), 'the search icon');
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon');
    await expectSystemInk(page, page.locator('.filter-settings-glyph'), 'ButtonText', 'the Filter settings icon');
    const locate = rail(page).getByRole('button', { name: 'Locate current page' });
    await expectSystemInk(page, locate.locator('.explorer-rail-icon'), 'ButtonText', 'the Locate current page icon');

    // The clear glyph only renders once the filter has text.
    await page.locator('.nav-filter-input').fill('queue');
    await expect(page.locator('.nav-filter-clear-glyph')).toBeVisible();
    await expectSystemInk(page, page.locator('.nav-filter-clear-glyph'), 'ButtonText', 'the clear icon');

    // The settings gear and the theme picker glyphs live in the nav panel.
    await page.locator('.VPNavBar .settings-trigger').click();
    const panel = page.locator('#settings-menu-panel');
    await expect(panel).toBeVisible();
    await expectSystemInk(page, page.locator('.settings-gear'), 'ButtonText', 'the settings gear');
    const panelIcons = panel.locator('.theme-picker-icon');
    await expect(panelIcons.first()).toBeVisible();
    for (const icon of await panelIcons.all()) {
      await expectSystemInk(page, icon, 'ButtonText', 'a theme picker icon');
    }

    // The floating control appears once the page is scrolled.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const backToTop = page.getByRole('button', { name: 'Back to top' });
    await expect(backToTop).toBeVisible();
    await expectSystemInk(page, backToTop.locator('.back-to-top-glyph'), 'ButtonText', 'the back-to-top icon');

    // The same system colors hold in a dark forced-colors theme.
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
    for (const name of ['Services', 'Framework', 'Packages', 'Favorites']) {
      const button = rail(page).getByRole('button', { name });
      await expectInkOf(button.locator('.explorer-rail-icon'), button.locator('.explorer-rail-label'), `${name} rail icon`);
    }
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon in dark forced colors');
  });

  test('the filter history icon paints in its text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on', 'cdk-docs-explorer-filter-history': '["Queue"]' });
    const glyph = page.locator('.nav-filter-history-glyph');
    await expect(glyph).toBeVisible();
    await expectSystemInk(page, glyph, 'CanvasText', 'the filter history icon');
    await expectInkOf(glyph, page.locator('.nav-filter-history-hint'), 'the filter history icon');
  });

  test('the phone Explorer button compass follows its label', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const icon = page.locator('.VPLocalNav .menu-glyph');
    await expect(icon).toBeVisible();
    await expectSystemInk(page, icon, 'ButtonText', 'the Explorer button compass');

    // The phone nav screen renders the theme picker without group labels, so its decorative code glyph is visible.
    await page.locator('.VPNavBarHamburger').click();
    const screen = page.locator('.VPNavScreen');
    await expect(screen).toBeVisible();
    const groupGlyph = screen.locator('.theme-picker-group-glyph');
    await expect(groupGlyph).toBeVisible();
    await expectSystemInk(page, groupGlyph, 'CanvasText', 'the phone theme picker group glyph');
    const phoneIcons = screen.locator('.theme-picker-icon');
    await expect(phoneIcons.first()).toBeVisible();
    for (const pickerIcon of await phoneIcons.all()) {
      await expectSystemInk(page, pickerIcon, 'ButtonText', 'a phone theme picker icon');
    }
  });

  test('the Close Explorer icon follows its button text and keeps its focus outline', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').focus();
    await page.keyboard.press('Enter');
    const close = page.getByRole('button', { name: 'Close Explorer' });
    const glyph = close.locator('.explorer-rail-icon');
    await expect(close).toBeFocused();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      await expect(glyph).toBeVisible();
      await expectInkOf(glyph, close, `the close icon in ${colorScheme} forced colors`);
      await expectSystemInk(page, glyph, 'ButtonText', `the close icon in ${colorScheme} forced colors`);
      await expect(close).toHaveCSS('outline-style', 'solid');
      await expect(close).toHaveCSS('outline-width', '2px');
    }
  });

  test('the filter and Locate icons keep their ink with the preview off', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await expect(page.locator('.nav-filter-icon'), 'the search icon renders with the preview off').toBeVisible();
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon with the preview off');
    await expect(page.locator('.jump-to-current-glyph'), 'the Locate icon renders with the preview off').toBeVisible();
    await expectSystemInk(page, page.locator('.jump-to-current-glyph'), 'ButtonText', 'the Locate icon with the preview off');
  });

  test('the sidebar caret, Copy Markdown and Favorites icons keep their ink with the preview off', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [FAVORITES_KEY]: JSON.stringify([{ path: QUEUE_PATH, title: 'Queue' }]) });
    const caretInk = await page
      .locator('.api-sidebar-group .api-sidebar-caret')
      .first()
      .evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
    expect(caretInk, 'the sidebar caret paints in CanvasText').toBe(await systemInk(page, 'CanvasText'));

    const options = page.getByRole('button', { name: 'More Markdown options' });
    await expectSystemInk(page, options.locator('.glyph'), 'ButtonText', 'the Copy Markdown caret');

    // The star is lucide's inline svg: an outline in the button's text color, filled with it once starred.
    const star = page.locator('.type-header-row .favorite-star-button');
    const paint = () =>
      star.locator('.favorite-star-icon svg').evaluate((svg) => {
        const style = getComputedStyle(svg);
        return { fill: style.fill, stroke: style.stroke };
      });
    // This page is already a favorite.
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    const starred = await paint();
    expect(starred.stroke, 'the star paints in ButtonText').toBe(await systemInk(page, 'ButtonText'));
    expect(starred.fill, 'the starred star is filled in its stroke color').toBe(starred.stroke);
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    expect((await paint()).fill, 'the unstarred star is an outline').toBe('none');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await options.click();
    await expectSystemInk(page, page.locator('.copy-markdown-external'), 'LinkText', 'the new-tab arrow');
    await page.keyboard.press('Escape');

    const toggle = page.locator('.favorites-toggle');
    await toggle.click();
    await expectSystemInk(page, toggle.locator('.favorites-heading-star'), 'ButtonText', 'the Favorites heading star');
    await expectSystemInk(page, page.locator('.favorites-section .glyph-remove'), 'ButtonText', 'the remove x');
  });

  test('the Favorites view plus, x and menu marks keep their ink', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, {
      [PREVIEW_KEY]: 'on',
      [VIEW_KEY]: 'favorites',
      [FAVORITES_KEY]: JSON.stringify([{ path: QUEUE_PATH, title: 'Queue' }]),
    });
    const view = page.locator('.favorites-section');
    await expectSystemInk(page, view.locator('.glyph-plus'), 'ButtonText', 'the New group plus');
    const row = view.locator('.favorites-item').first();
    await row.hover();
    await expectSystemInk(page, row.locator('.glyph-remove'), 'ButtonText', 'the row x');
    await row.getByRole('button', { name: /^Actions for / }).click();
    await expectSystemInk(page, row.locator('.glyph-submenu'), 'ButtonText', 'the Move to group chevron');
    await row.getByRole('menuitem', { name: 'Move to group…' }).click();
    await expectSystemInk(page, row.locator('.glyph-check'), 'ButtonText', 'the current group check');
    await expectSystemInk(page, row.locator('.glyph-back'), 'ButtonText', 'the Back chevron');
  });
});
