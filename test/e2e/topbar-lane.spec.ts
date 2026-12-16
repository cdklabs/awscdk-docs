import { chromium, expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE, SKILLS_PAGE } from './fixture.js';

// The top bar is one solid surface: the title lane ends where the content row starts, so no strip of the page shows
// between them. A classic scrollbar takes room from the page but not from `100vw`, so the lane and the row are
// measured with a classic scrollbar (Playwright hides it by default) and with an overlay one, with the Explorer
// preview on and off.

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const WIDTHS = [1280, 1440, 1600, 1920, 2560];

async function open(page: Page, width: number, path: string, preview: boolean) {
  await page.setViewportSize({ width, height: 800 });
  if (preview) await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(path);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

/** The content row's left edge minus the title lane's right edge. */
const laneGap = (page: Page) =>
  page.evaluate(() => {
    const lane = document.querySelector('.VPNavBar > .wrapper > .container > .title')!;
    const row = document.querySelector('.VPNavBar .content-body')!;
    return row.getBoundingClientRect().left - lane.getBoundingClientRect().right;
  });

async function expectNoGap(page: Page, path: string, preview: boolean, explorer: boolean) {
  const toggle = page.locator('.explorer-rail-toggle');
  for (const width of WIDTHS) {
    await open(page, width, path, preview);
    if (explorer) {
      // The collapsed state is remembered, so the next width starts closed.
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
    expect(await laneGap(page), `${width}px`).toBe(0);
    if (explorer) {
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(await laneGap(page), `${width}px, Explorer closed`).toBe(0);
    }
  }
}

/** A page in a Chromium that keeps its scrollbars, which the suite's browser hides. */
async function classicPage(baseURL: string | undefined) {
  const browser = await chromium.launch({
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--host-resolver-rules=MAP docs.aws.amazon.com ~NOTFOUND'],
  });
  const page = await (await browser.newContext({ baseURL })).newPage();
  return { page, close: () => browser.close() };
}

for (const scrollbar of ['classic', 'overlay']) {
  for (const preview of [true, false]) {
    test.describe(`with ${scrollbar} scrollbars and the Explorer preview ${preview ? 'on' : 'off'}`, () => {
      for (const { name, path, explorer } of [
        // The collapse button only exists while the preview is on.
        { name: 'on a reference page', path: QUEUE_PAGE, explorer: preview },
        { name: 'on a page without a sidebar', path: SKILLS_PAGE, explorer: false },
      ]) {
        const title = `the title lane ends where the content row starts ${name}${explorer ? ', Explorer open and closed' : ''}`;
        test(title, async ({ page: overlay, baseURL }) => {
          const classic = scrollbar === 'classic' ? await classicPage(baseURL) : undefined;
          try {
            const page = classic?.page ?? overlay;
            if (classic) {
              await open(page, 1920, path, preview);
              expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(0);
            }
            await expectNoGap(page, path, preview, explorer);
          } finally {
            await classic?.close();
          }
        });
      }
    });
  }
}
