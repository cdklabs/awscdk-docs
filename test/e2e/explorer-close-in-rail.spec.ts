import { expect, test, type Locator, type Page } from '@playwright/test';
import { glyphIcon, QUEUE_PAGE } from './fixture.js';

// Below 960px the Explorer drawer is closed from the rail: Close Explorer sits at the very bottom of the rail, under
// the separator, in the place the collapse toggle takes from 960px. From 960px the bottom group holds the collapse
// toggle alone.

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const FAVORITES_KEY = 'cdk-docs:favourites';
const HEIGHT = 760;

test.describe.configure({ mode: 'parallel' });

async function open(page: Page, width: number, stored: Record<string, string> = {}) {
  await page.setViewportSize({ width, height: HEIGHT });
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) window.localStorage.setItem(key, value);
    },
    Object.entries({ [PREVIEW_KEY]: 'on', ...stored }),
  );
  await page.goto(QUEUE_PAGE);
  // Copy Markdown sets `data-ready` in onMounted, which marks the page as hydrated.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const closeButton = (page: Page) => page.getByRole('button', { name: 'Close Explorer' });
const toggle = (page: Page) => rail(page).locator('.explorer-rail-toggle');
const menuButton = (page: Page) => page.locator('.VPLocalNav button.menu');
const drawer = (page: Page) => page.locator('.VPSidebar');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

async function openDrawer(page: Page) {
  await menuButton(page).click();
  await expect(drawer(page)).toHaveClass(/\bopen\b/);
  // The drawer slides in with a transform, which carries the fixed rail with it until the slide ends.
  await expect.poll(async () => (await boxOf(drawer(page))).x).toBe(0);
}

// The bottom group: its separator line, then its one button. Measured from the rail's bottom edge.
async function bottomGroup(page: Page, button: Locator) {
  const railBox = await boxOf(rail(page));
  const box = await boxOf(button);
  const line = await rail(page).locator('.explorer-rail-end').evaluate((el) => {
    const style = getComputedStyle(el, '::before');
    return { width: style.width, top: style.borderTopWidth, style: style.borderTopStyle };
  });
  return { x: box.x, width: box.width, height: box.height, fromBottom: railBox.y + railBox.height - box.y, line };
}

