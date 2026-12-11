# Explorer Preview: The Rail Stays At The Window's Left Edge

## Status

Accepted

## Context

With the Explorer preview on, the 72px view rail is meant to sit at the left edge of the window
([rail ADR](./2026-11-26-explorer-preview-rail.md)). VitePress centers the page in `--vp-layout-max-width` (1440px, and
1920px from 1920px up). From 1440px up it widens `.VPSidebar` by the centering offset
`(100% - (var(--vp-layout-max-width) - 64px)) / 2` and pads `.VPContent.has-sidebar` by it on both sides, so the
sidebar's content starts where the centered column starts.

The rail copied that offset (`--explorer-rail-left`), the 1440px `.VPSidebar` left padding grew by it
([sidebar gutters](./2026-12-05-explorer-sidebar-gutters.md)), and the collapsed page padded by it
([collapse ADR](./2026-12-05-explorer-collapse-list-column.md)). Between 1441px and 1919px, and above 1920px, the rail
therefore floated right by `(width - 1376px) / 2 - 32px` (or `(width - 1856px) / 2 - 32px`): 48px at 1536px, 144px at
1728px, 320px at 2560px. Open, an empty strip of sidebar background showed to its left. Collapsed, the page background
showed there and the rail looked pasted onto the page. At 1440px and below, and at exactly 1920px, the offset is 0, so
the problem did not show at the widths that had been checked.

## Decision

The rail and the sidebar do not follow the centered layout. Every rule keys on `html[data-explorer-preview="on"]` in
`explorer-preview.css`.

- **The rail.** `.ExplorerRail` has `left: 0` at every width. `--explorer-rail-left` is gone.
- **Open, 1440px and up.** `.VPSidebar` is `var(--vp-sidebar-width)` (392px) wide at x=0, and its left padding is the
  88px it has from 960px (104px in forced colors), so the list column starts at x=88 and is 288px wide.
  `.VPContent.has-sidebar` pads left by the sidebar width and right by 0, so the page is centered in the space to the
  right of the sidebar, up to its caps (688px, or 992px from 1920px). The footer pads left by the sidebar width plus
  24px.
- **Collapsed, 960px and up.** `.VPContent.has-sidebar` pads left by 72px, the rail's right edge, and from 1440px right
  by 0, so the page is centered in the space right of the rail. The footer pads left by 96px. The `.VPLocalNav` rule
  stays.
  *Superseded for the sizes in the two points above — see [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): the sidebar is 368px and the list starts at x=64
  (x=80 in forced colors); collapsed, the page pads left by 48px and the footer by 72px.*
- **Unchanged.** Below 960px, forced colors apart from the removed 1440px rule, the top bar, the list column's 288px
  width and the 16px gutters. The top bar's title lane is 392px up to 1440px and at 1920px; elsewhere above 1440px it
  still follows VitePress's centering offset (536px at 1728px, with the logo at x=176), so there its lane and controls
  do not line up with the sidebar's right edge.
  *Superseded for the lane's width — see [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): the lane is 24px narrower at every width, 368px where it was
  392px.*

## Consequences

- At every desktop width, open or collapsed, the pixel at the window's left edge below the top bar is the rail.
- Open, the page column at 1536, 1728 and 2560px starts at x=492, 588 and 852; collapsed, at 332, 428 and 692. At
  1536px and wider the page column sits where it did before this change, open and collapsed; only the rail and the
  sidebar move. Collapsing still moves the column 160px left, in one reflow.
  *Superseded for the positions — see [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): open, the page column starts at x=480, 576 and 840; collapsed, at
  320, 416 and 680.*
- At 1440px and below, and at 1920px, nothing moves.
- The top bar's logo and controls still follow the centered layout. Moving them is out of scope here.
- This record supersedes the rail-position wording of the
  [collapse ADR](./2026-12-05-explorer-collapse-list-column.md) (the page padded by the rail's left edge plus 72px)
  and the 1440px-and-up left padding of the [sidebar gutters ADR](./2026-12-05-explorer-sidebar-gutters.md), with its
  consequence that the rail starts at 320px at 2560px.
- At every width (below 960px in the open drawer; see
  [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md)) the rail and the sidebar start at the
  page's left edge rather than x=0 when something pushes the page, so the window-edge statements above hold only with
  no push; see [fixed layout follows the page offset](./2026-12-07-fixed-layout-follows-page-offset.md).
