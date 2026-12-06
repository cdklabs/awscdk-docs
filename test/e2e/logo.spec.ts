import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';

// The navbar logo is the two-color AWS logo as inline SVG: one source serves both color modes, so a cold load
// fetches no logo file and no CSS filter repaints it. Asserted on the network and on the rendered element.
test.describe('navbar logo: the two-color AWS logo, inline', () => {
  const title = (page: Page) => page.locator('.VPNavBarTitle > a.title');
  const logo = (page: Page) => title(page).locator('.nav-site-logo svg');

  const openIn = async (page: Page, theme: 'light' | 'dark', width = 1280) => {
    await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(TOPIC_PAGE);
    if (theme === 'dark') {
      await expect(page.locator('html')).toHaveClass(/dark/);
    } else {
      await expect(page.locator('html')).not.toHaveClass(/dark/);
    }
  };

  test('a cold load draws one decorative logo and fetches no logo file', async ({ page }) => {
    const logoRequests: string[] = [];
    page.on('request', (r) => {
      if (/logo/i.test(new URL(r.url()).pathname)) {
        logoRequests.push(r.url());
      }
    });
    await page.goto(TOPIC_PAGE, { waitUntil: 'networkidle' });

    await expect(logo(page)).toHaveCount(1);
    await expect(logo(page)).toBeVisible();
    await expect(title(page).locator('img')).toHaveCount(0);
    await expect(title(page).locator('.nav-site-logo')).toHaveAttribute('aria-hidden', 'true');
    // The link's hidden name says "AWS" once; the hidden logo adds no second one.
    await expect(title(page)).toHaveAccessibleName('AWS CDK Reference');
    expect(logoRequests).toEqual([]);
  });

  for (const [theme, wordmark] of [
    ['light', 'rgb(22, 29, 38)'],
    ['dark', 'rgb(255, 255, 255)'],
  ] as const) {
    test(`the wordmark is ${wordmark} and the smile is orange in ${theme} mode, with no filter`, async ({ page }) => {
      await openIn(page, theme);
      const painted = await logo(page).evaluate((svg) => {
        const fillOf = (part: string) => {
          const shapes = [...svg.querySelectorAll(`[data-rg-logo-part="${part}"] path`)];
          return shapes.map((shape) => getComputedStyle(shape).fill);
        };
        return {
          wordmark: fillOf('wordmark'),
          smile: fillOf('smile'),
          filters: [svg, svg.parentElement!].map((el) => getComputedStyle(el).filter),
        };
      });

      expect(painted.wordmark.length).toBeGreaterThan(0);
      expect(new Set(painted.wordmark)).toEqual(new Set([wordmark]));
      expect(painted.smile.length).toBeGreaterThan(0);
      expect(new Set(painted.smile)).toEqual(new Set(['rgb(255, 98, 0)']));
      expect(painted.filters).toEqual(['none', 'none']);
    });
  }

  for (const width of [1280, 414, 375, 320]) {
    test(`the logo is 57 by 35px with clear space around it at ${width}px`, async ({ page }) => {
      await openIn(page, 'light', width);
      const box = (await logo(page).boundingBox())!;
      expect(box.width).toBeCloseTo(57, 0);
      expect(box.height).toBeCloseTo(35, 0);

      // The 64px bar centers the 35px logo. The link's 1px bottom border splits the 29px left over 14 and 15.
      const bar = (await page.locator('.VPNavBar').boundingBox())!;
      expect(bar.height).toBe(64);
      const above = box.y - bar.y;
      const below = bar.y + bar.height - (box.y + box.height);
      expect(above + below).toBeCloseTo(29, 0);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(1);

      // Every other painted part of the row keeps 16px from the logo: the title label and the controls on
      // the right, and the edge of the window on the left.
      const neighbors = await page.evaluate(() => {
        const nodes = [
          document.querySelector('.VPNavBarTitle .nav-site-title-full'),
          ...document.querySelectorAll('.VPNavBar .content-body > *'),
        ];
        return nodes
          .filter((el): el is HTMLElement => el instanceof HTMLElement)
          .map((el) => ({ name: el.className.split(' ')[0] || el.tagName, box: el.getBoundingClientRect() }))
          .filter(({ box: b }) => b.width > 0 && b.height > 0)
          .map(({ name, box: b }) => ({ name, left: b.left }));
      });
      expect(neighbors.length).toBeGreaterThan(0);
      for (const neighbor of neighbors) {
        expect(neighbor.left - (box.x + box.width), `${neighbor.name} at ${width}px`).toBeGreaterThanOrEqual(16);
      }
      expect(box.x).toBeGreaterThanOrEqual(16);
    });
  }

  test('on a phone the home link is at least 44px high around the 35px logo', async ({ page }) => {
    await openIn(page, 'light', 375);
    const link = (await title(page).boundingBox())!;
    expect(Math.round(link.height)).toBeGreaterThanOrEqual(44);
    expect(Math.round(link.width)).toBeGreaterThanOrEqual(44);
    expect((await logo(page).boundingBox())!.height).toBeCloseTo(35, 0);
  });
});
