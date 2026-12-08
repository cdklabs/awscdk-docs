import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');

// The AWS docs boot script owns the banner, the persisted choice and the preferences modal.
// Browser behavior is covered by test/e2e/cookie-consent.spec.ts.
describe('AWS cookie-consent boot script', () => {
  const footer = readFileSync(resolve(ROOT, 'docs/.vitepress/theme/SiteFooter.vue'), 'utf-8');

  // Lint guard: the theme must not grow consent logic of its own.
  test('the theme implements no banner or consent logic of its own', () => {
    expect(existsSync(resolve(ROOT, 'docs/.vitepress/theme/CookieBanner.vue'))).toBe(false);
    expect(footer).not.toMatch(/localStorage|document\.cookie/);
  });
});
