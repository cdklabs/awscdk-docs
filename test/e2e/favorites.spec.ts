import { expect, test, type Locator, type Page } from '@playwright/test';
import { glyphIcon, QUEUE_PAGE, SNS_OVERVIEW_PAGE, SQS_OVERVIEW_PAGE, TOPIC_PAGE } from './fixture.js';

// Favorite pages: the doc-before star toggles a localStorage
// entry; starred pages appear in the sidebar's Favorites quick-access
// section and survive a full reload.
test.describe('favorite pages', () => {
  test('starring a page persists across reloads and lists it in the sidebar', async ({ page }) => {
    await page.goto(TOPIC_PAGE);

    const star = page.locator('.favorite-star-button');
    await expect(star).toBeVisible();
    // The star teleports into the chip row under the title.
    await expect(page.locator('.type-header-row .favorite-star-button')).toBeVisible();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.favorites-section')).toHaveCount(0);

    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    // Icon-only control: the label lives in the hover text.
    await expect(star).toHaveAttribute('title', 'Remove from favorites');

    const section = page.locator('.favorites-section');
    await expect(section).toBeVisible();
    await expect(section.locator('.favorites-link')).toContainText('Topic');

    // localStorage persistence: still starred after a full reload.
    await page.reload();
    await expect(page.locator('.favorite-star-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.favorites-section .favorites-link')).toContainText('Topic');

    // The favorite follows to other API pages via the sidebar section.
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('.favorites-section .favorites-link')).toContainText('Topic');
  });

  /** The star's icon: lucide's own star, its box, and whether its shape is filled. */
  const starIcon = (button: Locator) =>
    button.locator('.favorite-star-icon svg').evaluate((svg) => {
      const box = svg.getBoundingClientRect();
      const style = getComputedStyle(svg);
      return {
        lucide: svg.classList.contains('lucide-star'),
        width: box.width,
        height: box.height,
        filled: style.fill !== 'none' && style.fill === style.stroke,
      };
    });

  test('the star uses a larger glyph without crowding either placement', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(TOPIC_PAGE);

    const inRowButton = page.locator('.type-header-row .favorite-star-button');
    await expect(inRowButton.locator('.favorite-star-icon')).toHaveText('');
    expect(await starIcon(inRowButton)).toEqual({ lucide: true, width: 20, height: 20, filled: false });

    // The star sits in the chip row, which is below the trail rather than at
    // its trailing edge.
    const trailBox = await page.locator('.breadcrumb-trail').boundingBox();
    const buttonBox = await inRowButton.boundingBox();
    expect(trailBox).not.toBeNull();
    expect(buttonBox).not.toBeNull();
    expect(buttonBox!.y).toBeGreaterThanOrEqual(trailBox!.y + trailBox!.height);

    // Starring fills the same star.
    await inRowButton.click();
    await expect(inRowButton).toHaveAttribute('aria-pressed', 'true');
    expect(await starIcon(inRowButton)).toEqual({ lucide: true, width: 20, height: 20, filled: true });

    // The API overview has a row of no chips, and its star is the same pill in it.
    await page.goto('/v2/');
    const overviewButton = page.locator('.type-header-row .favorite-star-button');
    await expect(overviewButton.locator('.favorite-star-icon')).toBeVisible();
    expect(await starIcon(overviewButton)).toEqual({ lucide: true, width: 20, height: 20, filled: false });

    await overviewButton.click();
    await expect(overviewButton).toHaveAttribute('aria-pressed', 'true');
    expect(await starIcon(overviewButton)).toEqual({ lucide: true, width: 20, height: 20, filled: true });
  });

  // Measured rather than declared: the button and icon boxes as rendered.
  const starMetrics = (page: Page) =>
    page.evaluate(() => {
      const button = document.querySelector('.favorite-star-button') as HTMLElement;
      const icon = button.querySelector('.favorite-star-icon svg') as SVGElement;
      const buttonBox = button.getBoundingClientRect();
      const iconBox = icon.getBoundingClientRect();
      return {
        width: buttonBox.width,
        height: buttonBox.height,
        iconWidth: iconBox.width,
        iconHeight: iconBox.height,
        offsetX: iconBox.x + iconBox.width / 2 - (buttonBox.x + buttonBox.width / 2),
        offsetY: iconBox.y + iconBox.height / 2 - (buttonBox.y + buttonBox.height / 2),
      };
    });

  test('the star renders the same icon, square and centered, on every page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });

    // Every page has the row, so the star is the same pill everywhere: one icon box, one button box, centered in it.
    await page.goto(TOPIC_PAGE);
    const inRow = await starMetrics(page);

    // A module overview has the same row, so its star is the same pill.
    await page.goto(SQS_OVERVIEW_PAGE);
    const overview = await starMetrics(page);

    // So has the API overview, whose row holds no chips.
    await page.goto('/v2/');
    const apiOverview = await starMetrics(page);

    for (const metrics of [overview, apiOverview]) {
      expect(metrics.iconWidth).toBeCloseTo(inRow.iconWidth, 1);
      expect(metrics.iconHeight).toBeCloseTo(inRow.iconHeight, 1);
      expect(metrics.width).toBeCloseTo(inRow.width, 1);
      expect(metrics.height).toBeCloseTo(inRow.height, 1);
    }

    for (const metrics of [inRow, overview, apiOverview]) {
      expect(metrics.width).toBeGreaterThanOrEqual(24);
      expect(metrics.height).toBeGreaterThanOrEqual(24);
      expect(metrics.width).toBeCloseTo(metrics.height, 1);
      expect(Math.abs(metrics.offsetX)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(metrics.offsetY)).toBeLessThanOrEqual(0.5);
    }
  });

  test('on a type page the star is the last control of the chip row, not a second one', async ({ page }) => {
    // Teleported after mount, so the star exists only on the hydrated page;
    // the count guards against a second copy landing outside the row.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.type-header-row .type-action-fav .favorite-star')).toHaveCount(1);
    await expect(page.locator('.favorite-star-button')).toHaveCount(1);
    // And it still toggles from there, across a reload.
    const star = page.locator('.type-header-row .favorite-star-button');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.locator('.type-header-row .favorite-star-button'))
      .toHaveAttribute('aria-pressed', 'true');
  });

  test('a client-side navigation between type pages re-finds the row', async ({ page }) => {
    // The mount point is resolved per content update; without that, SPA
    // navigation would leave the star teleported to the previous page's row.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.type-header-row .favorite-star-button')).toHaveCount(1);
    await page.locator('.vp-doc a[href$="aws-cdk-lib.aws_sns.TopicBase.html"]').first().click();
    await expect(page.locator('.vp-doc h1')).toHaveText('TopicBase');
    await expect(page.locator('.type-header-row .favorite-star-button')).toHaveCount(1);
    await expect(page.locator('.favorite-star-button')).toHaveCount(1);
  });

  test('a client-side navigation to an overview re-finds the overview\'s own chip row', async ({ page }) => {
    // The row the star was teleported into no longer exists on the new page,
    // so the mount has to be re-resolved to the overview's row. Until that
    // happens the Teleport still points at a removed span, which no assertion
    // on the type page can see.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.type-header-row .type-action-fav .favorite-star')).toHaveCount(1);

    await page.locator('.type-breadcrumb a').last().click();
    await expect(page.locator('.vp-doc h1')).toHaveText(/Construct Library/);
    await expect(page.locator('.type-header-row')).toHaveCount(1);

    const star = page.locator('.type-header-row .type-action-fav .favorite-star-button');
    await expect(star).toBeVisible();
    await expect(page.locator('.favorite-star-button')).toHaveCount(1);
    await expect(page.locator('.favorite-star')).toHaveClass(/in-row/);
    await expect(page.locator('.type-breadcrumb .favorite-star')).toHaveCount(0);
  });

  test('a client-side navigation to a page whose row has no chips moves the star into that row', async ({ page }) => {
    // On a client-side navigation the mount is re-resolved to the new page's row. A full load never runs that.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.type-header-row .type-action-fav .favorite-star')).toHaveCount(1);
    await page.evaluate(() => {
      (window as unknown as { __spa?: boolean }).__spa = true;
    });
    await page.evaluate((href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
    }, '/v2/');
    await expect(page.locator('.type-header-row .type-chip')).toHaveCount(0);
    await expect(page.locator('.type-header-row .favorite-star-button')).toBeVisible();
    // Still the same document: the navigation stayed client-side.
    expect(await page.evaluate(() => (window as unknown as { __spa?: boolean }).__spa)).toBe(true);
    await expect(page.locator('.favorite-star-button')).toHaveCount(1);
  });

  test('the star keeps a 44px-tall target on a narrow viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    // In the chip row the star paints at its desktop 32px square and reaches
    // 44px through an overlay outside that box.
    await page.goto(TOPIC_PAGE);
    const metrics = await starMetrics(page);
    expect(metrics.width).toBe(32);
    expect(metrics.height).toBe(32);
    const overlay = await page.locator('.type-header-row .favorite-star-button').evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { position: style.position, top: style.top, bottom: style.bottom };
    });
    expect(overlay).toEqual({ position: 'absolute', top: '-7.5px', bottom: '-7.5px' });

    // An overview's star sits in the same row and measures the same.
    await page.goto(SNS_OVERVIEW_PAGE);
    expect(await starMetrics(page)).toEqual(metrics);
  });

  test('more than twenty pages can be favorited, with no cap message', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await page.evaluate(() => {
      const entries = Array.from({ length: 20 }, (_, i) => ({
        path: `/v2/docs/filler-${i}`,
        title: `Filler ${i}`,
      }));
      localStorage.setItem('cdk-docs:favourites', JSON.stringify(entries));
    });
    await page.reload();
    const star = page.locator('.type-header-row .favorite-star-button');
    await expect(star).toBeVisible();
    await star.click();

    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.favorite-star-cap')).toHaveCount(0);
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('cdk-docs:favourites')!).length,
      ),
    ).toBe(21);
  });

  // Collapsible favorites section: collapsed by default so it
  // stops pushing the primary nav tree down, with the choice persisted.
  test('the favorites section is collapsed by default and the choice survives a reload', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await page.locator('.favorite-star-button').click();

    const toggle = page.locator('.favorites-toggle');
    const list = page.locator('#favorites-list');
    await expect(toggle).toBeVisible();
    // Collapsed on a first visit — the entries are in the DOM but hidden,
    // and the count is on the header so the feature stays discoverable.
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();
    await expect(toggle).toContainText('(1)');

    // Keyboard-operable: the header is in the tab order and Enter toggles.
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toBeVisible();
    await expect(list.locator('.favorites-link')).toContainText('Topic');

    // Expanded choice persists across a full reload…
    await page.reload();
    await expect(page.locator('.favorites-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#favorites-list')).toBeVisible();

    // …and across a route change to another API page.
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('.favorites-toggle')).toHaveAttribute('aria-expanded', 'true');

    // Collapsing again persists too, so the default is not sticky.
    await page.locator('.favorites-toggle').click();
    await page.reload();
    await expect(page.locator('.favorites-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#favorites-list')).toBeHidden();
  });

  test('the section caret, heading star and x are lucide icons', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await page.locator('.favorite-star-button').click();
    const toggle = page.locator('.favorites-toggle');
    await toggle.click();

    const caret = toggle.locator('.favorites-caret');
    await expect(caret).toHaveText('');
    const mask = await caret.evaluate((el) => getComputedStyle(el, '::before').maskImage);
    expect(/lucide-(?!static)([a-z0-9-]+)/.exec(mask)?.[1]).toBe('chevron-right');
    expect(await glyphIcon(toggle.locator('.favorites-heading-star'))).toBe('star');
    await expect(toggle).toHaveText('Favorites (1)');

    const remove = page.getByRole('button', { name: /^Remove .*Topic.* from favorites$/ });
    await expect(remove).toHaveText('');
    expect(await glyphIcon(remove.locator('.glyph'))).toBe('x');
  });

  // The preview-off section is the default. It reads the same stored array as
  // the grouped view, as a flat list, so the order the grouped view writes is
  // the order it shows.
  test('the preview-off section lists favorites in the stored order', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('cdk-docs:favourites') === null) {
        window.localStorage.setItem(
          'cdk-docs:favourites',
          JSON.stringify([
            { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
            { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' },
            { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
          ]),
        );
      }
      window.localStorage.setItem('cdk-docs:favourites:collapsed', 'false');
    });
    await page.goto(QUEUE_PAGE);

    const list = page.locator('#favorites-list');
    await expect(list).toBeVisible();
    // Favorites with no stored group order are laid out group by group, rows
    // A to Z: Application integration holds Queue and Topic, then Storage.
    await expect(list.locator('.favorites-link')).toHaveText(['Queue', 'Topic', 'Bucket']);
    expect(
      await page.evaluate(() =>
        (JSON.parse(window.localStorage.getItem('cdk-docs:favourites') ?? '[]') as {
          title: string;
        }[]).map((entry) => entry.title),
      ),
    ).toEqual(['Queue', 'Topic', 'Bucket']);

    await page.reload();
    await expect(page.locator('#favorites-list').locator('.favorites-link')).toHaveText([
      'Queue',
      'Topic',
      'Bucket',
    ]);
  });

  test('unstarring removes the page from the favorites section', async ({ page }) => {
    await page.goto(TOPIC_PAGE);

    const star = page.locator('.favorite-star-button');
    await star.click();
    await expect(page.locator('.favorites-section')).toBeVisible();

    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.favorites-section')).toHaveCount(0);
  });

  // Submodule overview pages carry the type page chip row too, so the
  // star must teleport into it there and still toggle correctly.
  test('the star teleports into the chip row on a submodule overview page and toggles', async ({ page }) => {
    await page.goto(SQS_OVERVIEW_PAGE);

    await expect(page.locator('.vp-doc .type-header-row .type-action-fav')).toHaveCount(1);
    const star = page.locator('.type-header-row .favorite-star-button');
    await expect(star).toBeVisible();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    // Exactly one star on the page: teleported, not duplicated by the
    // doc-before fallback.
    await expect(page.locator('.favorite-star-button')).toHaveCount(1);

    // Starring from the row works and persists.
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.favorites-section .favorites-link')).toHaveCount(1);

    await page.reload();
    await expect(page.locator('.type-header-row .favorite-star-button')).toHaveAttribute('aria-pressed', 'true');

    // Unstarring from the same placement clears it.
    await page.locator('.type-header-row .favorite-star-button').click();
    await expect(page.locator('.type-header-row .favorite-star-button')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.favorites-section')).toHaveCount(0);
  });
});

