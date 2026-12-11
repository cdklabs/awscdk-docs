# Fixed Layout Follows The Page Offset

## Status

Accepted

## Context

A browser extension that adds a side panel on the left makes room by styling `<html>` or `<body>`: `margin-left`,
`padding-left`, `width` with `margin-left`, or `position: relative; left`. The page in normal flow moves right, but the
top bar (`.VPNav` from 960px), the sidebar (`.VPSidebar`) and the Explorer rail (`.ExplorerRail`) are
`position: fixed; left: 0`. A fixed box is placed against the window, so all three stayed under the panel.

The top bar is also laid out for the window, not for the space left. VitePress's centering inset and title lane
(`.VPNavBar.has-sidebar .content` and `.title`) read `100vw` and `--vp-layout-max-width`, and the compaction steps in
`nav-controls.css` and `explorer-preview.css` are media queries at 1279px, 1111px, 1099px and 1023px. With a 550px push
in a 1580px window the bar got its 1580px layout in 1030px of space, and its right end ran 275px past the window edge.

The [rail ADR](./2026-12-06-explorer-rail-at-window-edge.md) says the rail sits at the window's left edge. That stays
true with no push.

## Decision

- **Anchor the three fixed parts to the page.** `.Layout` contains all three: the top bar and the sidebar as children,
  and the rail inside the sidebar (the `sidebar-nav-before` slot). Its left edge moves with any push on `<html>` or
  `<body>`. The rail stays fixed to the window, and so can use the anchor, only because `explorer-preview.css` sets
  `transform: none` on `.VPSidebar` from 960px with the preview on; without it the sidebar's transform would make the
  sidebar the rail's containing block. `.Layout` becomes the anchor `--page-left`, and from 960px the three parts
  take `left: anchor(left)` with `position-anchor: --page-left`; the top bar also takes `width: auto; right: 0` and keeps at least
  768px of width. The rules live in their own `page-offset.css` inside `@supports (left: anchor(left))`, so browsers
  without anchor positioning keep the window-based layout. Below 960px the sidebar and the rail are drawers and stay
  fixed to the window. *Superseded — see [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md):
  below 960px the drawer and the rail follow the page too.*
- **Lay the top bar out for its own width.** From 960px `.VPNav` is an inline-size container (`topbar`), and
  `nav-controls.css` repeats the width-dependent top bar rules as container queries: the centering inset and title lane
  (with `--bar-max` for `--vp-layout-max-width`, 1440px and 1920px), and each compaction step. Every container query is
  gated by `width <= calc(100vw - 24px)`. `100vw` includes the page scrollbar, so the container rules apply once the
  push plus the scrollbar width reaches 24px. This rests on an untested assumption: that a classic scrollbar is under
  24px. 17px is the usual width on Windows at 100% zoom; other platforms, zoom levels and custom scrollbars were not
  measured, and the headless browser tests run with no scrollbar width. On platforms whose classic scrollbar is under
  24px the gate never matches with no push and the media queries alone apply, as before. The anchoring applies at
  any push.

## Alternatives rejected

- A containing block on `<html>` or `#app` (`transform`, `contain`): the fixed parts would scroll away with the page.
- `position: sticky`: about five new rules and a change to the outline script.
- A script that measures `<html>`: it misses pushes done by a style sheet and needs a resize hook.
- Ungated container queries: they shift every breakpoint by the scrollbar width (17px for the usual classic
  scrollbar on Windows at 100% zoom) on pages with a classic scrollbar.

## Consequences

- With no push the three parts start at x=0 and the bar keeps its media-query layout.
- From 960px `.VPNav` is an inline-size container at every width, push or not, so it is the containing block of its
  fixed descendants; a fixed overlay opened from the top bar must render outside it (the search dialog is teleported
  to `<body>`). *Superseded — see [page layout follows the room](./2026-12-08-page-layout-follows-the-room.md): in
  Chromium, `.VPNav` as an inline-size container is not the containing block of its fixed descendants; a fixed child
  of it stays on the window. Firefox and Safari were not checked.*
- Under a push, the three parts start at the push. Once push plus scrollbar reaches 24px and the space left is at
  least 960px, the top bar shows the layout of a window as wide as the bar. With a classic scrollbar that is the space
  left minus the scrollbar, so under a push the breakpoints arrive early by the scrollbar width (17px for the usual
  Windows classic scrollbar). With a 17px classic scrollbar a push of about 7px already passes the gate; the browser
  tests do not cover that case separately.
- A push that leaves the bar between 768px and 959px gives it the logo-only title row of the 768–959px band, on top of
  the 960–1111px compaction (8px tab padding, no tab minimum, and the version badge hidden with the preview on), so
  the Settings gear stays inside the window. The sidebar and rail keep their desktop widths there.
- The top bar never gets narrower than 768px: under a push that leaves less, it starts under the panel by the
  difference (push + 768px − window width) and the gear stays inside the window. Up to about 105px that hides only
  the logo; past it, it reaches the language tabs (at 1024px with a 400px push, 144px hides the TS tab and half of
  the Python tab). In this band the panel covers more of the bar's controls than it did before anchoring: the
  window-anchored bar started at x=0 behind a 368px title lane (preview on), so at 1024px with a 400px push only about
  32px of the first control was covered. With wider pushes the floor covers less: at 1280px with a 600px push it
  covers 88px (the logo), where the window-anchored bar had about 232px of controls past the lane under the panel. The
  sidebar and rail still start at the push.
- With the Explorer preview off, VitePress sizes the sidebar from 1440px against the window; under a push the
  sidebar moves but keeps that width, so its right edge no longer lines up with the bar's title lane. *Superseded —
  see [page layout follows the room](./2026-12-08-page-layout-follows-the-room.md): under a push that passes the
  gate, the sidebar takes the room's width.*
- The top bar compaction rules exist twice, as media queries and as container queries, and must change together. The
  comment above each container block names the block it mirrors. `test/topbar-container.test.ts` checks that every
  compaction-tier container rule equals a media rule, that every max-width-bounded top bar media rule from 768px up
  has a container copy apart from the documented exclusions, and that `--bar-max` equals both layout max widths.
  Min-width-only top bar rules (such as the 960px and 1440px title lane rules) are not checked in that direction.
- Not covered: the content column and page outline still follow window-width media queries (*superseded — see [page
  layout follows the room](./2026-12-08-page-layout-follows-the-room.md): they follow the room under a push*);
  pushes that leave less than 768px beside the panel, where the bar keeps 768px and its left end (the logo, and past
  about 105px the first language tabs) stays under the panel; the search disc and 44px touch floors of the
  768–959px band under a push; `html { transform: … }` pushes, which turn every fixed part into a scrolling one;
  window-centered overlays such as the search modal; and print.
