// Hover tooltips for cross-reference links on generated API pages. Docgen writes
// a type-summary lookup to the content-hashed `api-sidebar/type-summaries.<hash>.js`,
// named by themeConfig; it is fetched lazily on the first hover and cached for the session.
import { withBase } from "vitepress";
import { API_DOCS_ROOT } from "../../../src/site-routes";
import { apiSidebarAsset } from "./api-sidebar";

interface TypeSummary {
  name: string;
  kind: string;
  summary: string;
  /**
   * Reader-facing label for the kind chip. Docgen emits it only for leveled
   * constructs; `kind` stays the classification value.
   */
  label?: string;
  /** Canonical `L1`/`L2`/`L3` level, matching the sidebar's `data-level`. */
  level?: string;
  /** Set for a deprecated type: the name is struck and a Deprecated chip follows the kind chip. */
  deprecated?: true;
}

type SummaryMap = Record<string, TypeSummary>;

const TOOLTIP_ID = "api-type-tooltip";

/** Dispatched on `document` by a view that is taking the pointer, to close an open tooltip. */
export const TOOLTIP_DISMISS_EVENT = "cdk-docs:hide-type-tooltip";
const TOOLTIP_KIND_PALETTES = new Set(["mixin", "facade", "struct", "interface", "enum"]);

let summariesAsset = "";
let loading: Promise<SummaryMap> | undefined;
let tooltip: HTMLElement | undefined;
let currentAnchor: HTMLAnchorElement | undefined;
// Set for a short time after focus moves to a new link, while the scroll that move causes may still arrive.
let focusScrollTimer: ReturnType<typeof setTimeout> | undefined;

// How long after a focus move a scroll counts as caused by that move.
const FOCUS_SCROLL_MS = 500;

function loadSummaries(): Promise<SummaryMap> {
  const asset = apiSidebarAsset(summariesAsset);
  loading ??= asset
    ? fetch(withBase(asset))
        .then((res) => (res.ok ? res.json() : {}))
        .catch(() => ({}))
    : Promise.resolve({});
  return loading;
}

/** Page-link key for an anchor into the generated API docs, if any. */
function apiKeyFor(anchor: HTMLAnchorElement): string | undefined {
  const start = anchor.pathname.indexOf(API_DOCS_ROOT);
  if (start < 0) {
    return undefined;
  }
  return anchor.pathname.slice(start).replace(/\.html$/, "");
}

// Anchors that never get a preview: heading `#` permalinks and the right-hand
// "On this page" outline. Both point within the current page.
const SUPPRESSED_CONTAINERS = ".header-anchor, .VPDocAsideOutline";

/**
 * True when a hover preview must be suppressed for this anchor: it is a
 * heading permalink, lives in the aside outline, resolves to the current page
 * itself (bare `#fragment` hrefs resolve to `location.pathname`), or a
 * favorite is in hand, where a preview would cover the rows being aimed at.
 */
function suppressPreview(anchor: HTMLAnchorElement): boolean {
  return (
    anchor.closest(SUPPRESSED_CONTAINERS) !== null ||
    anchor.pathname === window.location.pathname ||
    document.querySelector(".favorites-drag-card") !== null
  );
}

function ensureTooltip(): HTMLElement {
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.id = TOOLTIP_ID;
    tooltip.className = "type-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("aria-hidden", "true");
    document.body.appendChild(tooltip);
  }
  return tooltip;
}

function show(anchor: HTMLAnchorElement, entry: TypeSummary): void {
  const el = ensureTooltip();
  el.replaceChildren();
  const head = document.createElement("div");
  head.className = "type-tooltip-head";
  const name = document.createElement("strong");
  name.className = entry.deprecated === true ? "type-tooltip-name type-tooltip-name-deprecated" : "type-tooltip-name";
  name.textContent = entry.name;
  const kind = document.createElement("span");
  const kindKey = entry.kind.toLowerCase();
  const paletteClass = entry.level
    ? `type-tooltip-kind-${entry.level.toLowerCase()}`
    : TOOLTIP_KIND_PALETTES.has(kindKey)
      ? `type-tooltip-kind-${kindKey}`
      : undefined;
  kind.className = ["type-tooltip-kind", paletteClass].filter(Boolean).join(" ");
  kind.textContent = entry.label ?? entry.kind;
  head.append(name, kind);
  if (entry.deprecated === true) {
    const deprecated = document.createElement("span");
    deprecated.className = "type-tooltip-deprecated";
    deprecated.textContent = "Deprecated";
    head.append(deprecated);
  }
  el.append(head);
  if (entry.summary) {
    const summary = document.createElement("p");
    summary.className = "type-tooltip-summary";
    summary.textContent = entry.summary;
    el.append(summary);
  }

  place(anchor);
  el.setAttribute("aria-hidden", "false");
  anchor.setAttribute("aria-describedby", TOOLTIP_ID);
}

