# Drawer Follows The Page Offset

## Status

Accepted

## Context

The [fixed layout ADR](./2026-12-07-fixed-layout-follows-page-offset.md) anchors the top bar, the sidebar and the
Explorer rail to the page from 960px, so they move right when a browser extension pushes the page to make room for a
side panel. Below 960px the sidebar and the rail are a drawer, and that ADR left them fixed to the window. Under a push
the first pixels of the drawer and the rail sat under the panel. Below 600px the drawer was also `100vw` wide, wider
than the room the page had, so its close button ran past the window's right edge.

Below 960px the space under the Focus mode strip was the page's own top padding: 32px below 768px and 48px from
768px. The top bar (64px) and the "On this page" bar (68px) already sit above the strip there, so the first content
line started at y = 204 or y = 220.

## Decision

- **The drawer and the rail follow the page below 960px too.** In `page-offset.css`, below 960px `.VPSidebar` and,
  in the open drawer, `.ExplorerRail` take `left: anchor(left)` with `position-anchor: --page-left`, the same rule
  they take from 960px. The closed drawer keeps VitePress's slide-out transform and `opacity: 0`, and takes
  `pointer-events: none`: under a push its slid-out box overlaps the window by the push, and it must not take taps
  there. As its transform makes it the rail's containing block, the rail keeps `left: 0` inside it and slides out
  with it. In the open drawer the rail's rule is `anchor(left, 0px)`: while the drawer still slides in it is
  transformed, the anchor cannot apply, and the fallback keeps the rail at the drawer's left edge.
  Below 600px, with the Explorer preview on, the drawer runs from that edge to the window's right edge
  (`right: 0; width: auto`) instead of being `100vw` wide. The rules stay inside `@supports (left: anchor(left))`, so
  browsers without anchor positioning keep the window-based drawer.
- **The drawer stays in the window.** Below 960px it takes `right: 64px; width: auto`, so under a push it is the
  room less 64px wide, at most VitePress's 320px (368px with the rail), and keeps the backdrop strip beside it. With no
  push its width is unchanged. Below 600px with the preview on it runs to the window's right edge instead.
- **16px under the Focus mode strip below 960px.** `focus-mode.css` sets the strip's bottom margin to 16px below
  960px (mobile first: 16px in the base and 768px rules, 48px from 960px), so with Focus mode off the first content
  line starts at y = 188 at every width from 375px to 959px. *Superseded for the numbers — see
  [phone tap height](./2026-12-14-phone-tap-height.md): the bars are 52px and 49px and the strip 32px, so the first
  content line starts at y = 149.*

## Consequences

- With no push the drawer and the rail start at x = 0 and, below 600px with the Explorer preview on, the drawer is
  full width, as before (with it off, the window less 64px, at most 320px).
- Under a push of N px the drawer and the rail start at x = N. Below 600px with the Explorer preview on the drawer is
  the window width less N wide and its close button stays inside the window. *The close button is now in the rail,
  so it is the list that stays inside the window — see
  [close button in the rail](./2026-12-11-explorer-close-in-rail.md).*
- Below 960px the content starts 16px higher below 768px and 32px higher from 768px, on every page with the strip.
- `test/e2e/drawer-page-offset.spec.ts` checks the drawer and rail boxes under `margin-left` and `width` pushes, the
  rail inside a drawer closed under a push, the preview-off drawer's right edge, and the space under the strip on a
  type page, a README page, the overview and the skills page.
- Not covered: pushes with `html { transform: … }`.
