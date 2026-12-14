# Explorer Preview: A Full-Width Drawer Below 600px, With A Close Button

## Status

Accepted. *The drawer from 600px, the list widths and the Views row are superseded — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer holds the 48px rail, is up to 368px wide from 600px, and the close button sits at the end of the view's name row.* *The button's place, name and focus handover are superseded: it is Close Explorer at the bottom of the rail below 960px ([close button in the rail](./2026-12-11-explorer-close-in-rail.md)). Closing and the covered page stand; the Tab wrap stands with its first control now the Favorites rail button. The Favorites view and Forced colors paragraphs no longer apply: the positioned header and the button's forced-colors rule are removed. The Focus and scrolling paragraph is superseded too: a rail button is always focused with `preventScroll`, and only the rail scrolls to show it. The close button no longer appears or goes at 600px: it has its box up to 959px.*

## Context

Below 960px the sidebar is a drawer. Its width is VitePress's own: `calc(100vw - 64px)`, capped at 320px. On a 375px
phone it is 311px wide and leaves a 64px strip of dimmed page on the right. With the Explorer preview on and its
[16px gutters](./2026-12-05-explorer-sidebar-gutters.md), the list column is 279px there.

That strip costs rows and gives little back. A measurement on real docgen data (8,564 Services rows and 9,580
Packages rows, every group expanded, a row counted as wrapped when its name is taller than 1.5 lines) found 17.6% of
the Services rows and 19.3% of the Packages rows on a second line at 375px. The page behind the strip is too narrow
to read. The strip is also the only visible way to close the drawer by pointer: the drawer has no close button, and
Escape needs a keyboard.

The wrap rates in this record come from that measurement, taken before this change was written. No test asserts them:
they need the full site, and the browser tests run on a small fixture.

## Decision

With the preview on, the drawer is the full viewport width below 600px and gets a close button. Every layout rule
keys on `html[data-explorer-preview="on"]` in `explorer-preview.css`. The button's base `display: none` and its
forced-colors ink are unkeyed, since the button renders only with the preview on.

- **Width.** Inside `@media (max-width: 599px)`, `.VPSidebar` has `width: 100vw` and `max-width: none`. It covers the
  page and VitePress's backdrop. At 375px the list column is 343px.
  *Superseded under a page push — see [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md):
  below 600px the drawer runs from the page's left edge to the window's right edge.*
- **The 600px line.** The site and VitePress split at 768px and 960px; 600px is new. The 320px cap already holds from
  390px, so the strip grows with the viewport: at 600px it is 280px, wide enough that the drawer reads as a sheet over
  a visible page, and a tap there closes it. Below that the strip is mostly cost. From 600px up nothing changes, which
  includes phones in landscape.
- **Close button.** `ExplorerCloseButton.vue` is the first child of `.sidebar-header`. It renders under the same
  condition as the Views button and shows only below 600px while `.VPSidebar` has `open`; everywhere else it is
  `display: none`, so it has no box and is not a Tab stop. It is a 20px Lucide `x` (the existing `glyph-clear` mask)
  in `--vp-c-text-1`, with a 44px touch area from a `::before`, named `Close sidebar`, with
  `aria-controls="VPSidebarNav"`. It sits at the right end of the Views row, and the Views button is 52px narrower to
  leave a 10px gap before the touch area. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*
- **Closing.** VitePress keeps the drawer's open state in a ref inside its Layout. `useSidebar()` returns a new ref
  on every call, so a theme component cannot reach it. VitePress does close the drawer on a window `keyup` of Escape
  and then focuses the control that opened it. The button dispatches that event, so a tap, Enter and Space behave
  exactly as Escape does.
- **Focus.** Opening the drawer below 600px moves focus to the close button. The component watches the `open` class
  with a `MutationObserver`, which reports after the flush in which VitePress focuses the drawer. Below 600px Tab on
  the drawer's last control moves to the close button and Shift+Tab on the close button moves to the last control,
  because the page behind is fully covered. The drawer and its `<nav>` can hold focus without being Tab stops
  (VitePress focuses the drawer when it opens; a click between rows focuses the nav), so Shift+Tab wraps from
  anything at or before the close button, and Tab from anything at or after the last control. From 600px up Tab
  leaves the drawer as before.
