import { readFileSync } from 'fs';
import { resolve } from 'path';
import { jest } from '@jest/globals';

const ROOT = resolve(import.meta.dirname, '..');

// The browser tests serve the site at the domain root, where the base prefix is empty, so they cannot tell a
// reference that carries the base from one that does not. The deployed site lives under a sub-path: a stand-in for
// VitePress's `withBase` with such a base shows the prefix in the reference the navbar renders.
jest.unstable_mockModule('vitepress', () => ({ withBase: (path: string) => `/cdk/api${path}` }));

describe('the navbar logo reference', () => {
  test('carries the site base, the logo file and the id of its root element', async () => {
    const { siteLogoHref } = await import('../docs/.vitepress/theme/site-logo.js');
    expect(siteLogoHref()).toBe('/cdk/api/aws-logo.svg#aws-logo');
  });

  test('names a file the site serves from its root, whose root element has that id', async () => {
    const { SITE_LOGO_FILE, SITE_LOGO_ID } = await import('../docs/.vitepress/theme/site-logo.js');
    // VitePress copies `docs/public` to the root of the built site as it is, so this is the served file.
    const served = readFileSync(resolve(ROOT, 'docs/public', `.${SITE_LOGO_FILE}`), 'utf-8');
    const root = /<svg\b[^>]*>/.exec(served)![0];
    expect(root).toContain(` id="${SITE_LOGO_ID}"`);
    // One element carries the id, so the reference has one target.
    expect(served.split(`id="${SITE_LOGO_ID}"`)).toHaveLength(2);
  });
});