// The grouped Favorites view of the Explorer preview. Only a browser shows
// what the grouping, the menus, the inline fields and the Undo toast do: the
// unit suite pins the stored JSON these actions write, and the view is
// assembled client-side from it.
test.describe('grouped favorites view', () => {
  const PREVIEW_KEY = 'cdk-docs-explorer-preview';
  const VIEW_KEY = 'cdk-docs-explorer-view';
  const FAVORITES_KEY = 'cdk-docs:favourites';
  const GROUPS_KEY = 'cdk-docs:favourites:groups';
  const ALIASES_KEY = 'cdk-docs:favourites:aliases';
  const COLLAPSED_KEY = 'cdk-docs:favourites:collapsed-groups';
  const ORDER_KEY = 'cdk-docs:favourites:group-order';

  const STARRED = [
    { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
    { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
    { path: '/v2/docs/constructs.Construct', title: 'Construct' },
  ];

  /** The view, with the preview on and the given pages already starred. */
  async function openView(
    page: Page,
    entries: readonly { path: string; title: string; group?: string | null }[] = STARRED,
    extra: Record<string, string> = {},
  ): Promise<void> {
    await page.addInitScript(
      ([preview, view, favorites, stored, keys]) => {
        const [previewKey, viewKey, favoritesKey] = keys as string[];
        window.localStorage.setItem(previewKey, preview as string);
        window.localStorage.setItem(viewKey, view as string);
        // Only when nothing is there yet: the script runs on every navigation,
        // so overwriting would undo what the view just stored.
        if (window.localStorage.getItem(favoritesKey) === null) {
          window.localStorage.setItem(favoritesKey, JSON.stringify(favorites));
          for (const [key, value] of Object.entries(stored as Record<string, string>)) {
            window.localStorage.setItem(key, value);
          }
        }
      },
      ['on', 'favorites', entries, extra, [PREVIEW_KEY, VIEW_KEY, FAVORITES_KEY]] as const,
    );
    await page.goto(QUEUE_PAGE);
    const accept = page.getByRole('button', { name: 'Accept' });
    if (await accept.count()) {
      await accept.first().click();
    }
    await expect(page.locator('.favorites-static-heading')).toBeVisible();
  }

  const view = (page: Page) => page.locator('.favorites-section');

  const stored = (page: Page, key: string) =>
    page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), key);

  const rowOf = (page: Page, path: string) => view(page).locator(`[data-fav-row="${path}"]`);

  /** Press a row's handle and travel far enough that the drag is live. */
  async function startDrag(page: Page, path: string): Promise<void> {
    const grip = (await rowOf(page, path).locator('.favorites-handle').boundingBox())!;
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 8);
  }

  /**
   * The contrast of what an element is painted with against the first surface
   * behind it that paints anything. Measured on the rendered page, because a
   * token name says nothing about the color the element ends up with.
   */
  const contrastOf = (target: Locator) =>
    target.evaluate((el) => {
      const parse = (value: string) => {
        const parts = (value.match(/[\d.]+/g) ?? []).map(Number);
        return { rgb: parts.slice(0, 3), alpha: parts.length > 3 ? parts[3] : 1 };
      };
      // A hovered row or menu item paints a translucent layer, so the layers
      // are folded down to the first opaque one rather than read on their own.
      const behind = (start: Element) => {
        const layers: { rgb: number[]; alpha: number }[] = [];
        let node: Element | null = start;
        while (node) {
          const layer = parse(getComputedStyle(node).backgroundColor);
          if (layer.alpha > 0) layers.push(layer);
          if (layer.alpha === 1) break;
          node = node.parentElement;
        }
        return layers.reduceRight((under, over) =>
          under === over
            ? over
            : {
              rgb: over.rgb.map((c, i) => c * over.alpha + under.rgb[i] * (1 - over.alpha)),
              alpha: 1,
            },
        );
      };
      const luminance = (rgb: number[]) =>
        rgb
          .map((channel) => {
            const unit = channel / 255;
            return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
          })
          .reduce((sum, linear, index) => sum + [0.2126, 0.7152, 0.0722][index] * linear, 0);
      const surface = behind(el);
      const text = parse(getComputedStyle(el).color);
      const painted = text.rgb.map((c, i) => c * text.alpha + surface.rgb[i] * (1 - text.alpha));
      const ink = luminance(painted);
      const paper = luminance(surface.rgb);
      return (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
    });

  /** Aim a live drag at a row or heading. Which half of a row decides the side it lands on. */
  async function aimAt(
    page: Page,
    target: Locator,
    side: 'top' | 'bottom' | 'middle' = 'middle',
  ): Promise<void> {
    const box = (await target.boundingBox())!;
    const offset =
      side === 'top' ? 2 : side === 'bottom' ? box.height - 2 : Math.round(box.height / 2);
    await page.mouse.move(box.x + Math.round(box.width / 2), box.y + offset, { steps: 4 });
  }

  test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('favorites sit in groups named by the map, A to Z with rows A to Z', async ({ page }) => {
      await openView(page);
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
      ]);
      await expect(view(page).locator('.favorites-group-count')).toHaveText(['(2)', '(1)']);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
      // Each group is a list named after itself, under its heading button.
      await expect(page.getByRole('list', { name: 'Application integration' })).toBeVisible();
      // The full page id is the hover text, so two favorites with one name tell apart.
      await expect(view(page).locator('.favorites-link').first()).toHaveAttribute(
        'title',
        'aws-cdk-lib.aws_sqs.Queue',
      );
      // The map's answer is written back on the first read, and the array holds
      // the row order, so that read also lays it out the way the view shows it.
      expect(await stored(page, FAVORITES_KEY)).toEqual([
        { path: STARRED[1].path, title: 'Queue', group: 'Application integration' },
        { path: STARRED[0].path, title: 'Topic', group: 'Application integration' },
        { path: STARRED[2].path, title: 'Construct', group: 'Framework' },
      ]);
    });

    test('two favorites with one title have controls that name their services', async ({ page }) => {
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.CfnQueue', title: 'CfnQueue' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.CfnQueue', title: 'CfnQueue' },
      ]);
      const rows = view(page).locator('.favorites-item');
      await expect(rows).toHaveCount(2);
      await rows.first().hover();

      // Both rows sit in Application integration with the same title, so the
      // service is what tells their buttons apart.
      // Same title, so the stored order decides which row comes first.
      for (const [service, index] of [
        ['SQS', 0],
        ['SNS', 1],
      ] as const) {
        const row = rows.nth(index);
        await expect(
          row.getByRole('button', { name: `Actions for CfnQueue (${service})`, exact: true }),
        ).toHaveCount(1);
        await expect(
          row.getByRole('button', {
            name: `Remove CfnQueue (${service}) from Favorites`,
            exact: true,
          }),
        ).toHaveCount(1);
      }

      await rows.first().getByRole('button', { name: /^Actions for / }).click();
      await expect(
        rows.first().getByRole('menu', { name: 'Actions for CfnQueue (SQS)', exact: true }),
      ).toBeVisible();
      await rows.first().getByRole('menuitem', { name: 'Move to group…' }).click();
      await expect(
        rows.first().getByRole('menu', { name: 'Move CfnQueue (SQS) to group', exact: true }),
      ).toBeVisible();
    });

    test('an unmapped page lands in Ungrouped, which sorts last', async ({ page }) => {
      await openView(page, [
        ...STARRED,
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' },
      ]);
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
        'Ungrouped',
      ]);
      // Ungrouped has no actions menu: it cannot be renamed or deleted.
      const ungrouped = view(page).locator('.favorites-group').last();
      await expect(ungrouped.getByRole('button', { name: /Actions for group/ })).toHaveCount(0);
      // It never moves either, so its heading claims no keys.
      await expect(ungrouped.locator('.favorites-group-toggle')).not.toHaveAttribute(
        'aria-keyshortcuts',
      );
    });

    test('a removal offers Undo, and Undo puts the row back where it was', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();

      const toast = view(page).locator('.favorites-toast');
      // The service is in the message too: two favorites can share a title.
      await expect(toast).toHaveText(/Removed “Queue \(SQS\)” from Favorites\./);
      await expect(view(page).getByRole('heading', { name: 'Favorites (2)' })).toBeVisible();
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Construct · constructs',
      ]);

      await toast.getByRole('button', { name: 'Undo' }).click();
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
      // Focus lands on the restored row, so the keyboard stays where the reader was.
      await expect(view(page).locator('.favorites-link').first()).toBeFocused();
    });

    test('collapsing the list column withdraws the Undo offer and its key', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
      await page.locator('.explorer-rail-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
      // The toast is hidden with the list, so the shortcut must not bring the favorite back.
      await page.keyboard.press('Control+z');
      await page.locator('.explorer-rail-toggle').click();
      await expect(view(page).locator('.favorites-toast')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText(['Topic · SNS', 'Construct · constructs']);
    });

    test('Undo into a group folded meanwhile opens that group again', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();

      // Folding changes no favorite, so the offer stands.
      await view(page)
        .getByRole('button', { name: /^Application integration/ })
        .click();
      await expect(page.getByRole('list', { name: 'Application integration' })).toBeHidden();
      await expect(toast).toBeVisible();

      await toast.getByRole('button', { name: 'Undo' }).click();
      // The row is back and in sight, and the keyboard is on it.
      await expect(page.getByRole('list', { name: 'Application integration' })).toBeVisible();
      await expect(view(page).locator('.favorites-link').first()).toHaveText('Queue · SQS');
      await expect(view(page).locator('.favorites-link').first()).toBeFocused();
    });

    test('a change after a removal withdraws the Undo offer, so it cannot take that change back', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      // Move another favorite while the offer is up. Undo would restore the
      // state from before the move as well, so the offer has to go.
      const topic = view(page).locator('.favorites-item').first();
      await topic.hover();
      await topic.getByRole('button', { name: 'Actions for Topic' }).click();
      await topic.getByRole('menuitem', { name: 'Move to group…' }).click();
      await topic.getByRole('menuitemradio', { name: 'Framework' }).click();

      await expect(view(page).locator('.favorites-toast')).toHaveCount(0);
      await expect(view(page).locator('.favorites-group-name')).toHaveText(['Framework']);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Construct · constructs',
        'Topic · SNS',
      ]);
    });

    test('removing the only row of a group leaves focus inside the view', async ({ page }) => {
      await openView(page);
      // Construct is alone in Framework, so its heading goes with the row.
      await view(page).locator('[data-fav-link$="constructs.Construct"]').focus();
      await page.keyboard.press('Delete');
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
      ]);
      expect(
        await page.evaluate(() =>
          document.activeElement?.closest('.favorites-section') !== null,
        ),
      ).toBe(true);
    });

    test('a move into a folded group unfolds it, so the row it moved is in sight', async ({ page }) => {
      await openView(page, STARRED, {
        'cdk-docs:favourites:collapsed-groups': JSON.stringify(['Framework']),
      });
      await expect(page.getByRole('list', { name: 'Framework' })).toBeHidden();

      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      await row.getByRole('menuitemradio', { name: 'Framework' }).click();

      await expect(page.getByRole('list', { name: 'Framework' })).toBeVisible();
      await expect(view(page).locator('[data-fav-link$="aws_sqs.Queue"]')).toBeFocused();
    });

    test('removing the last row of a group lands on the heading beside it', async ({ page }) => {
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue', group: 'Aaa' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic', group: 'Bbb' },
        { path: '/v2/docs/constructs.Construct', title: 'Construct', group: 'Ccc' },
      ]);
      const row = view(page).locator('.favorites-item').nth(1);
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();

      // Bbb went with its only favorite, so the next heading takes focus
      // rather than the New group button at the top of the view.
      await expect(view(page).locator('[data-fav-group="Bbb"]')).toHaveCount(0);
      await expect(view(page).locator('[data-fav-group="Ccc"]')).toBeFocused();
    });

    test('a refused group name is announced and tied to the field', async ({ page }) => {
      await openView(page);
      await view(page).getByRole('button', { name: 'New group' }).click();
      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await field.fill('Framework');
      await field.press('Enter');

      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAttribute('aria-describedby', 'favorites-name-error');
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'A group named “Framework” already exists.',
      );
    });

    test('Ctrl+Z in a name field leaves the Undo offer alone', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      await view(page).getByRole('button', { name: 'New group' }).click();
      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await field.fill('Mine');
      await field.press('Control+z');

      // The favorite is still gone: the field's own undo is what that key is for.
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
    });

    test('the row menu moves a favorite to another group, and the move survives a reload', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();

      // The current group is checked, and Ungrouped is the last group offered.
      await expect(row.getByRole('menuitemradio')).toHaveText([
        'Application integration',
        'Framework',
        'Ungrouped',
      ]);
      // Only the current group carries the check, and it is the lucide check.
      const checks = row.locator('.glyph-check');
      await expect(checks).toHaveCount(1);
      expect(await glyphIcon(checks)).toBe('check');
      await expect(
        row.getByRole('menuitemradio', { name: 'Application integration' }).locator('.glyph-check'),
      ).toHaveCount(1);
      await expect(
        row.getByRole('menuitemradio', { name: 'Application integration' }),
      ).toHaveAttribute('aria-checked', 'true');
      await row.getByRole('menuitemradio', { name: 'Framework' }).click();

      await expect(view(page).locator('.favorites-group-count')).toHaveText(['(1)', '(2)']);
      await page.reload();
      await expect(view(page).locator('.favorites-group-count')).toHaveText(['(1)', '(2)']);
      // Queue lands at its A to Z place in Framework, which is after Construct.
      expect(await stored(page, FAVORITES_KEY)).toEqual([
        { path: STARRED[0].path, title: 'Topic', group: 'Application integration' },
        { path: STARRED[2].path, title: 'Construct', group: 'Framework' },
        { path: STARRED[1].path, title: 'Queue', group: 'Framework' },
      ]);
    });

    test('picking the group a row is already in announces nothing', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      await row.getByRole('menuitemradio', { name: 'Application integration' }).click();

      // Nothing moved, so a screen reader is told nothing: the message would
      // report a move that did not happen.
      await expect(view(page).locator('.favorites-group-count')).toHaveText(['(2)', '(1)']);
      await expect(view(page).locator('.favorites-live')).toHaveText('');
    });

    test('New group creates an empty group that survives a reload, and a duplicate name is refused', async ({ page }) => {
      await openView(page);
      await view(page).getByRole('button', { name: 'New group' }).click();
      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await field.fill('Framework');
      await field.press('Enter');
      await expect(view(page).locator('.favorites-name-error')).toHaveText(
        'A group named “Framework” already exists.',
      );

      await field.fill('Mine');
      await field.press('Enter');
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
        'Mine',
      ]);
      await expect(view(page).locator('.favorites-group-empty').last()).toHaveText(
        'No favorites in this group.',
      );
      expect(await stored(page, GROUPS_KEY)).toEqual(['Mine']);

      await page.reload();
      await expect(view(page).locator('.favorites-group-name')).toContainText(['Mine']);
    });

    test('renaming a map group keeps a later page from that service in the new name', async ({ page }) => {
      await openView(page);
      const heading = view(page).locator('.favorites-group').first();
      await heading.hover();
      await heading
        .getByRole('button', { name: 'Actions for group Application integration' })
        .click();
      await heading.getByRole('menuitem', { name: 'Rename' }).click();
      const field = view(page).getByRole('textbox', { name: 'Group name' });
      await expect(field).toHaveValue('Application integration');
      await field.fill('Messaging');
      await field.press('Enter');

      // The rename keeps the group's place in the reader's order, so Messaging
      // stays where Application integration was rather than sorting after
      // Framework.
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Messaging',
        'Framework',
      ]);
      expect(await stored(page, ALIASES_KEY)).toEqual({
        'Application integration': 'Messaging',
      });

      // A page the map puts in the renamed group joins the reader's name.
      await page.goto(SQS_OVERVIEW_PAGE);
      // The skeleton has loaded by now, so the star below is named from the
      // loaded sections rather than from the pass the view makes at mount.
      await expect(
        view(page).locator('[data-fav-link$="aws_sqs.Queue"] .favorites-service'),
      ).toHaveText(/SQS/);
      await page.locator('.favorite-star-button').click();
      await expect(
        view(page).locator('[data-fav-link$="aws_sqs-readme"] .favorites-service'),
      ).toHaveText(/SQS/);
      await page.goto(QUEUE_PAGE);
      await expect(
        page.getByRole('list', { name: 'Messaging' }).locator('.favorites-link'),
      ).toHaveCount(3);
    });

    test('deleting a group moves its favorites to Ungrouped, and Undo brings the group back', async ({ page }) => {
      await openView(page);
      const group = view(page).locator('.favorites-group').first();
      await group.hover();
      await group
        .getByRole('button', { name: 'Actions for group Application integration' })
        .click();
      await group.getByRole('menuitem', { name: 'Delete group' }).click();

      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toHaveText(
        /Deleted group “Application integration”\. 2 favorites moved to Ungrouped\./,
      );
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Framework',
        'Ungrouped',
      ]);

      await toast.getByRole('button', { name: 'Undo' }).click();
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
      ]);
    });

    test('a group folds and the choice is saved, with the count still on the heading', async ({ page }) => {
      await openView(page);
      const toggle = view(page).locator('.favorites-group-toggle').first();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByRole('list', { name: 'Application integration' })).toBeHidden();
      await expect(view(page).locator('.favorites-group-count').first()).toHaveText('(2)');
      expect(await stored(page, COLLAPSED_KEY)).toEqual(['Application integration']);

      await page.reload();
      await expect(view(page).locator('.favorites-group-toggle').first()).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });

    test('the keyboard removes a focused row and Ctrl+Z takes the Undo back', async ({ page }) => {
      await openView(page);
      await view(page).locator('.favorites-link').first().focus();
      await page.keyboard.press('Delete');
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);

      await page.keyboard.press('Control+z');
      await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      await expect(view(page).locator('.favorites-toast')).toHaveCount(0);
    });

    test('the Undo offer expires after eight seconds, and holds while the pointer or focus is on it', async ({
      page,
    }) => {
      await page.clock.install();
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();

      // Held while the pointer is over it, with focus out of the view, so the
      // pointer is the only hold left. The removal leaves focus on a row.
      await page.locator('#explorer-rail button').first().focus();
      await toast.hover();
      await page.clock.runFor(9000);
      await expect(toast).toBeVisible();

      // A keyboard user on Undo keeps it, and a mouse leaving the toast must
      // not resume the timer under them.
      await toast.getByRole('button', { name: 'Undo' }).focus();
      await page.mouse.move(5, 5);
      await page.clock.runFor(9000);
      await expect(toast).toBeVisible();
      await expect(toast.getByRole('button', { name: 'Undo' })).toBeFocused();

      // With neither hold left, it goes after its eight seconds.
      await view(page).locator('.favorites-static-heading').click();
      await page.clock.runFor(7000);
      await expect(toast).toBeVisible();
      await page.clock.runFor(2000);
      await expect(toast).toHaveCount(0);
      // Expiry only drops the offer: the removal stands.
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
    });

    test('a replacement offer keeps the holds the one before it had', async ({ page }) => {
      await page.clock.install();
      // A short viewport with a long list, so the sidebar scrolls and the
      // sticky toast stays where it is when a row goes: the pointer resting on
      // it is still on it afterwards, which is the case under test.
      await page.setViewportSize({ width: 1280, height: 400 });
      await openView(page, [
        ...STARRED,
        { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' },
        { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role' },
        { path: '/v2/docs/aws-cdk-lib.aws_ecs.Cluster', title: 'Cluster' },
      ]);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();
      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();

      // The pointer rests on the toast while the keyboard removes another row,
      // which replaces the offer in the element the pointer is already on.
      await toast.hover();
      await view(page).locator('.favorites-link').first().focus();
      await page.keyboard.press('Delete');
      await expect(view(page).locator('.favorites-link')).toHaveCount(5);
      // The shorter list must not have moved the toast out from under it.
      expect(await toast.evaluate((el) => el.matches(':hover'))).toBe(true);

      // Focus leaves the view, so the pointer is the only hold the new offer
      // can be keeping.
      await page.locator('#explorer-rail button').first().focus();
      await page.clock.runFor(9000);
      await expect(toast).toBeVisible();
    });

    test('the offer waits while the reader is still in the view', async ({ page }) => {
      await page.clock.install();
      await openView(page);
      await view(page).locator('.favorites-link').first().focus();
      await page.keyboard.press('Delete');
      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();

      // Focus is on a row, not on the toast: a reader on a screen reader has
      // the rest of the list to cross before they reach Undo.
      await view(page).locator('.favorites-link').first().focus();
      await page.clock.runFor(9000);
      await expect(toast).toBeVisible();

      // Focus leaves the view, and the offer goes after its eight seconds.
      await page.locator('#explorer-rail button').first().focus();
      await page.clock.runFor(9000);
      await expect(toast).toHaveCount(0);
    });

    test('a click outside an open menu closes it', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await actions.click();
      await expect(row.getByRole('menu')).toBeVisible();

      await view(page).locator('.favorites-static-heading').click();
      await expect(row.getByRole('menu')).toHaveCount(0);
      await expect(actions).toHaveAttribute('aria-expanded', 'false');
    });

    test('a menu with no room below it opens upwards', async ({ page }) => {
      // A short viewport, with the row parked just above the bottom of the
      // sidebar, so a menu under it would open out of sight. Opened from the
      // keyboard: hovering a row down there scrolls the sidebar and takes the
      // button out from under the pointer.
      await page.setViewportSize({ width: 1280, height: 360 });
      await openView(page, [
        ...STARRED,
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'QueuePolicy' },
        { path: '/v2/docs/constructs.IConstruct', title: 'IConstruct' },
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' },
      ]);
      const row = view(page).locator('.favorites-item').last();
      await row.evaluate((el) => {
        const scroller = document.querySelector('.VPSidebar') as HTMLElement;
        scroller.scrollTop +=
          el.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 10;
      });
      await row.getByRole('button', { name: /^Actions for / }).focus();
      await page.keyboard.press('ArrowDown');
      const menu = row.getByRole('menu');
      await expect(menu).toBeVisible();
      await expect(menu).toHaveClass(/favorites-menu-above/);

      const rowBox = (await row.boundingBox())!;
      const menuBox = (await menu.boundingBox())!;
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(rowBox.y + 2);

      // Focusing the menu must not scroll it out of the sidebar: the header is
      // static here, so its scroll padding would reserve the whole list.
      const sidebar = (await page.locator('.VPSidebar').boundingBox())!;
      expect(menuBox.y).toBeGreaterThanOrEqual(sidebar.y - 1);
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(sidebar.y + sidebar.height + 1);
    });

    test('a tall menu with no room above it stays below its button', async ({ page }) => {
      // A short viewport again, but opened from the first row, where the room
      // above is the smaller side. The group list is taller than either side,
      // so flipping it up would put its last items above the top of the
      // sidebar, which no amount of scrolling reaches.
      await page.setViewportSize({ width: 1280, height: 360 });
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue', group: 'Queues' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic', group: 'Topics' },
        { path: '/v2/docs/constructs.Construct', title: 'Construct', group: 'Bases' },
        { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket', group: 'Buckets' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function', group: 'Code' },
        { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role', group: 'Access' },
      ]);
      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).focus();
      await page.keyboard.press('ArrowDown');
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      const menu = row.getByRole('menu');
      await expect(menu).toBeVisible();
      await expect(menu).not.toHaveClass(/favorites-menu-above/);

      const sidebarTop = (await page.locator('.VPSidebar').boundingBox())!.y;
      expect((await menu.boundingBox())!.y).toBeGreaterThanOrEqual(sidebarTop);
    });

    test('the toast shows the Undo shortcut and names it on the button', async ({ page }) => {
      // Pinned off Apple platforms, where the chip reads ⌘Z instead; the host's own platform never decides it.
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'Linux x86_64' });
      });
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();

      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();
      await expect(toast.locator('.favorites-toast-key')).toHaveText('Ctrl+Z');
      await expect(toast.getByRole('button', { name: 'Undo' })).toHaveAttribute(
        'aria-keyshortcuts',
        'Control+Z Meta+Z',
      );
      // Hidden from a screen reader, which hears the shortcut from the button.
      await expect(toast.locator('.favorites-toast-key')).toHaveAttribute('aria-hidden', 'true');
      await expect(view(page).locator('.favorites-live')).toHaveText(
        /Undo is available, or press Ctrl\+Z\.$/,
      );
    });

    for (const platform of ['MacIntel', 'iPhone', 'iPad']) {
      test(`on ${platform} the toast shows ⌘Z and the hint says Command+Z`, async ({ page }) => {
        await page.addInitScript((value) => {
          Object.defineProperty(Navigator.prototype, 'platform', { get: () => value });
        }, platform);
        await openView(page);
        const row = view(page).locator('.favorites-item').first();
        await row.hover();
        await row.getByRole('button', { name: /^Remove/ }).click();

        const toast = view(page).locator('.favorites-toast');
        await expect(toast.locator('.favorites-toast-key')).toHaveText('⌘Z');
        await expect(toast.getByRole('button', { name: 'Undo' })).toHaveAttribute(
          'aria-keyshortcuts',
          'Control+Z Meta+Z',
        );
        await expect(view(page).locator('.favorites-live')).toHaveText(
          /Undo is available, or press Command\+Z\.$/,
        );
        // Either key still takes the offer.
        await page.keyboard.press('Meta+z');
        await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      });
    }

    for (const platform of ['Linux x86_64', 'Win32']) {
      test(`on ${platform} the toast keeps Ctrl+Z`, async ({ page }) => {
        await page.addInitScript((value) => {
          Object.defineProperty(Navigator.prototype, 'platform', { get: () => value });
        }, platform);
        await openView(page);
        const row = view(page).locator('.favorites-item').first();
        await row.hover();
        await row.getByRole('button', { name: /^Remove/ }).click();

        await expect(view(page).locator('.favorites-toast-key')).toHaveText('Ctrl+Z');
        await expect(view(page).locator('.favorites-live')).toHaveText(
          /Undo is available, or press Ctrl\+Z\.$/,
        );
      });
    }

    for (const scheme of ['light', 'dark'] as const) {
      test(`${scheme}: the heading reads as text, with a brand ★`, async ({ page }) => {
        await page.addInitScript((value) => {
          window.localStorage.setItem('vitepress-theme-appearance', value);
        }, scheme);
        await openView(page);
        const colors = await page.evaluate(() => {
          const resolve = (token: string) => {
            const probe = document.createElement('span');
            probe.style.color = `var(${token})`;
            document.querySelector('.favorites-section')!.appendChild(probe);
            const value = getComputedStyle(probe).color;
            probe.remove();
            return value;
          };
          return {
            heading: getComputedStyle(document.querySelector('.favorites-static-heading')!).color,
            star: getComputedStyle(document.querySelector('.favorites-static-star')!).color,
            text1: resolve('--vp-c-text-1'),
            brand2: resolve('--vp-c-brand-2'),
          };
        });
        expect(colors.heading).toBe(colors.text1);
        expect(colors.star).toBe(colors.brand2);
      });
    }

    // Dark only: in light mode `--explorer-sub-hover` reuses the `--explorer-sub` value, so a light run would pass
    // with or without the hover rules. The light 7:1 check lives in test/theme.test.ts.
    test('dark: quiet text on a hovered or focused row or heading takes the hover token', async ({ page }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem('vitepress-theme-appearance', 'dark');
      });
      await openView(page);
      const expected = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--explorer-sub-hover)';
        document.querySelector('.favorites-section')!.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });

      const link = view(page).locator('[data-fav-link$="aws_sqs.Queue"]');
      const row = link.locator('..');
      const service = row.locator('.favorites-service');
      // At rest the service name is not the hover color, so the hover rule is what changes it.
      await expect(service).not.toHaveCSS('color', expected);
      await row.hover();
      await expect(service).toHaveCSS('color', expected);

      // A focused row lays the same surface, so it takes the same color without a pointer on it.
      await page.mouse.move(0, 0);
      await expect(service).not.toHaveCSS('color', expected);
      await link.focus();
      await expect(service).toHaveCSS('color', expected);
      await link.blur();

      const toggle = view(page).locator('.favorites-group-toggle').first();
      await expect(toggle.locator('.favorites-group-count')).not.toHaveCSS('color', expected);
      await toggle.hover();
      await expect(toggle.locator('.favorites-group-count')).toHaveCSS('color', expected);
      await expect(toggle.locator('.favorites-caret')).toHaveCSS('color', expected);
    });

    test('in forced colors the drop line is painted with a system color', async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await openView(page);
      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await aimAt(page, queue, 'top');
      await expect(queue).toHaveClass(/favorites-drop-above/);

      // A plain background is flattened to the canvas here, so the line would
      // be invisible without a system color of its own.
      const { line, highlight } = await queue.evaluate((el) => {
        const probe = document.createElement('span');
        probe.style.color = 'Highlight';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return { line: getComputedStyle(el, '::before').backgroundColor, highlight: value };
      });
      expect(line).toBe(highlight);
      await page.mouse.up();
    });

    test('in forced colors an item with nowhere to go still reads as disabled', async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await openView(page);
      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await row.hover();
      await row.getByRole('button', { name: /^Actions for Queue/ }).click();

      // Queue is the first row of its group, so Move up has nowhere to go.
      const up = row.getByRole('menuitem', { name: 'Move up' });
      await expect(up).toHaveAttribute('aria-disabled', 'true');
      const down = row.getByRole('menuitem', { name: 'Move down' });

      const { dead, live, gray } = await up.evaluate((el, other) => {
        const probe = document.createElement('span');
        probe.style.color = 'GrayText';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return {
          dead: getComputedStyle(el).color,
          live: getComputedStyle(other as Element).color,
          gray: value,
        };
      }, await down.elementHandle());
      expect(dead).toBe(gray);
      expect(live).not.toBe(gray);
    });

    test('in forced colors the ⋯ dots keep the system text color', async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      const { dots, text } = await row.locator('.glyph-ellipsis').evaluate((el) => {
        const probe = document.createElement('span');
        probe.style.color = 'CanvasText';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return { dots: getComputedStyle(el).backgroundColor, text: value };
      });
      expect(dots).toBe(text);
    });

    test('the group caret is the Lucide chevron and the heading star the Lucide star, with no text glyph', async ({ page }) => {
      await openView(page);
      const caret = view(page).locator('.favorites-group-toggle .favorites-caret').first();
      const mark = await caret.evaluate((el) => {
        const before = getComputedStyle(el, '::before');
        return { mask: before.maskImage, width: before.width, height: before.height };
      });
      expect(/lucide-(?!static)([a-z0-9-]+)/.exec(mark.mask)?.[1]).toBe('chevron-right');
      expect([mark.width, mark.height]).toEqual(['16px', '16px']);
      await expect(caret).toHaveText('');
      const star = page.locator('.favorites-static-star');
      expect(await glyphIcon(star)).toBe('star');
      await expect(star).toHaveText('');
      expect((await star.boundingBox())!.width).toBeCloseTo(14, 0);
    });

    test('the row x, the New group plus and the menu marks are lucide icons', async ({ page }) => {
      await openView(page);
      expect(await glyphIcon(view(page).getByRole('button', { name: 'New group' }).locator('.glyph'))).toBe('plus');

      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      const remove = row.getByRole('button', { name: /^Remove .* from Favorites$/ });
      await expect(remove).toHaveText('');
      expect(await glyphIcon(remove.locator('.glyph'))).toBe('x');
      expect(await remove.locator('.glyph').boundingBox()).toMatchObject({ width: 16, height: 16 });

      await row.getByRole('button', { name: /^Actions for / }).click();
      const more = row.getByRole('menuitem', { name: 'Move to group…' });
      expect(await glyphIcon(more.locator('.glyph'))).toBe('chevron-right');
      await more.click();
      const back = row.getByRole('menuitem', { name: 'Back', exact: true });
      expect(await glyphIcon(back.locator('.glyph'))).toBe('chevron-left');
    });

    test('on desktop the heading is 32px and entry and group rows are 28px', async ({ page }) => {
      await openView(page);
      // Precision 1 holds the heading to 32px and the rows to the 28px grid.
      expect((await page.locator('.favorites-static-heading').boundingBox())!.height).toBeCloseTo(32, 1);
      const link = view(page).locator('.favorites-link').first();
      const linkBox = (await link.boundingBox())!;
      expect(linkBox.height).toBeCloseTo(28, 1);
      expect((await view(page).locator('.favorites-group-head').first().boundingBox())!.height).toBeCloseTo(28, 1);
      // The drag grip, shown on hover, centers on the row's 20px line (4px padding + 10px).
      await view(page).locator('.favorites-item').first().hover();
      const grip = (await view(page).locator('.favorites-item').first().locator('.favorites-handle').boundingBox())!;
      expect(grip.y + grip.height / 2).toBeCloseTo(linkBox.y + 14, 0);
    });

    test('at Spacious a group heading stays on the 28px grid', async ({ page }) => {
      // The 15px Spacious font would make the caret box 21.4px, and the heading with it, without its fixed 20px.
      await page.addInitScript(() => window.localStorage.setItem('cdk-docs-density', 'spacious'));
      await openView(page);
      await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
      expect((await view(page).locator('.favorites-group-head').first().boundingBox())!.height).toBeCloseTo(28, 1);
    });

    test('in forced colors the group caret and the heading star keep the system text color', async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await openView(page);
      const caret = view(page).locator('.favorites-group-toggle .favorites-caret').first();
      const { caretInk, starInk, text } = await caret.evaluate((el) => {
        const probe = document.createElement('span');
        probe.style.color = 'CanvasText';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return {
          caretInk: getComputedStyle(el, '::before').backgroundColor,
          starInk: getComputedStyle(document.querySelector('.favorites-static-star')!).backgroundColor,
          text: value,
        };
      });
      expect(caretInk).toBe(text);
      expect(starInk).toBe(text);
    });

    test('hovering a row underlines its title, not its service name', async ({ page }) => {
      await openView(page);
      const link = view(page).locator('[data-fav-link$="aws_sqs.Queue"]');
      await expect(link.locator('.favorites-title')).toHaveText('Queue');
      await link.hover();
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await expect(link.locator('.favorites-title')).toHaveCSS('text-decoration-line', 'underline');
      await expect(link.locator('.favorites-service')).toHaveCSS('text-decoration-line', 'none');
      const brand2 = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--vp-c-brand-2)';
        document.querySelector('.favorites-section')!.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });
      await expect(link.locator('.favorites-title')).toHaveCSS('color', brand2);
    });

    test('both ⋯ buttons draw the lucide ellipsis, 16px and centered', async ({ page }) => {
      await openView(page);
      const heading = view(page).locator('.favorites-group-head').first();
      const row = view(page).locator('.favorites-item').first();
      await heading.hover();
      const headingButton = heading.locator('.favorites-actions');
      await row.hover();
      const rowButton = row.locator('.favorites-actions');
      for (const button of [headingButton, rowButton]) {
        const glyph = button.locator('.glyph-ellipsis');
        expect(await glyphIcon(glyph)).toBe('ellipsis');
        const g = (await glyph.boundingBox())!;
        const b = (await button.boundingBox())!;
        expect(g.width).toBeCloseTo(16, 1);
        expect(g.height).toBeCloseTo(16, 1);
        expect(Math.abs(g.x + g.width / 2 - (b.x + b.width / 2))).toBeLessThanOrEqual(0.5);
        expect(Math.abs(g.y + g.height / 2 - (b.y + b.height / 2))).toBeLessThanOrEqual(0.5);
      }
    });

    test('a group name starts 20px into its heading, 6px before its count', async ({ page }) => {
      await openView(page);
      const toggle = view(page).locator('.favorites-group-toggle').first();
      const t = (await toggle.boundingBox())!;
      const name = (await toggle.locator('.favorites-group-name').boundingBox())!;
      const count = (await toggle.locator('.favorites-group-count').boundingBox())!;
      expect(name.x - t.x).toBeCloseTo(20, 0);
      expect(count.x - (name.x + name.width)).toBeCloseTo(6, 0);
    });

    test('the Undo shortcut works from outside the view, where the reader has moved on', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();

      const toast = view(page).locator('.favorites-toast');
      await expect(toast.locator('.favorites-toast-key')).toBeVisible();

      // The rail's own button is outside the view, so only a document-level
      // handler can still see the key the toast advertises.
      await page.locator('#explorer-rail button').first().focus();
      const outside = page.locator('#explorer-rail button').first();
      await page.keyboard.press('Control+z');
      await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      await expect(toast).toHaveCount(0);
      // The reader was not in the view, so they keep their place and hear it.
      await expect(outside).toBeFocused();
      await expect(view(page).locator('.favorites-live')).toHaveText('Undone.');
    });

    test('Ctrl+Z from inside the view puts focus on the row it restored', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      await view(page).locator('.favorites-link').first().focus();
      await page.keyboard.press('Control+z');
      await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      await expect(view(page).locator('.favorites-link').first()).toBeFocused();
    });

    test('Ctrl+Shift+Z is redo, so it leaves the removal standing', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();

      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();
      await page.locator('#explorer-rail button').first().focus();
      await page.keyboard.press('Control+Shift+z');

      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
      await expect(toast).toBeVisible();
    });

    test('Ctrl+Z in the site search field is the field’s own undo, not the view’s', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      // A text field outside the view, which is what the document guard is for.
      await page.keyboard.press('Control+k');
      const field = page.locator('#search-input');
      await expect(field).toBeVisible();
      await field.fill('Queue');
      await field.press('Control+z');

      // The favorite is still gone: the key belonged to the field.
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
    });

    test('leaving the Favorites view withdraws the offer and the key with it', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      await page.locator('#explorer-rail').getByRole('button', { name: 'Services' }).click();
      await page.keyboard.press('Control+z');

      await page.locator('#explorer-rail').getByRole('button', { name: 'Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
    });

    test('Tab out of a menu lands on the control after its button', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await actions.focus();
      await page.keyboard.press('ArrowDown');
      await expect(row.getByRole('menuitem', { name: 'Move up' })).toBeFocused();

      await page.keyboard.press('Tab');
      await expect(row.getByRole('menu')).toHaveCount(0);
      await expect(row.getByRole('button', { name: /^Remove/ })).toBeFocused();
    });

    test('the row menu opens from the keyboard and Escape returns focus to its button', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await actions.focus();
      await page.keyboard.press('ArrowDown');
      await expect(row.getByRole('menuitem', { name: 'Move up' })).toBeFocused();
      await page.keyboard.press('End');
      await expect(row.getByRole('menuitem', { name: 'Remove from Favorites' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(actions).toBeFocused();
      await expect(actions).toHaveAttribute('aria-expanded', 'false');
    });

    test('the keyboard moves between the two menu levels and to the ends of each', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await actions.focus();
      await page.keyboard.press('ArrowDown');
      // Move up, Move down, then Move to group…, which is the one that opens a level.
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(row.getByRole('menuitem', { name: 'Move to group…' })).toBeFocused();

      // Right opens the group list, and Escape there goes back one level
      // rather than closing the menu.
      await page.keyboard.press('ArrowRight');
      await expect(row.getByRole('menuitemradio').first()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(row.getByRole('menuitem', { name: 'Move to group…' })).toBeFocused();
      await expect(row.getByRole('menuitemradio')).toHaveCount(0);

      // Left goes back too, and End and Home reach the ends of a level.
      await page.keyboard.press('ArrowRight');
      await expect(row.getByRole('menuitemradio').first()).toBeFocused();
      await page.keyboard.press('End');
      await expect(row.getByRole('menuitem', { name: 'Back' })).toBeFocused();
      await page.keyboard.press('Home');
      await expect(row.getByRole('menuitemradio').first()).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(row.getByRole('menuitem', { name: 'Move to group…' })).toBeFocused();
      await page.keyboard.press('End');
      await expect(row.getByRole('menuitem', { name: 'Remove from Favorites' })).toBeFocused();
    });

    test('Back leaves the group list without a key, and the item says it opens one', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      const toGroup = row.getByRole('menuitem', { name: 'Move to group…' });
      await expect(toGroup).toHaveAttribute('aria-haspopup', 'menu');

      await toGroup.click();
      await expect(row.getByRole('menuitemradio').first()).toBeVisible();
      // The only other ways back are Escape and ArrowLeft, which a touch
      // screen does not have.
      await row.getByRole('menuitem', { name: 'Back' }).click();
      await expect(row.getByRole('menuitemradio')).toHaveCount(0);
      await expect(toGroup).toBeFocused();
    });

    test('New group… in a row menu makes the group and moves that row into it', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      await row.getByRole('menuitem', { name: 'New group…' }).click();

      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await expect(field).toBeFocused();
      await field.fill('Mine');
      await field.press('Enter');
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
        'Mine',
      ]);
      await expect(
        page.getByRole('list', { name: 'Mine' }).locator('.favorites-link'),
      ).toHaveText(['Queue · SQS']);
      expect(await stored(page, GROUPS_KEY)).toEqual(['Mine']);
    });

    test('leaving that field by Escape returns focus to the row it came from', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await row.hover();
      await actions.click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      await row.getByRole('menuitem', { name: 'New group…' }).click();

      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await expect(field).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(field).toHaveCount(0);
      await expect(actions).toBeFocused();
      // Nothing moved, and no group was made.
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
      ]);
    });

    test('the Undo offer never covers a row the keyboard moves to', async ({ page }) => {
      // A short viewport and a list taller than it, so the toast sticks to the
      // bottom of the sidebar.
      await page.setViewportSize({ width: 1280, height: 400 });
      await openView(page, [
        ...STARRED,
        { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' },
        { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role' },
        { path: '/v2/docs/aws-cdk-lib.aws_ecs.Cluster', title: 'Cluster' },
        { path: '/v2/docs/aws-cdk-lib.aws_ec2.Vpc', title: 'Vpc' },
      ]);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove/ }).click();
      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();

      const links = view(page).locator('.favorites-link');
      const count = await links.count();
      for (let index = 0; index < count; index++) {
        await links.nth(index).focus();
        const clear = await page.evaluate(() => {
          const focused = document.activeElement!.getBoundingClientRect();
          const panel = document
            .querySelector('.favorites-section .favorites-toast')!
            .getBoundingClientRect();
          return (
            focused.bottom <= panel.top ||
            focused.top >= panel.bottom ||
            focused.right <= panel.left ||
            focused.left >= panel.right
          );
        });
        expect(clear, `row ${index} is under the Undo offer`).toBe(true);
      }
      // The offer is still there to be used.
      await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
    });

    test('the row buttons stay out of sight until the row is hovered or focused', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await expect(actions).toHaveCSS('opacity', '0');
      await row.hover();
      await expect(actions).toHaveCSS('opacity', '1');
    });

    test('the group carets meet 3:1 against the sidebar in both themes', async ({ page }) => {
      await openView(page);
      const caret = view(page).locator('.favorites-group-toggle .favorites-caret').first();
      await expect(caret).toBeVisible();

      expect(await contrastOf(caret)).toBeGreaterThanOrEqual(3);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await contrastOf(caret)).toBeGreaterThanOrEqual(3);
    });

    test('the quiet text on a menu and on a dragged card meets 7:1 in both themes', async ({
      page,
    }) => {
      await openView(page);
      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await row.hover();
      await row.getByRole('button', { name: /^Actions for Queue/ }).click();

      // The key hints beside Move up and Move down, on the panel and on the
      // darker surface a hovered item paints behind them.
      const item = row.getByRole('menuitem', { name: 'Move up' });
      const key = row.locator('.favorites-menu-key').first();
      await expect(key).toBeVisible();
      expect(await contrastOf(key)).toBeGreaterThanOrEqual(7);
      await item.hover();
      expect(await contrastOf(key)).toBeGreaterThanOrEqual(7);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await contrastOf(key)).toBeGreaterThanOrEqual(7);

      // The label over the group list, which replaces that menu.
      await page.evaluate(() => document.documentElement.classList.remove('dark'));
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      const label = view(page).locator('.favorites-menu-label').first();
      await expect(label).toBeVisible();
      expect(await contrastOf(label)).toBeGreaterThanOrEqual(7);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await contrastOf(label)).toBeGreaterThanOrEqual(7);

      // The service on the card that follows the pointer sits on the same
      // raised surface as the menus.
      await page.keyboard.press('Escape');
      await page.evaluate(() => document.documentElement.classList.remove('dark'));
      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      const service = view(page).locator('.favorites-drag-card .favorites-drag-service');
      await expect(service).toBeVisible();
      expect(await contrastOf(service)).toBeGreaterThanOrEqual(7);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await contrastOf(service)).toBeGreaterThanOrEqual(7);
      await page.mouse.up();
    });

    test('the sidebar scrolls at its edge, and the drop follows what is under the pointer', async ({
      page,
    }) => {
      // A short window, so the list is taller than the sidebar and the
      // scrolling has somewhere to go.
      await page.setViewportSize({ width: 1280, height: 420 });
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'Policy' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Subscription', title: 'Subscription' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Runtime', title: 'Runtime' },
        { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' },
        { path: '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy', title: 'BucketPolicy' },
        { path: '/v2/docs/aws-cdk-lib.aws_ec2.Vpc', title: 'Vpc' },
        { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role' },
        { path: '/v2/docs/aws-cdk-lib.aws_dynamodb.Table', title: 'Table' },
        { path: '/v2/docs/constructs.Construct', title: 'Construct' },
      ]);
      const sidebar = page.locator('.VPSidebar');
      const scrollTop = () => sidebar.evaluate((el) => el.scrollTop);
      expect(await scrollTop()).toBe(0);

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      const box = (await sidebar.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8, { steps: 4 });
      // The pointer rests at the edge and the list comes to it.
      await expect.poll(scrollTop, { timeout: 5000 }).toBeGreaterThan(40);
      // Then out of the edge band, so the scrolling stops, and only once the
      // rows hold still is a row picked: rows read while the list still moves
      // have moved on by the time the pointer gets there.
      const aimX = box.x + box.width / 2;
      await page.mouse.move(aimX, box.y + box.height - 60, { steps: 1 });
      let before = -1;
      await expect
        .poll(async () => {
          const top = await scrollTop();
          const still = top === before;
          before = top;
          return still;
        })
        .toBe(true);
      const aimY = await page.evaluate((bottom) => {
        const rows = [...document.querySelectorAll<HTMLElement>('.favorites-section .favorites-item')];
        const last = rows
          .map((row) => row.getBoundingClientRect())
          .filter((rect) => rect.bottom <= bottom)
          .pop();
        return last ? last.top + last.height / 2 : 0;
      }, box.y + box.height - 48);
      expect(aimY).toBeGreaterThan(box.y);
      await page.mouse.move(aimX, aimY, { steps: 2 });

      // Whatever the scrolling brought under the pointer is what the line marks.
      // The lifted card sits under the pointer too, so the row is read from the
      // whole stack at that point rather than from the topmost element.
      const aimed = () =>
        page.evaluate(([x, y]) => {
          const under = document
            .elementsFromPoint(x, y)
            .map((el) => el.closest<HTMLElement>('.favorites-item'))
            .find((row) => row !== null);
          const lined = document.querySelector<HTMLElement>(
            '.favorites-section .favorites-drop-above, .favorites-section .favorites-drop-below',
          );
          return { under: under?.dataset.favRow ?? 'none', lined: lined?.dataset.favRow ?? 'none' };
        }, [aimX, aimY] as const);
      const { under } = await aimed();
      expect(under).not.toBe('none');
      expect(under).not.toBe('/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      // The line is drawn on the next render.
      await expect.poll(async () => (await aimed()).lined).toBe(under);

      await page.mouse.up();
      // So the row lands beside it, rather than beside a row that has scrolled by.
      const order = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.favorites-section .favorites-item')].map(
          (row) => row.dataset.favRow,
        ),
      );
      expect(
        Math.abs(
          order.indexOf('/v2/docs/aws-cdk-lib.aws_sqs.Queue') - order.indexOf(under),
        ),
      ).toBe(1);
    });

    test('a drop on an empty group the reader made takes the row', async ({ page }) => {
      await openView(page, STARRED, { [GROUPS_KEY]: JSON.stringify(['Aardvark']) });
      const aardvark = view(page).locator('[data-fav-group-name="Aardvark"]');
      await expect(aardvark.locator('.favorites-group-empty')).toBeVisible();

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, aardvark.locator('.favorites-group-empty'));
      // An empty group takes the row whole, so its heading says so.
      await expect(aardvark).toHaveClass(/favorites-group-target/);
      await page.mouse.up();

      await expect(page.getByRole('list', { name: 'Aardvark' }).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Moved Queue (SQS) to Aardvark, 1 of 1.',
      );
    });

    test('a drop on an open heading puts the row first in that group', async ({ page }) => {
      await openView(page);
      const head = view(page)
        .locator('[data-fav-group-name="Application integration"] .favorites-group-head');
      await expect(head.locator('.favorites-group-toggle')).toHaveAttribute('aria-expanded', 'true');

      await startDrag(page, '/v2/docs/constructs.Construct');
      await aimAt(page, head);
      await page.mouse.up();

      await expect(page.getByRole('list', { name: 'Application integration' })
        .locator('.favorites-link')).toHaveText([
        'Construct · constructs',
        'Queue · SQS',
        'Topic · SNS',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Moved Construct (constructs) to Application integration, 1 of 3.',
      );
    });

    test('a release outside the view leaves the row where it was', async ({ page }) => {
      await openView(page);

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      // Out over the page, where no row and no heading can take the drop.
      const doc = (await page.locator('.vp-doc').boundingBox())!;
      await page.mouse.move(doc.x + doc.width / 2, doc.y + 40, { steps: 6 });
      await page.mouse.up();

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
    });

    test('a drag puts a row where it was dropped inside its group, and that holds over a reload', async ({
      page,
    }) => {
      await openView(page);
      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      // The card carries the row, and the line shows the side it would land on.
      await expect(view(page).locator('.favorites-drag-card')).toContainText('Topic');
      // Inset from the view's own column, rather than from the page the
      // card is fixed to.
      const card = (await view(page).locator('.favorites-drag-card').boundingBox())!;
      const column = (await view(page).boundingBox())!;
      expect(card.x).toBeCloseTo(column.x + 24, 0);
      // A one-line card is as tall as the 28px row it carries.
      expect(card.height).toBeCloseTo(28, 0);
      await aimAt(page, queue, 'top');
      await expect(queue).toHaveClass(/favorites-drop-above/);
      // The page says a row is in hand, which the card cannot say itself.
      expect(
        await page.evaluate(() => [
          getComputedStyle(document.body).cursor,
          getComputedStyle(document.querySelector('.favorites-link')!).cursor,
        ]),
      ).toEqual(['grabbing', 'grabbing']);
      // The line starts from a ring, which is what the eye follows while aiming.
      expect(
        await queue.evaluate((el) => {
          const ring = getComputedStyle(el, '::after');
          return [ring.width, ring.height, ring.borderRadius];
        }),
      ).toEqual(['8px', '8px', '50%']);
      // The press takes no text with it, so the row under the pointer is not selected.
      expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Topic (SNS), 1 of 2 in Application integration.',
      );
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);

      await page.reload();
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
    });

    test('a drag down lands in the gap the line showed, not the one below it', async ({ page }) => {
      await openView(page, [
        ...STARRED,
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'Policy' },
      ]);
      // Application integration holds Policy, Queue and Topic, A to Z.
      await expect(page.getByRole('list', { name: 'Application integration' })
        .locator('.favorites-link')).toHaveText(['Policy · SQS', 'Queue · SQS', 'Topic · SNS']);

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue'), 'bottom');
      await page.mouse.up();
      await expect(page.getByRole('list', { name: 'Application integration' })
        .locator('.favorites-link')).toHaveText(['Queue · SQS', 'Policy · SQS', 'Topic · SNS']);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Policy (SQS), 2 of 3 in Application integration.',
      );

      // A drop back on the row's own place moves nothing and says nothing, so
      // the message from before the drag is what the region still holds.
      await view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sqs.Queue"]').focus();
      await page.keyboard.press('Alt+ArrowUp');
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS) is already first.',
      );
      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'top');
      await page.mouse.up();
      await expect(page.getByRole('list', { name: 'Application integration' })
        .locator('.favorites-link')).toHaveText(['Queue · SQS', 'Policy · SQS', 'Topic · SNS']);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS) is already first.',
      );
    });

    test('a drag into another group moves the row there and says so', async ({ page }) => {
      await openView(page);

      await startDrag(page, '/v2/docs/constructs.Construct');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue'), 'top');
      await page.mouse.up();

      await expect(page.getByRole('list', { name: 'Application integration' })
        .locator('.favorites-link')).toHaveText(['Construct · constructs', 'Queue · SQS', 'Topic · SNS']);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Moved Construct (constructs) to Application integration, 1 of 3.',
      );
      // Framework held that one row, so the map group it came from is gone.
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
      ]);
      expect(await stored(page, FAVORITES_KEY)).toEqual(
        expect.arrayContaining([
          { path: '/v2/docs/constructs.Construct', title: 'Construct', group: 'Application integration' },
        ]),
      );
    });

    test('a drop on a folded group opens it and puts the row at the end', async ({ page }) => {
      await openView(page);
      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      const toggle = framework.locator('.favorites-group-toggle');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, framework.locator('.favorites-group-head'));
      // A folded group takes the row whole, so its heading says so rather than a line.
      await expect(framework).toHaveClass(/favorites-group-target/);
      await page.mouse.up();

      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('list', { name: 'Framework' }).locator('.favorites-link')).toHaveText([
        'Construct · constructs',
        'Queue · SQS',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText('Moved Queue (SQS) to Framework, 2 of 2.');
      expect(await stored(page, COLLAPSED_KEY)).toEqual([]);
    });

    test('Escape during a drag leaves the row where it was', async ({ page }) => {
      await openView(page);

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue'), 'top');
      await page.keyboard.press('Escape');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
    });

    test('a row under the drag looks as it does at rest, in both themes', async ({ page }) => {
      await openView(page);
      const target = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      const resting = rowOf(page, '/v2/docs/constructs.Construct');

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, target, 'bottom');

      /** What the pointer's row is painted with, beside a row nobody is near. */
      const look = () =>
        view(page).evaluate(() => {
          const read = (row: Element) => {
            const title = row.querySelector('.favorites-title')!;
            return {
              background: getComputedStyle(row).backgroundColor,
              title: getComputedStyle(title).color,
              underline: getComputedStyle(title).textDecorationLine,
              service: getComputedStyle(row.querySelector('.favorites-service')!).color,
              actions: getComputedStyle(row.querySelector('.favorites-actions')!).opacity,
              remove: getComputedStyle(row.querySelector('.favorites-remove')!).opacity,
              handle: getComputedStyle(row.querySelector('.favorites-handle')!).opacity,
            };
          };
          const rows = document.querySelectorAll('.favorites-item');
          return {
            under: read([...rows].find((row) => row.matches(':hover'))!),
            rest: read(rows[rows.length - 1]),
          };
        });

      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') {
          await page.evaluate(() => document.documentElement.classList.add('dark'));
        }
        const seen = await look();
        expect(seen.under.background).toBe('rgba(0, 0, 0, 0)');
        expect(seen.under.title).toBe(seen.rest.title);
        expect(seen.under.underline).toBe('none');
        expect(seen.under.service).toBe(seen.rest.service);
        expect(seen.under.actions).toBe('0');
        expect(seen.under.remove).toBe('0');
        expect(seen.under.handle).toBe('0');
      }
      // The drag's own feedback is what the reader reads instead.
      await expect(target).toHaveClass(/favorites-drop-below/);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      expect(await resting.locator('.favorites-handle').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');

      /** The first group's heading, which the card crosses on its way. */
      const heading = view(page).locator('.favorites-group-toggle').first();
      const headingLook = () =>
        heading.evaluate((toggle) => ({
          surface: getComputedStyle(toggle).backgroundColor,
          actions: getComputedStyle(
            toggle.closest('.favorites-group-head')!.querySelector('.favorites-actions')!,
          ).opacity,
          count: getComputedStyle(toggle.querySelector('.favorites-group-count')!).color,
        }));
      /** The count of a heading nobody is near, for the hover color to be read against. */
      const restingCount = () =>
        view(page)
          .locator('.favorites-group-toggle')
          .nth(1)
          .evaluate((toggle) => getComputedStyle(toggle.querySelector('.favorites-group-count')!).color);
      await heading.hover();
      const crossed = await headingLook();
      expect(crossed.surface).toBe('rgba(0, 0, 0, 0)');
      expect(crossed.actions).toBe('0');
      expect(crossed.count).toBe(await restingCount());

      // After the drop the rows and the headings answer the pointer again.
      await page.mouse.up();
      await expect.poll(async () => (await headingLook()).actions).toBe('1');
      expect((await headingLook()).surface).not.toBe('rgba(0, 0, 0, 0)');
      expect((await headingLook()).count).not.toBe(await restingCount());
      await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue').hover();
      await expect
        .poll(() =>
          rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue').evaluate(
            (row) => getComputedStyle(row).backgroundColor,
          ),
        )
        .not.toBe('rgba(0, 0, 0, 0)');
    });

    test('no type preview opens while a row is in hand, and one opens again after the drop', async ({
      page,
    }) => {
      await openView(page);
      const tooltip = page.locator('#api-type-tooltip');
      const link = view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sns.Topic"]');

      // The first hover of the session fetches the whole summary map, so the
      // preview is proven to work here before the drag is asked to stop it.
      await link.hover();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false', { timeout: 15_000 });

      await startDrag(page, '/v2/docs/constructs.Construct');
      await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await page.waitForTimeout(300);
      await expect(tooltip).toHaveAttribute('aria-hidden', 'true');

      await page.mouse.up();
      await view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sns.Topic"]').hover();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false');
    });

    test('a row button lights up under the pointer, and not under a drag', async ({ page }) => {
      await openView(page);
      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');

      // Each control a row offers: the x, the ⋯ menu and the grip.
      for (const control of ['.favorites-remove', '.favorites-actions', '.favorites-handle']) {
        const button = row.locator(control);
        const surface = () => button.evaluate((el) => getComputedStyle(el).backgroundColor);
        const box = (await button.boundingBox())!;
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

        // The surface fades in over 250ms, so this reads it after the fade.
        await page.mouse.move(middle.x, middle.y);
        await expect.poll(surface).not.toBe('rgba(0, 0, 0, 0)');

        // The same button under a card the pointer is carrying stays flat.
        await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
        await page.mouse.move(middle.x, middle.y, { steps: 4 });
        await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
        await page.waitForTimeout(400);
        expect(await surface()).toBe('rgba(0, 0, 0, 0)');
        await page.keyboard.press('Escape');
        await page.mouse.up();
      }
    });

    test('a row holding focus keeps its surface and its controls under a drag', async ({ page }) => {
      await openView(page);
      const focused = rowOf(page, '/v2/docs/constructs.Construct');
      const menuButton = focused.locator('.favorites-actions');
      await menuButton.focus();

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();

      // Keyboard focus is a fixed mark, not something the pointer crossed, so
      // the drag leaves it alone while the hovered row goes quiet.
      const seen = await focused.evaluate((row) => ({
        surface: getComputedStyle(row).backgroundColor,
        button: getComputedStyle(row.querySelector('.favorites-actions')!).opacity,
      }));
      expect(seen.button).toBe('1');
      expect(seen.surface).not.toBe('rgba(0, 0, 0, 0)');
      await page.mouse.up();
    });

    test('a preview the keyboard opened closes when the drag goes live', async ({ page }) => {
      await openView(page);
      const tooltip = page.locator('#api-type-tooltip');
      const link = view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sns.Topic"]');

      // Focus opens the preview, and the pointer was never on the link, so
      // nothing it does later fires that link's own leave.
      await link.focus();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false', { timeout: 15_000 });

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
      await page.mouse.up();
    });

    test('Alt and the arrows move the focused row, across groups at the ends', async ({ page }) => {
      await openView(page);
      const live = view(page).locator('.favorites-live');
      await view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sqs.Queue"]').focus();

      await page.keyboard.press('Alt+ArrowDown');
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(live).toHaveText('Queue (SQS), 2 of 2 in Application integration.');

      // One more step at the group's end carries the row into the next group.
      await page.keyboard.press('Alt+ArrowDown');
      await expect(page.getByRole('list', { name: 'Framework' }).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(live).toHaveText('Moved Queue (SQS) to Framework, 1 of 2.');
      // Focus stays on the row it moved, so the next press moves it again.
      await expect(
        view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sqs.Queue"]'),
      ).toBeFocused();

      // The last row of the last group has nowhere to go, and hears that.
      await page.keyboard.press('Alt+ArrowDown');
      await expect(live).toHaveText('Queue (SQS), 2 of 2 in Framework.');
      await page.keyboard.press('Alt+ArrowDown');
      await expect(live).toHaveText('Queue (SQS) is already last.');
    });

    test('the row menu moves a row, names the keys, and refuses at the ends', async ({ page }) => {
      await openView(page);
      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      const actions = queue.getByRole('button', { name: /^Actions for Queue/ });
      await queue.hover();
      await actions.click();

      // The first row of the first group has nothing above it.
      await expect(queue.getByRole('menuitem', { name: 'Move up' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await expect(queue.getByRole('menuitem', { name: 'Move up' }).locator('.favorites-menu-key')).toHaveText(
        'Alt+↑',
      );
      await expect(queue.getByRole('menuitem', { name: 'Move down' })).not.toHaveAttribute(
        'aria-disabled',
      );

      await queue.getByRole('menuitem', { name: 'Move down' }).click();
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      // The menu closes and focus goes back to the button that opened it.
      await expect(queue.getByRole('menu')).toHaveCount(0);
      await expect(actions).toBeFocused();
    });

    test('an empty group the reader made is a place a row can move to', async ({ page }) => {
      await openView(page, STARRED, { [GROUPS_KEY]: JSON.stringify(['Aardvark']) });
      // The empty group sorts first, so the first row has somewhere above it.
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Aardvark',
        'Application integration',
        'Framework',
      ]);

      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await queue.hover();
      await queue.getByRole('button', { name: /^Actions for Queue/ }).click();
      await expect(queue.getByRole('menuitem', { name: 'Move up' })).not.toHaveAttribute(
        'aria-disabled',
      );
      await queue.getByRole('menuitem', { name: 'Move up' }).click();

      await expect(page.getByRole('list', { name: 'Aardvark' }).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Moved Queue (SQS) to Aardvark, 1 of 1.',
      );
    });

    test('a group moves from its menu and from the keyboard, and the order is saved', async ({
      page,
    }) => {
      await openView(page);
      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      const head = framework.locator('.favorites-group-head');
      const actions = head.getByRole('button', { name: 'Actions for group Framework' });
      await actions.click();
      // Framework is last of the two named groups.
      await expect(head.getByRole('menuitem', { name: 'Move group down' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );

      await head.getByRole('menuitem', { name: 'Move group up' }).click();
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Framework',
        'Application integration',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText('Framework, group 1 of 2.');
      await expect(actions).toBeFocused();
      expect(await stored(page, ORDER_KEY)).toEqual(['Framework', 'Application integration']);

      // Alt and the arrows reach the same move from the heading itself.
      await framework.locator('.favorites-group-toggle').focus();
      await page.keyboard.press('Alt+ArrowDown');
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Application integration',
        'Framework',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText('Framework, group 2 of 2.');
      await expect(framework.locator('.favorites-group-toggle')).toBeFocused();

      await page.reload();
      expect(await stored(page, ORDER_KEY)).toEqual(['Application integration', 'Framework']);
    });

    test('the Move to group list is in the reader’s group order', async ({ page }) => {
      await openView(page);
      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      await framework.locator('.favorites-group-toggle').focus();
      await page.keyboard.press('Alt+ArrowUp');
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Framework',
        'Application integration',
      ]);

      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await row.hover();
      await row.getByRole('button', { name: /^Actions for Queue/ }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      // The groups read as the view reads them, not A to Z.
      await expect(row.getByRole('menuitemradio')).toHaveText([
        'Framework',
        'Application integration',
        'Ungrouped',
      ]);
    });

    test('a Mac keyboard reads the Option key in the hints', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
      });
      await openView(page);

      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await queue.hover();
      await queue.getByRole('button', { name: /^Actions for Queue/ }).click();
      await expect(queue.getByRole('menuitem', { name: 'Move up' }).locator('.favorites-menu-key')).toHaveText(
        '⌥↑',
      );
      await expect(
        queue.getByRole('menuitem', { name: 'Move down' }).locator('.favorites-menu-key'),
      ).toHaveText('⌥↓');
    });

    test('every control that moves a row or group says which keys do it', async ({ page }) => {
      await openView(page);
      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await queue.hover();
      const chord = 'Alt+ArrowUp Alt+ArrowDown';

      await expect(queue.getByRole('link', { name: /^Queue/ })).toHaveAttribute(
        'aria-keyshortcuts',
        chord,
      );
      await expect(queue.getByRole('button', { name: /^Actions for Queue/ })).toHaveAttribute(
        'aria-keyshortcuts',
        chord,
      );
      await expect(queue.getByRole('button', { name: /^Remove Queue/ })).toHaveAttribute(
        'aria-keyshortcuts',
        chord,
      );

      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      await expect(framework.locator('.favorites-group-toggle')).toHaveAttribute(
        'aria-keyshortcuts',
        chord,
      );
      await expect(
        framework.getByRole('button', { name: 'Actions for group Framework' }),
      ).toHaveAttribute('aria-keyshortcuts', chord);
    });

    test('Alt and the arrows on the x move the row and keep focus there', async ({ page }) => {
      await openView(page);
      // Topic is the last row of its group, so down carries it into the next
      // one, where the row is rebuilt and focus has to be put back by hand.
      const topic = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await topic.hover();
      await topic.getByRole('button', { name: /^Remove Topic/ }).focus();
      await page.keyboard.press('Alt+ArrowDown');

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Moved Topic (SNS) to Framework, 1 of 2.',
      );
      await expect(
        rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic').getByRole('button', {
          name: /^Remove Topic/,
        }),
      ).toBeFocused();
    });

    test('Alt and the arrows on a ⋯ button move, without opening its menu', async ({ page }) => {
      await openView(page);
      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await queue.hover();
      await queue.getByRole('button', { name: /^Actions for Queue/ }).focus();
      await page.keyboard.press('Alt+ArrowDown');

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      // Plain ArrowDown is what opens the menu, so the chord must not.
      await expect(queue.getByRole('menu')).toHaveCount(0);

      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      await framework.locator('.favorites-group-head').hover();
      await framework.getByRole('button', { name: 'Actions for group Framework' }).focus();
      await page.keyboard.press('Alt+ArrowUp');

      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Framework',
        'Application integration',
      ]);
      await expect(framework.getByRole('menu')).toHaveCount(0);

      // The plain key still opens it.
      await page.keyboard.press('ArrowDown');
      await expect(framework.getByRole('menu')).toBeVisible();
    });

    test('a reorder withdraws an open Undo offer, whose Undo would take the move back too', async ({
      page,
    }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.hover();
      await row.getByRole('button', { name: /^Remove Queue/ }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      await view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sns.Topic"]').focus();
      await page.keyboard.press('Alt+ArrowDown');
      await expect(view(page).locator('.favorites-toast')).toHaveCount(0);

      // The key the toast offered is gone with it, so Queue stays removed.
      await page.keyboard.press('Control+z');
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
    });
  });

  // A tablet in landscape takes the desktop rules and has no hover, so without
  // the hover-less rule its reader would never see the row buttons at all.
  test.describe('wide touch screen', () => {
    test.use({ viewport: { width: 1280, height: 900 }, hasTouch: true, isMobile: true });

    test('the row buttons are shown without a hover', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await expect(row.getByRole('button', { name: /^Actions for / })).toHaveCSS('opacity', '1');
      await expect(row.getByRole('button', { name: /^Remove/ })).toHaveCSS('opacity', '1');

      // The group heading's button too, and the menu it opens still works.
      const head = view(page).locator('.favorites-group-head').first();
      await expect(head.getByRole('button', { name: /^Actions for group / })).toHaveCSS(
        'opacity',
        '1',
      );
      await row.getByRole('button', { name: /^Actions for / }).click();
      await expect(row.getByRole('menuitem', { name: 'Move to group…' })).toBeVisible();
    });

    test('the toast offers no Ctrl+Z, because there are no keys to press it on', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Remove/ }).click();

      const toast = view(page).locator('.favorites-toast');
      await expect(toast).toBeVisible();
      await expect(toast.locator('.favorites-toast-key')).toHaveCount(0);
      await expect(toast.getByRole('button', { name: 'Undo' })).not.toHaveAttribute(
        'aria-keyshortcuts',
      );
      // The reader is told about the button only, which it can reach.
      await expect(view(page).locator('.favorites-live')).toHaveText(/Undo is available\.$/);
    });

    // A screen that reports no hover has no keys to press either, so the
    // menus leave the hints out, as the toast leaves out its Ctrl+Z.
    test('the move items carry no key hints here', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await expect(row.getByRole('menuitem', { name: 'Move up' })).toBeVisible();
      await expect(row.locator('.favorites-menu-key')).toHaveCount(0);
    });

    // The hints are hidden here, so announcing the chord would send a reader
    // after a key the screen has no way to press.
    test('no control announces the Alt chord here', async ({ page }) => {
      await openView(page);
      const row = view(page).locator('.favorites-item').first();
      await expect(row.getByRole('link')).not.toHaveAttribute('aria-keyshortcuts');
      await expect(row.getByRole('button', { name: /^Actions for / })).not.toHaveAttribute(
        'aria-keyshortcuts',
      );
      await expect(row.getByRole('button', { name: /^Remove/ })).not.toHaveAttribute(
        'aria-keyshortcuts',
      );

      const head = view(page).locator('.favorites-group-head').first();
      await expect(head.locator('.favorites-group-toggle')).not.toHaveAttribute(
        'aria-keyshortcuts',
      );
      await expect(head.getByRole('button', { name: /^Actions for group / })).not.toHaveAttribute(
        'aria-keyshortcuts',
      );
    });

    test('following a link ends the mode, with no drawer to close here', async ({ page }) => {
      await openView(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();

      // Done first, so the list has links again, then a favorite is followed
      // and the mode entered on the page it lands on.
      await view(page).getByRole('button', { name: 'Done' }).click();
      await view(page).getByRole('link', { name: /^Topic/ }).click();
      await expect(page).toHaveURL(/aws_sns\.Topic/);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await expect(bar).toBeVisible();

      await page.goBack();
      await expect(page).toHaveURL(/aws_sqs\.Queue/);
      await expect(bar).toHaveCount(0);
      await expect(view(page).getByRole('link')).toHaveCount(3);
    });

    // A 2-in-1 that gets a trackpad attached reports a hover mid-session. The
    // mode's taller rows and finger-sized areas belong to the no-hover screen,
    // so gaining one leaves the mode, as widening a pointer window does.
    test('a screen that gains a hover leaves the mode', async ({ page }) => {
      // `(hover: none)` cannot be changed from the test, so that one query is
      // answered by a stub the test can flip; every other query stays real.
      await page.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        const listeners = new Set<(event: MediaQueryListEvent) => void>();
        const stub = {
          media: '(hover: none)',
          matches: true,
          onchange: null,
          addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) =>
            listeners.add(fn),
          removeEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) =>
            listeners.delete(fn),
          addListener: (fn: (event: MediaQueryListEvent) => void) => listeners.add(fn),
          removeListener: (fn: (event: MediaQueryListEvent) => void) => listeners.delete(fn),
          dispatchEvent: () => true,
        };
        (window as unknown as { gainHover: () => void }).gainHover = () => {
          stub.matches = false;
          for (const fn of listeners) {
            fn({ matches: false, media: stub.media } as MediaQueryListEvent);
          }
        };
        window.matchMedia = ((query: string) =>
          query === '(hover: none)' ? stub : real(query)) as typeof window.matchMedia;
      });
      await openView(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();

      // The reader is holding a row's arrow button, a control only the mode draws.
      const held = '/v2/docs/aws-cdk-lib.aws_sqs.Queue';
      await rowOf(page, held).locator('.favorites-step').first().focus();
      await page.evaluate(() => (window as unknown as { gainHover: () => void }).gainHover());

      await expect(bar).toHaveCount(0);
      await expect(view(page).locator(`[data-fav-link="${held}"]`)).toBeFocused();
    });

    // With no hover there is no handle to reveal, and no keys either, so the
    // mode is this reader's only quick way to reorder.
    test('Reorder mode is offered here too, with rows a finger can hit', async ({ page }) => {
      await openView(page);
      const reorder = view(page).getByRole('button', { name: 'Reorder' });
      await expect(reorder).toBeVisible();
      await expect(view(page).locator('.favorites-handle')).toHaveCount(0);

      await reorder.click();
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
      await expect(view(page).locator('.favorites-step')).toHaveCount(10);
      await expect(view(page).locator('.favorites-handle')).toHaveCount(3);
      // A row in the mode holds its grip, its text and the two arrows, and
      // nothing that removes a favorite by mistake.
      await expect(view(page).getByRole('button', { name: /^Remove / })).toHaveCount(0);
      const row = (await view(page).locator('.favorites-item').first().boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(44);

      // And it moves a row, with the same announcement as anywhere else.
      await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .getByRole('button', { name: 'Move Queue (SQS) down' })
        .click();
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS), 2 of 2 in Application integration.',
      );

      await view(page).getByRole('button', { name: 'Done' }).click();
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      await expect(reorder).toBeFocused();
    });
  });

  // A narrow window with a mouse: the Reorder button shows because the head
  // has no room for a handle's hover target, but the pointer rules apply.
  test.describe('narrow window with a pointer', () => {
    test.use({ viewport: { width: 375, height: 760 } });

    test('the drag grip centers on a 44px row\'s text line', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      const row = view(page).locator('.favorites-item').first();
      await expect(row).toBeVisible();
      await expect
        .poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      await row.hover();
      const linkBox = (await row.locator('.favorites-link').boundingBox())!;
      const grip = (await row.locator('.favorites-handle').boundingBox())!;
      // 12px padding + half of the 20px line.
      expect(grip.y + grip.height / 2).toBeCloseTo(linkBox.y + 22, 0);
    });

    test('a mouse drags a row in the mode from the row itself', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      await expect
        .poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      // The bar says "Drag a row", and in the mode the title is text, so the
      // press that starts a drag need not find the handle.
      const title = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
      await page.mouse.down();
      await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2 + 8);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();

      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-link-static')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
    });

    test('Escape during a drag calls it off and leaves the drawer open', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      // The drawer slides in, so a drag measured mid-animation would grab at
      // coordinates the handle has already left.
      await expect
        .poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);

      // The drag holds focus on the sidebar, so this Escape never reaches the
      // view's own keyup handler.
      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
      await expect(page.locator('.VPSidebar')).toHaveClass(/open/);

      // The next Escape is the drawer's own again.
      await page.keyboard.press('Escape');
      await expect(page.locator('.VPSidebar')).not.toHaveClass(/open/);
    });

    test('a toast from the drawer does not undo once the window grows into the collapsed layout', async ({ page }) => {
      await openView(page, STARRED, { 'cdk-docs-explorer-collapsed': 'on' });
      await page.locator('.VPLocalNav button.menu').click();
      const row = view(page).locator('.favorites-item').first();
      await expect(row).toBeVisible();
      await expect
        .poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      await row.getByRole('button', { name: /^Actions for / }).click();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();

      await page.setViewportSize({ width: 1280, height: 900 });
      await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
      // The offer is still there, only hidden: the guard, not a missing toast, is what stops the key.
      await expect(view(page).locator('.favorites-toast')).toHaveCount(1);
      await page.keyboard.press('Control+z');
      // A key that starts inside the hidden view reaches the view's own handler first, whatever the browser does with
      // focus, so send one from a row as well.
      await view(page)
        .locator('.favorites-item')
        .first()
        .dispatchEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true });
      await page.locator('.explorer-rail-toggle').click();
      await expect(view(page).locator('.favorites-link')).toHaveText(['Topic · SNS', 'Construct · constructs']);
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
    });

    test('a window grown past the drawer width leaves the mode', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
      await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic')
        .getByRole('button', { name: 'Move Topic (SNS) up' })
        .focus();

      await page.setViewportSize({ width: 1280, height: 900 });
      // The handle, the keys and the menu items take over here, so the mode
      // and its finger-sized areas go.
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      await expect(view(page).locator('.favorites-step')).toHaveCount(0);
      await expect(view(page).getByRole('link')).toHaveCount(3);
      // The button the reader held is gone, so its row's link takes the focus.
      await expect(
        view(page).locator('[data-fav-link="/v2/docs/aws-cdk-lib.aws_sns.Topic"]'),
      ).toBeFocused();
    });
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 760 } });

    test('a group heading is a 44px row, and its ⋯ area stops at the row below', async ({ page }) => {
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue', group: 'Messaging' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic', group: 'Messaging' },
      ]);
      await page.locator('.VPLocalNav button.menu').click();
      const head = view(page).locator('.favorites-group-head:has(.favorites-actions)').first();
      await expect(head).toBeVisible();
      const headBox = (await head.boundingBox())!;
      expect(headBox.height).toBeCloseTo(44, 0);
      const toggle = head.locator('.favorites-group-toggle');
      await expect(toggle).toHaveCSS('padding-top', '12px');
      await expect(toggle).toHaveCSS('padding-bottom', '12px');
      const actions = head.getByRole('button', { name: 'Actions for group Messaging' });
      expect(
        parseFloat(await actions.evaluate((el) => getComputedStyle(el, '::before').height)),
      ).toBeCloseTo(44, 0);
      // 1px below the heading is the first entry row, not the group's ⋯.
      const below = await actions.evaluate(
        (button, [x, y]) => {
          const hit = document.elementFromPoint(x, y);
          return { onActions: hit?.closest('.favorites-actions') === button, onEntry: hit?.closest('.favorites-item') !== null };
        },
        [headBox.x + headBox.width - 10, headBox.y + headBox.height + 1] as const,
      );
      expect(below.onActions).toBe(false);
      expect(below.onEntry).toBe(true);
    });

    test('every row keeps its ⋯ button, loses the x, and the menu removes', async ({ page }) => {
      await openView(page);
      // The sidebar is a drawer here: the local nav's Explorer button opens it,
      // with the rail beside the list.
      await page.locator('.VPLocalNav button.menu').click();
      await page.getByRole('navigation', { name: 'Sidebar views' })
        .getByRole('button', { name: 'Favorites' })
        .click();

      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      // Always visible here: there is no hover on a touch screen.
      await expect(actions).toHaveCSS('opacity', '1');
      await expect(row.getByRole('button', { name: /^Remove/ })).toBeHidden();
      const box = (await actions.boundingBox())!;
      expect(box.height).toBeCloseTo(28, 0);
      // The touch area comes from an overlay, so it cannot be read from the
      // box. It matches the row's own 44px: a taller area would reach into the
      // rows either side, and the later one in the DOM would take that band,
      // so a finger at the edge of one row would open the next row's menu.
      expect(
        parseFloat(
          await actions.evaluate((el) => getComputedStyle(el, '::before').height),
        ),
      ).toBeCloseTo(44, 0);
      const rowBox = (await row.boundingBox())!;
      expect(rowBox.height).toBeCloseTo(44, 0);
      // The overlay takes a tap 7px above the button, and stops at the row's
      // top edge.
      const hits = await actions.evaluate(
        (button, [x, near, above]) => ({
          near: document.elementFromPoint(x, near)?.closest('.favorites-actions') === button,
          above: document.elementFromPoint(x, above)?.closest('.favorites-actions') === button,
        }),
        [box.x + box.width / 2, box.y - 7, rowBox.y - 1] as const,
      );
      expect(hits.near).toBe(true);
      expect(hits.above).toBe(false);

      // On the left the overlay stops at the 2px gap, so the end of the row
      // link still belongs to the link rather than to the menu button.
      const actionsBox = (await actions.boundingBox())!;
      const onTheLink = await page.evaluate(
        ([x, y]) => {
          const hit = document.elementFromPoint(x, y);
          return hit?.closest('.favorites-link') !== null;
        },
        [actionsBox.x - 3, actionsBox.y + actionsBox.height / 2] as const,
      );
      expect(onTheLink).toBe(true);

      await actions.click();
      await expect(row.getByRole('menuitem', { name: 'Remove from Favorites' })).toBeVisible();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
      // Using a menu does not fold the drawer away under the reader.
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
    });

    test('Escape closes a menu or a name field and leaves the drawer open', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      const sidebar = page.locator('.VPSidebar');
      await expect(sidebar).toHaveClass(/open/);

      const row = view(page).locator('.favorites-item').first();
      const actions = row.getByRole('button', { name: 'Actions for Queue' });
      await actions.click();
      await expect(row.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(row.getByRole('menu')).toHaveCount(0);
      await expect(sidebar).toHaveClass(/open/);

      await view(page).getByRole('button', { name: 'New group' }).click();
      const field = view(page).getByRole('textbox', { name: 'New group name' });
      await expect(field).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(field).toHaveCount(0);
      await expect(sidebar).toHaveClass(/open/);

      // An Escape the view did not use still closes the drawer.
      await expect(view(page).getByRole('button', { name: 'New group' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(sidebar).not.toHaveClass(/open/);
    });

    test('Ctrl+Z is refused once the drawer is closed over the offer', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      const sidebar = page.locator('.VPSidebar');
      await expect(sidebar).toHaveClass(/open/);

      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
      // Escape with nothing open is the drawer's own close, as above.
      await page.keyboard.press('Escape');
      await expect(sidebar).not.toHaveClass(/open/);

      await page.keyboard.press('Control+z');
      // Putting the row back would land focus inside the closed drawer.
      expect(
        await page.evaluate(
          () => document.activeElement?.closest('.VPSidebar') !== null,
        ),
      ).toBe(false);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-link')).toHaveCount(2);
    });

    test('an Escape whose release never arrives does not swallow the next one', async ({ page }) => {
      await openView(page);
      await page.locator('.VPLocalNav button.menu').click();
      const sidebar = page.locator('.VPSidebar');
      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: 'Actions for Queue' }).click();
      await expect(row.getByRole('menu')).toBeVisible();

      // The window loses focus after the press, so the release the view was
      // waiting for never arrives.
      await page.keyboard.down('Escape');
      await expect(row.getByRole('menu')).toHaveCount(0);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await expect(sidebar).toHaveClass(/open/);

      // The reader's next Escape is their own, with nothing open to close.
      await page.keyboard.press('Escape');
      await expect(sidebar).not.toHaveClass(/open/);
    });

    test('a menu too tall for the room above stays below, where scrolling reaches it', async ({ page }) => {
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue', group: 'Queues' },
        { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic', group: 'Topics' },
        { path: '/v2/docs/constructs.Construct', title: 'Construct', group: 'Bases' },
        { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket', group: 'Buckets' },
        { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function', group: 'Code' },
        { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role', group: 'Access' },
      ]);
      await page.locator('.VPLocalNav button.menu').click();

      const row = view(page).locator('.favorites-item').last();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await row.getByRole('menuitem', { name: 'Move to group…' }).click();
      const menu = row.getByRole('menu');
      await expect(menu).toBeVisible();

      // Whichever way it opened, every item of it must be inside the sidebar's
      // scrollable content: a scroller cannot reach above its own top.
      const sidebar = page.locator('.VPSidebar');
      const sidebarTop = (await sidebar.boundingBox())!.y;
      const scrollTop = await sidebar.evaluate((el) => el.scrollTop);
      const menuBox = (await menu.boundingBox())!;
      expect(menuBox.y - sidebarTop + scrollTop).toBeGreaterThanOrEqual(0);
      expect(menuBox.height).toBeGreaterThan((await sidebar.boundingBox())!.height / 3);
    });

    test('a long title still leaves Undo inside the drawer', async ({ page }) => {
      await openView(page, [
        {
          path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue',
          title: 'ApplicationLoadBalancedFargateServiceWithAnEvenLongerName',
        },
      ]);
      await page.locator('.VPLocalNav button.menu').click();

      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();

      const undo = view(page).getByRole('button', { name: 'Undo' });
      await expect(undo).toBeVisible();
      const sidebarBox = (await page.locator('.VPSidebar').boundingBox())!;
      const undoBox = (await undo.boundingBox())!;
      expect(undoBox.x + undoBox.width).toBeLessThanOrEqual(sidebarBox.x + sidebarBox.width);
      expect(undoBox.x).toBeGreaterThanOrEqual(sidebarBox.x);
    });
  });

  // A phone has no hover to reveal a drag handle, and a long press there
  // already belongs to the browser, so reordering is a mode the reader enters.
  test.describe('phone reorder mode', () => {
    test.use({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });

    /** The view in the drawer, with the given pages starred and Reorder off. */
    async function openDrawer(
      page: Page,
      entries: readonly { path: string; title: string; group?: string | null }[] = STARRED,
    ): Promise<void> {
      await openView(page, entries);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
    }

    /**
     * Record whether the view canceled each `touchmove` that followed. The
     * recorder listens on the window, after the view's own listener, so it
     * reads the flag that listener set. A canceled move is the browser's
     * scroll called off; an uncanceled one is a scroll left alone.
     */
    const watchMoves = (page: Page) =>
      page.evaluate(() => {
        const seen: boolean[] = [];
        (window as unknown as { __moves: boolean[] }).__moves = seen;
        window.addEventListener('touchmove', (event) => seen.push(event.defaultPrevented));
      });

    const canceledMoves = (page: Page) =>
      page.evaluate(() => (window as unknown as { __moves: boolean[] }).__moves);

    /** A list taller than the drawer, so the sidebar scrolls. */
    const MANY = [
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
      { path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'Policy' },
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
      { path: '/v2/docs/aws-cdk-lib.aws_sns.Subscription', title: 'Subscription' },
      { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' },
      { path: '/v2/docs/aws-cdk-lib.aws_lambda.Runtime', title: 'Runtime' },
      { path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' },
      { path: '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy', title: 'BucketPolicy' },
      { path: '/v2/docs/aws-cdk-lib.aws_ec2.Vpc', title: 'Vpc' },
      { path: '/v2/docs/aws-cdk-lib.aws_iam.Role', title: 'Role' },
      { path: '/v2/docs/aws-cdk-lib.aws_dynamodb.Table', title: 'Table' },
      { path: '/v2/docs/constructs.Construct', title: 'Construct' },
    ];

    test('a drag in the mode lands where it was dropped, and keeps a button in focus', async ({
      page,
    }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      // Queue and Topic share a group, Construct is alone in its own.
      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS), 2 of 2 in Application integration.',
      );
      // The row has no link in the mode, so one of its arrow buttons takes focus.
      const focused = await page.evaluate(() => ({
        cls: document.activeElement?.getAttribute('class') ?? '',
        row:
          document.activeElement?.closest<HTMLElement>('[data-fav-row]')?.dataset.favRow ?? 'none',
      }));
      expect(focused.cls).toContain('favorites-step');
      expect(focused.row).toBe('/v2/docs/aws-cdk-lib.aws_sqs.Queue');
    });

    test('in the mode the group caret centers on the heading name line', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const toggle = view(page).locator('.favorites-group-head .favorites-group-toggle').first();
      await expect(toggle).toHaveCSS('padding-top', '12px');
      const box = (await toggle.boundingBox())!;
      const caret = (await toggle.locator('.favorites-caret').boundingBox())!;
      // 12px padding + half of the 20px line.
      expect(caret.y + caret.height / 2 - box.y).toBeCloseTo(22, 0);
    });

    test('Escape during a drag in the mode calls the drag off and keeps the mode', async ({
      page,
    }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      await aimAt(page, rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic'), 'bottom');
      await page.keyboard.press('Escape');
      await page.mouse.up();

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
      // The key the drag took is not the key that leaves the mode.
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
      await expect(page.locator('.VPSidebar')).toHaveClass(/open/);
    });

    test('a touch drags a row by its handle, and a canceled touch leaves it', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const grip = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-handle')
        .boundingBox())!;
      const target = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic').boundingBox())!;
      const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
      const to = { x: target.x + 40, y: target.y + target.height - 2 };

      // Real touch input, which is what the bar invites: the handle takes the
      // gesture instead of the drawer scrolling under it.
      const touch = await page.context().newCDPSession(page);
      const points = (x: number, y: number) => [{ x, y, id: 1 }];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from.x, from.y) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from.x, from.y + 10) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(to.x, to.y) });
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS), 2 of 2 in Application integration.',
      );

      // A gesture the browser takes away, such as a system swipe, leaves the
      // list as it was.
      const again = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-handle')
        .boundingBox())!;
      const back = { x: again.x + again.width / 2, y: again.y + again.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(back.x, back.y) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(back.x, back.y - 20) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
    });

    test('a press on a row in the mode carries it, and the list stays put', async ({ page }) => {
      await openDrawer(page, MANY);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const sidebar = page.locator('.VPSidebar');

      // The last row of the dragged row's own group, which is where this drop
      // aims: the fixture's grouping decides how many rows that group has.
      const group = await rowOf(page, MANY[0].path).evaluate(
        (row) => row.closest<HTMLElement>('.favorites-group')!.dataset.favGroupName!,
      );
      const rows = view(page).locator(`[data-fav-group-name="${group}"] .favorites-item`);
      const last = (await rows.last().boundingBox())!;
      const head = (await view(page)
        .locator(`[data-fav-group-name="${group}"] .favorites-group-head`)
        .boundingBox())!;
      const title = (await rowOf(page, MANY[0].path)
        .locator('.favorites-link-static')
        .boundingBox())!;
      const from = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
      const before = await sidebar.evaluate((el) => el.scrollTop);

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // A finger resting on the title, with no travel, is what carries the row.
      await send('touchStart', [{ ...from, id: 1 }]);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await watchMoves(page);

      // Upward travel, as in the swipe spec, up to the group's heading so the drop has a place at any
      // row height. Here the view cancels it, which is what keeps the list under the finger.
      await send('touchMove', [{ x: from.x, y: from.y - 10, id: 1 }]);
      await send('touchMove', [{ x: from.x, y: head.y + head.height / 2, id: 1 }]);
      await expect(view(page).locator('.favorites-drop-above, .favorites-drop-below')).toHaveCount(1);
      const carriedMoves = await canceledMoves(page);
      expect(carriedMoves.length).toBeGreaterThan(0);
      expect(carriedMoves.every((canceled) => canceled)).toBe(true);
      expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(before);

      await send('touchMove', [{ x: last.x + 40, y: last.y + last.height - 2, id: 1 }]);
      await send('touchEnd', []);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(rows.last()).toHaveAttribute('data-fav-row', MANY[0].path);
    });

    test('a swipe on a row in the mode scrolls the list instead of carrying it', async ({ page }) => {
      await openDrawer(page, MANY);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const sidebar = page.locator('.VPSidebar');
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();

      const title = (await rowOf(page, MANY[0].path)
        .locator('.favorites-link-static')
        .boundingBox())!;
      const from = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
      const before = await sidebar.evaluate((el) => el.scrollTop);

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // The finger travels at once, so the touch is a scroll all along. It then
      // rests past the half second, which the travel has already spent.
      await send('touchStart', [{ ...from, id: 1 }]);
      await watchMoves(page);
      await send('touchMove', [{ x: from.x, y: from.y - 10, id: 1 }]);
      await send('touchMove', [{ x: from.x, y: from.y - 120, id: 1 }]);
      await page.waitForTimeout(600);
      // Nothing canceled these, so they are the browser's own scroll.
      const swipeMoves = await canceledMoves(page);
      expect(swipeMoves.length).toBeGreaterThan(0);
      expect(swipeMoves.some((canceled) => canceled)).toBe(false);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await send('touchEnd', []);

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link-static')).toHaveText(order);
      await expect.poll(() => sidebar.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    });

    test('a resting finger is allowed 10px of wander, and no more', async ({ page }) => {
      await openDrawer(page, MANY);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const card = view(page).locator('.favorites-drag-card');

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      /**
       * Travel the view hears about, whatever the browser's own slop keeps to
       * itself: the move is dispatched in the page, so this measures the hold's
       * tolerance rather than Chromium's input pipeline.
       */
      const wander = (by: number, cancelable = true) =>
        rowOf(page, MANY[0].path).evaluate(
          (row, [travel, stillOurs]) => {
            const box = row.getBoundingClientRect();
            const point = new Touch({
              identifier: 1,
              target: row,
              clientX: box.x + 60,
              clientY: box.y + box.height / 2 - (travel as number),
            });
            row.closest('.favorites-section')!.dispatchEvent(
              new TouchEvent('touchmove', {
                bubbles: true,
                cancelable: stillOurs as boolean,
                touches: [point],
              }),
            );
          },
          [by, cancelable] as const,
        );

      const press = async () => {
        const box = (await rowOf(page, MANY[0].path).boundingBox())!;
        await send('touchStart', [{ x: box.x + 60, y: box.y + box.height / 2, id: 1 }]);
      };

      // A hand on glass is never quite still, and 6px is still resting.
      await press();
      await wander(6);
      await page.waitForTimeout(600);
      await expect(card).toBeVisible();
      await send('touchCancel', []);
      await expect(card).toHaveCount(0);

      // 14px is a finger setting off, so the touch is the list's own scroll.
      await press();
      await wander(14);
      await page.waitForTimeout(600);
      await expect(card).toHaveCount(0);
      await send('touchCancel', []);

      // A move the view may not cancel is a scroll the browser has already
      // taken, however little the finger moved.
      await press();
      await wander(2, false);
      await page.waitForTimeout(600);
      await expect(card).toHaveCount(0);
      await send('touchCancel', []);

      // Once the row is in hand, such a move sends it back rather than
      // carrying it over a list that is already moving.
      await press();
      await page.waitForTimeout(600);
      await expect(card).toBeVisible();
      await wander(2, false);
      await expect(card).toHaveCount(0);
      await send('touchCancel', []);
    });

    test('a second finger before the half second leaves the row alone', async ({ page }) => {
      await openDrawer(page, MANY);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();

      const title = (await rowOf(page, MANY[0].path)
        .locator('.favorites-link-static')
        .boundingBox())!;
      const neighbor = (await rowOf(page, MANY[2].path)
        .locator('.favorites-link-static')
        .boundingBox())!;
      const first = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
      const second = { x: neighbor.x + neighbor.width / 2, y: neighbor.y + neighbor.height / 2 };

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // Two fingers are a pinch or a two-finger scroll, not a move. The second
      // lands on another row, then on a group heading, which is no row at all.
      const heading = (await view(page).locator('.favorites-group-head').first().boundingBox())!;
      for (const other of [second, { x: heading.x + 30, y: heading.y + heading.height / 2 }]) {
        await send('touchStart', [{ ...first, id: 1 }]);
        await send('touchStart', [
          { ...first, id: 1 },
          { ...other, id: 2 },
        ]);
        await page.waitForTimeout(600);
        await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
        await send('touchEnd', []);
      }

      await expect(view(page).locator('.favorites-link-static')).toHaveText(order);
    });

    test('a second finger cannot steer or drop a row a hold carries', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const held = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      const grip = (await rowOf(page, '/v2/docs/constructs.Construct')
        .locator('.favorites-handle')
        .boundingBox())!;
      const topic = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic').boundingBox())!;
      const first = { x: held.x + held.width / 2, y: held.y + held.height / 2 };
      const second = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // The hold lifts Queue, and the finger stays inside its own row.
      await send('touchStart', [{ ...first, id: 1 }]);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await send('touchMove', [{ x: first.x, y: first.y + 6, id: 1 }]);

      // The second finger presses another row's handle and aims below Topic,
      // which is where Queue would land if that press took the drag over. Its
      // lift is not the release of the row in hand either.
      await send('touchStart', [
        { x: first.x, y: first.y + 6, id: 1 },
        { ...second, id: 2 },
      ]);
      await send('touchMove', [
        { x: first.x, y: first.y + 6, id: 1 },
        { x: topic.x + 40, y: topic.y + topic.height - 2, id: 2 },
      ]);
      // The line is still the one the first finger aims at, the gap it has not
      // left, and not the gap below Topic the second finger is over.
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await expect(rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic')).toHaveClass(
        /favorites-drop-above/,
      );
      await expect(rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic')).not.toHaveClass(
        /favorites-drop-below/,
      );

      // Lifting the second finger is not the release of the row in hand. CDP
      // ends every point at once, so this one lift is dispatched in the page.
      await page.evaluate(() => {
        const row = document.querySelector('[data-fav-row="/v2/docs/constructs.Construct"]')!;
        const point = new Touch({ identifier: 2, target: row, clientX: 10, clientY: 10 });
        const carried = new Touch({
          identifier: 1,
          target: document.querySelector('[data-fav-row="/v2/docs/aws-cdk-lib.aws_sqs.Queue"]')!,
          clientX: 20,
          clientY: 20,
        });
        window.dispatchEvent(
          new TouchEvent('touchend', { changedTouches: [point], touches: [carried] }),
        );
      });
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();

      // The first finger's own lift is what drops it, where it was aiming.
      await send('touchEnd', []);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link-static')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
    });

    test('a tap, and a gesture the browser claims, carry nothing', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();
      const card = view(page).locator('.favorites-drag-card');

      const title = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      const point = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // A tap is the commonest touch of all: the finger is gone long before
      // the half second, so nothing may be lifted after it.
      await send('touchStart', [{ ...point, id: 1 }]);
      await send('touchEnd', []);
      await page.waitForTimeout(600);
      await expect(card).toHaveCount(0);

      // A gesture the browser claims for itself, with no further touch event
      // to read, says so with a pointercancel.
      await send('touchStart', [{ ...point, id: 1 }]);
      await page.evaluate(() =>
        window.dispatchEvent(new PointerEvent('pointercancel', { pointerType: 'touch' })),
      );
      await page.waitForTimeout(600);
      await expect(card).toHaveCount(0);
      await send('touchCancel', []);

      await expect(view(page).locator('.favorites-link-static')).toHaveText(order);
    });

    test('a finger resting on a row control carries nothing', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();
      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // The row's own controls keep their press: a finger held on one of them
      // is aiming at the control, not at the row.
      for (const control of ['.favorites-step', '.favorites-handle']) {
        const box = (await row.locator(control).first().boundingBox())!;
        await send('touchStart', [
          { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 },
        ]);
        await page.waitForTimeout(600);
        await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
        await send('touchCancel', []);
      }

      await expect(view(page).locator('.favorites-link-static')).toHaveText(order);
    });

    test('a hold closes an open type preview', async ({ page }) => {
      // From 600px up the page shows beside the drawer and can take focus; below that it is inert behind the drawer.
      await page.setViewportSize({ width: 700, height: 760 });
      await openDrawer(page);
      const tooltip = page.locator('#api-type-tooltip');

      // In the mode a row title is a span, so the preview open over the list
      // comes from a link on the page beside it.
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await page.locator('.vp-doc a[href*="/v2/docs/aws-cdk-lib.aws_sqs.IQueue"]').first().focus();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false', { timeout: 15_000 });

      const title = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: title.x + title.width / 2, y: title.y + title.height / 2, id: 1 }],
      });

      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    });

    test('the system menu stays shut only while a finger holds a row', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const row = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');

      // The title must not come away as selected text under the finger either.
      expect(await row.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');

      const menuRefused = () =>
        row.evaluate((el) => {
          const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
          el.querySelector('.favorites-link-static')!.dispatchEvent(event);
          return event.defaultPrevented;
        });
      expect(await menuRefused()).toBe(false);

      const title = (await row.locator('.favorites-link-static').boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: title.x + title.width / 2, y: title.y + title.height / 2, id: 1 }],
      });
      expect(await menuRefused()).toBe(true);

      // With the gesture gone the row's own menu is the browser's again.
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      expect(await menuRefused()).toBe(false);
    });

    test('Escape under a resting finger leaves the row where it is', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();

      const title = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // Escape before the half second is up calls the hold off, as it calls a
      // drag off, so the timer lifts nothing. The mode is what the next Escape
      // takes.
      await send('touchStart', [
        { x: title.x + title.width / 2, y: title.y + title.height / 2, id: 1 },
      ]);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toBeVisible();

      await send('touchEnd', []);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link-static')).toHaveText(order);

      // The mode also ending under a finger that is still resting leaves no
      // armed hold behind: nothing is carried once the bar has gone.
      await send('touchStart', [
        { x: title.x + title.width / 2, y: title.y + title.height / 2, id: 1 },
      ]);
      await view(page).getByRole('button', { name: 'Done' }).click();
      await page.waitForTimeout(600);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await send('touchEnd', []);
      await expect(view(page).locator('.favorites-link')).toHaveText(order);
    });

    test('the mode ending under a carried row puts the row back', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const order = await view(page).locator('.favorites-link-static').allInnerTexts();

      const title = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link-static')
        .boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      const from = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
      await send('touchStart', [{ ...from, id: 1 }]);
      await page.waitForTimeout(600);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();

      // The row is in hand and aimed below its neighbor, so a drop would move it.
      await send('touchMove', [{ x: from.x, y: from.y + 60, id: 1 }]);
      await expect(view(page).locator('.favorites-drop-above, .favorites-drop-below')).toHaveCount(1);

      await view(page).getByRole('button', { name: 'Done' }).click();
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);

      // Lifting the finger after the bar has gone moves nothing.
      await send('touchEnd', []);
      await expect(view(page).locator('.favorites-link')).toHaveText(order);
    });

    test('outside the mode a press on a row carries nothing', async ({ page }) => {
      await openDrawer(page);
      const link = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-link')
        .boundingBox())!;
      const from = { x: link.x + link.width / 2, y: link.y + link.height / 2 };

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      await send('touchStart', [{ ...from, id: 1 }]);
      await page.waitForTimeout(600);
      await send('touchMove', [{ x: from.x, y: from.y + 40, id: 1 }]);
      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      // Canceled rather than released: a release on a link follows it.
      await send('touchCancel', []);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
    });

    test('the bar’s hint meets 7:1 in both themes', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const hint = view(page).locator('.favorites-reorder-hint');
      await expect(hint).toBeVisible();

      expect(await contrastOf(hint)).toBeGreaterThanOrEqual(7);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await contrastOf(hint)).toBeGreaterThanOrEqual(7);
    });

    test('the tools line starts at the heading and keeps the list clear of it', async ({ page }) => {
      await openDrawer(page);
      // One read of them all: the drawer slides in, so boxes taken at
      // different moments would not line up.
      const head = await view(page).evaluate((root) => {
        const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
        const tools = [box('.favorites-new-group'), box('.favorites-reorder')];
        return {
          headingBottom: box('.favorites-static-heading').bottom,
          toolsTop: Math.min(...tools.map((t) => t.top)),
          toolsBottom: Math.max(...tools.map((t) => t.bottom)),
          firstGroupTop: box('.favorites-group-head').top,
        };
      });

      expect(head.toolsTop - head.headingBottom).toBeCloseTo(0, 0);
      expect(head.firstGroupTop - head.toolsBottom).toBeCloseTo(4, 0);

      // In the mode the tools are gone and the bar takes their place, right
      // under the heading.
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = await view(page).evaluate((root) => ({
        top: root.querySelector('.favorites-reorder-bar')!.getBoundingClientRect().top,
        headingBottom: root.querySelector('.favorites-static-heading')!.getBoundingClientRect().bottom,
      }));
      expect(bar.top - bar.headingBottom).toBeCloseTo(0, 0);
    });

    test('the bar holds its hint on one line, in one bar height', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const hint = view(page).locator('.favorites-reorder-hint');
      await expect(hint).toHaveText('Drag a row, or use ↑ ↓');

      const bar = await view(page).evaluate((root) => ({
        height: root.querySelector('.favorites-reorder-bar')!.getBoundingClientRect().height,
        hintLines: root.querySelector('.favorites-reorder-hint')!.getClientRects().length,
      }));
      expect(bar.hintLines).toBe(1);
      expect(bar.height).toBeCloseTo(47.5, 0);
    });

    test('a title in the mode starts beside the handle', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const start = await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue').evaluate((row) => {
        const text = document.createRange();
        text.selectNodeContents(row.querySelector('.favorites-link-static')!.firstChild!);
        const grip = row.querySelector('.favorites-handle')!.getBoundingClientRect();
        return {
          fromRow: text.getBoundingClientRect().left - row.getBoundingClientRect().left,
          fromGrip: text.getBoundingClientRect().left - grip.right,
        };
      });

      expect(start.fromRow).toBeCloseTo(20, 0);
      expect(start.fromGrip).toBeCloseTo(4, 0);
    });

    test('a second finger on another handle cannot steer the row in hand', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const held = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue')
        .locator('.favorites-handle')
        .boundingBox())!;
      const other = (await rowOf(page, '/v2/docs/constructs.Construct')
        .locator('.favorites-handle')
        .boundingBox())!;
      const topic = (await rowOf(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic').boundingBox())!;
      const first = { x: held.x + held.width / 2, y: held.y + held.height / 2 };
      const second = { x: other.x + other.width / 2, y: other.y + other.height / 2 };

      const touch = await page.context().newCDPSession(page);
      const send = (type: string, touchPoints: { x: number; y: number; id: number }[]) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      // The first finger lifts Queue but stays inside its own row.
      await send('touchStart', [{ ...first, id: 1 }]);
      await send('touchMove', [{ x: first.x, y: first.y + 8, id: 1 }]);
      await expect(view(page).locator('.favorites-drag-card')).toBeVisible();

      // The second finger presses the Construct handle and aims below Topic,
      // which is where Queue would land if that press took the drag over.
      await send('touchStart', [
        { x: first.x, y: first.y + 8, id: 1 },
        { ...second, id: 2 },
      ]);
      await send('touchMove', [
        { x: first.x, y: first.y + 8, id: 1 },
        { x: topic.x + 40, y: topic.y + topic.height - 2, id: 2 },
      ]);
      await send('touchEnd', []);

      await expect(view(page).locator('.favorites-drag-card')).toHaveCount(0);
      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Queue · SQS',
        'Topic · SNS',
        'Construct · constructs',
      ]);
    });

    test('closing the drawer, or going to another page, leaves the mode', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();

      // The backdrop beside the drawer is how a reader closes it.
      await page.locator('.VPBackdrop').evaluate((el) => (el as HTMLElement).click());
      await expect(page.locator('.VPSidebar')).not.toHaveClass(/open/);

      await page.locator('.VPLocalNav button.menu').click();
      await expect(page.locator('.VPSidebar')).toHaveClass(/open/);
      // The list the reader comes back to opens its pages again.
      await expect(bar).toHaveCount(0);
      await expect(view(page).getByRole('link')).toHaveCount(3);

      // A page the reader goes to ends the mode too, because the layout closes
      // the drawer on the way: the step back is a client-side one, so the view
      // stays put while the route under it changes.
      await view(page).getByRole('link', { name: /^Topic/ }).click();
      await expect(page).toHaveURL(/aws_sns\.Topic/);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await expect(bar).toBeVisible();

      await page.goBack();
      await expect(page).toHaveURL(/aws_sqs\.Queue/);
      await expect(bar).toHaveCount(0);
    });

    test('another Explorer view, and back, leaves the mode behind', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();

      // The list stays mounted behind the other view, so leaving it has to end
      // the mode on its own.
      const rail = page.getByRole('navigation', { name: 'Sidebar views' });
      await rail.getByRole('button', { name: 'Services', exact: true }).click();
      await expect(page.locator('.explorer-view-name')).toHaveText('Services');

      await rail.getByRole('button', { name: 'Favorites', exact: true }).click();
      await expect(rail.getByRole('button', { name: 'Favorites', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(bar).toHaveCount(0);
      await expect(view(page).getByRole('link')).toHaveCount(3);
    });

    test('the mode scrolls from a wider edge, where a finger aims', async ({ page }) => {
      await openView(page, MANY);
      await page.locator('.VPLocalNav button.menu').click();
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const sidebar = page.locator('.VPSidebar');
      const scrollTop = () => sidebar.evaluate((el) => el.scrollTop);
      expect(await scrollTop()).toBe(0);

      // 44px from the bottom: inside the mode's 48px edge, outside the 40px
      // one a pointer gets.
      await startDrag(page, MANY[0].path);
      const box = (await sidebar.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height - 44, { steps: 4 });
      await expect.poll(scrollTop, { timeout: 5000 }).toBeGreaterThan(20);
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });

    test('an Undo offer and a name field survive the mode without losing focus', async ({
      page,
    }) => {
      await openDrawer(page);
      // Entering the mode closes an open name field, so no field is left without its controls.
      await view(page).getByRole('button', { name: 'New group' }).click();
      await expect(view(page).getByRole('textbox', { name: 'New group name' })).toBeVisible();
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await expect(view(page).getByRole('textbox', { name: 'New group name' })).toHaveCount(0);
      await view(page).getByRole('button', { name: 'Done' }).click();

      // A removal's offer, then the mode: Undo puts the row back and focus
      // goes to one of its arrow buttons, the only control the mode draws.
      const row = view(page).locator('.favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await row.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
      await expect(view(page).locator('.favorites-toast')).toBeVisible();
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      await view(page).getByRole('button', { name: 'Undo' }).click();

      await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      const focused = await page.evaluate(() => ({
        cls: document.activeElement?.getAttribute('class') ?? '',
        row:
          document.activeElement?.closest<HTMLElement>('[data-fav-row]')?.dataset.favRow ?? 'none',
      }));
      expect(focused.cls).toContain('favorites-step');
      expect(focused.row).toBe('/v2/docs/aws-cdk-lib.aws_sqs.Queue');
    });

    test('the pinned bar keeps its band clear, and Done gives it back', async ({ page }) => {
      await openDrawer(page);
      const sidebar = page.locator('.VPSidebar');
      const padding = () => sidebar.evaluate((el) => getComputedStyle(el).scrollPaddingTop);
      // The grouped view scrolls with no band of its own.
      expect(await padding()).toBe('0px');

      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = (await view(page).locator('.favorites-reorder-bar').boundingBox())!;
      await expect.poll(padding).not.toBe('0px');
      expect(parseFloat(await padding())).toBeGreaterThanOrEqual(bar.height);

      await view(page).getByRole('button', { name: 'Done' }).click();
      await expect.poll(padding).toBe('0px');
    });

    test('the pinned bar never covers the control the keyboard reaches', async ({ page }) => {
      await openView(page, MANY);
      await page.locator('.VPLocalNav button.menu').click();
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      // Scrolled to the end, then focus taken to a button above the fold: the
      // sidebar keeps the bar's height clear, so the button is not under it.
      await page.locator('.VPSidebar').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await view(page)
        .locator('.favorites-item')
        .first()
        .locator('.favorites-step')
        .first()
        .evaluate((el) => (el as HTMLElement).focus());

      const placed = await view(page).evaluate((root) => {
        const bar = root.querySelector('.favorites-reorder-bar')!.getBoundingClientRect();
        const focused = document.activeElement!;
        return {
          barBottom: bar.bottom,
          focusedTop: focused.getBoundingClientRect().top,
          focusedClass: focused.getAttribute('class') ?? '',
        };
      });
      expect(placed.focusedClass).toContain('favorites-step');
      expect(placed.focusedTop).toBeGreaterThanOrEqual(placed.barBottom - 1);
    });

    test('a window grown past the drawer width keeps the mode, with no hover to lose', async ({
      page,
    }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();

      await page.setViewportSize({ width: 1280, height: 900 });
      // A tablet turned to landscape still has no hover and no keys, so the
      // mode is the only way it reorders.
      await expect(bar).toBeVisible();
      await expect(view(page).locator('.favorites-step')).toHaveCount(10);
      const row = (await view(page).locator('.favorites-item').first().boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(44);
    });

    test('the mode shows arrow buttons on rows and groups, and no handle before it', async ({
      page,
    }) => {
      await openDrawer(page);
      // Nothing to grab at rest: the handle would need a hover to be found.
      await expect(view(page).locator('.favorites-handle')).toHaveCount(0);

      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const bar = view(page).getByRole('group', { name: 'Reorder favorites' });
      await expect(bar).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Done' })).toBeFocused();
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Reorder mode. Use the up and down buttons on each row and group.',
      );

      // Every row and named group can be moved, and the row titles are text:
      // a tap on one would otherwise leave the page being arranged.
      await expect(view(page).locator('.favorites-handle')).toHaveCount(3);
      await expect(view(page).locator('.favorites-step')).toHaveCount(10);
      await expect(view(page).locator('.favorites-link')).toHaveCount(3);
      await expect(view(page).getByRole('link')).toHaveCount(0);
      await expect(view(page).getByRole('button', { name: /^Actions for / })).toHaveCount(0);
      await expect(view(page).getByRole('button', { name: 'New group' })).toHaveCount(0);
    });

    /** Every match is the given lucide icon in a size-by-size box. */
    async function expectGlyphs(glyphs: Locator, icon: string, size: number, count: number): Promise<void> {
      await expect(glyphs).toHaveCount(count);
      for (const glyph of await glyphs.all()) {
        expect(await glyphIcon(glyph)).toBe(icon);
        expect(await glyph.boundingBox()).toMatchObject({ width: size, height: size });
      }
    }

    test('the Reorder, arrow and grip glyphs are lucide icons at their own sizes', async ({ page }) => {
      await openDrawer(page);
      const reorder = view(page).getByRole('button', { name: 'Reorder' });
      await expectGlyphs(reorder.locator('.glyph'), 'arrow-up-down', 12, 1);

      await reorder.click();
      await expectGlyphs(view(page).locator('.favorites-step .glyph-move-up'), 'chevron-up', 14, 5);
      await expectGlyphs(view(page).locator('.favorites-step .glyph-move-down'), 'chevron-down', 14, 5);
      await expectGlyphs(view(page).locator('.favorites-item .favorites-handle .glyph'), 'grip-vertical', 16, 3);

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await expectGlyphs(view(page).locator('.favorites-drag-card .glyph'), 'grip-vertical', 16, 1);
    });

    test('in forced colors the arrows and the grip keep their control color', async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await openDrawer(page);
      const canvas = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'Canvas';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });
      /** Each glyph's mask ink, which must be its own text color and not the canvas. */
      const inks = async (glyphs: Locator) => {
        const painted = await glyphs.evaluateAll((els) =>
          els.map((el) => {
            const style = getComputedStyle(el);
            return { ink: style.backgroundColor, text: style.color };
          }),
        );
        expect(painted.length).toBeGreaterThan(0);
        for (const { ink, text } of painted) {
          expect(ink).toBe(text);
          expect(ink).not.toBe(canvas);
        }
        return painted.map(({ ink }) => ink);
      };
      await inks(view(page).locator('.favorites-reorder .glyph'));

      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const [dead] = await inks(view(page).locator('.favorites-step[aria-disabled="true"] .glyph'));
      const [live] = await inks(view(page).locator('.favorites-step:not([aria-disabled]) .glyph'));
      expect(dead).not.toBe(live);
      await inks(view(page).locator('.favorites-item .favorites-handle .glyph'));

      await startDrag(page, '/v2/docs/aws-cdk-lib.aws_sns.Topic');
      await inks(view(page).locator('.favorites-drag-card .glyph'));
    });

    test('the two tools share the line under the heading, left aligned', async ({ page }) => {
      await openDrawer(page);
      // One read of all three: the drawer slides in, so boxes taken at
      // different moments would not line up.
      const tools = await view(page).evaluate((root) => {
        const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
        const head = box('.favorites-static-heading');
        const newGroup = box('.favorites-new-group');
        const reorder = box('.favorites-reorder');
        return {
          headBottom: head.bottom,
          newGroup: { top: newGroup.top, right: newGroup.right },
          reorder: { top: reorder.top, left: reorder.left },
        };
      });

      expect(tools.newGroup.top).toBeGreaterThanOrEqual(tools.headBottom - 1);
      expect(tools.reorder.top).toBeCloseTo(tools.newGroup.top, 0);
      expect(tools.reorder.left - tools.newGroup.right).toBeCloseTo(8, 0);
    });

    test('the handle takes a finger-sized area of its own, not the whole row', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      // What a touch would land on. The grip's area is drawn by a pseudo
      // element, which hit-tests as the grip itself.
      const hits = await view(page).evaluate((root) => {
        const label = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          const own = hit?.closest(
            '.favorites-handle, .favorites-step, .favorites-link, .favorites-group-toggle',
          );
          return own?.getAttribute('class') ?? (hit?.tagName ?? 'none');
        };
        const row = root.querySelectorAll('.favorites-item')[1];
        const grip = row.querySelector('.favorites-handle')!.getBoundingClientRect();
        const title = row.querySelector('.favorites-link')!.getBoundingClientRect();
        const down = row.querySelectorAll('.favorites-step')[1].getBoundingClientRect();
        const toggle = root.querySelector('.favorites-group-toggle')!.getBoundingClientRect();
        return {
          grip: label(grip.x + grip.width / 2, grip.y + grip.height / 2),
          title: label(title.x + title.width / 2, title.y + title.height / 2),
          startOfTitle: label(title.x + 4, title.y + title.height / 2),
          lowerEdgeOfDown: label(down.x + down.width / 2, down.bottom - 1),
          endOfHeading: label(toggle.right - 2, toggle.y + toggle.height / 2),
        };
      });

      expect(hits.grip).toContain('favorites-handle');
      // The title is the row's own target: a swipe there scrolls the list, and
      // a finger held there carries the row. That holds from its first pixels,
      // which the grip's area must not reach over.
      expect(hits.title).toContain('favorites-link');
      expect(hits.startOfTitle).toContain('favorites-link');
      expect(hits.lowerEdgeOfDown).toContain('favorites-step');
      // A tap at the end of a group name folds the group; it does not move it.
      expect(hits.endOfHeading).toContain('favorites-group-toggle');
    });

    test('an arrow button moves a row and keeps the focus to move it again', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const queue = rowOf(page, '/v2/docs/aws-cdk-lib.aws_sqs.Queue');
      // The first row of the first group has nothing above it.
      await expect(queue.getByRole('button', { name: 'Move Queue (SQS) up' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      const down = queue.getByRole('button', { name: 'Move Queue (SQS) down' });
      await down.click();

      await expect(view(page).locator('.favorites-link')).toHaveText([
        'Topic · SNS',
        'Queue · SQS',
        'Construct · constructs',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText(
        'Queue (SQS), 2 of 2 in Application integration.',
      );
      await expect(down).toBeFocused();
    });

    test('an arrow button moves a group, and focus crosses to its partner at the end', async ({
      page,
    }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const framework = view(page).locator('[data-fav-group-name="Framework"]');
      await framework.getByRole('button', { name: 'Move group Framework up' }).click();
      await expect(view(page).locator('.favorites-group-name')).toHaveText([
        'Framework',
        'Application integration',
      ]);
      await expect(view(page).locator('.favorites-live')).toHaveText('Framework, group 1 of 2.');
      // The press used up the only direction left, so focus crosses to its partner.
      await expect(framework.getByRole('button', { name: 'Move group Framework down' })).toBeFocused();
    });

    test('Ungrouped is always last, so its heading has no arrows', async ({ page }) => {
      await openView(page, [
        { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' },
      ]);
      await page.locator('.VPLocalNav button.menu').click();
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const ungrouped = view(page).locator('[data-fav-group-name="Ungrouped"]');
      await expect(ungrouped.locator('.favorites-group-name')).toHaveText('Ungrouped');
      // The mode does draw arrows on a named group, so their absence below is
      // about Ungrouped and not about the mode.
      await expect(
        view(page).locator(
          '[data-fav-group-name="Application integration"] .favorites-group-head .favorites-step',
        ),
      ).toHaveCount(2);
      await expect(ungrouped.locator('.favorites-group-head .favorites-step')).toHaveCount(0);
    });

    test('a long group name wraps beside the caret, with its count on the last line', async ({
      page,
    }) => {
      await openView(page, [
        {
          path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue',
          title: 'Queue',
          group: 'Application integration and messaging',
        },
      ]);
      await page.locator('.VPLocalNav button.menu').click();
      await view(page).getByRole('button', { name: 'Reorder' }).click();

      const measures = await view(page).evaluate((root) => {
        const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
        const head = box('.favorites-group-head');
        const name = box('.favorites-group-name');
        const count = box('.favorites-group-count');
        return {
          head: head.height,
          name: { height: name.height, bottom: name.bottom, left: name.left },
          count: { bottom: count.bottom, left: count.left },
        };
      });

      expect(measures.head).toBeGreaterThanOrEqual(44);
      // The name takes more than one line, and the count sits at the end of the last.
      expect(measures.name.height).toBeGreaterThan(24);
      expect(Math.abs(measures.count.bottom - measures.name.bottom)).toBeLessThan(2);
      expect(measures.count.left).toBeGreaterThan(measures.name.left);
    });

    test('Escape on a row keeps the reader’s place in the list', async ({ page }) => {
      await openDrawer(page);
      await view(page).getByRole('button', { name: 'Reorder' }).click();
      const held = '/v2/docs/aws-cdk-lib.aws_sns.Topic';
      await rowOf(page, held).locator('.favorites-step').first().focus();

      await page.keyboard.press('Escape');
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      // The Reorder button is at the top, which a long list would be lost from.
      await expect(view(page).locator(`[data-fav-link="${held}"]`)).toBeFocused();
      await expect(view(page).locator('.favorites-live')).toHaveText('Reorder mode off.');
    });

    test('Done and Escape both leave the mode, and give the Reorder button back', async ({
      page,
    }) => {
      await openDrawer(page);
      const reorder = view(page).getByRole('button', { name: 'Reorder' });
      await reorder.click();
      await view(page).getByRole('button', { name: 'Done' }).click();

      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      await expect(view(page).locator('.favorites-live')).toHaveText('Reorder mode off.');
      await expect(reorder).toBeFocused();
      await expect(view(page).getByRole('link')).toHaveCount(3);

      // Escape takes the reader out of the mode before it reaches the drawer.
      await reorder.click();
      await page.keyboard.press('Escape');
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      await expect(page.locator('.VPSidebar')).toHaveClass(/open/);

      // The mode is for one sitting and is never stored, so a reload is out of it.
      await reorder.click();
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
      await page.reload();
      await page.locator('.VPLocalNav button.menu').click();
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      await expect(view(page).getByRole('group', { name: 'Reorder favorites' })).toHaveCount(0);
      await expect(view(page).getByRole('link')).toHaveCount(3);
    });
  });

  test.describe('bundle', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('the view’s own code is fetched where the view appears, not on every page', async ({
      page,
    }) => {
      const fetched: string[] = [];
      page.on('request', (request) => {
        const file = request.url().split('/').pop() ?? '';
        if (file.startsWith('FavoritesList')) fetched.push(file);
      });

      await page.goto('/');
      const accept = page.getByRole('button', { name: 'Accept' });
      if (await accept.count()) {
        await accept.first().click();
      }
      await expect(page.locator('.VPNavBar')).toBeVisible();
      expect(fetched).toEqual([]);

      await openView(page);
      await expect(view(page).locator('.favorites-item').first()).toBeVisible();
      expect(fetched.length).toBeGreaterThan(0);
    });
  });
});
