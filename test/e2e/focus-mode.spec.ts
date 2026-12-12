import { expect, test, type Locator, type Page } from '@playwright/test';
import { CONSTRUCT_LIBRARY_PAGE, TOPIC_PAGE, QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';
const VIEW_KEY = 'cdk-docs-explorer-view';

async function open(page: Page, path = QUEUE_PAGE, preview = true) {
  if (preview) await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(path);
  // The switch and the rail are server-rendered, so a click before hydration hits no handler. Copy Markdown sets
  // `data-ready` in onMounted, which marks the page as hydrated.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

// Follow an in-site link to a doc page whose header row has no chips, as a client-side navigation.
async function goToPageWithoutChips(page: Page) {
  const file = CONSTRUCT_LIBRARY_PAGE.split('/').pop()!;
  await page.evaluate((name) => {
    const link = document.createElement('a');
    link.href = new URL(name, window.location.href).pathname;
    link.id = 'to-plain-doc';
    link.textContent = 'Construct Library';
    document.querySelector('.vp-doc')!.prepend(link);
  }, file);
  await page.locator('#to-plain-doc').click();
  await expect(page).toHaveURL(new RegExp(`${CONSTRUCT_LIBRARY_PAGE.replace(/\./g, '\\.')}$`));
  await expect(page.locator('.vp-doc h1').first()).toBeVisible();
  await expect(page.locator('.type-header-row')).toHaveCount(1);
  await expect(page.locator('.type-header-row .type-chip')).toHaveCount(0);
}

const focusSwitch = (page: Page) => page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true');
const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const collapsed = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-explorer-collapsed'));
const column = (page: Page) => page.locator('.VPDoc .content-container');

// Breadcrumb, title and chip row: their boxes, which the switch must not change.
async function headerBoxes(page: Page) {
  return {
    breadcrumb: await boxOf(page.locator('.type-breadcrumb')),
    title: await boxOf(page.locator('.vp-doc h1').first()),
    chips: await boxOf(page.locator('.type-header-row').first()),
  };
}

test.describe('focus mode switch placement', () => {
  for (const path of [QUEUE_PAGE, TOPIC_PAGE]) {
    for (const width of [375, 600, 960, 1024, 1280, 1440, 1920]) {
      test(`${path} at ${width}px: the header keeps its size and does not wrap`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page, path);
        await expect(focusSwitch(page)).toHaveCount(1);
        const withSwitch = await headerBoxes(page);
        // The same page without the switch.
        await page.evaluate(() => document.querySelectorAll('.focus-mode-row').forEach((row) => row.remove()));
        const without = await headerBoxes(page);
        for (const key of ['breadcrumb', 'title', 'chips'] as const) {
          expect(withSwitch[key].width, `${key} width`).toBe(without[key].width);
          expect(withSwitch[key].height, `${key} height`).toBe(without[key].height);
          if (width >= 1280) expect(withSwitch[key], `${key} position`).toEqual(without[key]);
        }
      });
    }
  }

  test('from 1280px the switch is a 32px row 8px above "On this page"', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const row = page.locator('.focus-mode-aside');
    const title = page.locator('.VPDocAsideOutline .outline-title');
    const rowBox = await boxOf(row);
    expect(rowBox.height).toBe(40);
    expect((await boxOf(title)).y).toBe(rowBox.y + 40);
    await expect(page.locator('.focus-mode-strip')).toBeHidden();
  });

  test('below 1280px the switch is in a 40px strip under the "On this page" bar', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await open(page);
    const bar = await boxOf(page.locator('.VPLocalNav'));
    const strip = await boxOf(page.locator('.focus-mode-strip'));
    expect(strip.height).toBe(40);
    expect(strip.y).toBe(bar.y + bar.height);
    const track = await boxOf(focusSwitch(page).locator('.focus-mode-track'));
    expect(track.x).toBe(strip.x + 24);
    expect(track.y + track.height / 2).toBe(strip.y + strip.height / 2 - 0.5);
  });

  test('the switch is a named 24x16px control with a 44x44px hit area, reachable by Tab and toggled by Space', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const control = focusSwitch(page);
    await expect(control).toHaveAttribute('aria-checked', 'false');
    const track = await boxOf(control.locator('.focus-mode-track'));
    expect({ width: track.width, height: track.height }).toEqual({ width: 24, height: 16 });
    const hit = await control.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { width: parseFloat(style.width), height: parseFloat(style.height) };
    });
    expect(hit.width).toBeGreaterThanOrEqual(44);
    expect(hit.height).toBeGreaterThanOrEqual(44);
    for (let presses = 0; presses < 400; presses++) {
      await page.keyboard.press('Tab');
      if (await control.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(control).toBeFocused();
    await page.keyboard.press('Space');
    await expect(control).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('focus mode on a desktop', () => {
  for (const [width, height] of [
    [1280, 800],
    [1920, 1080],
  ]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${width}x${height} ${scheme}: hides the top bar and the footer, collapses the list, keeps the rest`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        await open(page);
        await focusSwitch(page).click();
        await expect(focusSwitch(page)).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('.VPNav')).toBeHidden();
        await expect(page.locator('.site-footer')).toBeHidden();
        expect(await collapsed(page)).toBe('on');
        await expect(rail(page)).toBeVisible();
        await expect(page.locator('.VPDocAsideOutline .outline-title')).toBeVisible();
        expect(await boxOf(rail(page))).toEqual({ x: 0, y: 0, width: 48, height });
        // The rail's first button sits 8px from the top of the window.
        expect((await boxOf(rail(page).getByRole('button').first())).y).toBe(8);
      });
    }
  }

  for (const [width, x, columnWidth] of [
    [1280, 112, 848],
    [1440, 120, 992],
    [1920, 360, 992],
  ]) {
    test(`at ${width}px the column is ${columnWidth}px wide at x=${x} and running text is at most 784px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      await focusSwitch(page).click();
      const box = await boxOf(column(page));
      expect({ x: box.x, width: box.width }).toEqual({ x, width: columnWidth });
      // At 1920px the 1344px container keeps the outline beside the text, 48px after the column, not at the edge.
      if (width === 1920) {
        expect((await boxOf(page.locator('.VPDoc .aside'))).x).toBe(1400);
        expect((await boxOf(page.locator('.VPDocAsideOutline'))).x).toBe(1432);
      }
      const prose = await boxOf(page.locator('.vp-doc > [data-pagefind-body] > p').first());
      expect(prose.width).toBeLessThanOrEqual(784);
      // Member descriptions in the property and method rows are running text too, including the parameter list
      // inside a closed disclosure.
      const disclosure = page.locator('details.member-disclosure:has(.member-details > ul)').locator('visible=true').first();
      await disclosure.locator('summary').click();
      const texts = {
        '.member-summary': page.locator('.member-summary').locator('visible=true').first(),
        '.member-extra > p': page.locator('.member-extra > p').locator('visible=true').first(),
        '.member-details > ul': disclosure.locator('.member-details > ul').first(),
      };
      for (const [selector, text] of Object.entries(texts)) {
        await text.scrollIntoViewIfNeeded();
        expect((await boxOf(text)).width, selector).toBeLessThanOrEqual(784);
        // Where the column is 992px, the cap is what holds the text in: without it the text is wider.
        if (columnWidth === 992) {
          const free = await text.evaluate((el) => {
            (el as HTMLElement).style.maxWidth = 'none';
            const uncapped = el.getBoundingClientRect().width;
            (el as HTMLElement).style.maxWidth = '';
            return uncapped;
          });
          expect(free, `${selector} without the cap`).toBeGreaterThan(784);
        }
      }
    });
  }

  for (const width of [375, 1440, 1920]) {
    test(`at ${width}px focus mode has no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      await focusSwitch(page).click();
      await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width < 1280) expect((await boxOf(page.locator('.focus-mode-strip'))).x).toBeGreaterThanOrEqual(0);
    });
  }

  test('a rail view opens the list and pushes the content; Collapse moves it back; focus mode stays on', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await rail(page).getByRole('button', { name: 'Framework', exact: true }).click();
    expect(await collapsed(page)).toBeNull();
    expect((await boxOf(page.locator('.VPSidebar'))).width).toBe(368);
    const box = await boxOf(column(page));
    expect({ x: box.x, width: box.width }).toEqual({ x: 432, width: 528 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
    await expect(focusSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.VPNav')).toBeHidden();

    await page.locator('button.sidebar-jump-current').click();
    await expect(page.locator('.locate-flash')).not.toHaveCount(0);

    await rail(page).getByRole('button', { name: 'Collapse sidebar' }).click();
    expect(await collapsed(page)).toBe('on');
    expect((await boxOf(column(page))).x).toBe(112);
  });

  test('turning it off restores the layout; collapse, expand and a picked view are not stored in focus mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const stored = (key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);
    expect(await collapsed(page)).toBeNull();
    await page.mouse.wheel(0, 1200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const scrolled = await page.evaluate(() => window.scrollY);
    await focusSwitch(page).click();
    await rail(page).getByRole('button', { name: 'Framework', exact: true }).click();
    await rail(page).getByRole('button', { name: 'Collapse sidebar' }).click();
    await rail(page).getByRole('button', { name: 'Expand sidebar' }).click();
    await rail(page).getByRole('button', { name: 'Collapse sidebar' }).click();
    expect(await stored(COLLAPSED_KEY)).toBeNull();
    expect(await stored(VIEW_KEY)).toBeNull();
    await focusSwitch(page).click();
    await expect(page.locator('.VPNav')).toBeVisible();
    await expect(page.locator('.site-footer')).toBeVisible();
    expect(await collapsed(page)).toBeNull();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'services');
    expect(await stored(COLLAPSED_KEY)).toBeNull();
    expect(await stored(VIEW_KEY)).toBeNull();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('turning it off restores a stored view and collapsed list that are not the defaults', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(
      ([v, c]) => {
        window.localStorage.setItem(v, 'packages');
        window.localStorage.setItem(c, 'on');
      },
      [VIEW_KEY, COLLAPSED_KEY],
    );
    await open(page);
    const stored = (key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    expect(await collapsed(page)).toBe('on');
    await focusSwitch(page).click();
    // Framework expands the list and switches the view, both only for focus mode.
    await rail(page).getByRole('button', { name: 'Framework', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'framework');
    expect(await collapsed(page)).toBeNull();
    await focusSwitch(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    expect(await collapsed(page)).toBe('on');
    expect(await stored(VIEW_KEY)).toBe('packages');
    expect(await stored(COLLAPSED_KEY)).toBe('on');
    // Outside focus mode the rail stores again: Expand and a picked view are saved.
    await rail(page).getByRole('button', { name: 'Expand sidebar' }).click();
    expect(await stored(COLLAPSED_KEY)).toBe('off');
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    expect(await stored(VIEW_KEY)).toBe('services');
  });

  test('Ctrl K, Meta K and / open search in focus mode', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    for (const key of ['Control+K', 'Meta+K', '/']) {
      await page.keyboard.press(key);
      await expect(page.locator('#search-input'), key).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#search-input'), key).toHaveCount(0);
    }
  });

  test('scrolling in focus mode keeps the outline and its switch row visible', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect((await boxOf(page.locator('.aside-container'))).height).toBe(800);
    await expect(page.locator('.VPDocAsideOutline .outline-title')).toBeVisible();
    await expect(focusSwitch(page)).toBeVisible();
  });

  test('with the footer in view, turning it on lifts the outline height cap without a scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const aside = page.locator('.aside-container');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('footer.site-footer')).toBeInViewport();
    await expect.poll(() => aside.evaluate((el) => (el as HTMLElement).style.maxHeight)).not.toBe('');
    await page.waitForTimeout(300);
    // Hiding the footer shortens the page, and the browser's own scroll to the new end would measure again. Stop
    // scroll events before they reach the outline, so only the focus mode change can lift the cap.
    await page.evaluate(() => window.addEventListener('scroll', (event) => event.stopPropagation(), { capture: true }));
    await focusSwitch(page).click();
    await expect.poll(() => aside.evaluate((el) => (el as HTMLElement).style.maxHeight)).toBe('');
    expect((await boxOf(aside)).height).toBe(800);
  });

  test('a page outside the doc layout turns focus mode off and shows the top bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.href = document.querySelector('.VPNavBar .title a, .VPNavBarTitle a')!.getAttribute('href')!;
      link.id = 'to-home';
      link.textContent = 'Home';
      document.querySelector('.vp-doc')!.prepend(link);
    });
    await page.evaluate(() => {
      (window as unknown as { samePage: boolean }).samePage = true;
    });
    await page.locator('#to-home').click();
    await expect(page.locator('#to-home')).toHaveCount(0);
    // The router swapped the page in; a full load would have cleared the marker and turned focus mode off by itself.
    expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
    await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPNav')).toBeVisible();
  });

  test('a missing page turns focus mode off and shows the top bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.href = new URL('no-such-page.html', window.location.href).pathname;
      link.id = 'to-missing';
      link.textContent = 'Missing';
      document.querySelector('.vp-doc')!.prepend(link);
      (window as unknown as { samePage: boolean }).samePage = true;
    });
    await page.locator('#to-missing').click();
    await expect(page.locator('#to-missing')).toHaveCount(0);
    // The router swapped in its not-found page; a full load would have turned focus mode off by itself.
    expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
    await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPNav')).toBeVisible();
  });

  test('on a page whose row has no chips the switch keeps focus when it turns focus mode off', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await goToPageWithoutChips(page);
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
    const control = focusSwitch(page);
    await control.focus();
    await page.keyboard.press('Space');
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await expect(control).toBeFocused();
  });

  test('an in-site link keeps it on and a reload turns it off', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await goToPageWithoutChips(page);
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPNav')).toBeHidden();
    await expect(focusSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'on');
    await expect(page.locator('.VPNav')).toBeVisible();
  });
});

test.describe('focus mode below 1280px', () => {
  // From 600px in focus mode the button shows the list as a column instead (focus-mode-phones.spec.ts).
  for (const [width, on] of [
    [600, false],
    [599, true],
  ] as const) {
    test(`at ${width}px with focus mode ${on ? 'on' : 'off'} the Menu button opens the drawer and Escape closes it`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      if (on) await focusSwitch(page).click();
      await page.locator('.VPLocalNav .menu').click();
      await expect(page.locator('.VPSidebar.open')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    });
  }

  // Jump to a heading and check its text starts below every pinned bar.
  async function jumpClearsBars(page: Page) {
    const heading = page.locator('.vp-doc h2').nth(1);
    await heading.locator('a.header-anchor').evaluate((anchor) => (anchor as HTMLAnchorElement).click());
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    // Where the heading's text starts: its box carries a divider line and top padding above it.
    const top = await heading.evaluate((el) => el.getBoundingClientRect().top + parseFloat(getComputedStyle(el).paddingTop));
    const bar = await boxOf(page.locator('.VPLocalNav'));
    const strip = await boxOf(page.locator('.focus-mode-strip'));
    expect(top).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(top).toBeGreaterThanOrEqual(strip.y + strip.height);
  }

  test('at 600px turning focus mode off from the pinned strip keeps the switch in view and focused', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    await page.mouse.move(300, 400);
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const control = focusSwitch(page);
    await control.focus();
    await page.keyboard.press('Space');
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await expect(control).toBeFocused();
    await expect(control).toBeInViewport({ ratio: 1 });
    // It sits right under the "On this page" bar, which stays pinned at the top of the window.
    const bar = await boxOf(page.locator('.VPLocalNav'));
    expect((await boxOf(page.locator('.focus-mode-strip'))).y).toBe(bar.y + bar.height);
  });

  for (const on of [false, true]) {
    test(`at 1024px with focus mode ${on ? 'on' : 'off'} a jump to a heading lands below the bar and the strip has scrolled away`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1024, height: 800 });
      await open(page);
      if (on) await focusSwitch(page).click();
      await jumpClearsBars(page);
      const strip = await boxOf(page.locator('.focus-mode-strip'));
      expect(strip.y + strip.height).toBeLessThanOrEqual(0);
    });
  }

  test('at 600x400 in focus mode the strip is not pinned, so the pinned bars stay small', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 400 });
    await open(page);
    await focusSwitch(page).click();
    await page.mouse.move(300, 300);
    await page.mouse.wheel(0, 1200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const strip = await boxOf(page.locator('.focus-mode-strip'));
    expect(strip.y + strip.height).toBeLessThanOrEqual(0);
  });

  for (const on of [false, true]) {
    test(`at 600px with focus mode ${on ? 'on' : 'off'} a jump to a heading lands below the pinned bars and the strip`, async ({ page }) => {
      await page.setViewportSize({ width: 600, height: 800 });
      await open(page);
      if (on) await focusSwitch(page).click();
      await jumpClearsBars(page);
      // On, the strip stays pinned under the "On this page" bar; off, it has scrolled away.
      const bar = await boxOf(page.locator('.VPLocalNav'));
      const strip = await boxOf(page.locator('.focus-mode-strip'));
      if (on) expect(strip.y).toBe(bar.y + bar.height);
      else expect(strip.y + strip.height).toBeLessThanOrEqual(0);
    });
  }

  test('at 600px in focus mode a link reached with Tab is not hidden under the strip', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    // Two links in a row in the middle of the content: focus the first, put the second just under the bar.
    await page.evaluate(() => {
      const box = document.createElement('p');
      box.innerHTML = '<a href="#a" id="tab-from">From</a> <a href="#b" id="tab-to">To</a>';
      document.querySelectorAll('.vp-doc h2')[1]!.after(box);
    });
    await page.locator('#tab-from').evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    const bar = await boxOf(page.locator('.VPLocalNav'));
    await page.evaluate((y) => {
      const to = document.getElementById('tab-to')!;
      window.scrollBy(0, to.getBoundingClientRect().top - y);
    }, bar.y + bar.height + 8);
    await page.keyboard.press('Tab');
    await expect(page.locator('#tab-to')).toBeFocused();
    await page.waitForTimeout(300);
    const strip = await boxOf(page.locator('.focus-mode-strip'));
    const to = await boxOf(page.locator('#tab-to'));
    expect(to.y).toBeGreaterThanOrEqual(strip.y + strip.height);
  });

  test('in focus mode the "On this page" bar and the strip move to the top of the window', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await open(page);
    await focusSwitch(page).click();
    expect((await boxOf(page.locator('.VPLocalNav'))).y).toBe(0);
    expect((await boxOf(page.locator('.focus-mode-strip'))).y).toBe(48);
    expect((await boxOf(page.locator('.focus-mode-strip'))).x).toBe(48);
  });
});

test('with the Explorer off focus mode hides the top bar and the footer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, QUEUE_PAGE, false);
  await focusSwitch(page).click();
  await expect(page.locator('.VPNav')).toBeHidden();
  await expect(page.locator('.site-footer')).toBeHidden();
  await expect(page.locator('.VPSidebar')).toBeVisible();
});

// With the Explorer preview off, focus mode leaves the drawer below 960px as it is: the list is never a column there.
test.describe('with the Explorer off at 768px focus mode keeps the plain drawer', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 800 });
    await open(page, QUEUE_PAGE, false);
    await focusSwitch(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
  });

  test('the Menu button opens the drawer and Escape closes it', async ({ page }) => {
    const menu = page.locator('.VPLocalNav .menu');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect(page.locator('.VPBackdrop')).toHaveCount(1);
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(page.locator('.VPBackdrop')).toHaveCount(0);
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
  });

  test('Enter in the filter opens the match and focus does not stay in the closed drawer', async ({ page }) => {
    await page.locator('.VPLocalNav .menu').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    const filter = page.locator('.VPSidebar .nav-filter-input');
    await filter.fill('Topic');
    await filter.press('Enter');
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sns\.Topic/);
    await expect(page.locator('.VPSidebar.open')).toHaveCount(0);
    await expect(filter).not.toBeFocused();
  });
});

test('with the Explorer off at 768px turning focus mode on from the keyboard leaves the open drawer open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await open(page, QUEUE_PAGE, false);
  await page.locator('.VPLocalNav .menu').click();
  await expect(page.locator('.VPSidebar.open')).toBeVisible();
  // The scrim covers the switch for a pointer; the keyboard still reaches it.
  await focusSwitch(page).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
  await expect(page.locator('.VPSidebar.open')).toBeVisible();
  await expect(page.locator('.VPBackdrop')).toHaveCount(1);
});
