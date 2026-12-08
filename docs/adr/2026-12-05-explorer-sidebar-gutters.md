# Explorer Preview: 16px Sidebar Gutters, A 288px List Column

## Status

Accepted

## Context

With the Explorer preview on, the sidebar is 392px wide: the 72px rail, a 32px gutter, a 256px list column and 32px of
right padding. The [rail ADR](./2026-11-26-explorer-preview-rail.md) chose those paddings so the tree kept the 256px it
has with the preview off, and left final widths to later work. Both 32px paddings are empty. The rail's own border
already separates it from the list, and nothing sits in the right padding.

The list pays for them in rows. A measurement on real docgen data (9,631 Packages rows and 8,564 Services rows), with
the preview on and every group expanded, found 27.6% of the Packages rows and 24.5% of the Services rows wrapped onto a
second line at 1280px. In the phone drawer at 375px, where the list is 247px wide, 31.0% and 27.6% wrapped.

The wrap rates in this record all come from that measurement, for list columns of 256px, 288px and 296px at 1280px and
of 247px and 279px in the drawer. It was taken before this change was written. The rates were not measured again on the
change itself, and no test asserts them: they need the full site, and the browser tests run on a small fixture.

## Decision

With the preview on, 16px of each padding moves into the list. Every rule keys on `html[data-explorer-preview="on"]`
in `explorer-preview.css`.

- **Desktop, 960px and up.** `.VPSidebar` has `padding-left: 88px` (the 72px rail plus 16px) and `padding-right: 16px`. *Superseded for the left padding — see [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): 64px, the 48px rail plus 16px.*
  The list column is 288px.
- **1440px and up.** The left padding is `calc(max(16px, calc((100% - (var(--vp-layout-max-width) - 64px)) / 2 - 16px))
  + 72px)`. Both the floor and the term inside it drop by 16px, so the list starts 16px after the rail's right edge at
  every width, including where the layout is centered. *Superseded — see
  [rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md): the rail is at x=0 and the left padding is
  88px at every width.* *Superseded for the figure — see
  [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): the left padding is 64px at every width.*
- **Drawer, below 960px.** `.VPSidebar` has 16px of left and right padding. Its top and bottom padding stay 32px and
  96px. At a 375px viewport the list column is 279px. *Superseded below 600px — see
  [full-width drawer](./2026-12-05-explorer-drawer-full-width.md): the drawer is the full viewport width, so the list
  column is 343px at 375px.*
- **Forced colors.** There the rail grows by its scrollbar gutter, into the gap between the rail and the list. From
  960px up the left padding keeps the earlier 32px gap (104px below 1440px), so the wider rail stays clear of the list
  and of a row's focus ring. *Superseded — see [rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md):
  104px at every width.* *Superseded for the figure — see
  [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): 80px at every width.* The right padding is 16px, and the
  list column is 272px.
- **Unchanged.** The sidebar width (392px), the rail (72px, at the same place), the page column, the top bar, the
  drawer width (*superseded below 600px — see [full-width drawer](./2026-12-05-explorer-drawer-full-width.md)*), the
  14px indent per level, the caret, tag and count columns, the row heights and the 44px phone hit areas. *Superseded
  from 960px for the sidebar, the rail and the page column — see
  [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): the sidebar is 368px, the rail is 48px, and the page
  column starts 24px further left while under its cap and 12px once capped and centered. The drawer keeps its 72px
  rail.*
- **Preview off.** The sidebar keeps the stock 32px paddings and its 256px list, in the drawer too.

## Consequences

- The list takes 73.5% of the sidebar instead of 65%, and 89.7% of the drawer instead of 79%. A name at depth 2 to 4
  has about 32 characters of room instead of 27. For a 288px list that measurement gives 16.8% (Packages) and 15.3%
  (Services) of the rows wrapped at 1280px, and for a 279px list 19.3% and 17.6% in the drawer.
- The filter input is 194px wide at 1280px, and the Filter settings button ends 16px from the sidebar's right edge.
  Every list row starts 16px further left and ends 16px further right.
- At 1920px the wide tier raises the layout width to 1920px, so the rail is back at the viewport edge and the left
  padding is 88px, as at 1280px. Above that both grow with the margin: at 2560px the rail starts at 320px and the list
  at 408px. *Superseded — see [rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md): the rail is at
  x=0 and the list at x=88 at every width.* *Superseded for the figure — see
  [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): the list is at x=64 at every width.*
- 12px gutters, a 296px list, were measured the same way: 14.8% and 13.6% of the rows wrapped at 1280px. The
  two extra points did not justify them. 16px keeps the selected row's tint clear of the rail's border and leaves room
  for a classic scrollbar, which takes its width from the list today and after.
- Widening the sidebar by 32px, to 424px, would give the same list width with the 32px paddings, but would cut the
  page body from 504px to 472px at 1280px.
- The rail ADR's left padding of 104px below 1440px, and its rule that the tree keeps a 256px content width with the
  preview on, are superseded by this record, except in forced colors, where the left padding stays as it was.
