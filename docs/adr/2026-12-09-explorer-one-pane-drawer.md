# Explorer Preview: One Pane For The Phone Drawer, And An Explorer Button

## Status

Accepted. Supersedes the drawer paragraphs of [Explorer preview rail](./2026-11-26-explorer-preview-rail.md)
(the Views button, the rail unfolded over a scrim) and of
[Explorer icons-only rail](./2026-12-07-explorer-icons-only-rail.md) (the labeled 72px drawer rail), the drawer
widths and the Views row of [full-width drawer](./2026-12-05-explorer-drawer-full-width.md), and the drawer rail's
sizes and heights in [rail order](./2026-12-07-explorer-rail-order.md) and
[Related view](./2026-12-08-explorer-related-view.md). It also supersedes the Views button where these records name
it: [sidebar navigation](./2026-10-15-sidebar-navigation.md),
[Services view](./2026-11-28-explorer-services-view.md), [Framework view](./2026-11-30-explorer-framework-view.md),
[Packages view](./2026-12-03-explorer-packages-view.md), [remove the API view](./2026-12-03-explorer-remove-api-view.md)
and [collapse the list column](./2026-12-05-explorer-collapse-list-column.md).

## Context

With the Explorer preview on, an API page below 960px opened the Explorer in two steps. The local bar's "Menu"
button opened a drawer with the list. A "Views" button at the top of the drawer then unfolded a labeled 72px rail
over the list, behind a dimmed scrim, and a press on a view folded it again. On desktop the rail and the list sit
side by side and a press switches the list in place. The drawer had its own model for the same controls: an
overlay state, a scrim, `inert` on what the rail covered, a Tab wrap inside the rail, and five ways to fold it.

## Decision

- **One pane.** Below 960px the drawer holds the desktop rail at its left edge and the list beside it. The rail is
  the same 48px column as from 960px: 40 x 40px buttons with a 44 x 44px hit area, 4px apart and 4px from the left
  edge, the 32px divider under Favorites, the selected tint and the 3px marker. It runs from the drawer's top to its
  bottom, with no shadow. The collapse toggle is not shown below 960px. While the drawer is closed, the rail is
  `visibility: hidden` once the slide-out ends, so its buttons leave the tab order and the accessibility tree:
  VitePress's closed drawer is only transparent and translated.
- **Switching.** A press on a view button switches the list in place and the drawer stays open. Below 960px the
  press leaves the stored collapsed setting of the desktop list column untouched, and the selected button carries no
  `aria-expanded`.
- **Names.** Each button keeps its name as its accessible name, clipped to one pixel, as on desktop. Hover tooltips
  keep their rule (from 960px only), except on Close Explorer, which no row names
  ([close button in the rail](./2026-12-11-explorer-close-in-rail.md)). *Also superseded for Locate current page — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): it shows its tooltip in the drawer too.* A touch screen cannot hover, so a 44px row
  at the top of the list column names
  the selected view: Services, Framework, Packages or Related, 13px, weight 700, in the navigation text color, with
  8px under it (`ExplorerViewName.vue`). *Superseded below 960px — see
  [phone tap height](./2026-12-14-phone-tap-height.md): the row is 32px.* The Favorites view has its own heading,
  `Favorites (N)`, which names it,
  so the row is left out there. Like that heading the row is an `<h2>`, so a screen reader that moves by heading
  finds the list's name in every view.
- **Widths.** The list column starts 16px right of the rail, at x = 64px, with a 16px gutter at the right edge. From
  600px to 959px the drawer is `min(100vw - 64px, 368px)`, so the list keeps the 288px it had there. Below 600px the
  drawer is already the full viewport, and the list gives up the rail's 48px: 295px at 375px, 310px at 390px. A
  drawer without the rail (a page outside the API reference) keeps its 16px gutters.
  *Superseded under a page push — see [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md):
  below 600px the drawer runs from the page's left edge to the window's right edge, and from 600px it ends at least
  64px from the window's right edge, at most 368px wide.*
- **Close button.** Below 600px it stays at the right end of the first row: the view's name row, or in Favorites the
  heading row, which leaves it the same 52px. *Superseded: the button is Close Explorer at the bottom of the rail
  below 960px, and the first row spans the column
  ([close button in the rail](./2026-12-11-explorer-close-in-rail.md)).*
- **Tab order.** The rail renders inside the pinned `.sidebar-header`, after the close button. It is
  `position: fixed`, so its place in the DOM sets only the tab order: close button, view buttons, filter. On desktop,
  where the close button has no box, the order is unchanged. Widening past 599px while the close button has
  focus moves focus to the selected view button, the next control of the header. *Superseded: the order is view
  buttons, Close Explorer, filter, and the handover happens at 960px
  ([close button in the rail](./2026-12-11-explorer-close-in-rail.md)).*
- **Removed.** The Views button (`ExplorerViewsButton.vue`), the `railOpen` state and everything that served it:
  folding on Escape, focus out, route change, widening past 959px and turning the preview off; the `inert` toggle on
  the covered controls; the Tab wrap inside the rail; the scrim; and the drawer's labeled 64 x 56px buttons, 11px
  labels, 46px short-viewport step and `display: none`. Escape in the drawer is VitePress's again: it closes the
  drawer and returns focus to the button that opened it.
- **The Explorer button.** On an API page with the preview on, the local bar's drawer button reads `Explorer` and
  shows the Lucide `compass` (20px, stroke 2, `glyph-compass` in `glyphs.css`) instead of "Menu" and its menu icon.
  VitePress renders that button in `VPLocalNav.vue` with no slot, so the component is swapped for
  `ApiLocalNav.vue` by an alias in `config.mts`, the seam the aside outline already uses. Only the button's icon and
  label differ; the rest is the default theme's markup and styles. Like every Explorer control it switches after
  mount, so the server render and the first client render agree on "Menu". Other pages, and every page with the
  preview off, keep "Menu".

## Consequences

- The drawer and the desktop sidebar share one model of the rail, and about 150 lines of fold and focus handling
  are gone. A reader switches views with one tap and sees the result beside the rail.
- Below 600px the list is 48px narrower than before, so more long names wrap there. From 600px it keeps its width.
- The drawer's rail needs 245px of height, and 237px below 400px of viewport height, where the divider keeps 4px
  above and below. That fits a 1280x1024 screen at 400% zoom (320x256). On a 1920x1080 screen at 500% zoom
  (384x216) the rail scrolls, as the desktop rail does below 358px, and a focused button scrolls into view.
  *Superseded: with Close Explorer the drawer's rail needs 302px, and 294px below 400px of height. At 320x256 the
  five views still fit, and the rail scrolls to reach Close Explorer
  ([close button in the rail](./2026-12-11-explorer-close-in-rail.md)).* *Superseded again — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views the drawer's rail needs 350px, or 342px below 400px of height, and the desktop rail fits down to 414px.*
- Removing the preview also deletes `ApiLocalNav.vue` with its alias in `config.mts`, `ExplorerViewName.vue` with
  its slot in `index.ts`, and `glyph-compass`.
- `ApiLocalNav.vue` copies VitePress 1.6's `VPLocalNav.vue`. A VitePress upgrade that changes that component needs
  the same change in the copy.

## Alternatives considered

- **Keep the flyout and only restyle it.** It keeps the two-step flow and the overlay state the desktop rail does
  not have.
- **Patch the "Menu" button's DOM from a component.** VitePress re-renders the local bar on scroll and on route
  changes, so a patched label or icon can be undone, and the accessible name would depend on that patch running.
- **Label the button through CSS generated content.** Generated text is not reliably part of the accessible name.
