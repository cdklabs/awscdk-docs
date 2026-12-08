import { existsSync, readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

describe('navbar layout', () => {
  describe('language tabs', () => {
    test('no third-party brand mark reaches the theme or its dependencies', () => {
      const files = readdirSync(THEME_DIR, { recursive: true, encoding: 'utf-8' })
        .filter((f) => /\.(vue|ts|css|mts)$/.test(f));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const source = readFileSync(resolve(THEME_DIR, file), 'utf-8');
        expect(source).not.toMatch(/devicon|simple-icons/);
      }
      const toggle = readFileSync(resolve(THEME_DIR, 'LanguageToggle.vue'), 'utf-8');
      const long = [...toggle.matchAll(/"(M[\d.\-\s,a-zA-Z]{60,})"/g)];
      expect(long).toHaveLength(0);
      expect(existsSync(resolve(THEME_DIR, 'language-icons.ts'))).toBe(false);
    });

    test('every enabled language has a distinct badge abbreviation', async () => {
      const { LANGUAGE_SHORT_LABELS } = await import('../docs/.vitepress/theme/languages-core.js');
      expect(LANGUAGE_SHORT_LABELS).toEqual({
        ts: 'TS',
        python: 'Py',
        java: 'Ja',
        dotnet: 'C#',
        go: 'Go',
      });
      const values = Object.values(LANGUAGE_SHORT_LABELS);
      expect(new Set(values).size).toBe(values.length);
    });
  });
});
