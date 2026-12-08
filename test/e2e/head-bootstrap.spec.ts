import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

// The inline scripts in every page's <head> re-apply stored choices before first paint. With every script bundle
// blocked the app never starts, so whatever is on <html> here can only have come from those inline scripts.
async function openWithoutBundles(page: Page, stored: Record<string, string>): Promise<void> {
  await page.route('**/*.js', (route) => route.abort());
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, stored);
  await page.goto(QUEUE_PAGE);
}

test.describe('pre-paint head scripts', () => {
  test('the app does not start when the bundles are blocked', async ({ page }) => {
    await openWithoutBundles(page, {});
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.evaluate(() => !('__VP_SITE_DATA__' in window))).toBe(true);
  });

  test('a stored code theme sets data-code-theme', async ({ page }) => {
    await openWithoutBundles(page, { 'cdk-docs-code-theme': 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-code-theme', 'dark');
  });

  test('a stored density sets data-density', async ({ page }) => {
    await openWithoutBundles(page, { 'cdk-docs-density': 'compact' });
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  });

  test('stored Spacious opens every member fold-out', async ({ page }) => {
    await openWithoutBundles(page, { 'cdk-docs-density': 'spacious' });
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    const foldouts = page.locator('details.member-disclosure');
    expect(await foldouts.count()).toBeGreaterThan(0);
    expect(await foldouts.evaluateAll((els) => els.filter((el) => !(el as HTMLDetailsElement).open).length)).toBe(0);
  });

  test('a stored collapsed Explorer list sets data-explorer-collapsed', async ({ page }) => {
    await openWithoutBundles(page, {
      'cdk-docs-explorer-preview': 'on',
      'cdk-docs-explorer-view': 'packages',
      'cdk-docs-explorer-collapsed': 'on',
    });
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
  });

  test('unknown stored values set nothing, and an unknown view falls back to Services', async ({ page }) => {
    await openWithoutBundles(page, {
      'cdk-docs-code-theme': 'sepia',
      'cdk-docs-density': 'cozy',
      'cdk-docs-explorer-preview': 'on',
      'cdk-docs-explorer-view': 'api',
    });
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-explorer-view', 'services');
    await expect(html).not.toHaveAttribute('data-code-theme');
    await expect(html).not.toHaveAttribute('data-density');
    await expect(html).not.toHaveAttribute('data-explorer-collapsed');
  });
});
