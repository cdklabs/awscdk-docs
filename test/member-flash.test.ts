/**
 * Class toggling for the member-row flash, in plain Node. The browser half
 * (the fade, reduced motion, the real jump paths) lives in test/e2e/member-flash.spec.ts.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { jest } from '@jest/globals';
import {
  FLASH_CLASS,
  FLASH_DURATION_MS,
  FlashDocument,
  FlashElement,
  READY_CLASS,
  SAME_JUMP_MS,
  clearFlash,
  createFlashOnce,
  leaveToRouteHook,
  flashRow,
  installMemberFlash,
  rowForHash,
} from '../docs/.vitepress/theme/member-flash.js';

/** A fake element: a class set and whether it is a member row. */
function element(isRow: boolean): FlashElement & { classes: Set<string> } {
  const classes = new Set<string>();
  return {
    classes,
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      contains: (n) => classes.has(n),
    },
    matches: (selector) => isRow && selector.includes('.member-row'),
  };
}

function document(ids: Record<string, FlashElement>): FlashDocument {
  return {
    getElementById: (id) => ids[id] ?? null,
    querySelectorAll: (selector) =>
      Object.values(ids).filter((el) => el.classList.contains(selector.replace(/^\./, ''))),
  };
}

describe('rowForHash', () => {
  test('resolves a member row by its hash', () => {
    const row = element(true);
    expect(rowForHash(document({ bucketname: row }), '#bucketname')).toBe(row);
  });

  test('decodes a percent-encoded hash', () => {
    const row = element(true);
    expect(rowForHash(document({ 'add-to-role-policy': row }), '#add%2Dto-role-policy')).toBe(row);
  });

  test('ignores an empty hash, a heading and a missing id', () => {
    const heading = element(false);
    const doc = document({ methods: heading });
    expect(rowForHash(doc, '')).toBeNull();
    expect(rowForHash(doc, '#')).toBeNull();
    expect(rowForHash(doc, '#methods')).toBeNull();
    expect(rowForHash(doc, '#nothing')).toBeNull();
  });

  test('a malformed escape is no row rather than an exception', () => {
    expect(rowForHash(document({}), '#%E0%A4%A')).toBeNull();
  });
});

