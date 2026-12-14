# Explorer Rail Order: Favorites First, Then A Divider

## Status

Accepted. *The drawer rail's sizes, heights and Tab wrap are superseded — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer shows the 48px desktop rail, and Tab runs from the last view to the filter.* *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): Tab runs from the last view to Close Explorer, then the filter.* Supersedes the order of the rail's views in
[Explorer preview rail](./2026-11-26-explorer-preview-rail.md),
[Services view](./2026-11-28-explorer-services-view.md),
[Framework view](./2026-11-30-explorer-framework-view.md),
[Packages view](./2026-12-03-explorer-packages-view.md) and
[remove the API view](./2026-12-03-explorer-remove-api-view.md), and the heights and positions the rail needs
in [Packages view](./2026-12-03-explorer-packages-view.md),
[remove the API view](./2026-12-03-explorer-remove-api-view.md),
[collapse the list column](./2026-12-05-explorer-collapse-list-column.md) and
[icons-only rail](./2026-12-07-explorer-icons-only-rail.md). The sizes, icons, names, tooltips and colors of
the rail are unchanged.

## Context

With the Explorer preview on, the rail listed its views in the order they were built: Services, Framework,
Packages, Favorites. Favorites is the view a reader returns to most, and it sat last. Nothing on the rail
told the reader's own list apart from the three views that browse the library.

## Decision

- **Order.** Top to bottom the rail reads Favorites, a divider, Services, Framework, Packages. The collapse
  toggle keeps its place at the bottom, under its own divider. The drawer below 960px shows the same order and
  has no toggle. The order comes from `EXPLORER_VIEWS` in `explorer-preview.ts`, the one table the rail and
  the phone Views button read. *Extended — see [Related view](./2026-12-08-explorer-related-view.md): Related
  follows Packages.* *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*
- **Favorites stays a view.** It keeps `aria-pressed`, the selected look and the 3px marker. Services stays
  the default view: it holds almost every page, and Favorites is empty for a reader who never starred one.
- **The divider.** One element after the Favorites button with `border-top: 1px solid var(--vp-c-divider)`,
  the same line as the one above the toggle. A border, not a background, so forced colors keep it. It is
  `aria-hidden` and is not a Tab stop.
- **Its size.** On the 48px rail it is 32px wide and stops 8px short of each edge. In the drawer's 72px rail
  it is 48px wide and centered on the buttons. The buttons sit half a pixel left of the rail's middle, beside
  its 1px border, so the line starts 11.5px from the left edge and ends 12.5px from the right. It has 8px
  above and below on both rails: the rail's gap plus a margin (4px and 4px on the 48px rail, 2px and 6px in
  the drawer). The line takes 17px between Favorites and Services.
- **Positions.** At 1280 x 800 the buttons of the 48px rail start at y=72 (Favorites), 129 (Services), 173
  (Framework) and 217 (Packages); the divider is at y=120, the lower divider at y=743 and the toggle at y=752. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views the lower divider is at y=695, Locate at y=704 and the toggle at y=752; in Favorites and Related the lower divider stays at y=743.*
  In the drawer, measured from the rail's top: 8, 81, 139 and 197, with the divider at 72. *Extended — see
  [Related view](./2026-12-08-explorer-related-view.md): Related starts at y=261 on the 48px rail and 255px
  down the drawer's rail.*
- **Short viewports.** Below 400px of viewport height the divider keeps 4px above and below instead of 8px, on
  both rails. In the drawer the four 46px buttons and the divider then need 213px, so they still fit a 384 x
  216 viewport (a 1920 x 1080 screen at 500% zoom) without scrolling. The desktop rail needs 258px from 400px
  of height and 250px below it, so it fits down to 314px of viewport height and scrolls below that. The
  desktop margins are set by two range media queries that meet at 400px (`height >= 400px`, `height < 400px`),
  so a fractional height matches one of them. A browser without range queries reads neither: its desktop
  divider keeps the drawer's margin, 10px above and below, and its rail needs 262px at every height. The
  drawer's step uses `max-height: 399px`, which every browser reads. *Superseded for the heights — see
  [Related view](./2026-12-08-explorer-related-view.md): with five views the drawer's rail needs 261px below
  400px of viewport height and scrolls at 384 x 216, and the desktop rail needs 302px, or 294px, and fits down
  to 358px; without range queries it needs 306px.* *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views the rail needs 350px, or 342px below 400px of viewport height, and fits down to 414px; without range queries it needs 354px.*
- **Keyboard.** Tab follows the screen: Favorites, Services, Framework, Packages, then the toggle. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views Locate current page sits between Related and the toggle.* In the
  drawer Tab wraps from Packages to Favorites and Shift+Tab the other way. *Extended — see [Related
  view](./2026-12-08-explorer-related-view.md): Related comes before the toggle, and the drawer wraps from
  Related to Favorites.* *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer's rail has no Tab wrap; Tab runs from the last view to the filter.* *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): Tab runs from the last view to Close Explorer, then the filter.*
- **No badges.** No rail button shows a badge or a count, in any view and with or without a typed filter.
  Favorites shows no total. The rail stays a set of icons.
- **A later view.** A view that browses the library takes the slot after Packages, so the four buttons above
  it do not move when it arrives. *That view is Related — see [Related
  view](./2026-12-08-explorer-related-view.md).*
- **Rejected.** A divider drawn as a pseudo-element of the Favorites button: the button's hit area and its
  focus ring would carry the line. Keeping 8px around the divider on short viewports: the drawer's four views
  would no longer fit at 384 x 216, and a rail that scrolls there hides a view. *With the fifth view the
  drawer's rail scrolls at 384 x 216 either way — see [Related view](./2026-12-08-explorer-related-view.md).*

## Consequences

- A reader who learned the old order finds Favorites at the top and the other three views one slot lower.
- The reader's own list and the views that browse the library are told apart by a line, not by words.
- The desktop rail fits down to 314px of viewport height, where it fit down to 309px. *Superseded — see
  [Related view](./2026-12-08-explorer-related-view.md): 358px with five views.*
- Browser tests hold the order, the positions on both rails, the divider's size, line and place, both
  dividers in forced colors, the Tab order and the drawer's wrap, the short-viewport spacing, and that no
  button holds anything but its icon and its name. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer's rail has no Tab wrap; Tab runs from the last view to the filter.* *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): Tab runs from the last view to Close Explorer, then the filter.*
