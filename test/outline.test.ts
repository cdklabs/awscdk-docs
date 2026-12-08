import { readFileSync } from 'fs';
import { resolve } from 'path';

const THEME_DIR = resolve(import.meta.dirname, '..', 'docs/.vitepress/theme');

describe('aside outline shows full headers', () => {
  // Outline spacing is a `--density-*` token declared once on `:root` in
  // density.css, per ADR 2026-10-23-layout-density. Resolve the value there.
  const densityToken = (name: string): string => {
    const dcss = readFileSync(resolve(THEME_DIR, 'density.css'), 'utf-8');
    const root = dcss.slice(dcss.indexOf(':root {'), dcss.indexOf('}', dcss.indexOf(':root {')));
    const m = root.match(new RegExp(`--density-${name}:\\s*([^;]+);`));
    expect(m).not.toBeNull();
    return m![1].trim();
  };

  test('wrapped entries use a compact unitless line-height', () => {
    const lineHeight = parseFloat(densityToken('outline-line'));
    expect(lineHeight).toBeGreaterThanOrEqual(1);
    expect(lineHeight).toBeLessThanOrEqual(1.5);
  });

  test('wrapped entries keep vertical spacing via padding', () => {
    expect(Number(densityToken('outline-pad').replace('px', ''))).toBeGreaterThan(0);
  });
});
