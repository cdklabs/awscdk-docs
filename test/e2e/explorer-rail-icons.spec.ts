import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const VIEWS = ['Services', 'Framework', 'Packages', 'Favorites'];

async function open(page: Page) {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(QUEUE_PAGE);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const view = (page: Page, name: string) => rail(page).getByRole('button', { name, exact: true });
const toggle = (page: Page) => rail(page).locator('.explorer-rail-toggle');
// Each button has its own tooltip, a popover; at most one is open.
const tooltip = (page: Page) => page.locator('.explorer-rail-tooltip:popover-open');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

// A drawer button's text label is visible, on one line, and inside the button's box on both sides.
async function expectLabelFits(button: Locator, name: string) {
  const box = await boxOf(button);
  const label = button.locator('.explorer-rail-label');
  await expect(label, name).toBeVisible();
  await expect(label, name).toHaveCSS('white-space', 'nowrap');
  const labelBox = await boxOf(label);
  expect(labelBox.x, `${name} label start`).toBeGreaterThanOrEqual(box.x);
  expect(labelBox.x + labelBox.width, `${name} label end`).toBeLessThanOrEqual(box.x + box.width + 0.5);
  expect(labelBox.height, `${name} label height`).toBeLessThan(20);
}

// Keyboard focus, so the button matches `:focus-visible`: Tab from the top of the page until it is reached.
async function tabTo(page: Page, button: Locator) {
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press('Tab');
    if (await button.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('Tab never reached the rail button');
}

test.describe('explorer rail from 960px: icons only', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the rail is 48px wide with 40px icon buttons, and each button keeps its name', async ({ page }) => {
    await open(page);
    expect(await boxOf(rail(page))).toEqual({ x: 0, y: 64, width: 48, height: 736 });

    const tops: number[] = [];
    for (const name of VIEWS) {
      const button = view(page, name);
      const box = await boxOf(button);
      expect({ x: box.x, width: box.width, height: box.height }, name).toEqual({ x: 4, width: 40, height: 40 });
      tops.push(box.y);
      await expect(button).toHaveCSS('border-radius', '8px');
      await expect(button).not.toHaveAttribute('title');
      // The hit area reaches 2px past the button on every side: 44 x 44px, and the gap above belongs to a button.
      expect(await button.evaluate((el) => getComputedStyle(el, '::after').inset), `${name} hit area`).toBe('-2px');
      const inGap = await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.explorer-rail-button'),
        [box.x + 20, box.y - 1],
      );
      expect(inGap, `the pixel above ${name}`).toBe(true);
      const icon = await boxOf(button.locator('.explorer-rail-icon'));
      expect({ width: icon.width, height: icon.height }, `${name} icon`).toEqual({ width: 20, height: 20 });
      // The label is the accessible name and is clipped to one pixel, not removed.
      const label = await button.locator('.explorer-rail-label').evaluate((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return { text: el.textContent, display: style.display, width: rect.width, height: rect.height };
      });
      expect(label.text).toBe(name);
      expect(label.display).not.toBe('none');
      expect(label.width).toBeLessThanOrEqual(1);
      expect(label.height).toBeLessThanOrEqual(1);
    }
    expect(tops).toEqual([72, 116, 160, 204]);
    await expect(view(page, 'Services')).toHaveAttribute('aria-pressed', 'true');
    await expect(view(page, 'Framework')).toHaveAttribute('aria-pressed', 'false');

    const collapse = toggle(page);
    await expect(collapse).toHaveAccessibleName('Collapse sidebar');
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await expect(collapse).not.toHaveAttribute('title');
    expect(await boxOf(collapse)).toEqual({ x: 4, y: 752, width: 40, height: 40 });
    const end = rail(page).locator('.explorer-rail-end');
    expect(await end.evaluate((el) => getComputedStyle(el, '::before').width)).toBe('32px');
  });

  test('the list keeps 288px at x=64 and the content column starts at x=432', async ({ page }) => {
    await open(page);
    const sidebar = page.locator('.VPSidebar');
    expect(await boxOf(sidebar)).toMatchObject({ x: 0, width: 368 });
    await expect(sidebar).toHaveCSS('padding-left', '64px');
    await expect(sidebar).toHaveCSS('padding-right', '16px');
    expect(await boxOf(page.locator('.VPSidebar .api-sidebar'))).toMatchObject({ x: 64, width: 288 });
    expect(await boxOf(page.locator('.VPDoc .content-container'))).toMatchObject({ x: 432, width: 528 });
    expect(await boxOf(page.locator('.VPNavBar .container > .title'))).toMatchObject({ width: 368 });

    await toggle(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
    expect(await boxOf(rail(page))).toEqual({ x: 0, y: 64, width: 48, height: 736 });
    expect((await boxOf(page.locator('.VPDoc'))).x).toBe(48);
    expect((await boxOf(page.locator('.VPDoc .content-container'))).x).toBe(192);
    expect(await page.locator('footer.site-footer').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px');
  });

  test('in forced colors the list starts at x=80 and the selected marker and icons keep system colors', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await expect(page.locator('.VPSidebar')).toHaveCSS('padding-left', '80px');
    expect(await boxOf(page.locator('.VPSidebar .api-sidebar'))).toMatchObject({ x: 80, width: 272 });
    const colors = await view(page, 'Services').evaluate((el) => ({
      marker: getComputedStyle(el, '::before').backgroundColor,
      icon: getComputedStyle(el.querySelector('.explorer-rail-icon')!).backgroundColor,
      highlight: (() => {
        const probe = document.createElement('span');
        probe.style.cssText = 'forced-color-adjust:none;color:Highlight;background-color:ButtonText';
        document.body.append(probe);
        const style = getComputedStyle(probe);
        const out = { highlight: style.color, buttonText: style.backgroundColor };
        probe.remove();
        return out;
      })(),
    }));
    expect(colors.marker).toBe(colors.highlight.highlight);
    expect(colors.icon).toBe(colors.highlight.buttonText);
  });

  test('in forced colors the tooltip lies over the list with a 1px outline in the text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await view(page, 'Services').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Services');
    const tip = await boxOf(tooltip(page));
    const onTop = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.explorer-rail-tooltip'),
      [tip.x + tip.width / 2, tip.y + tip.height / 2],
    );
    expect(onTop).toBe(true);
    // Forced colors drop the fill and the shadow, so the outline is the box's only edge against the list rows.
    await expect(tooltip(page)).toHaveCSS('outline-style', 'solid');
    await expect(tooltip(page)).toHaveCSS('outline-width', '1px');
    const outline = await tooltip(page).evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.cssText = 'forced-color-adjust:none;color:CanvasText';
      document.body.append(probe);
      const canvasText = getComputedStyle(probe).color;
      probe.remove();
      return { color: getComputedStyle(el).outlineColor, canvasText };
    });
    expect(outline.color).toBe(outline.canvasText);
  });

  test('hovering a button shows its name beside it, and the pointer can move onto the tooltip', async ({ page }) => {
    await open(page);
    const button = view(page, 'Framework');
    await expect(tooltip(page)).toBeHidden();
    await button.hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Framework');
    await expect(tooltip(page)).toHaveAttribute('aria-hidden', 'true');

    const tip = await boxOf(tooltip(page));
    const target = await boxOf(button);
    // Right of the button with an 8px gap and centered on it. It is a hint popover, so the browser draws it in the
    // top layer and the rail's scroll box does not clip it.
    expect(tip.x).toBe(target.x + target.width + 8);
    expect(Math.abs(tip.y + tip.height / 2 - (target.y + target.height / 2))).toBeLessThanOrEqual(0.5);
    expect(tip.height).toBe(28);
    await expect(tooltip(page)).toHaveAttribute('popover', 'hint');
    await expect(tooltip(page)).toHaveAttribute('role', 'tooltip');
    await expect(tooltip(page)).toHaveCSS('position', 'fixed');
    await expect(tooltip(page)).toHaveCSS('border-top-width', '0px');
    await expect(tooltip(page)).toHaveCSS('font-size', '13px');
    await expect(tooltip(page)).toHaveCSS('font-weight', '600');
    await expect(tooltip(page)).toHaveCSS('line-height', '20px');
    await expect(tooltip(page)).toHaveCSS('padding', '4px 8px');
    await expect(tooltip(page)).toHaveCSS('border-radius', '6px');
    // The tooltip is the topmost thing where it is painted: the list column does not cover it.
    const onTop = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.explorer-rail-tooltip'),
      [tip.x + tip.width / 2, tip.y + tip.height / 2],
    );
    expect(onTop).toBe(true);

    // Across the gap onto the tooltip: it stays.
    await page.mouse.move(tip.x + tip.width / 2, tip.y + tip.height / 2, { steps: 8 });
    await page.waitForTimeout(300);
    await expect(tooltip(page)).toBeVisible();
    // Away from both: it goes.
    await page.mouse.move(800, 500, { steps: 4 });
    await expect(tooltip(page)).toBeHidden();
  });

  test('the pointer can move from the tooltip back onto its button without closing it', async ({ page }) => {
    await page.clock.install();
    await open(page);
    await expect(rail(page)).toBeVisible();
    await page.clock.pauseAt(Date.now() + 60_000);
    const button = view(page, 'Framework');
    await button.hover();
    await page.clock.runFor(400);
    await expect(tooltip(page)).toBeVisible();
    const tip = await boxOf(tooltip(page));
    await page.mouse.move(tip.x + tip.width / 2, tip.y + tip.height / 2, { steps: 8 });
    const target = await boxOf(button);
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    // The clock stands still, so a tooltip that closed on the way back could not have opened again.
    await expect(tooltip(page)).toBeVisible();
  });

  test('a click in the hit area right of a button reaches the button while its hover tooltip is open', async ({
    page,
  }) => {
    await open(page);
    const button = view(page, 'Framework');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.hover();
    await expect(tooltip(page)).toBeVisible();
    const target = await boxOf(button);
    // 1px past the button's right edge: inside its 44px hit area, and level with the tooltip.
    await page.mouse.click(target.x + target.width + 1, target.y + target.height / 2);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  test('the hover tooltip waits 400ms: it is hidden 399ms into the hover and shown at 400ms', async ({ page }) => {
    // The page's clock stands still and moves only when the test says, so the delay is read to the millisecond.
    await page.clock.install();
    await open(page);
    await expect(rail(page)).toBeVisible();
    await page.clock.pauseAt(Date.now() + 60_000);
    await view(page, 'Framework').hover();
    await page.clock.runFor(399);
    await expect(tooltip(page)).toBeHidden();
    await page.clock.runFor(1);
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Framework');
  });

  test('a pointer that leaves a button within 400ms opens no tooltip', async ({ page }) => {
    // The page's clock moves only when the test says, so the pointer leaves inside the hover's 400ms wait.
    await page.clock.install();
    await open(page);
    await expect(rail(page)).toBeVisible();
    await page.clock.pauseAt(Date.now() + 60_000);
    await view(page, 'Framework').hover();
    await page.clock.runFor(200);
    // Off the rail and onto the page, not onto another button or a tooltip.
    await page.mouse.move(800, 500);
    await page.clock.runFor(400);
    await expect(tooltip(page)).toBeHidden();
  });

  test('keyboard focus shows the tooltip at once; Escape closes it, and so does blur', async ({ page }) => {
    await open(page);
    const services = view(page, 'Services');
    await tabTo(page, services);
    await expect(tooltip(page)).toBeVisible({ timeout: 300 });
    await expect(tooltip(page)).toHaveText('Services');

    await page.keyboard.press('Tab');
    await expect(view(page, 'Framework')).toBeFocused();
    await expect(tooltip(page)).toHaveText('Framework');

    // The browser closes a hint popover on Escape; the page has no listener for it.
    await page.keyboard.press('Escape');
    await expect(tooltip(page)).toBeHidden();
    // Focus is where it was, and the rail and the list are still there.
    await expect(view(page, 'Framework')).toBeFocused();
    await expect(rail(page)).toBeVisible();
    await expect(page.locator('.VPSidebar .api-sidebar')).toBeVisible();

    await page.keyboard.press('Shift+Tab');
    await expect(tooltip(page)).toHaveText('Services');
    await services.evaluate((el) => (el as HTMLElement).blur());
    await expect(tooltip(page)).toBeHidden();
  });

  test('a click on a list row under a focus tooltip reaches the row', async ({ page }) => {
    await open(page);
    await tabTo(page, view(page, 'Services'));
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveCSS('pointer-events', 'none');
    const tip = await boxOf(tooltip(page));
    const center = [tip.x + tip.width / 2, tip.y + tip.height / 2] as const;
    // What lies under the tooltip's center is part of the sidebar, and the click lands on exactly that.
    type Probe = { __under: Element | null; __clicked: EventTarget | null };
    const under = await page.evaluate(([x, y]) => {
      const probe = window as unknown as Probe;
      probe.__under = document.elementFromPoint(x, y);
      probe.__clicked = null;
      document.addEventListener(
        'click',
        (event) => {
          probe.__clicked = event.target;
          // A row under the tooltip is a link; the test stays on this page.
          event.preventDefault();
        },
        true,
      );
      return !!probe.__under?.closest('.VPSidebar') && !probe.__under.closest('.ExplorerRailRoot');
    }, center);
    expect(under, 'the tooltip lies over the sidebar').toBe(true);
    await page.mouse.click(center[0], center[1]);
    expect(
      await page.evaluate(() => {
        const probe = window as unknown as Probe;
        return probe.__clicked !== null && probe.__clicked === probe.__under;
      }),
    ).toBe(true);
    // Focus left the rail button with the click, so the tooltip closed.
    await expect(view(page, 'Services')).not.toBeFocused();
    await expect(tooltip(page)).toBeHidden();

    // A hover tooltip takes the pointer, so the pointer can rest on it.
    await view(page, 'Framework').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveCSS('pointer-events', 'auto');
  });

  test('a finger on a device that can also hover shows no tooltip', async ({ page }) => {
    await open(page);
    const button = view(page, 'Packages');
    // A touch laptop: the main pointer can hover, and a finger still enters the button.
    await button.dispatchEvent('pointerenter', { pointerType: 'touch' });
    await page.waitForTimeout(600);
    await expect(tooltip(page)).toBeHidden();
    // The same event from a mouse shows it, so the result above rests on the pointer's type alone.
    await button.dispatchEvent('pointerenter', { pointerType: 'mouse' });
    await expect(tooltip(page)).toHaveText('Packages');
  });

  test('keyboard focus takes the tooltip over from a pointer resting on another button', async ({ page }) => {
    await open(page);
    await view(page, 'Services').hover();
    await expect(tooltip(page)).toHaveText('Services');
    await tabTo(page, view(page, 'Framework'));
    await expect(tooltip(page)).toHaveText('Framework');
    const tip = await boxOf(tooltip(page));
    const target = await boxOf(view(page, 'Framework'));
    expect(Math.abs(tip.y + tip.height / 2 - (target.y + target.height / 2))).toBeLessThanOrEqual(0.5);
    // The name stays with the focused button: no late hover replaces it.
    await page.waitForTimeout(600);
    await expect(tooltip(page)).toHaveText('Framework');
  });

  test('one Escape closes a hover tooltip and still clears the filter that has focus', async ({ page }) => {
    await open(page);
    const filter = page.locator('.VPSidebar .nav-filter-input');
    await filter.fill('queue');
    // The pointer rests on a rail button while the keyboard works in the filter.
    await view(page, 'Services').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(filter).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tooltip(page)).toBeHidden();
    await expect(filter).toHaveValue('');
  });

  test('a focus tooltip is not shown below 960px when the window narrows under it', async ({ page }) => {
    await open(page);
    await tabTo(page, view(page, 'Services'));
    await expect(tooltip(page)).toBeVisible();
    await page.setViewportSize({ width: 900, height: 800 });
    await expect(tooltip(page)).toBeHidden();
    // The CSS shows a tooltip from 960px only. With the drawer's rail unfolded nothing else hides one, so a tooltip
    // that is open at this width paints nothing because of that rule alone.
    await page.locator('.VPLocalNav button.menu').click();
    await page.getByRole('button', { name: /^Views/ }).click();
    await expect(rail(page)).toBeVisible();
    await page.evaluate(() => document.querySelector<HTMLElement>('.explorer-rail-tooltip')!.showPopover());
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(1);
    await expect(page.locator('.explorer-rail-tooltip:visible')).toHaveCount(0);
  });

  test('where the browser has no Popover API, hover and focus show no tooltip and throw nothing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      for (const name of ['showPopover', 'hidePopover', 'togglePopover']) {
        Reflect.deleteProperty(HTMLElement.prototype, name);
      }
    });
    await open(page);
    await view(page, 'Framework').hover();
    await page.waitForTimeout(600);
    await expect(page.locator('.explorer-rail-tooltip:visible')).toHaveCount(0);
    // Focus, then blur, then the pointer leaving: every handler runs once.
    await tabTo(page, view(page, 'Services'));
    await page.keyboard.press('Tab');
    await page.mouse.move(800, 500);
    await expect(page.locator('.explorer-rail-tooltip:visible')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a hover that comes due after the rail has left the page throws nothing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install();
    await open(page);
    await expect(rail(page)).toBeVisible();
    await page.clock.pauseAt(Date.now() + 60_000);
    // The hover starts its 400ms wait; then the preview is switched off, which takes the rail out of the page.
    await view(page, 'Framework').dispatchEvent('pointerenter', { pointerType: 'mouse' });
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    await expect(rail(page)).toHaveCount(0);
    await page.clock.runFor(400);
    expect(errors).toEqual([]);
  });

  test('a hover still waiting on another button does not replace a focus tooltip', async ({ page }) => {
    // The page's clock moves only when the test says, so focus arrives inside the hover's 400ms wait.
    await page.clock.install();
    await open(page);
    await expect(rail(page)).toBeVisible();
    await page.clock.pauseAt(Date.now() + 60_000);
    await view(page, 'Services').hover();
    await page.clock.runFor(100);
    await tabTo(page, view(page, 'Framework'));
    await expect(tooltip(page)).toHaveText('Framework');
    await page.clock.runFor(600);
    await expect(tooltip(page)).toHaveText('Framework');
  });

  test('a focus tooltip sits beside a button that focus scrolled into view', async ({ page }) => {
    // The rail is 236px high here and needs 245px, so the toggle starts partly below its edge.
    await page.setViewportSize({ width: 1280, height: 300 });
    await open(page);
    expect(await rail(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await tabTo(page, toggle(page));
    await expect.poll(() => rail(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Collapse sidebar');
    await expect
      .poll(async () => {
        const tip = await boxOf(tooltip(page));
        const target = await boxOf(toggle(page));
        return {
          gap: tip.x - (target.x + target.width),
          centered: Math.abs(tip.y + tip.height / 2 - (target.y + target.height / 2)) <= 0.5,
        };
      })
      .toEqual({ gap: 8, centered: true });
  });

  test('the collapse button has a tooltip too, and it reads Expand sidebar once collapsed', async ({ page }) => {
    await open(page);
    await tabTo(page, toggle(page));
    await expect(tooltip(page)).toHaveText('Collapse sidebar');
    const tip = await boxOf(tooltip(page));
    const target = await boxOf(toggle(page));
    expect(tip.x).toBe(target.x + target.width + 8);
    expect(tip.y + tip.height).toBeLessThanOrEqual(800);

    await page.keyboard.press('Enter');
    await expect(toggle(page)).toHaveAccessibleName('Expand sidebar');
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Expand sidebar');
  });
});

test.describe('explorer rail from 960px on a touch screen', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test('a tap shows no tooltip where the device cannot hover', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(true);
    await view(page, 'Packages').tap();
    await page.waitForTimeout(600);
    await expect(tooltip(page)).toBeHidden();
  });

  test('a pen entering a button shows no tooltip where the device cannot hover', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(true);
    await view(page, 'Packages').dispatchEvent('pointerenter', { pointerType: 'pen' });
    await page.waitForTimeout(600);
    await expect(tooltip(page)).toBeHidden();
  });

  test('keyboard focus still shows the tooltip where the device cannot hover', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(true);
    await tabTo(page, view(page, 'Packages'));
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toHaveText('Packages');
  });
});

