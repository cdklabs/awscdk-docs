# Page Layout Follows The Room The Page Has

## Status

Accepted

## Context

A browser extension that adds a side panel on the left makes room by styling `<html>` or `<body>`: `margin-left`,
`padding-left`, or `width` with `margin-left`. Since [fixed layout follows the page
offset](./2026-12-07-fixed-layout-follows-page-offset.md), the top bar, sidebar and Explorer rail start at the page's
left edge and the top bar lays itself out for its own width. The rest of the page still sizes by the window: the
breakpoints in VitePress's `VPContent`, `VPDoc`, `VPLocalNav`, `VPSidebar` and `SiteFooter`, and the 1280px, 1440px
and 1920px blocks in `wide-layout.css`, are media queries, and the 1440px centering reads `100vw`. With a 550px push in
a 1580px window the text column was 198px and the outline sat at x=1266, outside the window, where a real 1030px
window has a 582px column, no outline column and the "On this page" bar. At 2200px with a 700px push the page got the
1920px tier and was centered for 2200px in 1500px of room.

VitePress also gives `<body>` `width: 100%`. A margin or padding push on the body then makes the page wider than the
window instead of narrower, so the room cannot be read from the page at all.

## Decision

- **Read the room from `.Layout`.** From 960px, the smallest room any block needs, `.Layout` becomes an inline-size
  container named `room`; below 960px the phone drawers and nav screen do not sit inside a size container. It is a
  normal block, so its width is the page's width: the window with no push, the space right of the push otherwise. In
  Chromium the container is not the containing block of the fixed top bar, sidebar, rail and outline; they stay
  pinned to the window after scrolling, and the `--page-left` anchor on `.Layout` keeps working. Firefox and Safari
  were not checked (Playwright's Firefox and WebKit builds could not start on the machine this was measured on), and
  the browser tests run in Chromium only. Measured in Chromium: with a 300px push and a 900px
  scroll, a `position: fixed; left: 10px; top: 200px` box placed inside `.Layout`, inside `.VPNav` and inside
  `<body>` sits at (10, 200) on the window in all three. This supersedes the [fixed layout
  ADR](./2026-12-07-fixed-layout-follows-page-offset.md)'s statement that `.VPNav`, as an inline-size container, is
  the containing block of its fixed descendants, and the matching comment in `nav-controls.css`.
- **Restate each width band for the room.** `page-room.css`, imported after `wide-layout.css` and `page-offset.css`,
  repeats the window-width page rules as container queries on `room`: below 1280px the outline column goes and the
  "On this page" bar shows; below 1440px there is no centering offset; below 1920px the stock 1440px maximum and the
  stock column widths hold; from 1440px the content, sidebar and footer are centered with `100cqw` in place of
  `100vw`; from 1920px the maximum is the wide tier's 1920px. *Later: the versions page's offsets, which followed the same bands, and the room's restatement of the no-sidebar column caps are gone; a page without a sidebar has the page frame's widths at every desktop width, which do not depend on the window, so the room restates nothing for it (see [shared page frame](./2026-12-08-shared-page-frame.md)).* *Superseded in part — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): the 1440px centering and the 1920px maximum blocks are removed with the preview-off sidebar they placed; below 1440px the room restates only the "On this page" bar's offset.*
- **Gate every block as the top bar's are.** Each container query also requires `width <= calc(100vw - 24px)`. With
  no push the container is the window less any classic scrollbar, so on platforms whose classic scrollbar is under
  24px none of the blocks match and the window's media queries alone place the page, as before.
- **Leave the Explorer preview's rules alone.** With the preview on, the sidebar, content and footer rules in
  `explorer-preview.css` do not depend on the window width, so they are not mirrored; the mirrored sidebar, content
  and footer rules apply to `html:not([data-explorer-preview="on"])` only. *Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): with no preview-off sidebar, the mirrored sidebar, content and footer rules and the `--room-max` and `--room-gutter` variables they read are removed; the room still restates the "On this page" bar's offset below 1440px.*
- **Let the body fill the space a push leaves.** `body { width: auto }` replaces VitePress's `width: 100%`. With no push
  the two give the same width; under a body margin or padding push the body, and so `.Layout`, takes the space left.
- Selectors start with `.Layout` and carry at least one class more than the scoped VitePress rule they undo (a
  class plus its `[data-v]` attribute), so they win whatever the load order: `.VPLocalNav:not(.empty)`,
  `.VPDoc .aside.aside` and `.VPDoc.has-sidebar .container` in the 1280px band, and
  `.VPLocalNav.has-sidebar.has-sidebar` in the 1440px band. The column caps carry `!important`
  because the 1920px tier's caps are `!important`. A container query adds no specificity. The rules live in
  their own file so that in `wide-layout.css` only the 1920px tier sets `--vp-layout-max-width` and only one rule
  caps prose at 784px.

## Alternatives Rejected

- Putting the blocks in `wide-layout.css`: they break the pins above, which guard the 1920px tier.
- Measuring `<html>` with a script and setting a class: it misses pushes done by a style sheet and needs a resize hook.
- Ungated container queries: they shift every breakpoint by the scrollbar width on pages with a classic scrollbar.

## Consequences

- With no push the page keeps its media-query layout; `test/e2e/page-room.spec.ts` checks at 375, 1000, 1280, 1500
  and 2200px that turning the container off and restoring `body { width: 100% }` changes no box, and at 375px that
  the sidebar drawer and nav screen open on the window after a 900px scroll.
- *Superseded for the preview-off sidebar — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): every reader has the Explorer, open or collapsed.* With the Explorer preview off, under a push of `html` margin, `body` margin, `body` padding, or `html` width with
  margin, the type page and the versions page (which has no sidebar) lay out as a real window as wide as the room, and so does the type
  page at 1580/550 with the preview on, and on and collapsed: the sidebar, content, text column, outline, "On this
  page" bar and footer boxes are equal relative to the page's left edge. After scrolling 900px the top bar, sidebar
  and outline stay in place on the window, with a push and, at 1280px, without one.
- Under a push in a window of 1280px or more, VitePress's "On this page" dropdown now shows, as in a real window of
  the room's width; it is then the reader's way to the outline. The browser spec opens it at 1580/550 and checks that
  its panel matches the real window, that Tab reaches its first link and that Escape closes it.
- The rules exist twice, as media queries and as container queries, and must change together. `test/page-room.test.ts`
  checks the gate on every block, that no block reads `100vw`, and the stock VitePress values the blocks restate, so a
  VitePress upgrade that changes them fails there.
- With a classic scrollbar the room is measured without it, so under a push a band edge arrives early by the
  scrollbar width (17px for the usual Windows classic scrollbar). The browser tests run with no scrollbar width.
- Not covered: a room below 960px in a window of 960px or more, where the phone drawer and its backdrop stay at the
  window edge; overlays centered on the window (search, filter settings, the favorites drag card, the type tooltip,
  back to top); pushes with `html { transform }` or `position: relative; left`, where the page keeps its width; pages
  without a sidebar other than the versions page; and Firefox and Safari, which were not checked.
  *Later: the pages without a sidebar share one geometry, so the exception for the versions page no longer separates them.*
