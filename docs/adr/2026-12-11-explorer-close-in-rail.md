# Explorer Preview: The Drawer's Close Button Moves Into The Rail

## Status

Accepted. Supersedes the Close button, Focus and Crossing 600px paragraphs of
[full-width drawer](./2026-12-05-explorer-drawer-full-width.md) where they place the button and name the control
focus moves to, its Focus and scrolling paragraph, and the consequence that the button appears or goes at 600px.
Supersedes the Close button and Tab order paragraphs and the drawer rail's height in
[one pane for the phone drawer](./2026-12-09-explorer-one-pane-drawer.md). Amends its Names paragraph for one
button, and for the same button three rules in [icons-only rail](./2026-12-07-explorer-icons-only-rail.md): that
no tooltip shows below 960px ("Not below 960px"), that the drawer shows no tooltip ("Not announced, not on a
tap"), and, in its Rejected bullet, that the drawer shows none and that no listener closes a tooltip on a window
resize. Supersedes the drawer rail's height in that ADR's Short viewports bullet. Amends the drawer's Tab order in
[rail order](./2026-12-07-explorer-rail-order.md) and in the Keyboard bullet of
[Related view](./2026-12-08-explorer-related-view.md): Tab runs from the last view to Close Explorer, then the
filter. Supersedes the drawer rail's height in the Related view ADR's Status.

## Context

Below 960px the Explorer is a drawer with the rail at its left edge. Below 600px its close button was a bare 20px
`x` at the top right of the view's name row, away from the rail that holds the drawer's other controls. It took 52px
from the name row, and from the Favorites heading row. From 600px to 959px the drawer had no close button: only the
dimmed page beside it, or Escape, closed it. From 960px the rail's bottom group holds the collapse toggle under a
separator, and the drawer hid that group.

## Decision

- **Close Explorer in the bottom group.** Below 960px the rail's bottom group shows a Close Explorer button in the
  place the collapse toggle takes from 960px: at the very bottom of the rail, under the same 32px separator. It is a
  40px rail button with a 20px Lucide `x` (the existing `glyph-clear` mask, stroke 2 in the 24px viewBox like every
  rail glyph) and the rail buttons' 44px hit area. It takes the toggle's quieter ink, since like the toggle it is
  not a view. It is the group's last child, so a button added before it sits above it.
- **One of the two has a box.** The toggle and Close Explorer are both in the markup. CSS shows the toggle from
  960px and Close Explorer below that; the other is `display: none`, out of the tab order and the accessibility
  tree. The rail is visible below 960px only while the drawer is open, so the button shows only then.
- **Name and tooltip.** Its accessible name is `Close Explorer`, from the clipped label the other rail buttons use,
  and it keeps `aria-controls="VPSidebarNav"`. It has the rail's `popover="hint"` tooltip. The view buttons still
  show no tooltip in the drawer, where the row above the list names the selected view. Nothing else names Close
  Explorer, so below 960px its tooltip shows on hover with a fine pointer and on keyboard focus the reader moves
  to it. Focus the drawer itself places on the button, when it opens below 600px or the window narrows below 600px
  with the drawer open, shows none: the reader did not ask for the name, the tooltip would lie over the lowest list
  rows, and a screen reader announces the name either way. The tooltip is placed from the button's box, so one asked
  for while the drawer is still sliding in waits until the drawer has come to rest. From 960px the button has no box
  and its tooltip never paints: widening the window closes an open one.
- **Closing.** Unchanged: the button dispatches the Escape release VitePress closes the drawer on, so focus returns
  to the control that opened the drawer. The dimmed page from 600px and Escape still close it too.
- **The view's name row.** It holds only the view's title and spans the list column. The `x`, the 52px reserved for
  it, the Favorites heading row's right margin and the positioned Favorites header that anchored it are removed.
- **Focus.** Opening the drawer below 600px still moves focus to the close button, now in the rail. Focusing a rail
  button never scrolls the list: while the drawer slides in, its transform makes it the fixed rail's containing
  block, so the browser would scroll the list to its top to reach the button. Only the rail scrolls, when it is too
  short to show the button.
- **Tab order.** Favorites, Services, Framework, Packages, Related, Close Explorer, then the filter and the list. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views Locate current page sits between Related and Close Explorer.*
  Below 600px, where the drawer covers the page, Tab wraps between the drawer's first control, the Favorites rail
  button, and its last one.
- **Crossing a width.** Narrowing below 600px with the drawer open still moves focus that is on the covered page to
  the close button. The button now has a box up to 959px, so focus on it stays when the window widens past 599px.
  Widening to 960px, where the button has no box, moves that focus to the selected view button.
- **Where the code lives.** `ExplorerCloseButton.vue` is removed. The rail renders the button, and
  `explorer-close.ts` holds what the component held: closing, focus on opening, the `inert` page below 600px, the
  Tab wrap and the focus handover.

## Consequences

- The rail needs the same height in the drawer as from 960px: 302px, and 294px below 400px of viewport height. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views 350px and 342px, and the drawer's rail fits down to 342px.* The
  drawer's rail has no nav bar above it, so it fits down to 294px of viewport height and scrolls below that. On a
  1280x1024 screen at 400% zoom (320x256) the five views fit and Close Explorer is reached by scrolling the rail.
  Opening the drawer there focuses the button, so the rail starts scrolled to it.
- From 600px to 959px the drawer gains a visible close control and one more Tab stop.
- Below 600px the focus placed on Close Explorer when the drawer opens sits on the rail's last control. Forward Tab
  from there goes to the filter and the list; the five views are reached with Shift+Tab, Related first, or through
  the wrap after the last list row. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views Shift+Tab reaches Locate current page first, then Related.* With the button in the name row it came first, and Tab from it ran through the
  views. The Tab order follows the rail from top to bottom, so the button's place decides it.
- Below 600px a drawer opened from the keyboard focuses Close Explorer with no tooltip: a sighted keyboard reader
  sees the focus ring on the `x` and gets the name by moving focus away and back, or by hovering.
- With the tooltip open on keyboard focus, it lies 8px right of the button, over the lowest list rows. One Escape
  closes the tooltip and the drawer, and focus returns to the control that opened the drawer: the page has no
  Escape listener for the tooltip, and the key reaches whatever else listens for it
  ([icons-only rail](./2026-12-07-explorer-icons-only-rail.md)). A reader who wants the tooltip gone and the drawer
  open moves focus: Tab goes on to the filter, and the tooltip hides on blur.
- At 375px the name row is 295px wide, 52px wider than before, so longer view names and the Favorites heading row
  have the whole column.
- From 960px nothing changes: the bottom group holds the collapse toggle alone, in the same place. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): the group also holds Locate current page above the toggle.*
- Forced colors: the icon takes the rail icons' system ink, and the rules for the old button are gone.

## Alternatives considered

- **Keep the `x` in the name row and add a rail button from 600px.** Two close controls below 600px, and the name
  row stays 52px short.
- **Show the rail button only below 600px.** From 600px to 959px a keyboard or switch user would still have only
  Escape, and the bottom of the rail would be empty there.
- **Place the opening focus on the selected view button below 600px.** Forward Tab would run through the remaining
  views to Close Explorer. But the drawer covers the page there, and the full-width drawer ADR moves focus to the
  way out; a screen reader would land on a view and not on the control that closes what just covered the page.
- **Escape closes only the tooltip while it is open.** It needs a listener at the window that keeps the key from
  VitePress, which the icons-only rail ADR rejects for the rail's tooltips, and closing the drawer would take two
  presses whenever the button has keyboard focus.
- **Show the tooltip on hover only below 960px.** A keyboard user would get no visible name for a button that shows
  an icon alone.
