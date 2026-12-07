import { readFileSync } from 'fs';
import { resolve } from 'path';

// The top bar's width-dependent rules exist twice: as media queries (window width) and, at the end of
// nav-controls.css, as container queries on the `topbar` container (bar width, under a page push). The copies must
// match, or a pushed bar and an unpushed bar of the same width quietly differ. Each compaction-tier container rule
// (every block bounded by a max-width, and the 1280px block) is compared with the media rule it mirrors: same selector
// (`:root` and `html[data-explorer-preview="on"]` become their `.VPNavBar` forms, because a container query styles
// only the container's descendants), same declarations, and the same max-width. A container tier may drop the
// original's min-width, so that it also applies to a pushed bar under 960px; it may not add one. The centering inset
// and title lane are checked by test/e2e/page-offset.spec.ts; only `--bar-max` is checked here.
const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '');
const norm = (s: string) => s.trim().replace(/\s+/g, ' ');

interface Rule {
  selector: string;
  decls: string[];
}

/** Top-level rules of a block body (no nested at-rules expected). */
function rules(body: string): Rule[] {
  return [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: norm(m[1]),
    decls: m[2].split(';').map(norm).filter(Boolean),
  }));
}

/** Every `@<kind> <condition> { … }` block with its body, brace-matched. */
function atBlocks(src: string, kind: 'media' | 'container'): Array<{ condition: string; body: string }> {
  const out: Array<{ condition: string; body: string }> = [];
  const re = new RegExp(`@${kind}\\s+([^{]+)\\{`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = re.lastIndex;
    while (depth > 0 && i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    out.push({ condition: norm(m[1]), body: src.slice(re.lastIndex, i - 1) });
  }
  return out;
}

const bounds = (condition: string) => ({
  min: condition.match(/\(min-width:\s*(\d+)px\)/)?.[1],
  max: condition.match(/\(max-width:\s*(\d+)px\)/)?.[1],
});

const nav = strip(readFileSync(resolve(THEME_DIR, 'nav-controls.css'), 'utf-8'));
const preview = strip(readFileSync(resolve(THEME_DIR, 'explorer-preview.css'), 'utf-8'));
const wide = strip(readFileSync(resolve(THEME_DIR, 'wide-layout.css'), 'utf-8'));
const vars = readFileSync(resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default/styles/vars.css'), 'utf-8');

const GATE = '(width <= calc(100vw - 24px))';
const containers = atBlocks(nav, 'container').filter((b) => b.condition.startsWith(`topbar ${GATE}`));
const media = [...atBlocks(nav, 'media'), ...atBlocks(preview, 'media')].flatMap((b) =>
  rules(b.body).map((r) => ({ ...r, ...bounds(b.condition) })),
);

/** The selector the media original uses for a container rule's selector. */
const original = (selector: string) =>
  selector === '.VPNavBar'
    ? ':root'
    : selector === 'html[data-explorer-preview="on"] .VPNavBar'
      ? 'html[data-explorer-preview="on"]'
      : selector;

describe('top bar container queries mirror the media queries', () => {
  // The 959px tier also has a block that is not a mirror (the title back in the row); the e2e spec checks
  // that the title ends before the first control there, and that from 960px the title lane matches an unpushed window.
  const NOT_A_MIRROR = '.Layout .VPNav .VPNavBar.VPNavBar > .wrapper > .container > .title';
  const tiers = containers.filter(
    (b) => /\(max-width:|\(min-width: 1280px\)/.test(b.condition) && !b.body.includes(NOT_A_MIRROR),
  );

  test('every compaction tier has a gated container copy', () => {
    expect(tiers.map((b) => bounds(b.condition).max).sort()).toEqual(['1023', '1099', '1135', '1279', '1295', '959']);
  });

  for (const block of tiers) {
    const { min, max } = bounds(block.condition);
    for (const rule of rules(block.body)) {
      test(`${block.condition}: ${rule.selector} matches its media rule`, () => {
        const twin = media.find(
          (m) =>
            m.selector === original(rule.selector) &&
            m.max === max &&
            (min === undefined || m.min === min) &&
            JSON.stringify(m.decls) === JSON.stringify(rule.decls),
        );
        expect(twin).toBeDefined();
      });
    }
  }

  // The other direction: every max-width-bounded top bar media rule in nav-controls.css and explorer-preview.css,
  // from the 768px band up, has a gated container copy, so a rule added to such a tier in those files, or a new
  // max-width tier there, cannot leave the pushed bar without it. Rules in other stylesheets are not collected.
  // Min-width-only rules (such as the 960px and 1440px title lane rules) are not checked here.
  const containerRules = tiers.flatMap((b) => rules(b.body).map((r) => ({ ...r, ...bounds(b.condition) })));
  const mirrored = (selector: string) =>
    selector === ':root'
      ? '.VPNavBar'
      : selector === 'html[data-explorer-preview="on"]'
        ? 'html[data-explorer-preview="on"] .VPNavBar'
        : selector;
  const barRule = (r: { selector: string; decls: string[] }) =>
    r.selector.includes('.VPNavBar') ||
    r.selector.includes('.nav-site-title') ||
    r.decls.some((d) => d.startsWith('--tab-pad'));
  // Left out under a push on purpose (see the ADR): the 768-959px search disc and the 44px touch floors of the
  // `(max-width: 959px)` block with no lower bound in nav-controls.css. The floors are named one by one, so a new bar
  // rule in a no-lower-bound 959px block is still checked.
  const TOUCH_FLOORS = new Set(
    [
      '.VPNavBar .content-body > .search .nav-search-btn-wait',
      '.VPNavBar .content-body > .version-badge',
      '.VPNavBar .content-body > .SettingsMenu .settings-trigger',
      '.VPNavBar .VPNavBarTitle .title',
      [
        '.VPNavScreen .ThemePicker .theme-picker-option',
        '.VPNavScreen .NavStylePicker .nav-style-option',
        '.VPNavScreen .ExplorerPreviewPicker .explorer-preview-option',
        '.VPNavBar .SettingsMenu .theme-picker-option',
        '.VPNavBar .SettingsMenu .nav-style-option',
        '.VPNavBar .SettingsMenu .explorer-preview-option',
      ].join(', '),
      [
        '.VPNavScreen .ThemePicker .theme-picker-group',
        '.VPNavScreen .NavStylePicker .nav-style-group',
        '.VPNavScreen .ExplorerPreviewPicker .explorer-preview-group',
        '.VPNavBar .SettingsMenu .theme-picker-group',
        '.VPNavBar .SettingsMenu .nav-style-group',
        '.VPNavBar .SettingsMenu .explorer-preview-group',
      ].join(', '),
    ].map(norm),
  );
  const notCopied = (r: { selector: string; min?: string; max?: string }) =>
    (r.selector.includes('.nav-search-btn-wait') && r.min === '768' && r.max === '959') ||
    (r.max === '959' && r.min === undefined && TOUCH_FLOORS.has(r.selector));
  const subjects = media.filter((r) => r.max !== undefined && Number(r.max) >= 768 && barRule(r) && !notCopied(r));
  test('both directions have rules to compare', () => {
    for (const block of tiers) expect(rules(block.body).length).toBeGreaterThan(0);
    expect(new Set(subjects.map((r) => r.max))).toEqual(new Set(['959', '1023', '1099', '1135', '1279', '1295']));
  });
  for (const m of subjects) {
    test(`max-width ${m.max}px: ${m.selector} has a gated container copy`, () => {
      expect(
        containerRules.find(
          (c) => c.selector === mirrored(m.selector) && c.max === m.max && JSON.stringify(c.decls) === JSON.stringify(m.decls),
        ),
      ).toBeDefined();
    });
  }

  test('--bar-max matches the layout max width of both tiers', () => {
    const base = containers.find((b) => b.condition === `topbar ${GATE}`)!;
    const top = containers.find((b) => b.condition.includes('(min-width: 1920px)'))!;
    const barMax = (body: string) => body.match(/--bar-max:\s*([^;]+);/)?.[1].trim();
    expect(barMax(base.body)).toBe(vars.match(/--vp-layout-max-width:\s*([^;]+);/)![1].trim());
    expect(barMax(top.body)).toBe(wide.match(/--vp-layout-max-width:\s*([^;]+);/)![1].trim());
    expect(wide).toMatch(/@media \(min-width: 1920px\)/);
  });
});
