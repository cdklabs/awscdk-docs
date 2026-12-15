# Explorer Icons-Only Rail

## Status

Accepted. Supersedes the desktop rail's sizes in
[Explorer preview rail](./2026-11-26-explorer-preview-rail.md),
[sidebar gutters](./2026-12-05-explorer-sidebar-gutters.md),
[collapse the list column](./2026-12-05-explorer-collapse-list-column.md) and
[rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md), the desktop rail's height in
[Packages view](./2026-12-03-explorer-packages-view.md), and the title lane's width and the
version badge's band in [navbar, footer, and layout](./2026-10-15-navbar-footer-and-layout.md). The drawer
below 960px is unchanged. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer shows this 48px rail
too, beside the list.*

## Context

With the Explorer preview on, the rail was 72px wide at every width: each button showed a 20px icon over an
11px label. A reader who knows the four views by their icons paid 24px of page width on every API page for
words they no longer read. Below 960px the rail is a drawer behind the Views button. There the labels cost no
page width, and a touch screen has no hover to show a name another way. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*

## Decision

- **Icons only from 960px.** The rail is 48px wide with its 1px border. The four view buttons and the
  collapse toggle are 40 x 40px with an 8px radius, 4px apart and 4px from the left edge, where the selected
  marker and the focus ring sit. The 20px Lucide icons are the ones the rail had. The separator above the
  toggle is 32px wide. No setting brings the labels back.
- **Names.** Each view's label stays in its button as the accessible name, clipped to one pixel. It is not
  `display: none`, which would take it out of the name. The toggle keeps its `aria-label` (`Collapse sidebar`,
  `Expand sidebar`) and `aria-expanded`, and the views keep `aria-pressed`. No button has a `title`: the
  browser would show a second tooltip of its own, late and not on keyboard focus.
- **Hit area.** Each button's hit area is 44 x 44px: a pseudo-element reaches 2px past the button on every
  side, so the 4px gaps belong to the buttons.
- **What moves with it.** `--vp-sidebar-width`, and so the sidebar and the title lane, is 368px. The list
  column keeps 288px between 16px gutters and starts at x=64, or x=80 in forced colors, where the rail
  reserves a scrollbar gutter. Collapsed, the page starts at 48px and the footer pads 72px. At 1280px the
  content column starts at x=432 and is 528px wide with the list shown, and starts at x=192 collapsed. The
  sidebar, the list's start and the collapsed padding each change by 24px at every width. The content column
  moves 24px while it is under its cap, and 12px once it is at its cap and centered: from 1536px with the
  list shown, and at every collapsed width. These x positions hold with no push; under a page push they are
  measured from the page's left edge instead (see [fixed layout follows the page
  offset](./2026-12-07-fixed-layout-follows-page-offset.md)).
- **The version badge's band.** The badge is hidden in the top bar from 960px to 1111px with the preview on.
  It was 960px to 1135px for the 392px lane. Measured on the browser-test build with the badge forced to
  show: below 1105px the last language tab comes closer than 8px to the search, down to 1.3px at 960px; the
  gear keeps its 32px inset either way. The band ends 24px earlier, the width the lane gave back. *Under a page
  push the band follows the bar's width, not the window's, and also covers bars of 768–959px; see [fixed layout
  follows the page offset](./2026-12-07-fixed-layout-follows-page-offset.md).*
- **Tab padding from 1280px.** The rule that set the language tabs' side padding to 12px from 1280px to
  1295px with the preview on is gone. It kept the tabs 8px from the search where the search gains its
  label. With the 368px lane the tabs keep 18.5px there with their full 14px of padding, measured at 1280px,
  the tightest width of that band.
- **Tooltip.** Hovering a rail button shows its name after 400ms; keyboard focus (`:focus-visible`) shows
  it at once. It hides when the pointer leaves and on blur. It holds the name only: `Services`,
  `Framework`, `Packages`, `Favorites`, and `Collapse sidebar` or `Expand sidebar`. Each button has its own
  tooltip, the element after it, with `popover="hint"` and `role="tooltip"`. The button shows it with
  `showPopover()` and hides it with `hidePopover()`. When it shows, the component places it from the
  button's box: right of the button with an 8px gap and centered on it, so it never covers the button and
  lies over the list column.
- **The browser does the rest.** A hint popover is drawn in the top layer, so the rail's scroll box does not
  clip it. The browser keeps one hint open at a time, and it closes an open one on Escape and on a press
  elsewhere. The page has no Escape listener for the tooltip: the key also reaches whatever else listens for
  it, such as the filter or an open menu, as it does with no tooltip open.
- **Hover and persist.** The gap belongs to the tooltip, so the pointer can move onto it, and back, without
  closing it (WCAG 1.4.13). Of the 8px, the first 2px are the button's hit area and stay the button's, so a
  press there reaches the button with its tooltip open; the tooltip takes the other 6px.
- **Only a hover tooltip takes the pointer.** A tooltip shown for keyboard focus has `pointer-events: none`,
  so a click on the list row or the filter under it reaches that control.
