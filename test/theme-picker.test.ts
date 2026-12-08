import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, resolve } from 'path';
import { pathToFileURL } from 'url';

const ROOT = resolve(import.meta.dirname, '..');

describe('three-state theme picker', () => {
  test('mirrored storage key matches the installed VitePress APPEARANCE_KEY', async () => {
    // The key is not re-exported from the public 'vitepress' entry point, so the component hard-codes it.
    const vitepress = dirname(createRequire(import.meta.url).resolve('vitepress/package.json'));
    const shared = (await import(pathToFileURL(resolve(vitepress, 'dist/client/shared.js')).href)) as {
      APPEARANCE_KEY: string;
    };
    const component = readFileSync(resolve(ROOT, 'docs/.vitepress/theme/ThemePicker.vue'), 'utf-8');
    const mirrored = component.match(/const APPEARANCE_KEY = "([^"]+)"/);
    expect(mirrored).not.toBeNull();
    expect(mirrored![1]).toBe(shared.APPEARANCE_KEY);
  });
});
