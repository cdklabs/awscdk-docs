# Explorer Icons-Only Rail

## Status

Accepted. Supersedes the desktop rail's sizes in
[Explorer preview rail](./2026-11-26-explorer-preview-rail.md),
[sidebar gutters](./2026-12-05-explorer-sidebar-gutters.md),
[collapse the list column](./2026-12-05-explorer-collapse-list-column.md) and
[rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md), and the title lane's width and the
version badge's band in [navbar, footer, and layout](./2026-10-15-navbar-footer-and-layout.md). The drawer
below 960px is unchanged.

## Context

With the Explorer preview on, the rail was 72px wide at every width: each button showed a 20px icon over an
11px label. A reader who knows the four views by their icons paid 24px of page width on every API page for
words they no longer read. Below 960px the rail is a drawer behind the Views button. There the labels cost no
page width, and a touch screen has no hover to show a name another way.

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
  content column starts at x=432 and is 528px wide with the list shown, and starts at x=192 collapsed. Every
  desktop width changes by the same 24px; no value depends on the window width.
- **The version badge's band.** The badge is hidden in the top bar from 960px to 1111px with the preview on.
  It was 960px to 1135px for the 392px lane. Measured on the browser-test build with the badge forced to
  show: below 1105px the last language tab comes closer than 8px to the search, down to 1.3px at 960px; the
  gear keeps its 32px inset either way. The band ends 24px earlier, the width the lane gave back.
- **Tooltip.** Hovering a rail button shows its name after 400ms; keyboard focus (`:focus-visible`) shows
  it at once. It hides when the pointer leaves, on blur and on Escape. It holds the name only: `Services`,
  `Framework`, `Packages`, `Favorites`, and `Collapse sidebar` or `Expand sidebar`. It is one element,
  `position: fixed` and outside the rail's scroll box, because the rail clips its overflow. The component
  places it from the button's box: right of the button with an 8px gap and centered on it, so it never
  covers the button and lies over the list column.
- **Hover, dismiss, persist.** The 8px gap belongs to the tooltip, so the pointer can move onto it without
  closing it. Escape closes it without moving the pointer or focus, and it stays until then or until the
  pointer or focus leaves (WCAG 1.4.13). Escape is taken in the capture phase at the window and stopped
  there, and its release is swallowed, so the press closes nothing else.
- **Not announced, not on touch.** The tooltip is `aria-hidden`: the button's accessible name already says
  the same. It needs a device that can hover (`(hover: hover) and (pointer: fine)`) and 960px of width, so
  a touch screen and the drawer never show it.
- **Look.** 13px, weight 600, 20px line height, 4px by 8px padding, 6px radius, the page's text color as
  its background and the page's background as its text, an 8px arrow on its left edge and a soft shadow. In
  forced colors, where the fill and the shadow are dropped, a transparent outline gives it an edge.
- **Short viewports.** The desktop rail needs 245px, so it fits down to 309px of viewport height and
  scrolls below that. The step that shrinks the buttons to 46px below 400px of height now applies to the
  drawer only.
- **Rejected.** A setting to show the labels: one more control for a choice the tooltip covers. `title`
  attributes, for the reason above. A tooltip inside the rail, which the rail's scroll box would clip.
  Showing the tooltip in the drawer, where the labels are there and nothing hovers.

## Consequences

- With the preview on, every API page gains 24px of width for the page, at every width from 960px.
- A reader new to the rail sees no words on it until they hover or focus a button. The drawer below 960px
  keeps its labels.
- On a window 960px wide or more whose device cannot hover, such as a tablet in landscape, the rail shows
  neither labels nor tooltips. The names reach only assistive technology there.
- The rail still renders only while the Explorer preview is on.
- The tooltip's place is computed when it opens, so scrolling the rail on a very short viewport closes it.
- Browser tests hold the sizes above, the hit area, the names, the tooltip on hover and on keyboard focus,
  Escape, the collapsed toggle's tooltip, the touch case and the unchanged drawer.
