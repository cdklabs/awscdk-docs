import { expect, test } from '@playwright/test';
import { apiSidebarAssetPath, QUEUE_PAGE, showEveryRow } from './fixture.js';

// Language-aware sidebar labels. The e2e fixture is built with the
// production docgen.config.json, which enables ts + python, so the
// generated sidebar asset carries python label variants. These specs pin
// the multi-language invariants: the asset embeds
// per-language labels for the variant entries, an active display language
// relabels the sidebar IN PLACE (canonical links, no tree swap), and
// navigation stays fully working under a non-default language.
test.describe('sidebar labels on a multi-language build', () => {
  test('the generated sidebar asset carries python label variants', async ({ page }) => {
    // The skeleton names each section's chunk; leaf labels live in the chunks.
    // Type names are language-stable, so the variants sit on module-level
    // entries: a section folding several modules disambiguates its Overview
    // entries per module, and those labels vary by language.
    const skeleton = await page.request.get(apiSidebarAssetPath('sidebar'));
    expect(skeleton.ok()).toBe(true);
    const sections = (await skeleton.json()).flatMap((root: any) => root.items);
    const multi = sections.find((s: any) => s.modules?.includes('aws-cdk-lib.aws_s3'));
    expect(multi?.modules.length).toBeGreaterThan(1);
    const res = await page.request.get(`/api-sidebar/chunks/${multi.chunk}`);
    expect(res.ok()).toBe(true);
    const body = await res.text();
    // Variant entries embed per-language display labels…
    expect(body).toContain('"labels"');
    // …e.g. python module-style names appear as label variants.
    expect(body).toContain('aws_cdk');
    // Links stay canonical: no python-prefixed page tree is referenced.
    expect(body).not.toContain('/v2/modules/');
  });

  test('a non-default active language relabels in place with intact links', async ({ page }) => {
    await showEveryRow(page);
    // ?lang=python hydrates the shared language state to python on load.
    await page.goto(`${QUEUE_PAGE}?lang=python`);
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();

    // The active page's leaf renders its canonical type name — type names
    // are language-stable, only module-level labels vary.
    const active = page.locator('.api-sidebar a.api-sidebar-link.active');
    // The NAME, not the whole link: a construct's link also carries its
    // level tag.
    await expect(active.locator('.api-sidebar-name')).toHaveText('Queue');

    // Sidebar navigation still works with canonical links: open the
    // auto-expanded Queue resource's 'Structs' group, scoped to its subtree
    // (other branches carry their own 'Structs' groups). A row's accessible
    // name is its name followed by its count.
    const queue = page
      .locator('.api-sidebar li.api-sidebar-item')
      .filter({ has: page.getByRole('button', { name: /^Queue,/ }) })
      .first();
    await queue.getByRole('button', { name: /^Structs,/ }).first().click();
    await queue
      .locator('a.api-sidebar-link')
      .filter({ hasText: /^QueueProps$/ })
      .first()
      .click();
    // The URL stays on the canonical tree — python never rewrites the path.
    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.QueueProps\.html/);
    await expect(page.locator('.api-sidebar a.api-sidebar-link.active')).toHaveText('QueueProps');
  });
});
