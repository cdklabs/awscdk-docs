import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const upstream = readFileSync(
  resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default/components/VPLocalNav.vue'),
  'utf-8',
);
const copy = readFileSync(resolve(ROOT, 'docs/.vitepress/theme/ApiLocalNav.vue'), 'utf-8');

const block = (source: string, open: string, close: string) => {
  const start = source.indexOf(open);
  const end = source.indexOf(close, start);
  return source.slice(start, end + close.length);
};

// The copy differs from the default theme only in the drawer button's icon and label, so the rest of the template
// and the scoped styles must match the installed VitePress. A VitePress upgrade that changes VPLocalNav.vue fails
// here until the copy follows it.
describe('ApiLocalNav.vue follows the installed VPLocalNav.vue', () => {
  test('the template matches apart from the drawer button icon and label', () => {
    const icon = /\s*<span[^>]*class="[^"]*menu-icon[^"]*"[^>]*><\/span>/g;
    const label = /<span class="menu-text">[\s\S]*?<\/span>/;
    const normalize = (template: string) => template.replace(icon, '').replace(label, '<span class="menu-text"/>');
    expect(normalize(block(copy, '<template>', '</template>\n\n<style'))).toBe(
      normalize(block(upstream, '<template>', '</template>\n\n<style')),
    );
  });

  test('the scoped styles match apart from the compass glyph rules', () => {
    const glyph = /\n\/\* Lucide `compass`[\s\S]*?\n@media \(forced-colors: active\) \{\n  \.menu-glyph \{[\s\S]*?\n  \}\n\}\n/;
    expect(block(copy, '<style scoped>', '</style>').replace(glyph, '')).toBe(
      block(upstream, '<style scoped>', '</style>'),
    );
  });
});