test.describe('explorer rail below 960px', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the drawer rail keeps labeled 64 by 56px buttons and shows no tooltip', async ({ page }) => {
    await open(page);
    await page.locator('.VPLocalNav button.menu').click();
    await page.getByRole('button', { name: /^Views/ }).click();
    await expect(rail(page)).toBeVisible();
    expect((await boxOf(rail(page))).width).toBe(72);
    for (const name of VIEWS) {
      const button = view(page, name);
      expect(await boxOf(button), name).toMatchObject({ width: 64, height: 56 });
      await expect(button.locator('.explorer-rail-label')).toHaveCSS('font-size', '11px');
      await expectLabelFits(button, name);
    }
    // No tooltip is opened here, which is more than not shown: below 960px the CSS paints none in any case.
    await view(page, 'Framework').hover();
    await page.waitForTimeout(600);
    await expect(tooltip(page)).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(rail(page).locator('.explorer-rail-button:focus-visible')).toHaveCount(1);
    await expect(tooltip(page)).toHaveCount(0);
  });

  test('the selected Framework label is bold and fits its drawer button on one line', async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, 'framework'), VIEW_KEY);
    await open(page);
    await page.locator('.VPLocalNav button.menu').click();
    await page.getByRole('button', { name: /^Views/ }).click();
    const button = view(page, 'Framework');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button.locator('.explorer-rail-label')).toHaveCSS('font-weight', '700');
    await expectLabelFits(button, 'Framework');
    // The other labels are in the regular weight and fit as well.
    for (const name of VIEWS.filter((other) => other !== 'Framework')) {
      await expect(view(page, name).locator('.explorer-rail-label')).toHaveCSS('font-weight', '600');
      await expectLabelFits(view(page, name), name);
    }
  });
});