test.describe('Close Explorer in the drawer rail below 960px', () => {
  for (const width of [375, 600, 768, 959]) {
    test(`at ${width}px the rail ends with a 40px Close Explorer button that closes the drawer`, async ({ page }) => {
      await open(page, width);
      await expect(closeButton(page), 'no button while the drawer is closed').toBeHidden();
      await openDrawer(page);
      const close = closeButton(page);
      await expect(close).toBeVisible();
      await expect(toggle(page)).toBeHidden();
      // 4px from the rail's left edge, 40px square, and its bottom 8px above the rail's bottom edge.
      expect(await bottomGroup(page, close)).toEqual({
        x: 4,
        width: 40,
        height: 40,
        fromBottom: 48,
        line: { width: '32px', top: '1px', style: 'solid' },
      });
      // The last control of the rail, after the five views.
      const names = await rail(page).getByRole('button').evaluateAll((all) =>
        all.filter((el) => el.getClientRects().length > 0).map((el) => el.textContent!.trim()),
      );
      expect(names).toEqual(['Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Close Explorer']);
      // Lucide `x` at 20px, scaled from its 24px viewBox at stroke 2 like every rail glyph.
      const glyph = close.locator('.glyph');
      expect(await glyphIcon(glyph)).toBe('x');
      expect(await boxOf(glyph)).toMatchObject({ width: 20, height: 20 });
      await expect(glyph).toHaveClass(/explorer-rail-icon/);
      // A 44px touch area, as on the other rail buttons.
      expect(await close.evaluate((el) => getComputedStyle(el, '::after').inset)).toBe('-2px');
      await expect(close).toHaveAttribute('aria-controls', 'VPSidebarNav');

      await close.click();
      await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
      await expect(close).toBeHidden();
      await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
    });

    test(`at ${width}px keyboard focus on Close Explorer shows its tooltip`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page);
      await rail(page).getByRole('button', { name: 'Locate current page' }).focus();
      await page.keyboard.press('Tab');
      await expect(closeButton(page)).toBeFocused();
      const tip = page.locator('.explorer-rail-tooltip:popover-open');
      await expect(tip).toHaveCount(1);
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Close Explorer');
      const button = await boxOf(closeButton(page));
      const tipBox = await boxOf(tip);
      expect(tipBox.x).toBe(button.x + button.width + 8);
      expect(Math.round(tipBox.y + tipBox.height / 2)).toBe(Math.round(button.y + button.height / 2));
      await page.keyboard.press('Tab');
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
      // The view buttons in the drawer show none: the row above the list names the view.
      await rail(page).getByRole('button', { name: 'Related' }).focus();
      await page.keyboard.press('Shift+Tab');
      await expect(rail(page).getByRole('button', { name: 'Packages' })).toBeFocused();
      await expect(page.locator('.explorer-rail-tooltip:popover-open:visible')).toHaveCount(0);
    });

    test(`at ${width}px keyboard focus on Locate current page shows its tooltip`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page);
      const locate = rail(page).getByRole('button', { name: 'Locate current page' });
      await rail(page).getByRole('button', { name: 'Related' }).focus();
      await page.keyboard.press('Tab');
      await expect(locate).toBeFocused();
      const tip = page.locator('.explorer-rail-locate + .explorer-rail-tooltip');
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Locate current page');
    });

    test(`at ${width}px hovering Close Explorer with a mouse shows its tooltip`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page);
      await closeButton(page).hover();
      const tip = page.locator('.explorer-rail-tooltip:popover-open');
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Close Explorer');
      await page.mouse.move(width - 10, 300);
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    });

    test(`at ${width}px a click on Close Explorer as the pointer reaches it shows no tooltip later`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page);
      // Chromium reports the pointer leaving as soon as the drawer starts to slide away. A browser that waits for
      // the pointer to move reports nothing, so the click itself has to end the hover: no leave reaches the button.
      await page.evaluate(() => {
        window.addEventListener('pointerleave', (event) => event.stopImmediatePropagation(), { capture: true });
      });
      await closeButton(page).hover();
      await closeButton(page).click();
      await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
      // Longer than the 400ms a hover waits before its tooltip shows.
      await page.waitForTimeout(700);
      await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    });
  }

  for (const width of [375, 600]) {
    test(`at ${width}px the view name row spans the list column, with no x at its end`, async ({ page }) => {
      await open(page, width);
      await openDrawer(page);
      const name = await boxOf(page.locator('.explorer-view-name'));
      const list = await boxOf(page.locator('.VPSidebar .api-sidebar'));
      expect([name.x, name.width]).toEqual([list.x, list.width]);
      await expect(page.locator('.explorer-close')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Close sidebar' })).toHaveCount(0);
    });
  }

  test('at 375px the Favorites heading row spans the list column, with no right margin', async ({ page }) => {
    await open(page, 375, {
      [VIEW_KEY]: 'favorites',
      [FAVORITES_KEY]: JSON.stringify([{ path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' }]),
    });
    await openDrawer(page);
    const head = page.locator('.VPSidebar .favorites-view-head');
    await expect(head).toBeVisible();
    await expect(head).toHaveCSS('margin-right', '0px');
    const headBox = await boxOf(head);
    const section = await boxOf(page.locator('.VPSidebar .favorites-section').first());
    expect(headBox.x + headBox.width).toBe(section.x + section.width);
  });

  test('at 768px Escape, a tap on the page and Enter on Close Explorer each close the drawer', async ({
    page,
  }) => {
    await open(page, 768);
    await openDrawer(page);
    await page.keyboard.press('Escape');
    await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
    await openDrawer(page);
    await page.mouse.click(700, 400);
    await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).toHaveClass(/\bopen\b/);
    await closeButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
    await expect(menuButton(page), 'focus returns to the control that opened the drawer').toBeFocused();
  });
});

test.describe('the rail from 960px has the collapse toggle in its bottom group', () => {
  for (const width of [960, 1280]) {
    test(`at ${width}px the bottom group holds Locate and the collapse toggle, in Close Explorer's place`, async ({
      page,
    }) => {
      await open(page, width);
      await expect(rail(page)).toBeVisible();
      // The button is in the markup but has no box, so it is out of the accessibility tree and the tab order.
      await expect(rail(page).locator('.explorer-rail-close')).toHaveCount(1);
      await expect(rail(page).locator('.explorer-rail-close')).toBeHidden();
      await expect(closeButton(page)).toHaveCount(0);
      await expect(toggle(page)).toBeVisible();
      // The same place as Close Explorer at 959px: 4px from the rail's left edge, its bottom 8px above the rail's.
      expect(await bottomGroup(page, toggle(page))).toEqual({
        x: 4,
        width: 40,
        height: 40,
        fromBottom: 48,
        line: { width: '32px', top: '1px', style: 'solid' },
      });
      // Tab runs from the last view to Locate and the toggle, then past the hidden Close Explorer to the filter.
      await rail(page).getByRole('button', { name: 'Related' }).focus();
      await page.keyboard.press('Tab');
      await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(toggle(page)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();
    });
  }

  test('widening from 959px to 960px with the drawer open swaps Close Explorer for the toggle', async ({ page }) => {
    await open(page, 959);
    await openDrawer(page);
    await expect(closeButton(page)).toBeVisible();
    await page.setViewportSize({ width: 960, height: HEIGHT });
    await expect(closeButton(page)).toBeHidden();
    await expect(toggle(page)).toBeVisible();
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
  });

  // A tooltip opened by hover takes the pointer, so the pointer can rest on the tooltip itself. Then the button
  // losing its box sends no pointer event, and only the width change closes the tooltip.
  test('widening from 959px to 960px closes a Close Explorer tooltip the pointer rests on', async ({ page }) => {
    await open(page, 959);
    await openDrawer(page);
    await closeButton(page).hover();
    const tip = page.locator('.explorer-rail-tooltip:popover-open', { hasText: 'Close Explorer' });
    await expect(tip).toBeVisible();
    const box = await boxOf(tip);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    await expect(tip, 'the tooltip stays while the pointer is on it').toBeVisible();
    await page.setViewportSize({ width: 960, height: HEIGHT });
    await expect(toggle(page)).toBeVisible();
    await expect(page.locator('.explorer-rail-tooltip:visible', { hasText: 'Close Explorer' })).toHaveCount(0);
    await expect(tip).toHaveCount(0);
  });

  test('narrowing from 960px to 959px closes a Locate current page tooltip opened by keyboard focus', async ({ page }) => {
    await open(page, 960);
    const locate = rail(page).getByRole('button', { name: 'Locate current page' });
    await rail(page).getByRole('button', { name: 'Related' }).focus();
    await page.keyboard.press('Tab');
    await expect(locate).toBeFocused();
    const tip = page.locator('.explorer-rail-locate + .explorer-rail-tooltip');
    await expect(tip).toBeVisible();
    await page.setViewportSize({ width: 959, height: HEIGHT });
    await expect(tip).toBeHidden();
  });

  test('widening from 959px to 960px closes a Close Explorer tooltip opened by keyboard focus', async ({ page }) => {
    await open(page, 959);
    await openDrawer(page);
    await rail(page).getByRole('button', { name: 'Locate current page' }).focus();
    await page.keyboard.press('Tab');
    await expect(closeButton(page)).toBeFocused();
    const tip = page.locator('.explorer-rail-tooltip:popover-open', { hasText: 'Close Explorer' });
    await expect(tip).toBeVisible();
    await page.setViewportSize({ width: 960, height: HEIGHT });
    await expect(toggle(page)).toBeVisible();
    await expect(tip).toHaveCount(0);
  });
});

test.describe('Close Explorer after the drawer opens from the keyboard', () => {
  const expectTipBesideButton = async (page: Page) => {
    const tip = page.locator('.explorer-rail-tooltip:popover-open');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText('Close Explorer');
    const button = await boxOf(closeButton(page));
    const tipBox = await boxOf(tip);
    expect(tipBox.x).toBe(button.x + button.width + 8);
    expect(Math.round(tipBox.y + tipBox.height / 2)).toBe(Math.round(button.y + button.height / 2));
  };

  // Below 600px opening the drawer moves focus to the button. The reader did not ask for its name there.
  test('at 375px the focus the drawer places on Close Explorer shows no tooltip; Tab back to it shows one', async ({
    page,
  }) => {
    await open(page, 375);
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).toHaveClass(/\bopen\b/);
    await expect(closeButton(page)).toBeFocused();
    await expect.poll(async () => (await boxOf(drawer(page))).x).toBe(0);
    // Longer than the 700ms a tooltip waits at most for the drawer's slide.
    await page.waitForTimeout(900);
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(closeButton(page)).toBeFocused();
    await expectTipBesideButton(page);
    // One Escape closes the tooltip and the drawer, and focus returns to the button that opened the drawer.
    await page.keyboard.press('Escape');
    await expect(drawer(page)).not.toHaveClass(/\bopen\b/);
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
  });

  // The tooltip is placed from the button's box, and the drawer carries the button with it while it slides in.
  test('at 375px a tooltip asked for while the drawer slides in sits beside the button once it has', async ({ page }) => {
    await open(page, 375);
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).toHaveClass(/\bopen\b/);
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(closeButton(page)).toBeFocused();
    await expect.poll(async () => (await boxOf(drawer(page))).x).toBe(0);
    await expectTipBesideButton(page);
  });

  // Under a push the drawer comes to rest at the push, so its left edge crosses the window's edge mid-slide. The
  // slide is made long and held part way. Focus then returns to the button, the open tooltips are counted and the
  // slide is ended in one step in the page, so none of the rail's timers can run in between.
  test('at 375px under a 120px push a tooltip asked for mid-slide sits beside the button at rest', async ({
    page,
  }) => {
    await open(page, 375);
    await page.addStyleTag({
      content: 'html { margin-left: 120px; } .VPSidebar.open { transition-duration: 60s !important; }',
    });
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(closeButton(page)).toBeFocused();
    const held = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const sidebar = document.querySelector('.VPSidebar')!;
          const hold = () => {
            const slide = sidebar
              .getAnimations()
              .find((animation) => (animation as CSSTransition).transitionProperty === 'transform');
            if (!slide) return void requestAnimationFrame(hold);
            slide.pause();
            slide.currentTime = 15_000;
            resolve(sidebar.getBoundingClientRect().left);
          };
          hold();
        }),
    );
    // Past the window's left edge and short of the push.
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(120);
    const midSlide = await closeButton(page).evaluate((button: HTMLElement) => {
      // The drawer was opened with a key press, so focus moved by script still counts as keyboard focus.
      button.blur();
      button.focus();
      const state = {
        keyboardFocus: button.matches(':focus-visible'),
        tooltips: document.querySelectorAll('.explorer-rail-tooltip:popover-open').length,
      };
      for (const animation of document.querySelector('.VPSidebar')!.getAnimations()) animation.finish();
      return state;
    });
    expect(midSlide).toEqual({ keyboardFocus: true, tooltips: 0 });
    await expect(closeButton(page)).toBeFocused();
    await expect.poll(async () => (await boxOf(drawer(page))).x).toBe(120);
    await expectTipBesideButton(page);
  });

  test('at 375px opening the drawer with a click focuses Close Explorer with no tooltip', async ({ page }) => {
    await open(page, 375);
    await openDrawer(page);
    await expect(closeButton(page)).toBeFocused();
    await page.waitForTimeout(500);
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);
  });
});

test.describe('Close Explorer ink', () => {
  // Like the collapse toggle it is not a view, so it takes the quieter ink. In dark mode that ink is too weak on the
  // hover fill, so on hover it takes the ink the list rows take.
  for (const mode of ['light', 'dark'] as const) {
    test(`in ${mode} mode Close Explorer takes the quieter ink, and the list rows' hover ink on hover`, async ({
      page,
    }) => {
      await open(page, 375, { 'vitepress-theme-appearance': mode });
      await openDrawer(page);
      const ink = (token: string) =>
        page.evaluate((name) => {
          const probe = document.createElement('span');
          probe.style.color = `var(${name})`;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        }, token);
      const close = closeButton(page);
      // The pointer starts away from the button, and the color eases over 0.25s.
      await page.mouse.move(300, 300);
      await expect.poll(() => close.evaluate((el) => getComputedStyle(el).color)).toBe(await ink('--explorer-sub'));
      expect(await ink('--explorer-sub')).not.toBe(await ink('--vp-c-text-1'));
      await close.hover();
      await expect
        .poll(() => close.evaluate((el) => getComputedStyle(el).color))
        .toBe(await ink('--explorer-sub-hover'));
    });
  }
});