/** Position the tooltip below `anchor`, kept inside the viewport horizontally. */
function place(anchor: HTMLAnchorElement): void {
  const el = ensureTooltip();
  const rect = anchor.getBoundingClientRect();
  el.style.top = `${rect.bottom + 8}px`;
  el.style.left = "0px"; // reset before measuring width
  const width = el.offsetWidth;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  el.style.left = `${left}px`;
}

function endFocusScroll(): void {
  clearTimeout(focusScrollTimer);
  focusScrollTimer = undefined;
}

/** Open the window in which scrolls come from the focus move, not the reader. */
function startFocusScroll(): void {
  clearTimeout(focusScrollTimer);
  focusScrollTimer = setTimeout(endFocusScroll, FOCUS_SCROLL_MS);
}

function hide(): void {
  endFocusScroll();
  currentAnchor?.removeAttribute("aria-describedby");
  currentAnchor = undefined;
  tooltip?.setAttribute("aria-hidden", "true");
}

function handleEnter(event: Event): void {
  const target = event.target as Element | null;
  const anchor = target?.closest?.("a");
  if (!anchor || anchor === currentAnchor) {
    return;
  }
  const key = suppressPreview(anchor) ? undefined : apiKeyFor(anchor);
  if (!key) {
    hide();
    return;
  }
  endFocusScroll();
  currentAnchor = anchor;
  void loadSummaries().then((summaries) => {
    const entry = summaries[key];
    if (entry && currentAnchor === anchor && anchor.isConnected) {
      show(anchor, entry);
    }
  });
}

// Focusing a link outside the viewport scrolls it into view, and the `scroll` event fires after `focusin`. The
// browser has already moved the page by then, so the link's position cannot tell whether that event is coming.
function handleFocus(event: Event): void {
  const previous = currentAnchor;
  handleEnter(event);
  if (currentAnchor && currentAnchor !== previous) {
    startFocusScroll();
  }
}

function handleLeave(event: Event): void {
  const target = event.target as Element | null;
  if (currentAnchor && target?.closest?.("a") === currentAnchor) {
    hide();
  }
}

// Hide on scroll, but only when the scrolled element can displace the tooltip's
// anchor: the document itself, or an ancestor of the anchor. The sidebar is an
// independent scroller whose scroll never moves a hovered content link. A scroll within
// FOCUS_SCROLL_MS of focus moving to a new link moves the tooltip with the link instead.
function handleScroll(event: Event): void {
  const target = event.target as Node | null;
  if (
    !currentAnchor ||
    !target ||
    !(target instanceof Element) ||
    target.contains(currentAnchor)
  ) {
    if (currentAnchor && focusScrollTimer !== undefined) {
      if (tooltip?.getAttribute("aria-hidden") === "false") {
        place(currentAnchor);
      }
      return;
    }
    hide();
  }
}

// Escape dismisses an open tooltip and leaves focus where it is.
function handleKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && currentAnchor) {
    hide();
  }
}

// A view that takes the pointer for a gesture of its own says so, and an open
// tooltip closes: the pointer may never leave the anchor it opened on.
function handleDismiss(): void {
  hide();
}

/**
 * Install delegated hover/focus tooltip handlers (client only). `asset` is the
 * hashed type-summary filename from themeConfig; empty means no tooltips.
 */
export function installTypeTooltips(asset: string): void {
  if (typeof window === "undefined") {
    return;
  }
  summariesAsset = asset;
  document.addEventListener("mouseover", handleEnter, { passive: true });
  document.addEventListener("focusin", handleFocus);
  document.addEventListener("mouseout", handleLeave, { passive: true });
  document.addEventListener("focusout", handleLeave);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener(TOOLTIP_DISMISS_EVENT, handleDismiss);
  window.addEventListener("scroll", handleScroll, { passive: true, capture: true });
}
