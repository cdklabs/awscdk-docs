import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';
import { choose, openSettings, radio, settingsGear, settingsGroup, settingsPanel } from './settings-panel.js';

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(TOPIC_PAGE);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test.describe('site Settings panel', () => {
  test('from 960px the panel is a 320px popover under the gear with three groups and no footer', async ({ page }) => {
    await open(page, 1280, 800);
    await openSettings(page);
    const panel = settingsPanel(page);
    const gear = await box(page, '.VPNavBar .settings-trigger');
    const popover = (await panel.boundingBox())!;
    expect(popover.width).toBe(320);
    expect(popover.height).toBe(264);
    expect(popover.x + popover.width).toBeCloseTo(gear.x + gear.width, 0);
    expect(await panel.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await expect(panel.locator('.filter-settings-title')).toHaveText('Settings');
    await expect(panel.locator('legend')).toHaveText(['Site theme', 'Code theme', 'Layout']);
    await expect(panel.getByRole('radiogroup')).toHaveCount(3);
    await expect(panel.getByRole('button')).toHaveCount(0);
    await expect(panel.locator('hr, .filter-settings-footer, .filter-settings-dot')).toHaveCount(0);
    await expect(settingsGear(page).locator('.filter-settings-button-dot')).toHaveCount(0);
    // Every value is text, and the defaults are chosen.
    await expect(settingsGroup(page, 'Site theme').locator('label')).toHaveText(['Light', 'Device', 'Dark']);
    await expect(settingsGroup(page, 'Code theme').locator('label')).toHaveText(['Light', 'Same as site', 'Dark']);
    await expect(settingsGroup(page, 'Layout').locator('label')).toHaveText(['Spacious', 'Balanced', 'Compact']);
    await expect(radio(settingsGroup(page, 'Site theme'), 'Device')).toBeChecked();
    await expect(radio(settingsGroup(page, 'Layout'), 'Balanced')).toBeChecked();
    // No Language group: the tabs stay in the bar.
    await expect(settingsGroup(page, 'Language')).toHaveCount(0);
    await expect(page.locator('.VPNavBar .language-toggle')).toBeVisible();
  });

  for (const mode of ['light', 'dark'] as const) {
    test(`the chosen segment is filled, the edges are the legend color and the focus ring shows (${mode})`, async ({
      page,
    }) => {
      await page.addInitScript((m) => localStorage.setItem('vitepress-theme-appearance', m), mode);
      await open(page, 1280, 800);
      await openSettings(page);
      const group = settingsGroup(page, 'Layout');
      // The tokens as the panel resolves them.
      const token = (name: string) =>
        settingsPanel(page).evaluate((panel, n) => {
          const probe = document.createElement('span');
          probe.style.color = `var(${n})`;
          panel.appendChild(probe);
          const value = getComputedStyle(probe).color;
          probe.remove();
          return value;
        }, name);
      const [brand2, sidebar, sub] = await Promise.all(
        ['--vp-c-brand-2', '--vp-sidebar-bg-color', '--explorer-sub'].map(token),
      );
      const paint = (el: Element) => {
        const style = getComputedStyle(el);
        return { fill: style.backgroundColor, ink: style.color, weight: style.fontWeight, ring: style.outlineColor };
      };
      const chosen = group.locator('label:has(:checked)');
      const idle = group.locator('label:not(:has(:checked))').first();
      await expect(chosen).toHaveText('Balanced');
      expect(await chosen.evaluate(paint)).toMatchObject({ fill: brand2, ink: sidebar, weight: '600' });
      expect((await idle.evaluate(paint)).fill).not.toBe(brand2);
      expect(await group.locator('.settings-track').evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(sub);
      expect(await group.locator('legend').evaluate((el) => getComputedStyle(el).color)).toBe(sub);

      // Arrow keys select as they move, so keyboard focus sits on the chosen segment. Its ring takes the segment's
      // text color, so it stays visible on the fill.
      await radio(group, 'Spacious').focus();
      await page.keyboard.press('ArrowRight');
      await expect(radio(group, 'Balanced')).toBeFocused();
      await expect.poll(() => chosen.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
      expect((await chosen.evaluate(paint)).ring).toBe(sidebar);
    });
  }

  for (const [width, height] of [
    [375, 812],
    [375, 667],
    [320, 568],
    [414, 896],
  ]) {
    test(`at ${width} x ${height} the sheet holds four groups, does not scroll and keeps Done in view`, async ({ page }) => {
      await open(page, width, height);
      await openSettings(page);
      const sheet = settingsPanel(page);
      await expect(sheet).toHaveAttribute('aria-modal', 'true');
      await expect(sheet.locator('legend')).toHaveText(['Site theme', 'Code theme', 'Layout', 'Language']);
      expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
      const sheetBox = (await sheet.boundingBox())!;
      expect(sheetBox.y + sheetBox.height).toBeCloseTo(height, 0);
      const done = (await sheet.getByRole('button', { name: 'Done' }).boundingBox())!;
      expect(done.width).toBeGreaterThanOrEqual(64);
      expect(done.height).toBeGreaterThanOrEqual(44);
      expect(done.y).toBeGreaterThanOrEqual(0);
      for (const label of await sheet.locator('.settings-segment').all()) {
        expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });
  }

  test('from 768px to 959px the sheet holds three groups and the tabs stay in the bar', async ({ page }) => {
    await open(page, 800, 900);
    await openSettings(page);
    const sheet = settingsPanel(page);
    await expect(sheet.locator('legend')).toHaveText(['Site theme', 'Code theme', 'Layout']);
    await expect(settingsGroup(page, 'Language')).toHaveCount(0);
    expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    expect((await sheet.boundingBox())!.height).toBeCloseTo(311, -1);
    await expect(page.locator('.VPNavBar .language-toggle')).toBeVisible();
  });

  test('crossing to the sheet width with the panel open makes the drawer inert, and closing it lifts that', async ({
    page,
  }) => {
    // The Queue page mounts the Filter settings too; its closed panel must not undo the open sheet's inert state.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/v2/docs/aws-cdk-lib.aws_sqs.Queue');
    await expect(page.locator('.VPSidebar .filter-settings-button')).toBeVisible();
    await openSettings(page);
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(settingsPanel(page)).toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('.VPSidebar')).toHaveJSProperty('inert', true);
    await page.keyboard.press('Escape');
    await expect(settingsPanel(page)).toBeHidden();
    await expect(page.locator('.VPSidebar')).toHaveJSProperty('inert', false);
  });

  test('on a short phone the sticky head never covers the focused segment', async ({ page }) => {
    // 667 x 375, a phone on its side: the sheet holds four groups and scrolls.
    await open(page, 667, 375);
    await openSettings(page);
    const sheet = settingsPanel(page);
    expect(await sheet.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const head = sheet.locator('.filter-settings-head');
    const focusedClear = () =>
      page.evaluate(() => {
        const segment = document.activeElement?.closest('.settings-segment');
        const sheetHead = document.querySelector('#settings-menu-panel .filter-settings-head');
        if (!segment || !sheetHead) return false;
        return segment.getBoundingClientRect().top >= sheetHead.getBoundingClientRect().bottom - 0.5;
      });
    // Down to the last group, then back up: each focused segment sits below the head.
    for (const legend of ['Code theme', 'Layout', 'Language']) {
      await page.keyboard.press('Tab');
      await expect(settingsGroup(page, legend).locator('input:focus')).toHaveCount(1);
      expect(await focusedClear(), `${legend} below the head`).toBe(true);
    }
    for (const legend of ['Layout', 'Code theme', 'Site theme']) {
      await page.keyboard.press('Shift+Tab');
      await expect(settingsGroup(page, legend).locator('input:focus')).toHaveCount(1);
      expect(await focusedClear(), `${legend} below the head`).toBe(true);
    }
    await expect(head).toBeVisible();
  });

  test('the Language group lays five languages in two rows and a choice applies and persists', async ({ page }) => {
    await open(page, 375, 812);
    await openSettings(page);
    const language = settingsGroup(page, 'Language');
    await expect(language.getByRole('radio')).toHaveCount(5);
    await expect(language.locator('label')).toHaveText(['TypeScript', 'Python', 'Java', 'C#', 'Go']);
    const tops = await language.locator('label').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops[0]).toBe(tops[1]);
    expect(tops[2]).toBe(tops[3]);
    expect(tops[3]).toBe(tops[4]);
    expect(tops[2]).toBeGreaterThan(tops[1]);
    await expect(radio(language, 'TypeScript')).toBeChecked();

    await choose(language, 'Go');
    await expect(radio(language, 'Go')).toBeChecked();
    await expect(page).toHaveURL(/[?&]lang=go/);
    expect(await page.evaluate(() => localStorage.getItem('cdk-docs-language'))).toBe('go');
    await expect(page.locator('.lang-tabs').first()).toHaveAttribute('data-active', 'go');

    await page.reload();
    await openSettings(page);
    await expect(radio(settingsGroup(page, 'Language'), 'Go')).toBeChecked();
  });

  test('the sheet is modal: the scrim and Escape close it, Tab wraps, and the drawer is inert', async ({ page }) => {
    await open(page, 375, 812);
    await openSettings(page);
    const sheet = settingsPanel(page);
    await expect(page.locator('.VPSidebar')).toHaveJSProperty('inert', true);
    // Focus starts on the chosen value of the first group. Done is the first control: Shift+Tab from it wraps to the
    // last group, and Tab from there wraps back to Done.
    await expect(radio(settingsGroup(page, 'Site theme'), 'Device')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(sheet.getByRole('button', { name: 'Done' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(radio(settingsGroup(page, 'Language'), 'TypeScript')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(sheet.getByRole('button', { name: 'Done' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(settingsGear(page)).toBeFocused();
    await expect(page.locator('.VPSidebar')).toHaveJSProperty('inert', false);

    await openSettings(page);
    await page.mouse.click(180, 100);
    await expect(sheet).toBeHidden();

    await openSettings(page);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();
  });

  for (const width of [320, 360, 375, 414, 460, 767]) {
    test(`at ${width}px the bar fits logo, version, search, gear and menu button with touching 44px hit areas`, async ({ page }) => {
      await open(page, width, 800);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const parts = {
        logo: '.VPNavBar .VPNavBarTitle > a.title',
        badge: '.VPNavBar .content-body > .version-badge',
        search: '.VPNavBar .content-body > .search .nav-search-btn-wait',
        gear: '.VPNavBar .content-body > .SettingsMenu .settings-trigger',
        menu: '.VPNavBar .VPNavBarHamburger',
      };
      // The hit area: how far above and below its center a press still lands on the control.
      const hitHeight = (selector: string) =>
        page.locator(selector).first().evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          const hits = (at: number) => {
            const target = document.elementFromPoint(x, at);
            return !!target && (target === el || el.contains(target));
          };
          let up = 0;
          while (up < 100 && hits(y - up - 0.25)) up += 0.25;
          let down = 0;
          while (down < 100 && hits(y + down + 0.25)) down += 0.25;
          return up + down;
        });
      const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
      for (const [name, selector] of Object.entries(parts)) {
        await expect(page.locator(selector), name).toBeVisible();
        boxes[name] = await box(page, selector);
        expect(boxes[name].width, `${name} width`).toBeGreaterThanOrEqual(44);
        expect(await hitHeight(selector), `${name} hit height`).toBeGreaterThanOrEqual(43.5);
      }
      // The badge itself is a 32px pill; its overlay gives it the 44px hit area.
      expect(boxes.badge.height).toBeCloseTo(32, 0);
      const order = ['logo', 'badge', 'search', 'gear', 'menu'];
      for (let i = 1; i < order.length; i++) {
        const before = boxes[order[i - 1]];
        expect(boxes[order[i]].x, `${order[i - 1]} and ${order[i]} do not overlap`).toBeGreaterThanOrEqual(
          before.x + before.width - 0.5,
        );
      }
      // The search, gear and menu button touch; the badge keeps 8px before the search icon.
      const gap = (a: string, b: string) => boxes[b].x - (boxes[a].x + boxes[a].width);
      expect(gap('search', 'gear')).toBeCloseTo(0, 0);
      expect(gap('gear', 'menu')).toBeCloseTo(0, 0);
      expect(gap('badge', 'search')).toBeCloseTo(8, 0);
      expect(gap('logo', 'badge')).toBeGreaterThanOrEqual(16);
      expect(boxes.logo.x).toBeCloseTo(24, 0);
      expect(width - (boxes.menu.x + boxes.menu.width)).toBeCloseTo(8, 0);
      const padding = await page.locator(parts.badge).evaluate((el) => getComputedStyle(el).paddingLeft);
      expect(padding).toBe('4px');
      const searchPadding = await page.locator('.VPNavBar .content-body > .search').evaluate((el) => getComputedStyle(el).paddingLeft);
      expect(searchPadding).toBe('0px');
      await expect(page.locator('.VPNavBar .language-toggle')).toBeHidden();
    });
  }
});

test('the Settings panel and the Filter settings panel draw the same box, title and legend', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/v2/docs/aws-cdk-lib.aws_sqs.Queue');
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  const look = (menu: Element) => {
    const pick = (el: Element | null, props: string[]) => {
      const style = getComputedStyle(el!);
      return props.map((prop) => style.getPropertyValue(prop));
    };
    return {
      box: pick(menu, ['padding', 'border', 'border-radius', 'background-color', 'box-shadow', 'font-size', 'line-height']),
      title: pick(menu.querySelector('.filter-settings-title'), ['padding', 'font-size', 'font-weight']),
      legend: pick(menu.querySelector('legend'), ['padding', 'color', 'font-size', 'font-weight', 'letter-spacing', 'text-transform']),
    };
  };
  await openSettings(page);
  const settings = await settingsPanel(page).evaluate(look);
  await page.keyboard.press('Escape');
  await page.locator('.VPSidebar .filter-settings-button').click();
  const filter = page.getByRole('dialog', { name: 'Filter settings' });
  await expect(filter).toBeVisible();
  expect(await filter.evaluate(look)).toEqual(settings);
});