- **Browser support.** `popover="hint"` is in Chrome and Edge, and in Firefox from 149. Safari treats a
  `popover` value it does not know as a manual popover, so there the tooltip still shows and hides on hover
  and focus, and Escape closes it once Safari supports `hint`. No code covers that gap. A browser with no
  Popover API at all shows no tooltip: the CSS shows the element only while it matches `:popover-open`,
  and the component leaves an element without `showPopover` alone. The buttons keep their names.
- **Not below 960px.** The same CSS rule applies from 960px only, so a tooltip that is open when the window
  narrows is not shown in the drawer's range. *Superseded for Close Explorer — see
  [close button in the rail](./2026-12-11-explorer-close-in-rail.md): that button has its box below 960px only,
  so its tooltip shows there and never from 960px.* *Also superseded for Locate current page — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): it has a box at every width and shows its tooltip in the drawer too.*
- **Not announced, not on a tap.** The tooltip is `aria-hidden`: the button's accessible name already says
  the same. The hover tooltip needs a device that can hover (`(hover: hover) and (pointer: fine)`), so a tap
  on a touch screen shows none. The focus tooltip needs only 960px of width: `:focus-visible` holds for a key
  press and not for a tap, so a keyboard on a touch-first device still gets the name. The drawer never shows
  either. *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md):
  no row names it, so it shows its tooltip below 960px, on hover with a fine pointer and on keyboard focus.* *Also superseded for Locate current page — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): its tooltip shows in the drawer on hover with a fine pointer and on keyboard focus.*
- **Placed once.** The tooltip's place comes from its button's box at the moment it shows. Focusing a
  button that was scrolled away scrolls it into view first, so its tooltip sits beside it. A scroll of the
  rail or a resize of the window while a tooltip shows does not move it; the next hover or focus places it
  again.
- **Look.** 13px, weight 600, 20px line height, 4px by 8px padding, 6px radius, the page's text color as
  its background and the page's background as its text, an 8px arrow on its left edge and a soft shadow. In
  forced colors, where the fill and the shadow are dropped, a transparent outline gives it an edge.
- **Short viewports.** The desktop rail needs 245px, so it fits down to 309px of viewport height and
  scrolls below that. The step that shrinks the buttons to 46px below 400px of height now applies to the
  drawer only. *Superseded for the heights — see [rail order](./2026-12-07-explorer-rail-order.md): with
  the divider under Favorites the desktop rail needs 258px, or 250px below 400px of height, and fits down
  to 314px.* *Superseded again — see [Related view](./2026-12-08-explorer-related-view.md): with five views the desktop rail needs 302px, or 294px below 400px of height, and fits down to 358px.* *Superseded again — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views, with Locate current page, the rail needs 350px, or 342px below 400px of height; the desktop rail fits down to 414px and the drawer's down to 342px; in Favorites and Related it still needs 302px, or 294px.* *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the 46px step is gone; the drawer shows the 40px buttons and needs 245px, or 237px below 400px of height.* *Superseded again for the drawer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): with Close Explorer in the bottom group the drawer rail needs 302px, or 294px below 400px of height.*
- **Rejected.** *The drawer's rule is superseded for Locate current page — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): it shows its tooltip there.* A setting to show the labels: one more control for a choice the tooltip covers. `title`
  attributes, for the reason above. Showing the tooltip in the drawer, where the labels are there and
  nothing hovers. Dismissal rules of the page's own: an Escape listener at the window that kept the key from
  everything else, and listeners that closed or moved the tooltip on a rail scroll, a window resize, a route
  change and a change of what the device can hover. They repeated what a hint popover does, or covered rare
  cases, with code and tests the rail has to carry. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer's labels are clipped too, and the row above the list names the selected view; tooltips still show from 960px only.* *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): below 960px it shows its tooltip, and the rail's width listener closes an open one when the window widens to 960px.*

## Consequences

- With the preview on, every API page gains 24px of width for the page, at every width from 960px.
- A reader new to the rail sees no words on it until they hover or focus a button. The drawer below 960px
  keeps its labels. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer shows the icons-only rail and names
  the selected view in a row above the list.*
- On a window 960px wide or more whose device cannot hover, such as a tablet in landscape, a reader who
  only taps sees neither labels nor tooltips; the names reach assistive technology, and a keyboard shows
  them on focus.
- Escape closes an open tooltip where the browser supports hint popovers, and the same press still does
  what it does elsewhere on the page: with the pointer resting on a rail button, one Escape in the filter
  closes the tooltip and clears the filter. A rule that Escape closes the tooltip and nothing else would
  need the window listener this record rejects.
- In Safari, which treats `hint` as a manual popover, Escape does not close the tooltip, a focus tooltip
  stays over the list until focus moves, and a hover tooltip and a focus tooltip on different buttons can
  both be open.
- Each rail button has a `role="tooltip"` element in the page, open or not, so a test that counts tooltips
  has to leave the rail's closed ones out.
- The rail still renders only while the Explorer preview is on.
- Browser tests hold the sizes above, the hit area, the names, the tooltip on hover and on keyboard focus,
  its 400ms wait, its place and look, Escape closing it, the collapsed toggle's tooltip, the touch cases and
  the unchanged drawer. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer tests check the one pane.*
