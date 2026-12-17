import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE, showEveryRow } from './fixture.js';

// Sidebar indentation. The Jest test only string-matches api-sidebar.css;
// these assertions run against the built, hydrated site and pin each
// parent/child step plus sibling alignment.
test.describe('sidebar indentation steps at every nesting level', () => {
  test.beforeEach(({ page }) => showEveryRow(page));

  interface Row {
    depth: number;
    kind: 'group' | 'link';
    paddingLeft: number;
  }

  /**
   * Collect every VISIBLE sidebar row: its nesting depth (from the
   * --api-sidebar-depth inline style ApiSidebarItem.vue sets) plus the
   * COMPUTED left padding of the rendered group button / leaf link.
   */
  async function collectRows(page: Page): Promise<Row[]> {
    return page.evaluate(() => {
      const rows: { depth: number; kind: 'group' | 'link'; paddingLeft: number }[] = [];
      document
        .querySelectorAll<HTMLElement>('.api-sidebar .api-sidebar-item')
        .forEach((li) => {
          const depth = parseInt(
            li.style.getPropertyValue('--api-sidebar-depth'),
            10,
          );
          const el = li.querySelector<HTMLElement>(
            ':scope > .api-sidebar-group, :scope > .api-sidebar-link',
          );
          // Skip rows inside a collapsed (display: none) subtree.
          if (!el || el.offsetParent === null || Number.isNaN(depth)) return;
          rows.push({
            depth,
            kind: el.classList.contains('api-sidebar-group') ? 'group' : 'link',
            paddingLeft: parseFloat(getComputedStyle(el).paddingLeft),
          });
        });
      return rows;
    });
  }

  test('each nesting level adds one density-token indent', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await page
      .getByRole('textbox', { name: 'Filter navigation in the sidebar' })
      .fill('Topic');
    await expect(page.locator('.api-sidebar a.api-sidebar-link').first()).toBeVisible();

    const rows = await collectRows(page);
    expect(Math.max(...rows.map((row) => row.depth))).toBeGreaterThanOrEqual(3);
    for (const row of rows) {
      const caretOffset = row.kind === 'link' ? 16 : 0;
      const expected = Math.max(row.depth - 1, 0) * 14 + caretOffset;
      expect(row.paddingLeft).toBeCloseTo(expected, 1);
    }
  });

  test('children step right and siblings share one text column', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await page
      .getByRole('textbox', { name: 'Filter navigation in the sidebar' })
      .fill('Topic');
    await expect(page.locator('.api-sidebar a.api-sidebar-link').first()).toBeVisible();

    const measurements = await page.evaluate(() => {
      const labelX = (li: HTMLElement) => {
        const row = li.querySelector<HTMLElement>(
          ':scope > .api-sidebar-group, :scope > .api-sidebar-link',
        );
        if (!row || row.offsetParent === null) return undefined;
        if (row.classList.contains('api-sidebar-group')) {
          return row.querySelector<HTMLElement>('.api-sidebar-text')?.getBoundingClientRect().x;
        }
        return row.getBoundingClientRect().x + parseFloat(getComputedStyle(row).paddingLeft);
      };

      return [...document.querySelectorAll<HTMLElement>('.api-sidebar .api-sidebar-item')]
        .flatMap((li) => {
          const x = labelX(li);
          const parent = li.parentElement?.closest<HTMLElement>('.api-sidebar-item');
          const parentX = parent ? labelX(parent) : undefined;
          if (x === undefined || parentX === undefined) return [];
          return [{
            depth: parseInt(li.style.getPropertyValue('--api-sidebar-depth'), 10),
            x,
            parentX,
            parentKey: parent!.dataset.key ?? parent!.textContent ?? '',
          }];
        });
    });

    expect(measurements.some((row) => row.depth >= 3)).toBe(true);
    for (const row of measurements.filter((item) => item.depth >= 2)) {
      expect(row.x - row.parentX).toBeCloseTo(14, 1);
    }

    const siblingColumns = new Map<string, number[]>();
    for (const row of measurements) {
      const xs = siblingColumns.get(row.parentKey) ?? [];
      xs.push(row.x);
      siblingColumns.set(row.parentKey, xs);
    }
    const mixedSiblings = [...siblingColumns.values()].find((xs) => xs.length >= 2);
    expect(mixedSiblings).toBeDefined();
    for (const x of mixedSiblings!) {
      expect(Math.abs(x - mixedSiblings![0])).toBeLessThanOrEqual(1);
    }
  });
});
