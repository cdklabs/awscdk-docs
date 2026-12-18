import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE, CONSTRUCT_PAGE } from './fixture.js';
import { choose, openSettings as openPanel, radio, settingsGroup, settingsPanel } from './settings-panel.js';

// The Layout density picker: a third group in the Settings panel, after Site theme and Code theme. Spacious /
// Balanced / Compact (loosest to tightest) set the `--density-*` presets in
// density.css.
//
// The e2e fixture site keeps aws_sqs and aws_sns, not aws_s3, so the built
// Queue page stands in for Bucket: it has the same member rows and outline.

async function openSettings(page: Page): Promise<Locator> {
  await openPanel(page);
  return settingsGroup(page, 'Layout');
}

async function trackTransitionSheets(page: Page, mode: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((storedMode) => {
    localStorage.setItem('cdk-docs-density', 'spacious');
    localStorage.setItem('vitepress-theme-appearance', storedMode);
    (window as unknown as { __transitionSheets: number }).__transitionSheets = 0;
    const append = Node.prototype.appendChild;
    Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
      if (node instanceof HTMLStyleElement && /transition:\s*none/.test(node.textContent ?? '')) {
        (window as unknown as { __transitionSheets: number }).__transitionSheets++;
      }
      return append.call(this, node) as T;
    };
  }, mode);
}

async function transitionSheetCount(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __transitionSheets: number }).__transitionSheets,
  );
}

/** Rendered heights of the first member row, outline entry and sidebar item. */
async function heights(page: Page): Promise<{ row: number; outline: number; sidebar: number }> {
  return page.evaluate(() => {
    const h = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`missing ${selector}`);
      return el.getBoundingClientRect().height;
    };
    return {
      row: h('.member-list .member-row'),
      outline: h('.VPDocAsideOutline a.outline-link'),
      sidebar: h('.api-sidebar-link'),
    };
  });
}

