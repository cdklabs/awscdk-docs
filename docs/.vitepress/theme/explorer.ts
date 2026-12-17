// Explorer state, mirroring density.ts.
//
// The Explorer is the API reference's sidebar: a view rail at the sidebar's left edge with a Favorites view, a
// Services view (one A to Z list of AWS services), a Framework view (the CDK's own framework types and modules), a
// Packages view (every documented package with its modules) and a Related view (the types related to the page a
// reader is on). The CSS keys on these attributes on <html>:
//
// - `data-explorer-view="services" | "framework" | "packages" | "related" | "favorites"` is always present.
// - `data-explorer-collapsed="on"` is present while the reader collapsed the list column to the rail. Expanded is
//   the absence of the attribute.
//
// Persistence: localStorage. A pre-hydration inline script in config.mts sets these attributes before first
// paint, so a reload never jumps by the list column's width, and writes the view and collapsed state the one-time
// migration of the old sidebar's keys gives; the migration here then removes those keys. This module is the single
// source for the keys, the value sets and the rules that script duplicates.
import { ref } from 'vue';

export type ExplorerView = 'services' | 'framework' | 'packages' | 'related' | 'favorites';

/**
 * The views in rail order, each with the text and the glyph class the rail shows; the drawer's name row
 * (ExplorerViewName.vue) shows the text. The one table both read, so a new or renamed view changes in one place.
 * Favorites, the reader's own list, comes first; the rail draws a divider between it and the views that browse
 * the library.
 */
export const EXPLORER_VIEWS: readonly { readonly value: ExplorerView; readonly label: string; readonly glyph: string }[] = [
  { value: 'favorites', label: 'Favorites', glyph: 'glyph-star' },
  { value: 'services', label: 'Services', glyph: 'glyph-services' },
  { value: 'framework', label: 'Framework', glyph: 'glyph-framework' },
  { value: 'packages', label: 'Packages', glyph: 'glyph-packages' },
  { value: 'related', label: 'Related', glyph: 'glyph-related' },
];

/** localStorage key holding the selected view; also hard-coded in config.mts's bootstrap script. */
const EXPLORER_VIEW_KEY = 'cdk-docs-explorer-view';

/** localStorage key holding the collapsed state (`on` or `off`); also hard-coded in config.mts's bootstrap script. */
const EXPLORER_COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';

/**
 * localStorage keys of the controls the old sidebar had: the opt-in switch for the Explorer (`on` or `off`) and the
 * tree's grouping (`service` or `package`). Read once by the migration, then removed; also hard-coded in config.mts.
 */
const OLD_PREVIEW_KEY = 'cdk-docs-explorer-preview';
const OLD_NAV_STYLE_KEY = 'cdk-docs-nav-style';

/** The old package-grouped tree's fold memory (localStorage) and scroll memory (sessionStorage). */
const OLD_PACKAGE_EXPANDED_KEY = 'cdk-docs:sidebar-expanded:v1:package';
const OLD_PACKAGE_SCROLL_KEY = 'cdk-docs-sidebar-scroll:package';

/**
 * The view shown first, and after a stored value is missing or unknown. Services is the first of the views that
 * browse the library and holds almost every page, so Locate current page works on almost every page a reader
 * arrives on. Favorites is first in the rail, and it is empty for a reader who never starred a page.
 */
export const DEFAULT_EXPLORER_VIEW: ExplorerView = 'services';

/** The shared selected view. SSR-safe default (Services). */
export const explorerView = ref<ExplorerView>(DEFAULT_EXPLORER_VIEW);

/** Whether the list column is collapsed to the rail on desktop. SSR-safe default (expanded). */
export const explorerCollapsed = ref<'on' | 'off'>('off');

export function isExplorerView(value: string | null): value is ExplorerView {
  return EXPLORER_VIEWS.some((view) => view.value === value);
}

/** The part of a Web Storage object the migration uses. */
interface StoreLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * shortcut: a one-time migration, removed with its head-script part in config.mts in the first release after
 * 2027-06-30 (docs/adr/2026-12-17-explorer-only-sidebar.md).
 *
 * Moves a reader who stored a choice in the old sidebar's controls into the matching view, once. A reader who had
 * the Explorer switched on keeps the view and collapsed state they stored. A reader on the old tree lands in
 * Packages when it was grouped by package and in Services otherwise, with the list expanded. The old keys and the
 * package tree's memory are then removed, so with neither old key present this does nothing.
 */
export function migrateStoredExplorer(local: StoreLike, session?: Pick<StoreLike, 'removeItem'>): void {
  const preview = local.getItem(OLD_PREVIEW_KEY);
  const navStyle = local.getItem(OLD_NAV_STYLE_KEY);
  if (preview === null && navStyle === null) return;
  if (preview !== 'on') {
    // The collapsed value goes first, so a refused write of the view still leaves the list expanded.
    local.removeItem(EXPLORER_COLLAPSED_KEY);
    local.setItem(EXPLORER_VIEW_KEY, navStyle === 'package' ? 'packages' : 'services');
  }
  local.removeItem(OLD_PREVIEW_KEY);
  local.removeItem(OLD_NAV_STYLE_KEY);
  local.removeItem(OLD_PACKAGE_EXPANDED_KEY);
  session?.removeItem(OLD_PACKAGE_SCROLL_KEY);
}

function applyAttributes(): void {
  const el = document.documentElement;
  el.setAttribute('data-explorer-view', explorerView.value);
  if (explorerCollapsed.value === 'on') el.setAttribute('data-explorer-collapsed', 'on');
  else el.removeAttribute('data-explorer-collapsed');
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
}

let initialized = false;

/** Initialize from localStorage. Client-only, idempotent. Unknown stored values fall back to the defaults. */
export function initExplorer(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  try {
    let session: StoreLike | undefined;
    try {
      session = window.sessionStorage;
    } catch {
      // Session storage unavailable: there is no old scroll memory to remove.
    }
    migrateStoredExplorer(window.localStorage, session);
  } catch {
    // A write refused (quota) or storage unavailable: the reads below still apply what is stored.
  }
  try {
    const view = window.localStorage.getItem(EXPLORER_VIEW_KEY);
    if (isExplorerView(view)) explorerView.value = view;
    // Anything but an explicit `on` means expanded.
    if (window.localStorage.getItem(EXPLORER_COLLAPSED_KEY) === 'on') explorerCollapsed.value = 'on';
  } catch {
    // Storage unavailable (private mode, quota): keep the defaults for this session.
  }
  applyAttributes();
}

// While focus mode is on, the view and the collapsed state apply but are not stored.
let transient = false;

export function setExplorerTransient(on: boolean): void {
  transient = on;
}

/** Select a view; persists immediately outside focus mode. */
export function setExplorerView(view: ExplorerView): void {
  explorerView.value = view;
  if (typeof window === 'undefined') return;
  if (!transient) store(EXPLORER_VIEW_KEY, view);
  applyAttributes();
}

/** Collapse the list column to the rail, or expand it again; persists immediately outside focus mode. */
export function setExplorerCollapsed(value: 'on' | 'off'): void {
  explorerCollapsed.value = value;
  if (typeof window === 'undefined') return;
  if (!transient) store(EXPLORER_COLLAPSED_KEY, value);
  applyAttributes();
}
