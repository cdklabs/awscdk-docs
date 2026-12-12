# Focus Mode Below 960px: The Rail Stays And The List Pushes The Page

## Status

Accepted. Amends, for focus mode only, the Explorer paragraph and the out-of-scope line of
[Focus mode](./2026-12-08-focus-mode.md), the closed drawer, Switching, Names and Explorer button paragraphs of
[one pane for the phone drawer](./2026-12-09-explorer-one-pane-drawer.md), and the "desktop only" scope of the
collapsed layout, of the selected view button's `aria-expanded` and of the ignored Undo shortcut ("While
collapsed") in [collapse the list column](./2026-12-05-explorer-collapse-list-column.md), with its Phones bullet
and its out-of-scope line on collapsing by viewport width. Amends the "Not below
960px" and "Not announced, not on a tap" bullets and the Rejected bullet of
[icons-only rail](./2026-12-07-explorer-icons-only-rail.md), which keep rail tooltips to 960px and wider, and the
Enter-to-jump paragraph of [search and filter](./2026-10-15-search-and-filter.md), which returns focus to the
filter only from 960px. Amends the Width bullet of
[a full-width drawer below 600px](./2026-12-05-explorer-drawer-full-width.md), whose query ended at 599px.

## Context

From 960px focus mode hides the top bar and the footer, collapses the Explorer list to its rail, keeps the rail,
and pushes the content when the list opens. Below 960px the rail is part of the drawer, so the same switch gave a
different layout there. With the list closed nothing on the page showed the Explorer's views and the content
started at x = 0. Opening the Explorer put the drawer over the content: 368px of a 768px window next to a dimmed
scrim, and the whole of a 375px window.

## Decision

- **The rail stays.** In focus mode below 960px the 48px rail is at the window's left edge from top to bottom while
  the list is closed, with the five view buttons in the drawer's order and no collapse toggle. The page, the "On
  this page" bar and the Focus mode strip start at x = 48, as they do beside the collapsed list from 960px. In
  forced colors the rail is wider by its scrollbar gutter. The local bar's button and the title's permalink would
  lie under it, so there they start at x = 64, the width the drawer's list allows the rail. From 768px the title's
  permalink is pulled 36.5px left of a title that starts 32px from the rail or the shown list, so in focus mode it
  is pinned to those 32px and starts at their edge, not 4.5px under it.
- **From 600px the list is a column.** Shown, it sits beside the rail in the 368px sidebar and the page starts at
  x = 368. It is the collapsed state of the desktop list (`data-explorer-collapsed`) that shows and hides it, and as
  from 960px nothing of it is stored in focus mode. The local bar's Explorer button shows and hides the column and
  says which through `aria-expanded`. A rail view button opens the list on that view, and the selected view button
  closes it and carries `aria-expanded`, as on the desktop rail. The column has no scrim and no shadow, and the page
  beside it scrolls.
- **Why the column is not VitePress's drawer.** An open drawer locks the page's scroll and takes focus. Without the
  scrim, which would dim the page the reader wants to read, a touch screen has nothing to close it by. The column
  needs neither: the reader reads and scrolls the page beside the list and closes the list with the control that
  opened it.
- **Below 600px the list is the drawer.** A 368px column would leave the page 7px of a 375px window. So the Explorer
  button, or a rail view button, opens the drawer, which covers the window beside the rail as it does outside focus
  mode: full width, the close button in the first row, focus on the close button and the page `inert`. The close
  button, Escape or a link in the list returns to the page with the rail. A rail view button pressed while the
  drawer is closed opens it on that view, and Escape then returns focus to that button. The rail has a part in
  showing the list here, so the selected view button says through `aria-expanded` whether the drawer is open, and a
  screen reader hears the list closed on the button focus returns to. In the open drawer a press on another view
  switches the list, and a press on the selected view closes the drawer, as it collapses the column from 600px: a
  button that says "expanded" has to close what it opened. Focus stays on that button, beside the page.
- **Opening the drawer from the rail.** VitePress keeps the drawer's open state in a ref of its Layout that nothing
  exports. `ApiLocalNav.vue` holds the event the Layout opens the drawer on and registers it in
  `explorer-drawer.ts`, where the rail calls it. A press on the backdrop closes the drawer without moving focus.
- **Names on the rail.** While the drawer is not open, the rail's buttons show their hover and keyboard-focus
  tooltips as from 960px. That covers the rail alone beside the page, where no row names the views, and the list as
  a column from 600px, where the rail works as it does from 960px. The open drawer names the view in its top row and
  shows none, as outside focus mode. Escape returns focus to the rail button that opened the drawer in the same step
  that closes it, so the button reads whether tooltips show one render later and shows its name.