describe('flashRow', () => {
  test('marks the landed row and returns it', () => {
    const row = element(true);
    const result = flashRow(document({ a: row }), '#a');
    expect(result).toBe(row);
    expect(row.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('a second jump moves the mark to the new row', () => {
    const first = element(true);
    const second = element(true);
    const doc = document({ a: first, b: second });
    flashRow(doc, '#a');
    flashRow(doc, '#b');
    expect(first.classes.has(FLASH_CLASS)).toBe(false);
    expect(second.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('a jump to a non-member anchor clears the earlier mark', () => {
    const row = element(true);
    const heading = element(false);
    const doc = document({ a: row, methods: heading });
    flashRow(doc, '#a');
    expect(flashRow(doc, '#methods')).toBeNull();
    expect(row.classes.has(FLASH_CLASS)).toBe(false);
    expect(heading.classes.has(FLASH_CLASS)).toBe(false);
  });

  test('a repeat jump to the same row removes the class before re-adding it, so the fade restarts', () => {
    const row = element(true);
    const doc = document({ a: row });
    flashRow(doc, '#a');
    const seen: boolean[] = [];
    flashRow(doc, '#a', (el) => seen.push(el.classList.contains(FLASH_CLASS)));
    // The restart hook runs between removal and re-addition.
    expect(seen).toEqual([false]);
    expect(row.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('clearFlash removes the mark from every row carrying it', () => {
    const a = element(true);
    const b = element(true);
    a.classList.add(FLASH_CLASS);
    b.classList.add(FLASH_CLASS);
    clearFlash(document({ a, b }));
    expect(a.classes.has(FLASH_CLASS)).toBe(false);
    expect(b.classes.has(FLASH_CLASS)).toBe(false);
  });
});

describe('createFlashOnce', () => {
  /** A fake clock and a recorder for the flashes that get through. */
  function harness(ids: Record<string, FlashElement>) {
    let t = 0;
    const flashed: string[] = [];
    const once = createFlashOnce(document(ids), (hash) => flashed.push(hash), () => t);
    return { once, flashed, advance: (ms: number) => (t += ms) };
  }

  test('the same jump arriving by a second event is dropped, however late', () => {
    // A load with a hash reaches the route hook and then the mount; hydration
    // can take longer than any window, so the drop is keyed on the row.
    const { once, flashed, advance } = harness({ a: element(true) });
    once('#a');
    advance(5000);
    once('#a');
    expect(flashed).toEqual(['#a']);
  });

  test('a repeat click restarts the fade once the click window has passed', () => {
    const { once, flashed, advance } = harness({ a: element(true) });
    once('#a');
    // The click that raised the hashchange reaches the click listener in the same instant.
    once('#a', { repeat: true });
    expect(flashed).toEqual(['#a']);
    advance(SAME_JUMP_MS);
    once('#a', { repeat: true });
    expect(flashed).toEqual(['#a', '#a']);
  });

  test('a new element for the same hash is a new landing', () => {
    // A return from another page renders new rows.
    const first = element(true);
    const ids: Record<string, FlashElement> = { a: first };
    const { once, flashed } = harness(ids);
    once('#a');
    ids.a = element(true);
    once('#a');
    expect(flashed).toEqual(['#a', '#a']);
  });

  test('a hash whose row does not exist yet flashes once the row appears', () => {
    // The dev server: the route hook runs before the rows are rendered, the
    // mount call after. No row the first time, the new row the second.
    const ids: Record<string, FlashElement> = {};
    const { once, flashed } = harness(ids);
    once('#a');
    ids.a = element(true);
    once('#a');
    expect(flashed).toEqual(['#a', '#a']);
  });

  test('a different hash always flashes', () => {
    const { once, flashed } = harness({ a: element(true), b: element(true) });
    once('#a');
    once('#b');
    once('#a');
    expect(flashed).toEqual(['#a', '#b', '#a']);
  });
});

describe('leaveToRouteHook', () => {
  test('a native hashchange onto an entry with router state is the route hook\'s to flash', () => {
    expect(leaveToRouteHook(true, {})).toBe(true);
  });

  test('an in-page link (a synthetic hashchange) and a plain hash assignment (no state) flash here', () => {
    expect(leaveToRouteHook(false, {})).toBe(false);
    expect(leaveToRouteHook(true, null)).toBe(false);
    expect(leaveToRouteHook(true, undefined)).toBe(false);
  });
});

describe('stylesheet', () => {
  const css = () => readFileSync(resolve(import.meta.dirname, '../docs/.vitepress/theme/api-layout.css'), 'utf-8');

  test('the flash class animates from the flash color to the row background over the module duration, ease out', () => {
    const sheet = css();
    const at = sheet.indexOf('@keyframes member-row-flash {');
    expect(at).toBeGreaterThan(-1);
    const keyframes = sheet.slice(at, sheet.indexOf('\n}', at));
    expect(keyframes).toMatch(/from \{[^}]*background-color: var\(--api-c-flash\)/);
    // The outline fades with the background: the pale flash color alone is a small step from the page.
    expect(keyframes).toMatch(/from \{[^}]*outline-color: var\(--vp-c-brand-1\)/);
    // No `to` frame: the fade ends at whatever the row's own background is, so
    // nothing snaps when the class is removed.
    expect(keyframes).not.toContain('to {');
    const at2 = sheet.indexOf(`.member-list .member-row.${FLASH_CLASS} {`);
    const rule = sheet.slice(at2, sheet.indexOf('}', at2));
    expect(rule).toContain(`animation: member-row-flash ${FLASH_DURATION_MS}ms ease-out;`);
    expect(rule).toContain('outline: 2px dashed transparent');
    expect(rule).toContain('outline-offset: 2px');
    expect(FLASH_DURATION_MS).toBe(1500);
  });

  test('the :target tint yields to the flash once the module is installed', () => {
    // The browser never moves `:target` on a pushState jump, so with the flash
    // installed the first-loaded row would otherwise keep a tint beside every
    // later landing. The rule stays for the no-JS case.
    expect(css()).toMatch(
      new RegExp(`html:not\\(\\.${READY_CLASS}\\) \\.member-list \\.member-row:target \\{[^}]*background-color: var\\(--vp-c-bg-soft\\)`),
    );
  });

  test('reduced motion shows a static mark with no animation, outlined so it survives forced colors', () => {
    const sheet = css();
    const reduced = sheet.slice(sheet.indexOf('@media (prefers-reduced-motion: reduce)'));
    const rule = reduced.slice(reduced.indexOf(`.member-row.${FLASH_CLASS}`));
    const body = rule.slice(rule.indexOf('{'), rule.indexOf('}'));
    expect(body).toContain('animation: none');
    expect(body).toContain('background-color: var(--api-c-flash)');
    // The dashed 2px outline, offset outside the row, comes from the base rule; only its color is set here.
    expect(body).toContain('outline-color: var(--vp-c-brand-1)');
  });

  test('forced colors draw the mark as a system-highlight outline, with motion allowed too', () => {
    const sheet = css();
    const forced = sheet.slice(sheet.indexOf('@media (forced-colors: active)'));
    const rule = forced.slice(forced.indexOf(`.member-row.${FLASH_CLASS}`));
    const body = rule.slice(rule.indexOf('{'), rule.indexOf('}'));
    // `!important`: the animation sets `outline-color` too, and would otherwise win.
    expect(body).toContain('outline-color: Highlight !important');
  });
});

describe('installMemberFlash', () => {
  type Listener = (event: Record<string, unknown>) => void;
  type Row = FlashElement & { classes: Set<string>; fire(event: Record<string, unknown>): void; listeners(): number };

  const g = globalThis as Record<string, unknown>;
  const KEYS = ['document', 'addEventListener', 'location', 'history', 'matchMedia'];
  let listeners: Record<string, Listener>;
  let html: Set<string>;
  let ids: Record<string, Row>;
  let now: number;

  /** A member row that also takes `animationend` listeners, honoring their abort signal. */
  function row(): Row {
    const base = element(true);
    const handlers = new Set<Listener>();
    return Object.assign(base, {
      offsetWidth: 0,
      addEventListener: (_type: string, fn: Listener, options: { signal: AbortSignal }) => {
        handlers.add(fn);
        options.signal.addEventListener('abort', () => handlers.delete(fn));
      },
      fire: (event: Record<string, unknown>) => handlers.forEach((fn) => fn(event)),
      listeners: () => handlers.size,
    });
  }

  const link = (href: { hash: string; pathname: string }, attrs: string[] = []) => ({
    ...href,
    hasAttribute: (name: string) => attrs.includes(name),
  });
  const click = (target: unknown, extra: Record<string, unknown> = {}) =>
    listeners.click({ button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target, ...extra });

  beforeEach(() => {
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    now = 1000;
    listeners = {};
    html = new Set();
    ids = { a: row(), b: row() };
    g.document = {
      ...document(ids),
      documentElement: { classList: { add: (name: string) => html.add(name) } },
    };
    g.addEventListener = (type: string, fn: Listener) => (listeners[type] = fn);
    g.location = { pathname: '/v2/docs/pkg.Bucket', hash: '' };
    g.history = { state: null };
    g.matchMedia = () => ({ matches: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of KEYS) delete g[key];
  });

  test('without a document it installs nothing and returns a handler that does nothing', () => {
    delete g.document;
    installMemberFlash()('#a');
    expect(listeners).toEqual({});
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);
  });

  test('marks the page ready and flashes the row a route change lands on, once', () => {
    const onRoute = installMemberFlash();
    expect(html.has(READY_CLASS)).toBe(true);
    onRoute('#a');
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);
    ids.a.fire({ target: ids.a, animationName: FLASH_CLASS });
    onRoute('#a');
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);
    expect(ids.a.listeners()).toBe(0);
  });

  test('the class drops when the row\'s own fade ends, not a child\'s or another animation', () => {
    installMemberFlash()('#a');
    ids.a.fire({ target: {}, animationName: FLASH_CLASS });
    ids.a.fire({ target: ids.a, animationName: 'other' });
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);
    ids.a.fire({ target: ids.a, animationName: FLASH_CLASS });
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);
    expect(ids.a.listeners()).toBe(0);
  });

  test('a fade cut short by the next jump leaves no listener behind', () => {
    const onRoute = installMemberFlash();
    onRoute('#a');
    onRoute('#b');
    expect(ids.a.listeners()).toBe(0);
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);
    expect(ids.b.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('under reduced motion the mark stays and no fade listener is added', () => {
    g.matchMedia = () => ({ matches: true });
    installMemberFlash()('#a');
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);
    expect(ids.a.listeners()).toBe(0);
  });

  test('a hashchange flashes the new hash unless it is a traversal the route hook handles', () => {
    installMemberFlash();
    (g.location as Location).hash = '#a';
    listeners.hashchange({ isTrusted: true });
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);

    g.history = { state: { key: 1 } };
    (g.location as Location).hash = '#b';
    listeners.hashchange({ isTrusted: true });
    expect(ids.b.classes.has(FLASH_CLASS)).toBe(false);

    listeners.hashchange({ isTrusted: false });
    expect(ids.b.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('a plain click on a link to the current hash restarts the fade after the click window', () => {
    installMemberFlash();
    (g.location as Location).hash = '#a';
    listeners.hashchange({ isTrusted: false });
    const here = link({ hash: '#a', pathname: '/v2/docs/pkg.Bucket' });
    const target = { closest: (selector: string) => (selector === 'a[href*="#"]' ? here : null) };

    ids.a.fire({ target: ids.a, animationName: FLASH_CLASS });
    click(target);
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);

    now += SAME_JUMP_MS;
    click(target);
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);
  });

  test('a click that is not a jump on this page flashes nothing', () => {
    installMemberFlash();
    (g.location as Location).hash = '#a';
    now += SAME_JUMP_MS;
    const at = (l: unknown) => ({ closest: () => l });
    const here = { hash: '#a', pathname: '/v2/docs/pkg.Bucket' };

    click(at(link(here)), { button: 1 });
    click(at(link(here)), { metaKey: true });
    click(at(link(here)), { ctrlKey: true });
    click(at(link(here)), { shiftKey: true });
    click(at(link(here)), { altKey: true });
    click(at(link(here, ['target'])));
    click(at(link(here, ['download'])));
    click(at(link({ ...here, pathname: '/v2/docs/pkg.Other' })));
    click(at(link({ ...here, hash: '#b' })));
    click(at(null));
    click(null);
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(false);
    expect(ids.b.classes.has(FLASH_CLASS)).toBe(false);

    click(at(link(here)));
    expect(ids.a.classes.has(FLASH_CLASS)).toBe(true);
  });
});