- **Covered page.** While the drawer is open below 600px, every child of VitePress's `.Layout` but the drawer is
  `inert`: the skip link, the nav bar, the local nav, the page and the footer. They leave the accessibility tree and
  the focus order, so a screen reader's swipe or virtual cursor stays in the drawer, as Tab does. The Tab wrap stays
  as the fallback. The component sets `inert` when the `open` class or the 600px media query changes, and gives back
  only the elements it made inert. VitePress focuses a control behind the drawer in the step that closes it: the
  Menu button on the Escape release, the skip link's target on a route change. The drawer still has `open` then, so
  the page is given back first, from a capture `keyup` listener at the window and a synchronous route watcher. If
  the Escape release was stopped and the drawer stays open (the Filter settings sheet closed), the
  page is inert again one task later. The Filter settings sheet and the search dialog are teleported to `<body>`,
  outside the layout, and stay live.
- **Focus and scrolling.** The header is pinned in every view but Favorites. A button that is in view is focused with
  `preventScroll`: it sits inside the list's scroll padding, so the browser would otherwise scroll the list to clear
  it and move the current page's row out of view. In the Favorites view the header scrolls with the list; a button
  that has scrolled away is focused without `preventScroll`, so the browser brings it back into view.
- **Crossing 600px.** From 600px up the button has no box. If the viewport widens past 599px while the button holds
  focus (a phone rotated to landscape), focus moves to the Views button, so the reader keeps a place in the open
  drawer. If the viewport narrows below 600px with the drawer open, the drawer comes to cover the page: focus that
  is on the page, or on the drawer itself and not on a control in it, moves to the close button, as it does when
  the drawer opens at that width. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone; widening past 599px moves focus to the selected view button of the rail.*
- **Rail.** The unfolded rail's scrim covers the button and the header is `inert`, so the button cannot be tapped or
  focused. Escape folds the rail first; a second Escape closes the drawer. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*
- **Favorites view.** There the header is `position: static`, so below 600px it is `position: relative` and the
  button anchors to it as in the other views.
- **Forced colors.** The glyph joins the preview's mask icons that paint in `ButtonText`, and the button's color is
  `ButtonText`. The focus ring is an outline and stays.
- **Unchanged.** The slide transition, the 16px gutters, row heights and 44px hit areas, the Filter settings sheet,
  the rail, scroll lock, closing on a route change, and the drawer with the preview off (its strip, no close button).

## Consequences

- At 375px the list column grows from 279px to 343px. For that width the measurement gives 6.7% (Services) and 7.4%
  (Packages) of the rows wrapped, down from 17.6% and 19.3%. At 320px the rates drop from 38.0% and 42.2% to 15.3%
  and 16.8%.
- The drawer's width steps at 600px: 599px wide at 599px, 320px wide at 600px. A reader who rotates a phone or
  resizes across the line sees the drawer change width and the close button appear or go.
- The close relies on VitePress closing the drawer on an Escape `keyup` at the window. If a VitePress upgrade changes
  that listener, the button stops closing the drawer; a browser test covers Enter, Space and a tap.
- Below 600px the drawer now holds keyboard focus until it is closed, and the page behind it is inert for assistive
  technology too. With the preview off, and from 600px up, focus can still leave the open drawer for the page, as in
  stock VitePress.
- The inert set is the drawer's siblings in `.Layout`. A VitePress upgrade that moves the drawer, or that changes
  when it focuses the Menu button or the skip link's target, needs the same check as the close does; a browser test
  covers each close path and the route change.
- The Views button is 291px wide at 375px, 52px short of the list column. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*
- Swipe gestures and the system back gesture still do not close the drawer.
- The gutters ADR's 279px list column at 375px, and the drawer width it left unchanged, are superseded by this record
  below 600px with the preview on.
