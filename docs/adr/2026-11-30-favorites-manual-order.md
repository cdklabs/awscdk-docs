# Favorites in the Reader's Own Order

## Status
Accepted

## Context

The grouped Favorites view sorts groups A to Z with Ungrouped last and rows A
to Z by title, which
[favorites grouped by service](./2026-11-28-favorites-grouped-by-service.md)
recorded as a rule a reader can see rather than one they have to learn. It also
said manual order would be a separate feature with its own storage.

Sorting by name is a poor fit for how favorites are used. A reader keeps a
handful of pages they open daily and a long tail they keep for reference, and
the alphabet scatters the two. The same holds for groups: `AI and ML` and
`Analytics` always come first and a group the reader made lands wherever its
name falls, so the group someone works in every day can sit at the bottom.

## Decision

**The stored array is the row order.** `cdk-docs:favourites` keeps its key and
its shape; what changes is that the order of the entries is now what the view
shows, group by group. The rows of one group need not sit together in the
array, and every write keeps their order among themselves. Nothing new is
stored per row, so a favorite stays one small object.

**A new key holds the group order.** `cdk-docs:favourites:group-order` is a
JSON array of group names in display order. Ungrouped is never in it: it is
always last. A rename replaces the name in place, so the group keeps the slot
the reader gave it, and a delete removes it. A name no group answers to any
more is dropped on the next write, and a value that is not an array is rebuilt
A to Z from the groups that show, without touching the rows. The key takes the
British prefix the shipped keys already use.

**The migration runs once and moves nothing in this view.** The absence of the
order key marks favorites saved without one. The store then sorts the entries
into the order the grouped view showed for them — groups A to Z, Ungrouped
last, rows A to Z — writes the array back and writes the order. The grouped
view shows the same list it showed before, and the key's presence says the work
is done. A reader with no favorites and no groups of their own gets nothing
written at all; a reader who kept a group after unstarring everything has that
group name written, so the group they made outlives the rows.

**One insertion rule for everything the reader did not place.** A favorite
added with the page star, and a row sent somewhere by `Move to group…`, goes to
its A to Z place in that group: before the first row whose title sorts after
it, else after the last. This holds in a group the reader ordered by hand, so
there is one rule rather than two, and a group nobody has reordered stays A to
Z on its own. A new group, whether the map made it or the reader did, takes its
A to Z place in the group order. A drag, Alt and the arrows, the menu items and
the arrow buttons place things exactly where the reader aimed.

**Three ways to move, one per input.** A drag handle for the pointer, Alt with
the arrows for the keyboard, and menu items that say what the keys are. A
screen that reports no hover gets a Reorder mode instead of a handle on every
row, at any width: a row there has no hover to reveal one, a long press already
belongs to the browser's own link menu, and a tablet in landscape has no keys
to press either. A window narrower than the drawer breakpoint gets the mode
too, whatever it points with, because the head has no room there for the tools
beside the heading; such a window leaves the mode when it widens past the
breakpoint, where the handle and the keys take over. In the mode the whole row is a drag
target, not only the handle, which is a 16px column to aim at with a finger: a
pointer drags the row from the press, and a finger drags it from a press held
half a second. Touch waits because the list must stay scrollable: travel before
the half second is a scroll and the hold is dropped. A resting finger is allowed
10px, more than the 4px that arms a pointer's drag, because a hand on glass is
never quite still. The browser decides when travel is reported at all: desktop
Chromium, which the browser tests run, keeps a touch to itself until it leaves
its own 15px slop, so there it decides first, while Chrome on Android takes the
platform's touch slop, which is smaller, so the view's 10px decides. Half a
second is also Chromium's own long-press time, which is why a row in the mode
cancels the menu that press would open. A move the view is no longer allowed to
cancel says the browser has taken that touch for a scroll: it drops an armed
hold as travel does, and it sends back a row already in hand, so the view's own
non-passive `touchmove` listener only ever holds the list still under a row the
browser has left to it. Chromium is what this is measured on, over synthetic
touch events. On a browser that commits to a scroll before any movement the
hold still fires, because nothing has been reported by then, and the row goes
back on the first move the view may no longer cancel; there the handle, which
the mode draws on every screen, is the way to drag. In the mode a drag's edge
for auto-scrolling is wider, 48px against 40, because a finger aims less
precisely than a pointer. Outside the mode a long press stays the browser's
own link menu. Group headings have no handle in any of them: an open
group is too tall to aim at, and groups move rarely.

**A reorder offers no Undo.** The same control moves the row on again, and a
toast after every arrow press would only repeat what the live region already
said. One corner is not symmetric: a row stepped or dragged out of a map group
it was the only row in empties that group, and an empty map group disappears,
as the grouped record says, so the reverse step has no group to go back into.
The reader can still carry the row anywhere, and make the group again by name,
which is a smaller cost than a toast on every press. A reorder does end an open
offer, whose Undo would take the move back with it.

**One new token.** `--explorer-sub-raised` (`#424650` light, `#b0b0b8` dark) is
the quiet ink on a `--vp-c-bg` surface: the menus' label and key hints, the
toast's shortcut, the dragged card's service line and the Reorder bar's hint.
`--explorer-sub` is tuned for the sidebar and falls short of the 7:1 this view
holds itself to once it is read on `--vp-c-bg` in dark mode. A test holds the
new token at 7:1 or better on that surface in both modes, and the grouped
record now sends every panel's quiet text here.

## Consequences

- The preview-off sidebar section, which is what a reader sees by default,
  reads the same array as a flat list, so the migration re-sorts its rows once
  into group-then-title order, and a page starred after that lands at its A to
  Z place among its group's rows. A page whose group holds no rows yet goes to
  the end of the array instead, since that group has no seats there to join.
  That is the price of one stored order serving both lists, and the
  alternative — a second array for the flat list — would mean two orders to
  keep in step for a section that has no reordering of its own.
- The preview-off section lists favorites in the stored array order, which
  matches the grouped view right after the migration, but not once the reader
  has moved a group: a group's seats in the array stay where they are, so the
  groups keep their old order there. Each group's rows do stay together: a row
  that changes group takes the seat beside its new group's rows, whether a
  drag, an arrow step or `Move to group…` put it there.
- Undo of a removal or of a group delete restores the positions too, because
  the snapshot carries the array and the group order together.
- A tab still running the previous theme writes the old shape until it is
  reloaded: it appends a new star to the end of the array, leaves a row it
  moves to another group in its old seat, and renames a group without carrying
  that group's place in the order, which then falls back to its A to Z place.
  Nothing in the new theme can reach a page that is already loaded, so this is
  the cost of the change rather than something to fix in code.
- Deleting a group sends its rows to the end of Ungrouped in their own order,
  rather than scattering them A to Z.
- A reader who reorders on one device sees that order on that device only.
  Favorites have always been per browser, and the order follows them.
- Cross-tab sync keeps working: the new key starts with `cdk-docs:favourites`,
  which is the prefix the storage listener already watches.
- The order costs a few hundred bytes for two dozen groups, one short string
  each.
- Reorder mode is not stored. A reload starts outside it, which is what a mode
  for one sitting should do.

This extends [favorites grouped by service](./2026-11-28-favorites-grouped-by-service.md),
whose A to Z rule now describes only what nobody has placed by hand, and the
storage recorded in [sidebar navigation](./2026-10-15-sidebar-navigation.md).