test.describe('layout density picker', () => {
  test('sits after Site theme and Code theme, labeled Layout, in Spacious / Balanced / Compact order', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    await expect(layout).toBeVisible();
    await expect(settingsPanel(page).locator('legend')).toHaveText(['Site theme', 'Code theme', 'Layout']);
    const names = await layout.getByRole('radio').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
    expect(names).toEqual(['spacious', 'balanced', 'compact']);
    await expect(layout.locator('label')).toHaveText(['Spacious', 'Balanced', 'Compact']);
    // Out of the box the layout is Balanced, with no attribute.
    await expect(radio(layout, 'Balanced')).toBeChecked();
    await expect(page.locator('html')).not.toHaveAttribute('data-density');
    // Each segment is at least a 24px target (WCAG 2.5.8).
    for (const box of await layout.locator('label').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))) {
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }
  });

  test('a choice applies at once, is stored, and survives a reload', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    await choose(layout, 'Spacious');
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    expect(await page.evaluate(() => localStorage.getItem('cdk-docs-density'))).toBe('spacious');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    const again = await openSettings(page);
    await expect(radio(again, 'Spacious')).toBeChecked();

    await choose(again, 'Balanced');
    await expect(page.locator('html')).not.toHaveAttribute('data-density');
  });

  test('Compact is never looser than Balanced, and Spacious is looser', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    const balanced = await heights(page);

    await choose(layout, 'Compact');
    const compact = await heights(page);

    await choose(layout, 'Spacious');
    const spacious = await heights(page);

    // Sidebar: Compact is tighter, Spacious looser.
    expect(compact.sidebar).toBeLessThan(balanced.sidebar);
    expect(spacious.sidebar).toBeGreaterThan(balanced.sidebar);
    // Sidebar items keep a 24px target at every level.
    for (const level of [compact, balanced, spacious]) expect(level.sidebar).toBeGreaterThanOrEqual(24);
    // Member rows: Compact is shorter than Balanced, Spacious taller.
    expect(compact.row).toBeLessThan(balanced.row);
    expect(spacious.row).toBeGreaterThan(balanced.row);
    // Outline: Compact <= Balanced <= Spacious (Compact's 24px floor can meet
    // a tight Balanced).
    expect(compact.outline).toBeLessThanOrEqual(balanced.outline);
    expect(balanced.outline).toBeLessThanOrEqual(spacious.outline);
  });

  test('the sidebar link reads the settled font, line height and padding per level', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    const read = () =>
      page.evaluate(() => {
        const el = document.querySelector('.api-sidebar a.api-sidebar-link')!;
        const s = getComputedStyle(el);
        // Group headings carry the caret, whose box follows the same line
        // token, so a group row is never taller than a link row.
        const group = document.querySelector('.api-sidebar button.api-sidebar-group')!.getBoundingClientRect().height;
        const link = el.getBoundingClientRect().height;
        return { font: s.fontSize, line: s.lineHeight, padding: s.paddingTop, groupNoTaller: group <= link + 0.5 };
      });
    // Balanced: 14px on the Explorer's 20px line (explorer.css) with 4px padding, 28px items.
    expect(await read()).toEqual({ font: '14px', line: '20px', padding: '4px', groupNoTaller: true });
    await choose(layout, 'Compact');
    // Compact: same type and line, one padding step tighter, 26px items.
    expect(await read()).toEqual({ font: '14px', line: '20px', padding: '3px', groupNoTaller: true });
    await choose(layout, 'Spacious');
    // Spacious: one font step up on the same line ratio and one padding step looser, 31.4px items.
    expect(await read()).toEqual({ font: '15px', line: '21.4286px', padding: '5px', groupNoTaller: true });
  });

  test('member-row type and padding follow the level', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    const read = () =>
      page.evaluate(() => {
        const style = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) throw new Error(`missing ${sel}`);
          return getComputedStyle(el);
        };
        return {
          name: style('.member-list .member-line').fontSize,
          type: style('.member-list .member-type').fontSize,
          prose: style('.member-list .member-summary').fontSize,
          pad: style('.member-list .member-row').paddingTop,
        };
      });
    const expected = {
      compact: { name: '14px', type: '13px', prose: '13px', pad: '12px' },
      balanced: { name: '15px', type: '14px', prose: '14px', pad: '13px' },
      spacious: { name: '15px', type: '14px', prose: '14px', pad: '16px' },
    };
    expect(await read()).toEqual(expected.balanced);
    await choose(layout, 'Compact');
    expect(await read()).toEqual(expected.compact);
    await choose(layout, 'Spacious');
    expect(await read()).toEqual(expected.spacious);
  });

  test('Spacious opens every fold-out; Balanced and Compact close them', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    const foldouts = page.locator('.vp-doc details.member-disclosure, .vp-doc details.chain-more');
    const count = await foldouts.count();
    expect(count).toBeGreaterThan(0);
    const openCount = () =>
      page.evaluate(
        () => document.querySelectorAll('.vp-doc details.member-disclosure[open], .vp-doc details.chain-more[open]').length,
      );
    expect(await openCount()).toBe(0);
    await choose(layout, 'Spacious');
    expect(await openCount()).toBe(count);
    await choose(layout, 'Compact');
    expect(await openCount()).toBe(0);

    // A stored Spacious choice opens them on load, too.
    await choose(layout, 'Spacious');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    expect(await openCount()).toBe(count);
  });

  test('a client-side navigation at Spacious opens the new page\'s fold-outs', async ({ page }) => {
    // The pre-paint bootstrap only runs on a full load. After an in-app route
    // change the new page's fold-outs start closed, so the router hook in the
    // theme entry has to reapply the level.
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    await choose(layout, 'Spacious');
    await page.keyboard.press('Escape');
    // A marker that a full load would wipe, so the test proves the SPA path.
    await page.evaluate(() => {
      (window as unknown as { __spa: boolean }).__spa = true;
    });
    await page.locator('.vp-doc a[href$="/aws-cdk-lib.aws_sqs.QueueProps.html"]').first().click();
    await page.waitForURL(/aws_sqs\.QueueProps\.html/);
    await expect(page.locator('h1')).toContainText('QueueProps');
    expect(await page.evaluate(() => (window as unknown as { __spa?: boolean }).__spa)).toBe(true);

    const foldouts = page.locator('.vp-doc details.member-disclosure, .vp-doc details.chain-more');
    await expect.poll(() => foldouts.count()).toBeGreaterThan(0);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.querySelectorAll('.vp-doc details.member-disclosure:not([open]), .vp-doc details.chain-more:not([open])').length,
        ),
      )
      .toBe(0);
  });

  for (const [pageName, path] of [
    ['Queue', QUEUE_PAGE],
    ['Construct', CONSTRUCT_PAGE],
  ] as const) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${pageName} adds no transition-off sheet on ${mode} startup`, async ({ page }) => {
        await trackTransitionSheets(page, mode);
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expect(await transitionSheetCount(page)).toBe(0);
      });
    }
  }

  test('a real site theme change suppresses transitions at Spacious', async ({ page }) => {
    await trackTransitionSheets(page, 'light');
    await page.goto(QUEUE_PAGE);
    await page.waitForLoadState('networkidle');
    expect(await transitionSheetCount(page)).toBe(0);

    await openPanel(page);
    await choose(settingsGroup(page, 'Site theme'), 'Dark');
    await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    await expect.poll(() => transitionSheetCount(page)).toBeGreaterThan(0);
  });

  test('body prose, code blocks and the navbar do not change with the level', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    const read = () =>
      page.evaluate(() => {
        const font = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).fontSize : null;
        };
        return {
          prose: font('.vp-doc p'),
          code: font('.vp-doc pre code'),
          navbar: document.querySelector('.VPNavBar')!.getBoundingClientRect().height,
        };
      });
    const before = await read();
    await choose(layout, 'Compact');
    expect(await read()).toEqual(before);
    await choose(layout, 'Spacious');
    expect(await read()).toEqual(before);
  });

  test('keyboard: the arrow keys move the choice and Tab leaves the group', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    await radio(layout, 'Balanced').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(radio(layout, 'Spacious')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(radio(layout, 'Compact')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
    // Tab leaves the group: from the chosen radio that is not the last, focus does not move to another radio of it.
    await page.keyboard.press('ArrowLeft');
    await expect(radio(layout, 'Balanced')).toBeChecked();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).not.toBe(
      'settings-layout',
    );
  });

  test('the phone sheet includes the Layout group', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 });
    await page.goto(QUEUE_PAGE);
    const layout = await openSettings(page);
    await expect(layout).toBeVisible();
    await choose(layout, 'Compact');
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  });
});
