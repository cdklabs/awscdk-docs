import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';

// The skip link: the first Tab stop on every page shows a "Skip to content" link, and following it takes keyboard
// focus past the navbar and the sidebar, so the next Tab lands in the page content.
test.describe('skip to content', () => {
  const PAGES = [
    ['the home page', '/'],
    ['a type page', TOPIC_PAGE],
    ['the 404 page', '/v2/docs/aws-cdk-lib.aws_s3.NoSuchThing'],
  ] as const;
  const VIEWPORTS = [
    ['wide', { width: 1280, height: 900 }],
    ['phone', { width: 375, height: 760 }],
  ] as const;

  const skipLink = (page: Page) => page.getByRole('link', { name: 'Skip to content' });

  for (const [viewportName, viewport] of VIEWPORTS) {
    for (const [pageName, path] of PAGES) {
      test(`on ${pageName} (${viewportName}), the first Tab shows it and it skips the navigation`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(path);
        const link = skipLink(page);
        // The 404 response carries no layout of its own: the client draws it, skip link included.
        await expect(link).toBeAttached();
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        // Hidden until focused, then drawn on screen.
        const box = await link.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThan(1);
        expect(box!.height).toBeGreaterThan(1);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);

        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#VPContent$/);
        await page.keyboard.press('Tab');
        // The control the next Tab reaches is inside the page content, not in the navbar or the sidebar.
        await expect
          .poll(() => page.evaluate(() => {
            const focused = document.activeElement;
            const content = document.getElementById('VPContent');
            // Enter focuses the content container itself, so only a control inside it shows the Tab moved on.
            return focused !== null && focused !== content && !!content?.contains(focused);
          }))
          .toBe(true);
      });
    }
  }
});