- **Crossing 600px.** A list that is shown stays shown when the window crosses 600px, for example when a phone is
  turned: the column becomes the open drawer and the open drawer becomes the column. Focus keeps its place. Narrowing,
  a control in the list that had focus gets it back once the drawer has opened. Closing that drawer hides the list,
  so focus then goes to the selected view button and not back to the hidden control. Widening, focus on the
  drawer's close button, which has no box from 600px, moves to the selected view button before the drawer closes.
  One exception:
  narrowing while focus is on the page itself, on a link or a member's permalink, opens no drawer. The drawer would
  cover the page the reader is on, take focus and make the page `inert`, so the list closes to the rail and focus
  stays where it is.
- **The Undo offer in Favorites.** A removed favorite's Undo toast and its shortcut are withdrawn when the list
  column collapses, since the toast is hidden with it. Narrowing past 600px turns the collapsed state on to carry
  the shown column into the open drawer, and the offer stays: the list and its toast are still in front of the
  reader. Beside a collapsed column the shortcut is ignored, also when that column was a closed drawer before.
- **Reorder mode in Favorites.** Below 960px hiding the list ends Reorder mode, as closing the drawer always did.
  Where the list is a column, collapsing it ends the mode, and so does turning focus mode on over an open drawer, or
  off while the column is shown: the sidebar goes back to being the closed drawer. A list that only changes form at
  the 600px crossing stays shown, and the mode stays on. Outside focus mode a window that narrows past 960px keeps
  the mode: a touch screen turned to portrait finds it on in the drawer.
- **Turning focus mode on and off.** With the Explorer preview on, turning it on while the drawer is open closes the
  drawer, so no scrim and no scroll lock are left over the new layout. With the preview off the layout below 960px
  does not change, so an open drawer stays open. Turning it off puts the sidebar back as the closed drawer at once,
  without the drawer's slide, so a hidden list does not flash by.
- **One rule for the layout.** `explorer-list-mode.ts` says whether the list is a column: from 960px, or with the
  Explorer preview on in focus mode from 600px. The rail, the local bar's button, the filter's refocus after Enter
  and the Favorites view's Undo shortcut and Reorder mode read that one value. With the preview off, focus mode
  leaves the drawer below 960px as it is, and the value says so. A zoomed window can be a fraction of a pixel wide,
  so the script reads the very queries the CSS uses: `min-width: 960px` for the desktop column, and `min-width:
  600px` with `max-width: 959px` for the focus mode column. The drawer's side of 600px is that
  `min-width: 600px` negated, `not all and (min-width: 600px)`, in both, in the full-width drawer's rules and in
  the query its close button's script reads. So every width is on one side of 600px: the script never calls the
  list a column where the CSS shows the drawer, and at any width under 600px the drawer is full width with its
  close button, focus on it and the page inert. Between 959px and 960px neither column applies and the list is the
  drawer, as it is there outside focus mode.
- **Member rows beside the list.** With the list shown the text is 184px wide at 600px and stays under 244px up to
  659px, narrower than on a phone. The phone layout of the member rows keys on the window and stops at 641px, so
  beside the shown column the rows take it at every width up to 959px: each line stacks and its language spellings
  wrap. A member's default value is one word and can be 244px wide (`= DeduplicationScope.QUEUE`), so there it may
  wrap and breaks inside the word instead of making the page scroll sideways. A type name in the inheritance chain
  breaks inside the word too. Below 600px the rail takes 48px of the window, which leaves the text 224px at 320px,
  so both break inside the word there as well.
- **The "On this page" panel.** VitePress positions the panel 16px from the edges of the local bar, whose box still
  starts at the window's edge. In focus mode below 960px the bar's padded container is the panel's containing block
  instead, so the panel starts 16px right of the rail, or of the shown list, and neither covers it.
- **No drawer without a sidebar.** Focus mode outlives navigation, so the window can cross 600px on a page that has
  no sidebar. Nothing opens there: VitePress would show its backdrop over the whole window with no drawer on it.

## Consequences

- With focus mode off nothing changes at whole-pixel widths below 960px: the page, the closed drawer, the open
  drawer and its scrim are the ones from before, which the browser tests assert at 375, 600, 768 and 959px. One
  thing changes for every reader: the full-width drawer and its close button reach up to 600px, where they ended
  at `max-width: 599px`, so a zoomed window between 599px and 600px wide gets them.
- `ApiLocalNav.vue` now differs from VitePress's `VPLocalNav.vue` in the drawer button's click handler and
  `aria-expanded` as well as its icon and label. The unit test that compares the two names all four.
- At 600px with the list shown the text column is 184px wide. It is narrow but readable, and the button that
  showed the list hides it again.
- Out of scope: a collapse toggle below 960px, and any other change to the drawer outside focus mode.

## Alternatives considered

- **Open VitePress's drawer from 600px and hide its scrim with CSS.** The page beside the list would not scroll,
  and on a touch screen only a link in the list or a reload would close the list.
- **A column below 600px too.** It leaves the page 7px at 375px.
