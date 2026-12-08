// Explorer preview state, mirroring density.ts.
//
// The preview is an opt-in sidebar variant: a view rail at the sidebar's left edge with a Services view (one
// A to Z list of AWS services), a Framework view (the CDK's own framework types and modules), a Packages view
// (every documented package with its modules), a Related view (the types related to the page a reader is on) and a
// Favorites view. The preview-off tree stays as it is.
// The top-bar gear stays. Every CSS rule that changes the preview-off layout keys on the attributes below on <html>,
// and the components read the `explorerPreview` ref, so a reader who never opts in sees only the switch itself:
//
// - `data-explorer-preview="on"` is present only while the preview is on.
// - `data-explorer-view="services" | "framework" | "packages" | "related" | "favorites"` is present only while
//   the preview is on.
// - `data-explorer-collapsed="on"` is present only while the preview is on and the reader collapsed the list
//   column to the rail. Expanded is the absence of the attribute.
//
// Persistence: localStorage. A pre-hydration inline script in config.mts sets these attributes before first
// paint, so a reload never jumps by the rail's width or by the list column's width. This module is the single
// source for the keys, the value sets and the attribute rule that script duplicates.
import { ref } from 'vue';

export type ExplorerPreview = 'on' | 'off';
export type ExplorerView = 'services' | 'framework' | 'packages' | 'related' | 'favorites';

/**
 * The views in rail order, each with the text and the glyph class the rail and the phone Views button show. The
 * one table both components read, so a new or renamed view changes in one place. Favorites, the reader's own
 * list, comes first; the rail draws a divider between it and the views that browse the library.
 */
export const EXPLORER_VIEWS: readonly { readonly value: ExplorerView; readonly label: string; readonly glyph: string }[] = [
  { value: 'favorites', label: 'Favorites', glyph: 'glyph-star' },
  { value: 'services', label: 'Services', glyph: 'glyph-services' },
  { value: 'framework', label: 'Framework', glyph: 'glyph-framework' },
  { value: 'packages', label: 'Packages', glyph: 'glyph-packages' },
  { value: 'related', label: 'Related', glyph: 'glyph-related' },
];

/** localStorage key holding the switch; also hard-coded in config.mts's bootstrap script. */
const EXPLORER_PREVIEW_KEY = 'cdk-docs-explorer-preview';

/** localStorage key holding the selected view; also hard-coded in config.mts's bootstrap script. */
const EXPLORER_VIEW_KEY = 'cdk-docs-explorer-view';

/** localStorage key holding the collapsed state (`on` or `off`); also hard-coded in config.mts's bootstrap script. */
const EXPLORER_COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';

/** The switch position a reader who never opened the picker sees. */
const DEFAULT_EXPLORER_PREVIEW: ExplorerPreview = 'off';

/**
 * The view shown first, and after a stored value is missing or unknown. Services is the first of the views that
 * browse the library and holds almost every page, so Locate current page works on almost every page a reader
 * arrives on. Favorites is first in the rail, and it is empty for a reader who never starred a page.
 */
export const DEFAULT_EXPLORER_VIEW: ExplorerView = 'services';

/** The shared switch position. SSR-safe default (off). */
export const explorerPreview = ref<ExplorerPreview>(DEFAULT_EXPLORER_PREVIEW);

/** The shared selected view. SSR-safe default (Services). */
export const explorerView = ref<ExplorerView>(DEFAULT_EXPLORER_VIEW);

/** Whether the list column is collapsed to the rail on desktop. SSR-safe default (expanded). */
export const explorerCollapsed = ref<'on' | 'off'>('off');

/** Whether the rail is unfolded below 960px, where it stays hidden until the Views button opens it. */
export const railOpen = ref(false);

export function isExplorerView(value: string | null): value is ExplorerView {
  return EXPLORER_VIEWS.some((view) => view.value === value);
}

function applyAttributes(): void {
  const el = document.documentElement;
  if (explorerPreview.value === 'on') {
    el.setAttribute('data-explorer-preview', 'on');
    el.setAttribute('data-explorer-view', explorerView.value);
    // Kept in storage while the preview is off, so turning it back on restores the layout.
    if (explorerCollapsed.value === 'on') el.setAttribute('data-explorer-collapsed', 'on');
    else el.removeAttribute('data-explorer-collapsed');
  } else {
    el.removeAttribute('data-explorer-preview');
    el.removeAttribute('data-explorer-view');
    el.removeAttribute('data-explorer-collapsed');
  }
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
export function initExplorerPreview(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  try {
    const preview = window.localStorage.getItem(EXPLORER_PREVIEW_KEY);
    if (preview === 'on') explorerPreview.value = 'on';
    const view = window.localStorage.getItem(EXPLORER_VIEW_KEY);
    if (isExplorerView(view)) explorerView.value = view;
    // Anything but an explicit `on` means expanded.
    if (window.localStorage.getItem(EXPLORER_COLLAPSED_KEY) === 'on') explorerCollapsed.value = 'on';
  } catch {
    // Storage unavailable (private mode, quota): keep the defaults for this session.
  }
  applyAttributes();
}

/** Turn the preview on or off; persists immediately. Turning it on starts in the Services view. */
export function setExplorerPreview(value: ExplorerPreview): void {
  explorerPreview.value = value;
  // Either way the rail starts folded: turning the preview off must not leave the covered sidebar inert.
  railOpen.value = false;
  if (value === 'on') explorerView.value = DEFAULT_EXPLORER_VIEW;
  if (typeof window === 'undefined') return;
  store(EXPLORER_PREVIEW_KEY, value);
  if (value === 'on') store(EXPLORER_VIEW_KEY, explorerView.value);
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
