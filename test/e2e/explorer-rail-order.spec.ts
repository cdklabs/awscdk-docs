import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const FAVORITES_KEY = 'cdk-docs:favourites';
// Rail order, top to bottom. A divider sits between Favorites and the views that browse the library.
const VIEWS = ['Favorites', 'Services', 'Framework', 'Packages', 'Related'];

async function open(page: Page) {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(QUEUE_PAGE);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

async function openDrawerRail(page: Page) {
  await open(page);
  await page.locator('.VPLocalNav button.menu').click();
  await expect(rail(page)).toBeVisible();
  // The drawer slides in with a transform, which carries the fixed rail with it until the slide ends.
  await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const view = (page: Page, name: string) => rail(page).getByRole('button', { name, exact: true });
const toggle = (page: Page) => rail(page).locator('.explorer-rail-toggle');
const divider = (page: Page) => rail(page).locator('.explorer-rail-divider');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

// The rail's shown children in document order: each button by its name, each divider as `divider`. The bottom group
// holds the collapse toggle from 960px and Close Explorer below that; the other one has no box.
const order = (page: Page) =>
  rail(page).evaluate((el) =>
    [...el.querySelectorAll('.explorer-rail-button, .explorer-rail-divider, .explorer-rail-end')]
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => {
        if (node.classList.contains('explorer-rail-divider')) return 'divider';
        if (node.classList.contains('explorer-rail-end')) return 'end';
        return node.querySelector('.explorer-rail-label')!.textContent!.trim();
      }),
  );

// The space between the divider's line and the buttons above and below it.
async function spaceAround(page: Page) {
  const line = await boxOf(divider(page));
  const above = await boxOf(view(page, 'Favorites'));
  const below = await boxOf(view(page, 'Services'));
  return { above: line.y - (above.y + above.height), below: below.y - (line.y + line.height) };
}

test.describe('explorer rail order from 960px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the rail reads Favorites, a divider, Services, Framework, Packages, Related, then Locate current page and Collapse at the bottom', async ({
    page,
  }) => {
    await open(page);
    expect(await order(page)).toEqual([
      'Favorites', 'divider', 'Services', 'Framework', 'Packages', 'Related', 'end', 'Locate current page', 'Collapse',
    ]);
    await expect(rail(page).locator('.explorer-rail-button[data-view]')).toHaveCount(5);

    const tops: Record<string, number> = {};
    for (const name of VIEWS) tops[name] = (await boxOf(view(page, name))).y;
    expect(tops).toEqual({ Favorites: 72, Services: 129, Framework: 173, Packages: 217, Related: 261 });
    expect(await boxOf(toggle(page))).toMatchObject({ y: 752, width: 40, height: 40 });
    expect(await boxOf(rail(page).getByRole('button', { name: 'Locate current page' }))).toMatchObject({
      y: 704,
      width: 40,
      height: 40,
    });
    for (const name of VIEWS) expect(await boxOf(view(page, name)), name).toMatchObject({ width: 40, height: 40 });
  });

  test('the divider under Favorites is a 32px line with 8px above and below, the same line as above Collapse', async ({
    page,
  }) => {
    await open(page);
    // Centered on the 48px rail: it stops 8px short of each edge.
    expect(await boxOf(divider(page))).toEqual({ x: 8, y: 120, width: 32, height: 1 });
    expect(await spaceAround(page)).toEqual({ above: 8, below: 8 });
    await expect(divider(page)).toHaveCount(1);
    await expect(divider(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(divider(page)).toHaveCSS('border-top-width', '1px');
    await expect(divider(page)).toHaveCSS('border-top-style', 'solid');

    const lines = await rail(page).evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--vp-c-divider)';
      el.append(probe);
      const token = getComputedStyle(probe).color;
      probe.remove();
      const end = el.querySelector('.explorer-rail-end')!;
      const lower = getComputedStyle(end, '::before');
      const upper = getComputedStyle(el.querySelector('.explorer-rail-divider')!);
      return {
        token,
        upper: upper.borderTopColor,
        lower: lower.borderTopColor,
        lowerWidth: lower.width,
        lowerLine: `${lower.borderTopWidth} ${lower.borderTopStyle}`,
        // The lower line is the first thing in the end block, after the block's top padding.
        lowerY: end.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(end).paddingTop),
      };
    });
    expect(lines.upper).toBe(lines.token);
    expect(lines.lower).toBe(lines.token);
    expect(lines.lowerWidth).toBe('32px');
    expect(lines.lowerLine).toBe('1px solid');
    expect(lines.lowerY).toBe(695);
  });

  test('in forced colors both dividers keep their 1px line', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await expect(divider(page)).toBeVisible();
    expect(await boxOf(divider(page))).toMatchObject({ width: 32, height: 1 });
    const lines = await rail(page).evaluate((el) => {
      const upper = getComputedStyle(el.querySelector('.explorer-rail-divider')!);
      const lower = getComputedStyle(el.querySelector('.explorer-rail-end')!, '::before');
      const probe = document.createElement('span');
      probe.style.cssText = 'forced-color-adjust:none;color:Canvas';
      el.append(probe);
      const canvas = getComputedStyle(probe).color;
      probe.remove();
      return {
        canvas,
        upper: `${upper.borderTopWidth} ${upper.borderTopStyle}`,
        upperColor: upper.borderTopColor,
        lower: `${lower.borderTopWidth} ${lower.borderTopStyle}`,
        lowerColor: lower.borderTopColor,
      };
    });
    expect(lines.upper).toBe('1px solid');
    expect(lines.lower).toBe('1px solid');
    // A border takes a system color that differs from the canvas, so the line shows.
    expect(lines.upperColor).not.toBe(lines.canvas);
    expect(lines.lowerColor).toBe(lines.upperColor);
  });

  test('Favorites is the first button and stays a view: pressed, selected and marked when picked', async ({ page }) => {
    await open(page);
    const favorites = view(page, 'Favorites');
    await expect(favorites).toHaveAttribute('aria-pressed', 'false');
    await favorites.click();
    await expect(favorites).toHaveAttribute('aria-pressed', 'true');
    await expect(favorites).toHaveClass(/\bselected\b/);
    for (const name of VIEWS.slice(1)) await expect(view(page, name)).toHaveAttribute('aria-pressed', 'false');
    const marker = await favorites.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { content: style.content, width: style.width };
    });
    expect(marker).toEqual({ content: '""', width: '3px' });
    // Picking it moves nothing.
    expect((await boxOf(favorites)).y).toBe(72);
    expect((await boxOf(view(page, 'Services'))).y).toBe(129);
  });

  test('hovering Favorites shows its name in a tooltip, with the divider after it', async ({ page }) => {
    await open(page);
    await view(page, 'Favorites').hover();
    const tip = page.locator('.explorer-rail-tooltip:popover-open');
    await expect(tip).toHaveText('Favorites');
    // The tooltip sits between the button and the divider in the markup.
    expect(await tip.evaluate((el) => el.nextElementSibling?.className)).toBe('explorer-rail-divider');
  });

  test('Tab goes Favorites, Services, Framework, Packages, Related, Locate, Collapse, and never stops on the divider', async ({
    page,
  }) => {
    await open(page);
    await view(page, 'Favorites').focus();
    for (const name of [...VIEWS.slice(1), 'Locate current page']) {
      await page.keyboard.press('Tab');
      await expect(view(page, name)).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(toggle(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(view(page, 'Locate current page')).toBeFocused();
    for (const name of [...VIEWS].reverse()) {
      await page.keyboard.press('Shift+Tab');
      await expect(view(page, name)).toBeFocused();
    }
    expect(await divider(page).evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
  });

  test('no rail button shows a badge or a count, in any view, with or without a typed filter', async ({ page }) => {
    // Two starred pages, so Favorites has a total it could show.
    await page.addInitScript(
      ([key, starred]) => window.localStorage.setItem(key, starred),
      [
        FAVORITES_KEY,
        JSON.stringify([
          { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
          { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
        ]),
      ],
    );
    await open(page);
    // Each button holds its icon and its name, and nothing else.
    const contents = () =>
      rail(page).evaluate((el) =>
        [...el.querySelectorAll('.explorer-rail-button')].filter((button) => button.getClientRects().length > 0).map((button) => ({
          text: button.textContent!.trim(),
          children: [...button.children].map((child) => child.className.replace(/\s*glyph-\S+/, '')),
        })),
      );
    const plain = [...VIEWS, 'Locate current page', 'Collapse'].map((text) => ({
      text,
      children: ['glyph explorer-rail-icon', 'explorer-rail-label'],
    }));
    await view(page, 'Favorites').click();
    await expect(page.locator('.favorites-section .favorites-link')).toHaveCount(2);
    expect(await contents(), 'Favorites').toEqual(plain.filter((button) => button.text !== 'Locate current page'));
    // The views that browse the library have the filter; Favorites has none.
    const filter = page.locator('.VPSidebar .nav-filter-input');
    for (const name of VIEWS.slice(1)) {
      await view(page, name).click();
      await expect(view(page, name)).toHaveAttribute('aria-pressed', 'true');
      // The Related view lists no row of the page, so it has no Locate button.
      const shown = name === 'Related' ? plain.filter((button) => button.text !== 'Locate current page') : plain;
      expect(await contents(), name).toEqual(shown);
      await filter.fill('queue');
      await expect(filter).toHaveValue('queue');
      expect(await contents(), `${name}, filtered`).toEqual(shown);
      await filter.fill('');
    }
  });

  test('the rail fits at 1280x414, and below 400px of height the divider keeps 4px above and below', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 414 });
    await open(page);
    expect(await spaceAround(page)).toEqual({ above: 8, below: 8 });
    expect(await rail(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 413 });
    expect(await rail(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 399 });
    expect(await spaceAround(page)).toEqual({ above: 4, below: 4 });
  });
});

test.describe('explorer rail order below 960px', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the drawer rail reads Favorites, a divider, Services, Framework, Packages, Related, then Locate current page and Close Explorer', async ({
    page,
  }) => {
    await openDrawerRail(page);
    expect(await order(page)).toEqual([
      'Favorites', 'divider', 'Services', 'Framework', 'Packages', 'Related', 'end', 'Locate current page', 'Close Explorer',
    ]);
    await expect(toggle(page)).toBeHidden();
    const top = (await boxOf(rail(page))).y;
    const tops: Record<string, number> = {};
    for (const name of VIEWS) tops[name] = (await boxOf(view(page, name))).y - top;
    expect(tops).toEqual({ Favorites: 8, Services: 65, Framework: 109, Packages: 153, Related: 197 });
    for (const name of VIEWS) {
      expect(await boxOf(view(page, name)), name).toMatchObject({ x: 4, width: 40, height: 40 });
    }
    // 32px wide and centered on the buttons, as on the desktop rail.
    const line = await boxOf(divider(page));
    expect({ ...line, y: line.y - top }).toEqual({ x: 8, y: 56, width: 32, height: 1 });
    const favorites = await boxOf(view(page, 'Favorites'));
    expect(line.x + line.width / 2).toBe(favorites.x + favorites.width / 2);
    expect(await spaceAround(page)).toEqual({ above: 8, below: 8 });
  });

  test('in the drawer Tab runs from Favorites to Related in rail order, then Locate current page, Close Explorer and the filter', async ({
    page,
  }) => {
    await openDrawerRail(page);
    await view(page, 'Favorites').focus();
    for (const name of [...VIEWS.slice(1), 'Locate current page', 'Close Explorer']) {
      await page.keyboard.press('Tab');
      await expect(view(page, name)).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();
  });

  test('below 400px of height the divider keeps 4px above and below, and the rail fits down to 342px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 384, height: 342 });
    await openDrawerRail(page);
    expect(await spaceAround(page)).toEqual({ above: 4, below: 4 });
    for (const name of VIEWS) expect((await boxOf(view(page, name))).height, name).toBe(40);
    expect(await rail(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    // One pixel less and the rail scrolls: five 40px buttons, the divider, Locate current page and Close Explorer
    // under its line need 342px.
    await page.setViewportSize({ width: 384, height: 341 });
    expect(await rail(page).evaluate((el) => ({ needs: el.scrollHeight, has: el.clientHeight }))).toEqual({
      needs: 342,
      has: 341,
    });
  });
});
