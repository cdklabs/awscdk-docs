/**
 * "Locate current page" sidebar control: reveals the active entry or flashes it when already visible.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { jumpToCurrentRequest, requestJumpToCurrent, SHOWN_IN_PACKAGES } from '../docs/.vitepress/theme/sidebar-jump.js';

const themeDir = join(import.meta.dirname, '..', 'docs', '.vitepress', 'theme');
const component = readFileSync(join(themeDir, 'JumpToCurrent.vue'), 'utf-8');
const sidebar = readFileSync(join(themeDir, 'ApiSidebar.vue'), 'utf-8');
const entry = readFileSync(join(themeDir, 'index.ts'), 'utf-8');

describe('sidebar-jump shared signal', () => {
  test('each activation bumps the counter so repeat clicks re-trigger', () => {
    const before = jumpToCurrentRequest.value;
    requestJumpToCurrent();
    requestJumpToCurrent();
    expect(jumpToCurrentRequest.value).toBe(before + 2);
  });
});

describe('the switch note', () => {
  test('one constant names the switch to Packages, shared by the sidebar and the control', () => {
    expect(SHOWN_IN_PACKAGES).toBe('Shown in Packages');
    expect(sidebar).toContain('import { jumpToCurrentRequest, jumpToCurrentSwitchNote, SHOWN_IN_PACKAGES } from "./sidebar-jump";');
    expect(component).toContain('SHOWN_IN_PACKAGES } from "./sidebar-jump";');
    expect(sidebar).not.toContain('"Shown in Packages"');
    expect(component).not.toContain('"Shown in Packages"');
  });
});

describe('JumpToCurrent control', () => {
  test('renders in the filter status row inside the sidebar-nav-before slot', () => {
    const mount = /"sidebar-nav-before":\s*\(\)\s*=>\s*([\s\S]*?)\n      "doc-before"/.exec(entry);
    expect(mount).not.toBeNull();
    const slot = mount![1];
    expect(slot).toContain('class: "sidebar-header"');
    const filterMount = /h\(\s*NavFilter\s*,[\s\S]*?\}\s*\)/.exec(slot);
    expect(filterMount).not.toBeNull();
    expect(filterMount![0]).toContain('status-actions');
    expect(filterMount![0]).toMatch(/h\(\s*JumpToCurrent\s*\)/);
    expect(slot.indexOf('h(NavFilter')).toBeLessThan(slot.indexOf('h(FavoritesList)'));
  });

  test('is a real button whose accessible name is its visible label (WCAG 2.5.3)', () => {
    expect(component).toContain('type="button"');
    // No aria-label override: the visible text IS the accessible name, so
    // speech-input users can activate it by saying what they see.
    expect(component).not.toContain('aria-label=');
    expect(component).toContain('>Locate current page</span>');
  });

  test('only renders on API pages and publishes through the shared signal', () => {
    // Inert outside /api/ like the API sidebar itself.
    expect(component).toContain('activePath.value.startsWith(API_ROOT.replace(/^\\//, ""))');
    expect(component).toContain('@click="requestJumpToCurrent"');
  });

  test('is always live: no dimmed state, no tooltip, and a polite line that speaks a view switch', () => {
    expect(component).not.toContain('aria-disabled');
    expect(component).not.toContain('aria-describedby');
    expect(component).not.toContain('role="tooltip"');
    expect(component).not.toContain('not-allowed');
    expect(component).toContain('role="status" aria-live="polite">{{ jumpToCurrentSwitchNote }}</span>');
    // Client-only, so the server render of each API page carries no extra node.
    expect(component).toContain('<span v-if="mounted" class="sidebar-jump-current-live"');
    // Cleared on mount: the control unmounts while the filter is active, and a note left from before must not come
    // back inside a new live region.
    expect(component).toMatch(/onMounted\(\(\) => \{\n  jumpToCurrentSwitchNote\.value = "";\n  mounted\.value = true;\n\}\);/);
    // When the page stays, the words are painted too, while the control has focus, and hidden from assistive tech.
    expect(component).toContain('<span v-if="stayed && focused" class="sidebar-jump-current-note" aria-hidden="true">{{ jumpToCurrentSwitchNote }}</span>');
    expect(component).toContain('jumpToCurrentSwitchNote.value !== SHOWN_IN_PACKAGES');
    expect(component).toContain('swallowEscapeRelease();');
  });
});

describe('ApiSidebar jump handling', () => {
  test('watches the shared request signal', () => {
    expect(sidebar).toMatch(/import \{ jumpToCurrentRequest, jumpToCurrentSwitchNote, SHOWN_IN_PACKAGES \} from "\.\/sidebar-jump"/);
    expect(sidebar).toContain('watch(jumpToCurrentRequest,');
  });

  test('unfolds ancestors, scrolls the active entry into view, and moves focus', () => {
    // The watcher reuses the existing expansion/scroll machinery: syncActive
    // (ancestor keys only ever ADDED to the user's open set) + the same
    // centered scroll used for deep-link reveal, then focuses the link so
    // keyboard users land on the revealed entry (without double-scrolling).
    const watcher = sidebar.slice(sidebar.indexOf('watch(jumpToCurrentRequest,'));
    expect(watcher).toContain('syncActive()');
    expect(watcher).toContain('scrollActiveIntoView(container)');
    expect(watcher).toContain('active.focus({ preventScroll: true })');
  });

  test('a page outside the showing Explorer view switches to Packages, says so, and then locates the row', () => {
    const watcher = sidebar.slice(sidebar.indexOf('watch(jumpToCurrentRequest,'));
    const outside = watcher.indexOf('if (!pageOutsideView()) return locateActive();');
    expect(outside).toBeGreaterThan(-1);
    const rest = watcher.slice(outside, watcher.indexOf('function locateActive'));
    // Packages has to have a row before the view switches; without one the view stays and the line says so.
    const before = watcher.slice(0, outside);
    expect(before).toContain('await loadActiveChunk();');
    expect(before).toContain('if (own !== undefined && failedChunks.value.has(own)) return sayLater(path, PACKAGES_LIST_FAILED);');
    expect(before).toContain('if (!treeHasLink(packagesViewTree(serviceTree.value), path, base.value)) return sayLater(path, NO_PACKAGES_ROW);');
    // The failed list is checked first, so a missing list is not reported as a missing row.
    expect(before.indexOf('PACKAGES_LIST_FAILED')).toBeLessThan(before.indexOf('NO_PACKAGES_ROW'));
    expect(sidebar).toContain('const PACKAGES_LIST_FAILED = "The Packages list did not load";');
    expect(before).not.toContain('setExplorerView');
    expect(sidebar).toContain('const NO_PACKAGES_ROW = "This page has no row in Packages";');
    // The switch is the normal one (stored, and the rail button follows), the note is set, and the row is
    // located only after the view has rendered.
    expect(rest.indexOf('setExplorerView("packages")')).toBeGreaterThan(-1);
    expect(rest.indexOf('jumpToCurrentSwitchNote.value = SHOWN_IN_PACKAGES')).toBeGreaterThan(rest.indexOf('setExplorerView'));
    expect(rest.indexOf('await nextTick()')).toBeGreaterThan(rest.indexOf('SHOWN_IN_PACKAGES'));
    expect(rest.lastIndexOf('locateActive()')).toBeGreaterThan(rest.indexOf('await nextTick()'));
    // Nothing disables the request any more.
    expect(sidebar).not.toContain('jumpToCurrentUnavailable');
  });

  test('a press waits only for Framework chunks that have not settled', () => {
    const watcher = sidebar.slice(sidebar.indexOf('watch(jumpToCurrentRequest,'));
    expect(watcher).toContain('await Promise.all(names.filter((name) => !chunkSettled(name)).map(loadChunkNoted));');
    expect(sidebar).toContain('const chunkSettled = (name: string) => chunkItems.has(name) || failedChunks.value.has(name);');
  });

  test('a press that waits stops on a new page or a new view, and asks again after the fetch', () => {
    const watcher = sidebar.slice(sidebar.indexOf('watch(jumpToCurrentRequest,'), sidebar.indexOf('function locateActive'));
    expect(watcher).toContain('const stale = () => path !== activePath.value || view !== explorerView.value;');
    // Both waits are followed by the check, and the outside question is asked again after the page's own fetch.
    expect(watcher.match(/\n  if \(stale\(\)\) return;\n/g)).toHaveLength(2);
    const fetch = watcher.indexOf('await loadActiveChunk();');
    expect(watcher.indexOf('if (!pageOutsideView()) return locateActive();')).toBeGreaterThan(fetch);
    expect(watcher).not.toContain('const outside');
  });

  test('one note timer at a time, cancelled wherever the note is cleared and stale for another view', () => {
    expect(sidebar).toContain('if (path === activePath.value && view === explorerView.value) jumpToCurrentSwitchNote.value = note;');
    // Each clear of the note cancels a pending one: the press, a rail pick, a navigation and the unmount.
    expect(sidebar.match(/jumpToCurrentSwitchNote\.value = "";\n  clearTimeout\(sayTimer\);/g)).toHaveLength(4);
  });

  test('the switch note is cleared on a navigation, on a view picked on the rail (but the switch note) and on every press', () => {
    expect(sidebar).toMatch(/watch\(activePath, \(next, prev\) => \{\n  jumpToCurrentSwitchNote\.value = "";/);
    expect(sidebar).toMatch(/watch\(explorerView, \(view\) => \{\n  if \(view !== "packages" \|\| jumpToCurrentSwitchNote\.value !== SHOWN_IN_PACKAGES\) jumpToCurrentSwitchNote\.value = "";/);
    expect(sidebar).toMatch(/watch\(jumpToCurrentRequest, async \(\) => \{\n  if \(!isApi\.value \|\| status\.value !== "ready"\) return;\n  jumpToCurrentSwitchNote\.value = "";/);
  });

  test('the reveal is duration-pinned, not delegated to native smooth scroll', () => {
    // behavior: "smooth" hands the animation to the UA's scroll animator,
    // whose duration scales with distance — a jump across the full API
    // index landed far outside the ~300ms budget. The shared helper pins
    // the duration; the reveal keeps its target computation and early
    // returns and changes only the movement mechanism.
    expect(sidebar).toContain('import { animateScrollTop } from "./smooth-scroll"');
    expect(sidebar).toContain('animateScrollTop(container, target)');
    expect(sidebar).not.toContain('behavior: "smooth"');
  });
});

describe('BackToTop control', () => {
  const backToTop = readFileSync(join(themeDir, 'BackToTop.vue'), 'utf-8');

  test('mounts in the layout-bottom slot beside the footer', () => {
    expect(entry).toContain('"layout-bottom": () => [h(SiteFooter), h(BackToTop)]');
  });

  test('drives the WINDOW scroller through the same shared helper', () => {
    // One tested animation helper for both scroll-motion affordances —
    // and the window, not the sidebar container, so per-route sidebar
    // scroll memory is untouched.
    expect(backToTop).toContain('import { animateScrollTop } from "./smooth-scroll"');
    expect(backToTop).toContain('animateScrollTop(document.documentElement, 0)');
    expect(backToTop).not.toContain('behavior: "smooth"');
  });

  test('is a real button named by text, not an aria-label (WCAG 2.5.3)', () => {
    expect(backToTop).toContain('type="button"');
    expect(backToTop).not.toContain('aria-label=');
    expect(backToTop).toContain('>Back to top</span>');
  });

  test('activation hands focus to the document top before the control hides itself', () => {
    // display:none on a still-focused button throws focus to <body>; the
    // handoff mirrors the sidebar reveal's focus({ preventScroll: true }).
    expect(backToTop).toContain('focus({ preventScroll: true })');
  });

  test('visibility listener is passive and rAF-throttled', () => {
    expect(backToTop).toContain('{ passive: true }');
    expect(backToTop).toContain('requestAnimationFrame');
  });
});
