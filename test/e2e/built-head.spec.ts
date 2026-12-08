import { expect, test } from '@playwright/test';
import { REPRESENTATIVE_PAGES } from './fixture.js';

// What every built page carries in the HTML the server sends, read from the raw response rather than the live DOM.
const METADATA_SCRIPT = /<script type="module" src="([^"]*\/assets\/chunks\/metadata\.[0-9a-f]{8}\.js)"/g;

test.describe('built page head', () => {
  test('every page loads the site metadata from one shared chunk instead of inlining it', async ({ request }) => {
    const chunks = new Set<string>();
    for (const pagePath of REPRESENTATIVE_PAGES) {
      const response = await request.get(pagePath);
      expect(response.ok(), `${pagePath} is served`).toBe(true);
      const html = await response.text();
      const refs = [...html.matchAll(METADATA_SCRIPT)].map((match) => match[1]);
      expect(refs, `metadata chunk references on ${pagePath}`).toHaveLength(1);
      expect(html, `inline page hashmap on ${pagePath}`).not.toContain('__VP_HASH_MAP__');
      expect(html, `inline site data on ${pagePath}`).not.toContain('__VP_SITE_DATA__');
      chunks.add(refs[0]);
    }
    expect([...chunks]).toHaveLength(1);

    const chunk = await request.get([...chunks][0]);
    expect(chunk.ok()).toBe(true);
    const source = await chunk.text();
    expect(source).toContain('window.__VP_HASH_MAP__=');
    expect(source).toContain('window.__VP_SITE_DATA__=');
  });

  test('every page names the guide and the service for the AWS docs boot script', async ({ request }) => {
    for (const pagePath of REPRESENTATIVE_PAGES) {
      const response = await request.get(pagePath);
      expect(response.ok(), `${pagePath} is served`).toBe(true);
      const html = await response.text();
      expect(html, `guide-name on ${pagePath}`).toContain('<meta name="guide-name" content="API Reference">');
      expect(html, `service-name on ${pagePath}`).toContain(
        '<meta name="service-name" content="AWS Cloud Development Kit (AWS CDK)">',
      );
    }
  });
});
