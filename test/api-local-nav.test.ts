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

// The copy differs from the default theme only in the drawer button: its icon and label, and, for focus mode from
// 600px where the button shows the Explorer list as a column instead of the drawer, its click handler and
// `aria-expanded`. The rest of the template and the scoped styles must match the installed VitePress. A VitePress
// upgrade that changes VPLocalNav.vue fails here until the copy follows it.
describe('ApiLocalNav.vue follows the installed VPLocalNav.vue', () => {
  test('the template matches apart from the drawer button icon, label, click handler and aria-expanded', () => {
    const icon = /\s*<span[^>]*class="[^"]*menu-icon[^"]*"[^>]*><\/span>/g;
    const label = /<span class="menu-text">[\s\S]*?<\/span>/;
    const expanded = /:aria-expanded="[^"]*"/;
    const click = /@click="[^"]*"/;
    const normalize = (template: string) =>
      template
        .replace(icon, '')
        .replace(label, '<span class="menu-text"/>')
        .replace(expanded, ':aria-expanded=""')
        .replace(click, '@click=""');
    expect(normalize(block(copy, '<template>', '</template>\n\n<style'))).toBe(
      normalize(block(upstream, '<template>', '</template>\n\n<style')),
    );
  });

  test('the drawer button opens the drawer through the event the default theme wires, and says whether the list is shown', () => {
    const button = block(copy, '<button\n        v-if="hasSidebar"', '</button>');
    expect(button).toContain(':aria-expanded="column ? explorerCollapsed === \'off\' : open"');
    expect(button).toContain('@click="onMenu"');
    // The installed button opens the drawer with this event and reports the drawer in aria-expanded. The template
    // comparison above blanks both attributes, so an upgrade that changes either fails here.
    const original = block(upstream, '<button\n', '</button>');
    expect(original).toContain('@click="$emit(\'open-menu\')"');
    expect(original).toContain(':aria-expanded="open"');
    // Outside the focus-mode column the button does what VPLocalNav's does.
    expect(copy).toMatch(/function onMenu\(\): void \{\n  if \(column\.value\) setExplorerCollapsed\([^\n]*\)\n  else emit\('open-menu'\)\n\}/);
  });

  test('the scoped styles match apart from the compass glyph rules', () => {
    const glyph = /\n\/\* Lucide `compass`[\s\S]*?\n@media \(forced-colors: active\) \{\n  \.menu-glyph \{[\s\S]*?\n  \}\n\}\n/;
    expect(block(copy, '<style scoped>', '</style>').replace(glyph, '')).toBe(
      block(upstream, '<style scoped>', '</style>'),
    );
  });
});
