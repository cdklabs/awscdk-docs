import { expect, test, type Page } from '@playwright/test';
import { apiSidebarAssetPath, chunkBase, QUEUE_PAGE, TOPIC_PAGE, showEveryRow } from './fixture.js';
import { closedHeadings, scrollSettled } from './sidebar-view.js';

// Per-section sidebar chunks: the
// sidebar fetches a small skeleton plus the chunk of the section holding the
// current page, and fetches every other section's chunk only when its closed
// heading stays in view for a moment or the reader opens it or navigates into
// it; the filter fetches every section's items at once, in the file the
// skeleton names in `allChunks`.
test.describe('per-section sidebar chunks', () => {
  test.beforeEach(({ page }) => showEveryRow(page));

  function recordSidebarRequests(page: Page): string[] {
    const urls: string[] = [];
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname;
      if (path.includes('/api-sidebar/')) urls.push(path);
    });
    return urls;
  }

  const chunks = (urls: string[]) => urls.filter((u) => u.includes('/api-sidebar/chunks/'));

  /** Chunk of each closed section heading the reader can see, and of each one fully hidden. */
  async function sectionChunksByView(page: Page): Promise<{ inView: string[]; outOfView: string[] }> {
    const skeleton = await (await page.request.get(apiSidebarAssetPath('sidebar'))).json();
    const chunkOf = new Map<string, string>(
      skeleton.flatMap((root: { items: { text: string; chunk?: string }[] }) =>
        root.items.filter((s) => s.chunk).map((s) => [s.text, s.chunk!])),
    );
    const headings = (await closedHeadings(page)).filter((h) => chunkOf.has(h.text));
    const pick = (view: string) => headings.filter((h) => h.view === view).map((h) => chunkBase(chunkOf.get(h.text)!));
    return { inView: pick('seen'), outOfView: pick('hidden') };
  }

  test('a cold load fetches the skeleton, the current page\'s chunk, and only sections in view', async ({ page }) => {
    const urls = recordSidebarRequests(page);
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active .api-sidebar-name')).toHaveText('Topic');

    expect(urls.filter((u) => u.endsWith(apiSidebarAssetPath('sidebar')))).toHaveLength(1);
    expect(chunks(urls).map(chunkBase)[0]).toBe('sns');
    // The skeleton is far smaller than one section's items: it holds no leaves.
    const skeleton = await (await page.request.get(apiSidebarAssetPath('sidebar'))).json();
    const sections = skeleton.flatMap((root: { items: unknown[] }) => root.items);
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.every((s: { items?: unknown }) => s.items === undefined)).toBe(true);
    // Other sections still render as closed groups the reader can open.
    await expect(page.getByRole('button', { name: /^SQS,/ })).toBeVisible();

    // Closed headings in view once the reveal settles load; the rest, including any it scrolled past, do not.
    await scrollSettled(page);
    const { inView, outOfView } = await sectionChunksByView(page);
    expect(inView.length).toBeGreaterThan(0);
    expect(outOfView.length).toBeGreaterThan(0);
    await expect.poll(() => inView.filter((name) => !chunks(urls).map(chunkBase).includes(name))).toEqual([]);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(chunks(urls).map(chunkBase).filter((name) => outOfView.includes(name))).toEqual([]);
  });

  // Fails every request for the chunk, so a load that still needs it cannot render its items.
  async function refuseChunk(page: Page, name: string) {
    await page.route('**/api-sidebar/chunks/**', (route) =>
      chunkBase(new URL(route.request().url()).pathname) === name ? route.abort() : route.continue());
  }

  const named = (urls: string[], name: string) => chunks(urls).map(chunkBase).filter((n) => n === name);
  const topicGroup = (page: Page) => page.locator('.api-sidebar li.api-sidebar-item').filter({
    has: page.getByRole('button', { name: /^Topic,/ }),
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a closed section in view loads before it is tapped, so the tap renders at once', async ({ page }) => {
      const urls = recordSidebarRequests(page);
      const loaded = page.waitForResponse((response) => chunkBase(new URL(response.url()).pathname) === 'sns');
      await page.goto(QUEUE_PAGE);
      await expect(page.locator('.api-sidebar-nav')).toBeVisible();
      const sns = page.getByRole('button', { name: /^SNS,/ });
      await expect(sns).toBeInViewport();
      await expect(sns).toHaveAttribute('aria-expanded', 'false');
      // Nothing touches the heading: being in view is enough.
      await loaded;

      await refuseChunk(page, 'sns');
      await sns.tap();
      await expect(sns).toHaveAttribute('aria-expanded', 'true');
      await expect(topicGroup(page).first()).toBeVisible();
      expect(named(urls, 'sns')).toHaveLength(1);
    });
  });

  test('scrolling straight past a closed section fetches nothing', async ({ page }) => {
    // Record fetches in the page itself, at the moment they start.
    await page.addInitScript(() => {
      const started: string[] = [];
      (window as unknown as { sidebarFetches: string[] }).sidebarFetches = started;
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        started.push(String(input instanceof Request ? input.url : input));
        return original(input, init);
      };
    });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active')).toBeInViewport();
    await scrollSettled(page);
    const { outOfView } = await sectionChunksByView(page);
    const skeleton = await (await page.request.get(apiSidebarAssetPath('sidebar'))).json();
    const target = skeleton
      .flatMap((root: { items: { text: string; chunk?: string }[] }) => root.items)
      .find((s: { chunk?: string }) => s.chunk && outOfView.at(-1) === chunkBase(s.chunk));
    expect(target).toBeDefined();

    const { swept, rested } = await page.evaluate(async (text) => {
      const labels = Array.from(document.querySelectorAll<HTMLElement>('.api-sidebar-group .api-sidebar-text'));
      const button = labels.find((label) => label.textContent?.replace(/,$/, '') === text)!.closest('button')!;
      const container = button.closest<HTMLElement>('.VPSidebar')!;
      const start = container.scrollTop;
      const fetches = () => [...(window as unknown as { sidebarFetches: string[] }).sidebarFetches];
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      // Scrolls away halfway through the preload delay.
      await wait(50);
      container.scrollTo({ top: start, behavior: 'instant' });
      await wait(300);
      const before = fetches();
      // Control: the same heading, left in view, does load.
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      await wait(300);
      return { swept: before, rested: fetches() };
    }, target.text);
    const chunkNamesOf = (list: string[]) => list.filter((url) => url.includes('/api-sidebar/chunks/')).map(chunkBase);
    const name = chunkBase(target.chunk);
    expect(chunkNamesOf(swept)).not.toContain(name);
    expect(chunkNamesOf(rested)).toContain(name);
  });

  test('a closed section under the sticky header fetches nothing until it comes out', async ({ page }) => {
    await page.addInitScript(() => {
      const started: string[] = [];
      (window as unknown as { sidebarFetches: string[] }).sidebarFetches = started;
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        started.push(String(input instanceof Request ? input.url : input));
        return original(input, init);
      };
    });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active')).toBeInViewport();
    await scrollSettled(page);
    const { outOfView } = await sectionChunksByView(page);
    const skeleton = await (await page.request.get(apiSidebarAssetPath('sidebar'))).json();
    const hiddenSections: { text: string; chunk: string }[] = skeleton
      .flatMap((root: { items: { text: string; chunk?: string }[] }) => root.items)
      .filter((s: { chunk?: string }) => s.chunk && outOfView.includes(chunkBase(s.chunk)));

    const { text, covered, under, uncovered } = await page.evaluate(async (texts) => {
      // The first hidden heading below the window, so the scroller can still move it under the header.
      const button = Array.from(document.querySelectorAll<HTMLElement>('.api-sidebar-group .api-sidebar-text'))
        .filter((label) => texts.includes((label.textContent ?? '').replace(/,$/, '')))
        .map((label) => label.closest('button')!)
        .find((b) => b.getBoundingClientRect().top > window.innerHeight)!;
      const container = button.closest<HTMLElement>('.VPSidebar')!;
      const header = container.querySelector<HTMLElement>('.sidebar-header')!;
      const fetches = () => [...(window as unknown as { sidebarFetches: string[] }).sidebarFetches];
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const middle = (box: DOMRect) => box.top + box.height / 2;
      // Park the heading's middle behind the header's middle.
      const offset = middle(button.getBoundingClientRect()) - middle(header.getBoundingClientRect());
      container.scrollTo({ top: container.scrollTop + offset, behavior: 'instant' });
      await wait(400);
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, middle(box));
      const hidden = !!hit && !button.contains(hit);
      const before = fetches();
      // Bring it out below the header without any other change.
      const headerBottom = header.getBoundingClientRect().bottom;
      container.scrollTo({ top: container.scrollTop - (headerBottom - box.top) - 40, behavior: 'instant' });
      await wait(400);
      return {
        text: button.querySelector('.api-sidebar-text')!.textContent!.replace(/,$/, ''),
        covered: hidden,
        under: before,
        uncovered: fetches(),
      };
    }, hiddenSections.map((s) => s.text));
    const chunkNamesOf = (list: string[]) => list.filter((url) => url.includes('/api-sidebar/chunks/')).map(chunkBase);
    const name = chunkBase(hiddenSections.find((s) => s.text === text)!.chunk);
    expect(covered).toBe(true);
    expect(chunkNamesOf(under)).not.toContain(name);
    expect(chunkNamesOf(uncovered)).toContain(name);
  });

  test('opening a section whose early load failed fetches its chunk again and renders its items', async ({ page }) => {
    const urls = recordSidebarRequests(page);
    await refuseChunk(page, 'sns');
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    const sns = page.getByRole('button', { name: /^SNS,/ });
    await expect(sns).toHaveAttribute('aria-expanded', 'false');
    // The in-view load fails, so the section is still unloaded when it is opened.
    await expect.poll(() => named(urls, 'sns')).toHaveLength(1);
    await page.unroute('**/api-sidebar/chunks/**');
    await sns.click();
    await expect(sns).toHaveAttribute('aria-expanded', 'true');
    // Its items arrive from the chunk: the Topic resource appears under it.
    const topic = page.locator('.api-sidebar li.api-sidebar-item').filter({
      has: page.getByRole('button', { name: /^Topic,/ }),
    });
    await expect(topic.first()).toBeVisible();
    expect(named(urls, 'sns')).toHaveLength(2);
    // Closing and reopening does not refetch.
    await sns.click();
    await sns.click();
    await expect(topic.first()).toBeVisible();
    expect(named(urls, 'sns')).toHaveLength(2);
  });

  test('navigating into another section loads its chunk and reveals the active page', async ({ page }) => {
    const urls = recordSidebarRequests(page);
    await refuseChunk(page, 'sns');
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active .api-sidebar-name')).toHaveText('Queue');
    // The in-view load fails, so the section is still unloaded when the reader navigates into it.
    await expect.poll(() => named(urls, 'sns')).toHaveLength(1);
    await page.unroute('**/api-sidebar/chunks/**');
    // Client-side navigation to a page whose section is still unloaded.
    await page.evaluate((href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
    }, TOPIC_PAGE);
    await expect(page).toHaveURL(new RegExp(TOPIC_PAGE.replace('.', '\\.')));
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active .api-sidebar-name')).toHaveText('Topic');
    expect(named(urls, 'sns')).toHaveLength(2);
    // The skeleton was fetched once for the whole session.
    expect(urls.filter((u) => u.endsWith(apiSidebarAssetPath('sidebar')))).toHaveLength(1);
  });

  // The filter fetches every section in one file, not one request per section.
  async function expectWholeCorpusFetchedOnce(page: Page, urls: string[]) {
    const skeleton = await (await page.request.get(apiSidebarAssetPath('sidebar'))).json();
    expect(urls.filter((u) => u.endsWith(`/api-sidebar/${skeleton[0].allChunks}`))).toHaveLength(1);
    expect(chunks(urls).length).toBeLessThanOrEqual(20);
  }

  test('the symbol filter loads every section so it still searches the whole corpus', async ({ page }) => {
    const urls = recordSidebarRequests(page);
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('Queue');
    // A match from a section that was not loaded on arrival.
    await expect(page.locator('.api-sidebar a.api-sidebar-link', { hasText: /^Queue$/ }).first()).toBeVisible();
    await expectWholeCorpusFetchedOnce(page, urls);
  });

  test('a query typed while the skeleton is still loading also loads every section', async ({ page }) => {
    const urls = recordSidebarRequests(page);
    // Hold the skeleton response until the reader has typed: the filter input
    // is usable before the sidebar is ready, so the query is already active
    // when the tree arrives.
    let releaseSkeleton!: () => void;
    const held = new Promise<void>((resolve) => (releaseSkeleton = resolve));
    await page.route(`**${apiSidebarAssetPath('sidebar')}`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(TOPIC_PAGE);
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('Queue');
    await expect(page.locator('.api-sidebar-nav')).toHaveCount(0);
    releaseSkeleton();
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
    // The match lives in a section other than the page's own.
    await expect(page.locator('.api-sidebar a.api-sidebar-link', { hasText: /^Queue$/ }).first()).toBeVisible();
    await expectWholeCorpusFetchedOnce(page, urls);
  });
});
