import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

// The Explorer's Filter settings: the button beside the filter box, its menu and sheet, and what the settings do to
// the Services, Framework and Packages lists.
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';

async function open(page: Page, stored: Record<string, string> = {}, path = QUEUE_PAGE) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
  }, stored);
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const button = (page: Page) => page.getByRole('button', { name: /^Filter settings/ });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Filter settings' });

test.describe('Filter settings on desktop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the button sits right of the filter box in the three list views only', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await expect(button(page)).toBeVisible();
    const box = (await page.locator('.nav-filter-box').boundingBox())!;
    const own = (await button(page).boundingBox())!;
    expect([own.width, own.height]).toEqual([40, 40]);
    expect(Math.round(own.x - (box.x + box.width))).toBe(8);
    for (const view of ['Framework', 'Packages']) {
      await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: view }).click();
      await expect(button(page)).toBeVisible();
    }
    await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: 'Favorites' }).click();
    await expect(button(page)).toHaveCount(0);
  });

  test('the preview-off sidebar has no Filter settings button', async ({ page }) => {
    await open(page);
    await expect(page.locator('.nav-filter-box')).toBeVisible();
    await expect(button(page)).toHaveCount(0);
  });

  test('the menu opens and closes from the keyboard, and a change shows on the button and in the footer', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    // On desktop focus stays on the button.
    await expect(button(page)).toBeFocused();
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeChecked();
    await expect(menu(page).getByRole('checkbox', { name: /^Show experimental/ })).toBeChecked();
    await expect(menu(page).getByText('All defaults')).toBeVisible();
    await expect(menu(page).getByRole('button', { name: 'Reset to defaults' })).toHaveAttribute('aria-disabled', 'true');
    // Every row starts with Show.
    const labels = await menu(page).locator('.filter-settings-label').allTextContents();
    expect(labels.every((label) => label.startsWith('Show'))).toBe(true);
    // Arrow keys move the radio selection.
    await menu(page).getByRole('radio', { name: /^Show all/ }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('radio', { name: /^Show only L2s/ })).toBeChecked();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 1 changed');
    await expect(menu(page).getByText('1 changed', { exact: true })).toBeVisible();
    // Space toggles a checkbox.
    await menu(page).getByRole('checkbox', { name: /^Show deprecated/ }).focus();
    await page.keyboard.press('Space');
    await expect(button(page)).toHaveAccessibleName('Filter settings, 2 changed');
    // Escape closes and returns focus to the button.
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toBeFocused();
    // The settings survive a reload.
    await page.reload();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 2 changed');
    expect(JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), SETTINGS_KEY))!)).toEqual({
      constructs: 'l2',
      deprecated: true,
      experimental: true,
      helperTypes: false,
    });
    // Reset brings back the defaults.
    await button(page).click();
    await menu(page).getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(button(page)).toHaveAccessibleName('Filter settings');
    // A click outside closes the menu.
    await page.locator('main').click({ position: { x: 10, y: 10 } });
    await expect(menu(page)).toBeHidden();
  });

  test('a malformed stored value means the defaults', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', [SETTINGS_KEY]: '{oops' });
    await expect(button(page)).toHaveAccessibleName('Filter settings');
  });
});

test.describe('Filter settings on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the menu is a modal bottom sheet with 48px rows and Done', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    const own = (await button(page).boundingBox())!;
    expect([own.width, own.height]).toEqual([40, 40]);
    await button(page).click();
    await expect(menu(page)).toHaveAttribute('aria-modal', 'true');
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeFocused();
    const sheet = (await menu(page).boundingBox())!;
    expect(Math.round(sheet.y + sheet.height)).toBe(760);
    const row = (await menu(page).locator('.filter-settings-option').first().boundingBox())!;
    expect(row.height).toBeGreaterThanOrEqual(48);
    expect(await page.locator('.VPSidebar').evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    const done = menu(page).getByRole('button', { name: 'Done' });
    expect((await done.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await done.click();
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toBeFocused();
    expect(await page.locator('.VPSidebar').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
  });
});
