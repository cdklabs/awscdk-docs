import { expect, test } from '@playwright/test';
import {
  ABSTRACT_CLASS_PAGE,
  ABSTRACT_CONSTRUCT_PAGE,
  API_OVERVIEW,
  CFN_QUEUE_PAGE,
  CONSTRUCT_LIBRARY_PAGE,
  DEPRECATED_TYPE_PAGE,
  EXPERIMENTAL_TYPE_PAGE,
  QUEUE_GRANTS_PAGE,
  QUEUE_PAGE,
  SQS_OVERVIEW_PAGE,
  SUBSCRIPTION_FILTER_PAGE,
} from './fixture.js';

/** Computed foreground and background, as one comparable string. */
const PAINT = (el: Element) => {
  const style = getComputedStyle(el);
  return `${style.color}|${style.backgroundColor}`;
};

// Type page header presentation: the kind and stability chips, the page action
// pills, and the source link's affordance in the type-metadata block. All of
// it is only observable in a browser — a stylesheet assertion passes against
// rules that never reach the element, and the pills are teleported into the
// row by two components, which no unit test loads.
//
// Coverage limit: the fixture carries no L3 pattern construct, which is pinned
// at the docgen layer in `test/construct-pages.test.ts` and for contrast in
// `test/theme.test.ts`.
test.describe('type page header', () => {
  test('the kind and the stability are chips of the row under the title, not of the title', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const title = page.locator('h1');
    await expect(title).toHaveText('Queue');
    // Nothing is left in the H1 to lift off its own baseline.
    await expect(page.locator('h1 .VPBadge')).toHaveCount(0);
    await expect(page.locator('h1 .header-tag')).toHaveCount(0);

    const kind = page.locator('.type-header-row .type-chip-kind');
    const stability = page.locator('.type-header-row .type-chip-stability');
    await expect(kind).toHaveText('L2 construct');
    await expect(stability).toHaveText('Stable');
    // A space between the chips, so the two labels do not reach a screen
    // reader, a copied selection or a reader view as `L2 constructStable`.
    const rowText = await page.locator('.type-header-row').evaluate((el) => el.textContent ?? '');
    expect(rowText).toContain('L2 construct Stable');
    // The row sits below the title, and the two chips share its first line.
    const titleBox = (await title.boundingBox())!;
    const kindBox = (await kind.boundingBox())!;
    const stabilityBox = (await stability.boundingBox())!;
    expect(kindBox.y).toBeGreaterThan(titleBox.y + titleBox.height - 1);
    expect(Math.abs(kindBox.y - stabilityBox.y)).toBeLessThanOrEqual(1);
    expect(stabilityBox.x).toBeGreaterThan(kindBox.x);
    // The row's own 8px gap is the whole separation: a white-space-only text
    // run between flex items is not rendered, so the space added for the
    // reading order costs no layout.
    expect(stabilityBox.x - (kindBox.x + kindBox.width)).toBeCloseTo(8, 0);

    // The larger title is keyed on an H1 the header block follows, so whether
    // it lands depends on the rendered DOM. A hand-written page has the block
    // too, so it has the larger title; the homepage has neither.
    const titleSize = (el: Element) => getComputedStyle(el).fontSize;
    expect(await title.evaluate(titleSize)).toBe('42px');
    await page.goto(CONSTRUCT_LIBRARY_PAGE);
    expect(await page.locator('h1').evaluate(titleSize)).toBe('42px');
    await page.goto('/');
    await expect(page.locator('.type-header')).toHaveCount(0);
    expect(await page.locator('h1').first().evaluate(titleSize)).not.toBe('42px');
  });

  test('the Added in badge sits on the H1 text baseline row', async ({ page }) => {
    // The `Added in vX.Y.Z` badge is the one badge an API H1 still carries, and
    // `api-layout.css` overrides VitePress's stock treatment to hold it on the
    // title's baseline. No fixture page carries one, because the ledger marks
    // only types introduced in the documented minor line, so the badge is
    // appended to the live H1 here and measured against the title text.
    await page.goto(QUEUE_PAGE);
    const name = page.locator('h1 span[data-pagefind-weight]');
    await expect(name).toBeVisible();

    // A fixed pixel threshold is the wrong instrument: `vertical-align: middle`
    // aligns the badge's middle with the parent's x-height middle rather than
    // with the center of the line box, so a correctly aligned badge still sits
    // a few px off center. So measure the override DIFFERENTIALLY: read the
    // offset as shipped, then put VitePress's stock declarations back inline
    // and read it again. That is the only form of the claim that cannot be
    // satisfied by the override's absence.
    const offsets = await page.evaluate((nameSel) => {
      const h1 = document.querySelector('h1')!;
      const badge = document.createElement('span');
      badge.className = 'VPBadge tip api-badge';
      badge.textContent = 'Added in v2.200.0';
      h1.append(badge);
      const nameEl = document.querySelector(nameSel)!;
      const delta = () => {
        const b = badge.getBoundingClientRect();
        const n = nameEl.getBoundingClientRect();
        return Math.abs((b.top + b.height / 2) - (n.top + n.height / 2));
      };
      const shipped = delta();
      badge.style.verticalAlign = 'top';
      badge.style.transform = 'translateY(-2px)';
      const stock = delta();
      badge.style.verticalAlign = '';
      badge.style.transform = '';
      const restored = delta();
      const height = nameEl.getBoundingClientRect().height;
      badge.remove();
      return { shipped, stock, restored, height };
    }, 'h1 span[data-pagefind-weight]');

    // Removing the override moves the badge measurably further off the row.
    expect(offsets.stock).toBeGreaterThan(offsets.shipped + 1);
    // And the shipped offset is a fraction of the line box, not a stagger.
    expect(offsets.shipped).toBeLessThan(offsets.height / 4);
    // The inline mutation was undone, so the two readings are comparable.
    expect(offsets.restored).toBeCloseTo(offsets.shipped, 1);
  });

  test('a chip edge is its own ink, so it is visible rather than a pale tint', async ({ page }) => {
    // `currentColor` makes the edge the ink, whose contrast against the chip
    // fill the unit suite already pins. Only a browser can confirm the edge
    // resolves to that ink rather than to a tint lower in the cascade.
    await page.goto(QUEUE_PAGE);
    const measured = await page.locator('.type-header-row .type-chip-kind').evaluate((el) => {
      const style = getComputedStyle(el);
      return { color: style.color, border: style.borderTopColor, width: style.borderTopWidth };
    });
    expect(measured.border).toBe(measured.color);
    expect(parseFloat(measured.width)).toBeGreaterThanOrEqual(1);
  });

  test('an L1 chip and an L2 chip are different colors', async ({ page }) => {
    const colors: string[] = [];
    for (const url of [CFN_QUEUE_PAGE, QUEUE_PAGE]) {
      await page.goto(url);
      const chip = page.locator('.type-header-row .type-chip-kind');
      await expect(chip).toBeVisible();
      colors.push(await chip.evaluate(PAINT));
    }
    expect(colors[0]).not.toBe(colors[1]);
  });

  test('a Facade page chips itself Facade, in its own color', async ({ page }) => {
    // `buildFacadeIndex` classifies Facades and the module type list and sidebar
    // label them, so the page header chips `Facade` rather than a plain `Class`.
    await page.goto(QUEUE_GRANTS_PAGE);
    const chip = page.locator('.type-header-row .type-chip-kind');
    await expect(chip).toHaveText('Facade');
    const facade = await chip.evaluate(PAINT);

    await page.goto(QUEUE_PAGE);
    const level = await page.locator('.type-header-row .type-chip-kind').evaluate(PAINT);
    expect(facade).not.toBe(level);
  });

  test('the page actions are outlined pills at the trailing edge of the row', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    const copy = page.locator('.type-header-row .copy-markdown-main');
    const star = page.locator('.type-header-row .favorite-star-button');
    await expect(copy).toBeVisible();
    await expect(star).toBeVisible();

    // Copy Markdown before the star, both to the right of the chips.
    const chipBox = (await page.locator('.type-header-row .type-chip-kind').boundingBox())!;
    const copyBox = (await copy.boundingBox())!;
    const starBox = (await star.boundingBox())!;
    expect(copyBox.x).toBeGreaterThan(chipBox.x + chipBox.width);
    expect(starBox.x).toBeGreaterThan(copyBox.x);

    // A 2px brand edge makes the control boundary visible, and is read as a
    // resolved color so a token rename cannot alibi it.
    const brand = await page.evaluate(() => {
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      probe.style.color = 'var(--vp-c-brand-1)';
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    });
    for (const pill of [copy, star]) {
      const style = await pill.evaluate((el) => {
        const s = getComputedStyle(el);
        return { width: s.borderTopWidth, color: s.borderTopColor, radius: s.borderTopLeftRadius };
      });
      expect(parseFloat(style.width)).toBeGreaterThanOrEqual(2);
      expect(style.color).toBe(brand);
      expect(parseFloat(style.radius)).toBeGreaterThanOrEqual(20);
    }
  });

  test('every control in the row shows a keyboard focus ring', async ({ page }) => {
    await page.goto(EXPERIMENTAL_TYPE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    for (const selector of [
      '.type-breadcrumb a',
      '.type-header-row a.type-chip-stability',
      '.type-header-row .copy-markdown-main',
      '.type-header-row .copy-markdown-options',
      '.type-header-row .favorite-star-button',
    ]) {
      const control = page.locator(selector).first();
      const outline = await control.evaluate((el) => {
        (el as HTMLElement).focus();
        const style = getComputedStyle(el);
        return { width: style.outlineWidth, style: style.outlineStyle };
      });
      expect(outline.style, selector).not.toBe('none');
      expect(parseFloat(outline.width), selector).toBeGreaterThanOrEqual(2);
    }
  });

  test('the Copy Markdown menu still opens from its place in the row', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    const options = page.locator('.type-header-row .copy-markdown-options');
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    await options.click();
    await expect(options).toHaveAttribute('aria-expanded', 'true');
    const item = page.locator('.copy-markdown-menu [role="menuitem"]');
    await expect(item).toBeVisible();
    // The menu is positioned against its own control, so it opens inside the
    // viewport from the row rather than off the trailing edge.
    const box = (await item.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.keyboard.press('Escape');
    await expect(options).toHaveAttribute('aria-expanded', 'false');
  });

  test('the experimental chip links to the stability guide and keeps its own ink', async ({ page }) => {
    // The chip row's only link. Its ink has to beat VitePress's own
    // `.vp-doc a`, which only a measurement can settle.
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(EXPERIMENTAL_TYPE_PAGE);
      const chip = page.locator('.type-header-row a.type-chip-stability');
      await expect(chip).toHaveText('Experimental');
      await expect(chip).toHaveAttribute('href', /stability/);
      const measured = await chip.evaluate((el) => {
        const probe = document.createElement('span');
        document.body.appendChild(probe);
        probe.style.color = 'var(--th-exp-text)';
        const token = getComputedStyle(probe).color;
        probe.remove();
        const style = getComputedStyle(el);
        return {
          color: style.color,
          token,
          decoration: style.textDecorationLine,
          border: style.borderTopColor,
          weight: style.fontWeight,
        };
      });
      expect(measured.color, scheme).toBe(measured.token);
      expect(measured.border, scheme).toBe(measured.token);
      expect(measured.decoration, scheme).toBe('none');
      // `.vp-doc a` sets weight 500 and outranks `.type-chip`, so only a
      // measurement shows the chip matching the kind chip beside it.
      expect(measured.weight, scheme).toBe('700');

      // And under the pointer. VitePress's `.vp-doc a:hover` has the same
      // specificity as the resting chip rule, so the hover selector is what
      // makes the chip ink win whatever order the stylesheets load in. This
      // measurement cannot show that part, since the shipped order already
      // favors `api-layout.css`; it pins the hover ink itself.
      await chip.hover();
      const hovered = await chip.evaluate((el) => {
        const style = getComputedStyle(el);
        return { color: style.color, decoration: style.textDecorationLine, fill: style.backgroundColor };
      });
      expect(hovered.color, `${scheme} hover`).toBe(measured.token);
      expect(hovered.decoration, `${scheme} hover`).toBe('none');
      // The fill moves 6% toward the ink: #f6e8bc light (darker), #4d2b0a dark (lighter).
      // Chrome reports a `color-mix()` result as `color(srgb r g b)` in 0..1.
      const channels = (value: string) => {
        const srgb = value.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
        if (srgb) return srgb.slice(1, 4).map((c) => Math.round(Number(c) * 255));
        return (value.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      };
      expect(channels(hovered.fill), `${scheme} hover`).toEqual(
        scheme === 'light' ? [246, 232, 188] : [77, 43, 10],
      );

      // And focused: still no underline. The focus ring is measured in
      // 'every control in the row shows a keyboard focus ring' above.
      await page.mouse.move(0, 0);
      await chip.focus();
      const focused = await chip.evaluate((el) => getComputedStyle(el).textDecorationLine);
      expect(focused, `${scheme} focus`).toBe('none');
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('no chip in the row carries a text underline, at rest or hovered', async ({ page }) => {
    // Kind and stability chips on an experimental, a stable, a deprecated and
    // an L1 page, in both schemes. Only the Experimental chip is a link, so it
    // is the only one hovered.
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const url of [EXPERIMENTAL_TYPE_PAGE, QUEUE_PAGE, DEPRECATED_TYPE_PAGE, CFN_QUEUE_PAGE]) {
        await page.goto(url);
        const chips = page.locator('.type-header-row .type-chip');
        expect(await chips.count(), `${scheme} ${url}`).toBeGreaterThanOrEqual(2);
        const lines = await chips.evaluateAll((els) => els.map((el) => getComputedStyle(el).textDecorationLine));
        for (const line of lines) expect(line, `${scheme} ${url}`).not.toContain('underline');
        const link = page.locator('.type-header-row a.type-chip');
        if (await link.count()) {
          await link.hover();
          const hovered = await link.evaluate((el) => getComputedStyle(el).textDecorationLine);
          expect(hovered, `${scheme} ${url} hover`).not.toContain('underline');
          await page.mouse.move(0, 0);
        }
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('an L1 type chips External in its own gray, in both schemes', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(CFN_QUEUE_PAGE);
      const chip = page.locator('.type-header-row .type-chip-stability');
      await expect(chip).toHaveText('External');
      await expect(chip).toHaveClass(/type-chip-external/);
      // Text, not a link: `external` is not a level the stability guide ranks.
      await expect(page.locator('.type-header-row a.type-chip-stability')).toHaveCount(0);
      const measured = await chip.evaluate((el) => {
        const probe = document.createElement('span');
        document.body.appendChild(probe);
        probe.style.color = 'var(--th-ext-text)';
        const ink = getComputedStyle(probe).color;
        probe.style.color = 'var(--th-ext-bg)';
        const fill = getComputedStyle(probe).color;
        probe.remove();
        const style = getComputedStyle(el);
        return { ink, fill, color: style.color, background: style.backgroundColor, border: style.borderTopColor };
      });
      expect(measured.color, scheme).toBe(measured.ink);
      expect(measured.border, scheme).toBe(measured.ink);
      expect(measured.background, scheme).toBe(measured.fill);
      // Both schemes resolve the token to a different gray, so the dark page is not reading the light pair.
      expect(measured.fill, scheme).toBe(scheme === 'light' ? 'rgb(241, 241, 245)' : 'rgb(42, 51, 64)');
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('a deprecated type strikes its title, chips Deprecated and announces its name', async ({ page }) => {
    await page.goto(DEPRECATED_TYPE_PAGE);
    const title = page.locator('.vp-doc h1 .type-title-deprecated');
    await expect(title).toHaveText('Default');
    expect(await title.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('line-through');
    await expect(page.locator('.type-header-row .type-chip-deprecated')).toHaveText('Deprecated');
    await expect(page.locator('.type-deprecated-note')).toContainText('Deprecated:');
    // The reason is Markdown, so its code span renders as code instead of printing backticks.
    await expect(page.locator('.type-deprecated-note code')).toHaveText('<SERVICE>.amazonaws.com');
    await expect(page.locator('.type-deprecated-note')).not.toContainText('`');
    // That paragraph also has to shed VitePress's own 28px line height, which
    // beats the note's declared 20px wherever the stylesheet is only read as text.
    expect(await page.locator('.type-deprecated-note p')
      .evaluate((el) => getComputedStyle(el).lineHeight)).toBe('20px');
    // The struck title wraps the weighted span in one more element, which the
    // permalink's accessible name has to see through.
    await expect(page.locator('.vp-doc h1 a.header-anchor')).toHaveAttribute('aria-label', 'Permalink to "Default"');
  });

  test('an abstract class chips Abstract between its kind and its stability', async ({ page }) => {
    const rowChips = () => page.locator('.type-header-row .type-chip').allTextContents();
    await page.goto(ABSTRACT_CLASS_PAGE);
    expect(await rowChips()).toEqual(['Class', 'Abstract', 'Stable']);
    await page.goto(ABSTRACT_CONSTRUCT_PAGE);
    expect(await rowChips()).toEqual(['L2 construct', 'Abstract', 'Stable']);
    // The kind chip keeps its own color: the Abstract chip qualifies the kind, it does not restyle it.
    await expect(page.locator('.type-header-row .type-chip-kind')).toHaveClass(/api-badge-l2/);
    // A concrete class and a concrete construct carry no Abstract chip.
    for (const url of [SUBSCRIPTION_FILTER_PAGE, QUEUE_PAGE]) {
      await page.goto(url);
      await expect(page.locator('.type-header-row .type-chip-abstract'), url).toHaveCount(0);
    }
  });

  test('the Abstract chip has no fill and reads at contrast on the page in both themes', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(ABSTRACT_CLASS_PAGE);
      const measured = await page.locator('.type-header-row .type-chip-abstract').evaluate((el) => {
        const srgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const luminance = (value: string) => srgb(value)
          .map((c) => c / 255)
          .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        const style = getComputedStyle(el);
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--vp-c-bg)';
        probe.style.color = 'var(--th-chip-neutral-text)';
        document.body.appendChild(probe);
        const bg = getComputedStyle(probe).backgroundColor;
        const ink = getComputedStyle(probe).color;
        probe.remove();
        const [a, b] = [luminance(style.color), luminance(bg)];
        return {
          ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          fill: style.backgroundColor,
          edge: style.borderTopColor === style.color,
          ink: style.color === ink,
          height: el.getBoundingClientRect().height,
        };
      });
      // The chip's own rule applies the neutral ink; inherited body text would also clear a lower bar.
      expect(measured.ink, scheme).toBe(true);
      expect(measured.ratio, scheme).toBeGreaterThanOrEqual(7);
      expect(measured.fill, scheme).toBe('rgba(0, 0, 0, 0)');
      expect(measured.edge, scheme).toBe(true);
      expect(measured.height, scheme).toBe(24);
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('the deprecation note reads at contrast in both themes', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(DEPRECATED_TYPE_PAGE);
      const measured = await page.locator('.type-deprecated-note').evaluate((el) => {
        const read = (node: Element) => {
          const style = getComputedStyle(node);
          return { color: style.color, background: style.backgroundColor };
        };
        const srgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const luminance = (value: string) => srgb(value)
          .map((c) => c / 255)
          .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        const note = read(el);
        const label = read(el.querySelector('.type-deprecated-label')!);
        const ratio = (fg: string, bg: string) => {
          const [a, b] = [luminance(fg), luminance(bg)];
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        return { body: ratio(note.color, note.background), label: ratio(label.color, note.background) };
      });
      // Body text owes 4.5:1; the label is the note's own heading and clears 7.
      expect(measured.body, scheme).toBeGreaterThanOrEqual(4.5);
      expect(measured.label, scheme).toBeGreaterThanOrEqual(7);
    }
    await page.emulateMedia({ colorScheme: 'light' });
  });

  test('the server-rendered header already holds its final height', async ({ browser, request }) => {
    // The action pills teleport in after hydration. The row is in the served
    // HTML and neither component paints before its mount point resolves, and
    // the empty actions box carries the pills' height, so nothing below the
    // header moves on load.
    const html = await (await request.get(QUEUE_PAGE)).text();
    expect(html).toContain('type-action-copy');
    expect(html).toContain('type-action-fav');
    // Copy Markdown is in the served HTML, so an agent or crawler reading the
    // markup gets the link to the twin, but it is `pending` and so takes no
    // space until the row's mount point resolves.
    expect(html).toMatch(/class="[^"]*\bpending\b[^"]*copy-markdown|class="[^"]*copy-markdown[^"]*\bpending\b/);
    expect(html).toContain('View as Markdown');
    expect(html).not.toContain('favorite-star-button');

    // The pre-hydration box is read with JavaScript off, so the app script
    // provably has not run: `page.goto` resolves on `load`, by which time
    // `onMounted` may already have moved the pills, and then both readings
    // would be post-hydration and the comparison would hold with the
    // reserved height deleted.
    const inert = await browser.newContext({ javaScriptEnabled: false });
    const staticPage = await inert.newPage();
    await staticPage.goto(QUEUE_PAGE);
    const before = (await staticPage.locator('.type-header').boundingBox())!;
    await inert.close();

    const live = await browser.newContext();
    const page = await live.newPage();
    await page.goto(QUEUE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    await expect(page.locator('.type-header-row .favorite-star-button')).toBeVisible();
    const after = (await page.locator('.type-header').boundingBox())!;
    await live.close();

    expect(after.height).toBeCloseTo(before.height, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  test('a type page links its Markdown twin in the served HTML', async ({ request, browser }) => {
    // The in-page link the SEO ADR promises alongside the `<head>` alternate.
    // It is teleported into the row on mount, so without a server-rendered
    // copy an agent reading the markup would lose it.
    const html = await (await request.get(QUEUE_PAGE)).text();
    const twin = QUEUE_PAGE.replace(/\.html$/, '.md');
    expect(html).toContain('View as Markdown');

    // Read with JavaScript off, so the control is still pending: the menu item
    // is the in-page link itself, and the box is out of the layout, which is
    // what lets it exist without moving the header. Asserting on the menu item
    // rather than on the href anywhere in the HTML, because the `<head>`
    // alternate carries the same href and would satisfy that on its own.
    const inert = await browser.newContext({ javaScriptEnabled: false });
    const staticPage = await inert.newPage();
    await staticPage.goto(QUEUE_PAGE);
    const control = staticPage.locator('.copy-markdown');
    await expect(control).toHaveCount(1);
    await expect(staticPage.locator('.copy-markdown a[role="menuitem"]')).toHaveAttribute('href', twin);
    const box = await control.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { width: rect.width, height: rect.height, position: getComputedStyle(el).position };
    });
    await inert.close();
    expect(box.position).toBe('absolute');
    expect(box.width).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(1);
  });

  test('the header closes with a divider between the row and the summary', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const header = page.locator('.type-header');
    const edge = await header.evaluate((el) => {
      const style = getComputedStyle(el);
      return { width: style.borderBottomWidth, style: style.borderBottomStyle };
    });
    expect(edge.style).toBe('solid');
    expect(parseFloat(edge.width)).toBeGreaterThanOrEqual(1);
  });

  test('the permalink stays inside the viewport at the narrow title sizes', async ({ page }) => {
    // VitePress parks the permalink in the gutter left of the heading, pulled
    // by an em of the title's own size. The type page title is larger than a
    // stock one, so that pull has to be capped where the gutter is narrowest
    // or the glyph lands off the left edge of the screen. The anchor is hidden
    // until hover or focus, which makes a keyboard user the one who meets it.
    // The widths cover both title sizes and every gutter width the doc uses,
    // including 768px, where the 42px title starts against the narrowest
    // gutter it ever meets.
    for (const width of [320, 375, 500, 639, 767, 768, 959, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(QUEUE_PAGE);
      const anchor = page.locator('h1 a.header-anchor');
      await anchor.focus();
      const box = (await anchor.boundingBox())!;
      const title = (await page.locator('h1 span[data-pagefind-weight]').boundingBox())!;
      expect(box.x, `permalink off the left edge at ${width}px`).toBeGreaterThanOrEqual(0);
      // And still in the gutter, not over the name.
      expect(box.x + box.width, `permalink over the title at ${width}px`).toBeLessThanOrEqual(title.x);
    }
  });

  test('at 375px the chips keep one line, the actions take the next, and nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(QUEUE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();

    const chip = (await page.locator('.type-header-row .type-chip-kind').boundingBox())!;
    const stability = (await page.locator('.type-header-row .type-chip-stability').boundingBox())!;
    const copy = (await page.locator('.type-header-row .copy-markdown-main').boundingBox())!;
    // Both chips on one row...
    expect(Math.abs(chip.y - stability.y)).toBeLessThanOrEqual(1);
    // ...and the actions below them.
    expect(copy.y).toBeGreaterThan(chip.y + chip.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('at 375px an abstract construct keeps its three chips on one row', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(ABSTRACT_CONSTRUCT_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    const chips = page.locator('.type-header-row .type-chip');
    const tops = await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    expect(tops).toHaveLength(3);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    // The page actions take the next line, under the chips.
    const chip = (await chips.first().boundingBox())!;
    const copy = (await page.locator('.type-header-row .copy-markdown-main').boundingBox())!;
    expect(copy.y).toBeGreaterThan(chip.y + chip.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('at 375px the pills keep their 32px box and still take a tap 5px outside it', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(QUEUE_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();

    for (const selector of [
      '.type-header-row .copy-markdown-main',
      '.type-header-row .copy-markdown-options',
      '.type-header-row .favorite-star-button',
    ]) {
      const pill = page.locator(selector);
      const box = (await pill.boundingBox())!;
      // The painted box is the desktop one, so the actions line does not outweigh the title.
      expect(box.height, selector).toBe(32);
      const style = await pill.evaluate((el) => {
        const s = getComputedStyle(el);
        const overlay = getComputedStyle(el, '::before');
        return { edge: s.borderTopWidth, weight: s.fontWeight, size: s.fontSize, top: overlay.top, bottom: overlay.bottom };
      });
      // 1.5px declared; Chromium snaps a fractional edge to the device pixel grid, 1px at this DPR.
      expect(parseFloat(style.edge), selector).toBeGreaterThanOrEqual(1);
      expect(parseFloat(style.edge), selector).toBeLessThan(2);
      expect(style.weight, selector).toBe('600');
      expect(style.size, selector).toBe('14px');
      // The overlay starts 7.5px outside the padding box, 6px outside the painted edge: 29px + 15px = 44px.
      expect(style.top, selector).toBe('-7.5px');
      expect(style.bottom, selector).toBe('-7.5px');
      const x = box.x + box.width / 2;
      for (const y of [box.y - 5, box.y + box.height + 5]) {
        const hit = await page.evaluate(([px, py, sel]) => {
          const target = document.querySelector(sel as string);
          const el = document.elementFromPoint(px as number, py as number);
          return el === target || (target?.contains(el) ?? false);
        }, [x, y, selector] as const);
        expect(hit, `${selector} at y=${y - box.y}`).toBe(true);
      }
    }
    // The star keeps its square, and the overlays stay apart across the gap.
    const star = (await page.locator('.type-header-row .favorite-star-button').boundingBox())!;
    expect(star.width).toBe(32);
    const options = (await page.locator('.type-header-row .copy-markdown-options').boundingBox())!;
    expect(star.x - (options.x + options.width)).toBeCloseTo(8, 0);
  });

  test('the metadata source link reads as a link at rest, the generated marker does not', async ({ page }) => {
    // The same affordance, on the metadata block.
    await page.goto(QUEUE_PAGE);
    const link = page.locator('.type-metadata a.type-metadata-source');
    await expect(link).toBeVisible();
    // Rest state, no hover: the anchor must carry an underline and must not
    // be the same color as the plain `Generated at build time` marker.
    const linkStyle = await link.evaluate((el) => {
      const style = getComputedStyle(el);
      return { decoration: style.textDecorationLine, color: style.color };
    });
    expect(linkStyle.decoration).toContain('underline');

    await page.goto(CFN_QUEUE_PAGE);
    const note = page.locator('.type-metadata span.type-metadata-generated');
    await expect(note).toBeVisible();
    const noteStyle = await note.evaluate((el) => {
      const style = getComputedStyle(el);
      return { decoration: style.textDecorationLine, color: style.color };
    });
    expect(noteStyle.decoration).not.toContain('underline');
    expect(noteStyle.color).not.toBe(linkStyle.color);
  });

  test('the metadata table has aligned row headers and values', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const block = page.locator('.type-metadata');
    await expect(block).toBeVisible();
    expect(await block.evaluate((el) => getComputedStyle(el).display)).toBe('table');

    const headers = block.locator('th.type-metadata-label[scope="row"]');
    expect(await headers.count()).toBeGreaterThanOrEqual(2);

    const geometry = await block.evaluate((el) => {
      const read = (sel: string) => Array.from(el.querySelectorAll(sel))
        .map((n) => n.getBoundingClientRect())
        .map((r) => ({ left: Math.round(r.left), top: Math.round(r.top) }));
      return { labels: read('.type-metadata-label'), values: read('.type-metadata-value') };
    });

    expect(geometry.labels.length).toBeGreaterThanOrEqual(2);
    expect(geometry.values).toHaveLength(geometry.labels.length);
    // Table layout keeps all row headers and values on shared column edges.
    expect(new Set(geometry.labels.map((b) => b.left)).size).toBe(1);
    expect(new Set(geometry.values.map((b) => b.left)).size).toBe(1);
    expect(geometry.values[0].left).toBeGreaterThan(geometry.labels[0].left);
    // Each value is on its own label's row, and the rows descend in order.
    for (let i = 0; i < geometry.labels.length; i++) {
      expect(Math.abs(geometry.values[i].top - geometry.labels[i].top)).toBeLessThanOrEqual(2);
      if (i > 0) {
        expect(geometry.labels[i].top).toBeGreaterThan(geometry.labels[i - 1].top);
      }
    }
  });

  test('the metadata table reflows at narrow widths and scales with the hierarchy bar', async ({ page }) => {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(QUEUE_PAGE);
      const block = page.locator('.type-metadata');
      await expect(block).toBeVisible();

      // The table fits the viewport and never forces a horizontal page scroll.
      const box = await block.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // Below 640px the block scales with the hierarchy bar above it.
      const chainSize = await page.locator('.inheritance-chain').first()
        .evaluate((el) => getComputedStyle(el).fontSize);
      expect(await block.evaluate((el) => getComputedStyle(el).fontSize)).toBe(chainSize);
    }
  });

  for (const width of [1280, 375]) {
    test(`a metadata value uses the body typeface without a code pill at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      // Browser-only, and it caught a real defect: VitePress styles prose code
      // as a tinted padded pill via `.vp-doc :not(pre,h1..h6) > code`, whose
      // specificity beat the block's own rule, so every linked value rendered as
      // a pill at 0.875em. A stylesheet assertion cannot see this -- the
      // declarations were present in the file and losing in the cascade.
      await page.goto(QUEUE_PAGE);
      const block = page.locator('.type-metadata');
      await expect(block).toBeVisible();

      const measured = await block.evaluate((el) => {
        const value = el.querySelector('.type-metadata-value a[href*="TemplateReference"]');
        const code = value.querySelector('code');
        const blockStyle = getComputedStyle(el);
        const labelStyle = getComputedStyle(el.querySelector('.type-metadata-label'));
        const valueCellStyle = getComputedStyle(value.closest('.type-metadata-value'));
        const rowBgs = Array.from(el.querySelectorAll('tr')).map((row) => getComputedStyle(row).backgroundColor);
        const blockSize = blockStyle.fontSize;
        const blockFamily = blockStyle.fontFamily;
        const cs = getComputedStyle(code);
        const as = getComputedStyle(value);
        return {
          blockSize,
          blockFamily,
          labelSize: labelStyle.fontSize,
          labelWeight: labelStyle.fontWeight,
          labelVerticalAlign: labelStyle.verticalAlign,
          valueVerticalAlign: valueCellStyle.verticalAlign,
          rowBgs,
          valueSize: as.fontSize,
          codeSize: cs.fontSize,
          codeFamily: cs.fontFamily,
          codeBg: cs.backgroundColor,
          codePad: cs.padding,
          codeColor: cs.color,
          anchorColor: as.color,
          anchorDecoration: as.textDecorationLine,
        };
      });

      // No chip of its own: the value IS the text.
      expect(measured.codeSize).toBe(measured.blockSize);
      expect(measured.valueSize).toBe(measured.blockSize);
      expect(measured.labelSize).toBe(measured.blockSize);
      expect(measured.labelWeight).toBe('500');
      expect(measured.labelVerticalAlign).toBe('baseline');
      expect(measured.valueVerticalAlign).toBe('baseline');
      expect(measured.rowBgs.length).toBeGreaterThanOrEqual(2);
      for (const background of measured.rowBgs) {
        expect(background).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      }
      expect(measured.codeFamily).toBe(measured.blockFamily);
      expect(measured.codeFamily.toLowerCase()).not.toContain('mono');
      expect(measured.codePad).toBe('0px');
      // Fully transparent, whatever notation the browser reports.
      expect(measured.codeBg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      // The link affordance governs the text the reader sees, so the code takes
      // the anchor's color rather than the prose-code color.
      expect(measured.codeColor).toBe(measured.anchorColor);
      expect(measured.anchorDecoration).toContain('underline');
    });
  }

  test('the metadata link uses the AA-checked brand tone, not the default link tone', async ({ page }) => {
    // brand-2 is used rather than brand-1, which clears AA on `--vp-c-bg-soft`
    // only by a thin margin. Both are blue in this theme, so a string assertion on
    // the stylesheet cannot tell the two apart on the page -- and the rule
    // competes with VitePress's own `.vp-doc a` at equal specificity, where
    // only source order decides. This asserts the winner by measurement.
    await page.goto(QUEUE_PAGE);
    const colors = await page.evaluate(() => {
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const resolve = (v: string) => { probe.style.color = v; return getComputedStyle(probe).color; };
      const brand1 = resolve('var(--vp-c-brand-1)');
      const brand2 = resolve('var(--vp-c-brand-2)');
      probe.remove();
      const link = document.querySelector('.type-metadata-value a');
      return { brand1, brand2, link: getComputedStyle(link!).color };
    });
    expect(colors.brand1).not.toBe(colors.brand2);
    expect(colors.link).toBe(colors.brand2);
  });

  test('an L1 page shows the CloudFormation row and no L1 row', async ({ page }) => {
    await page.goto(CFN_QUEUE_PAGE);
    const labels = await page.locator('.type-metadata .type-metadata-label')
      .evaluateAll((els) => els.map((el) => el.textContent));
    expect(labels).toEqual(['CloudFormation', 'Source', 'Type last changed']);
    // The CloudFormation value is a real outbound link, not bare text.
    await expect(page.locator('.type-metadata-value a[href*="TemplateReference"]')).toBeVisible();
  });
});

// Module and package overviews take the type page header: the same row, chips, pills and divider, from the same
// docgen function and the same CSS. Measured against `aws_sqs.Queue`, because "the same" is only true if every
// computed value matches.
test.describe('overview page header', () => {
  const CODESTAR_OVERVIEW = '/v2/docs/@aws-cdk_aws-codestar-alpha-readme.html';
  const CDK_LIB_OVERVIEW = '/v2/docs/aws-cdk-lib-readme.html';

  const chips = (page: import('@playwright/test').Page) =>
    page.locator('.type-header-row .type-chip').allTextContents();

  /** Every computed value the spec pins on the header, minus the chip and title texts. */
  const headerMetrics = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const pick = (sel: string, props: string[]) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return { ...Object.fromEntries(props.map((p) => [p, style.getPropertyValue(p)])), height: Math.round(box.height) };
      };
      const h1 = document.querySelector('.vp-doc h1')!;
      const row = document.querySelector('.type-header-row')!;
      // The title's own height is left out: it follows the title text, and the README heading wraps where a type
      // name does not.
      const { height: _titleHeight, ...title } = pick('.vp-doc h1', ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'margin-bottom'])!;
      return {
        title,
        rowGap: Math.round(row.getBoundingClientRect().top - h1.getBoundingClientRect().bottom),
        row: pick('.type-header-row', ['gap']),
        kind: pick('.type-header-row .type-chip-kind', ['font-size', 'font-weight', 'border-top-width', 'border-radius', 'padding-left']),
        header: pick('.type-header', ['border-bottom-width', 'border-bottom-color', 'padding-bottom', 'margin-bottom']),
        copy: pick('.type-header-row .copy-markdown-main', ['font-size', 'font-weight', 'border-top-width', 'border-top-color']),
        star: pick('.type-header-row .favorite-star-button', ['width', 'border-top-width', 'border-top-color']),
        crumb: pick('.type-breadcrumb', ['font-size', 'font-weight']),
      };
    });

  for (const scheme of ['light', 'dark'] as const) {
    for (const width of [1280, 375]) {
      test(`aws_sqs measures the same as aws_sqs.Queue (${scheme}, ${width}px)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(QUEUE_PAGE);
        await page.locator('.type-header-row .favorite-star-button').waitFor();
        await page.locator('.type-header-row .copy-markdown[data-ready]').waitFor();
        const type = await headerMetrics(page);
        await page.goto(SQS_OVERVIEW_PAGE);
        await page.locator('.type-header-row .favorite-star-button').waitFor();
        await page.locator('.type-header-row .copy-markdown[data-ready]').waitFor();
        expect(await chips(page)).toEqual(['Module', 'Stable']);
        expect(await headerMetrics(page)).toEqual(type);
      });
    }
  }

  test('a package overview chips Package and keeps its Version line under the divider', async ({ page }) => {
    await page.goto(CDK_LIB_OVERVIEW);
    expect(await chips(page)).toEqual(['Package', 'Stable']);
    const below = await page.evaluate(() => {
      const divider = document.querySelector('.type-header')!.getBoundingClientRect().bottom;
      const version = Array.from(document.querySelectorAll('.vp-doc blockquote'))
        .find((el) => /^Version /.test(el.textContent?.trim() ?? ''))!;
      return version.getBoundingClientRect().top > divider;
    });
    expect(below).toBe(true);
  });

  test('an experimental package chips Experimental, linked to the stability page', async ({ page }) => {
    await page.goto(CODESTAR_OVERVIEW);
    expect(await chips(page)).toEqual(['Package', 'Experimental']);
    const chip = page.locator('.type-header-row a.type-chip-experimental');
    await expect(chip).toHaveAttribute('href', /stability/);
  });

  test('no overview carries a control above the breadcrumb or a star in the breadcrumb row', async ({ page }) => {
    for (const path of [SQS_OVERVIEW_PAGE, CDK_LIB_OVERVIEW, CODESTAR_OVERVIEW]) {
      await page.goto(path);
      await page.locator('.type-header-row .favorite-star-button').waitFor();
      await expect(page.locator('.type-breadcrumb .favorite-star')).toHaveCount(0);
      await expect(page.locator('.copy-markdown')).toHaveCount(1);
      await expect(page.locator('.copy-markdown')).toHaveClass(/in-row/);
    }
  });

  test('the breadcrumb trail starts at the title\'s left edge, on a type page and an overview', async ({ page }) => {
    // The bar holds the trail alone, so nothing in it may push the trail off
    // the title's left edge.
    for (const path of [QUEUE_PAGE, SQS_OVERVIEW_PAGE, CODESTAR_OVERVIEW]) {
      await page.goto(path);
      const trail = (await page.locator('.breadcrumb-trail').boundingBox())!;
      const title = (await page.locator('.vp-doc h1').boundingBox())!;
      expect(Math.abs(trail.x - title.x)).toBeLessThanOrEqual(1);
    }
  });

  test('the title of an overview is still its README heading', async ({ page }) => {
    await page.goto(SQS_OVERVIEW_PAGE);
    await expect(page.locator('.vp-doc h1')).toHaveText(/Amazon Simple Queue Service Construct Library/);
    await expect(page).toHaveTitle(/^Amazon Simple Queue Service Construct Library/);
  });

  test('the API landing page has a row with no chips and the two controls in it', async ({ page }) => {
    await page.goto(API_OVERVIEW);
    await expect(page.locator('.type-header-row')).toHaveCount(1);
    await expect(page.locator('.type-header-row .type-chip')).toHaveCount(0);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await expect(page.locator('.type-header-row .type-action-fav .favorite-star')).toHaveCount(1);
  });
});
