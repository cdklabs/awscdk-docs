# Explorer: The First List Row Starts In The Same Place In Every View

## Status
Accepted. Amends the Services x positions in [one list size](./2026-12-16-explorer-one-list-size.md): the list is inset 4px. Its other rules stand.

## Context
The filter box sits at the same place in the Services, Framework, Packages and Related views, but the first line of the list under it did not. Services text started 4px left of the other views, because a Services row has no left padding while a library or package heading has 4px. The first Packages heading put its text 2px lower than a Services row, and below 960px the first library heading put its text 2px higher than a plain 32px row, whose text is centered. While the filter showed a status line, the line was 20px tall, or 24px when it held the `hidden by settings` and `Show all` buttons, so the list started a different distance below the filter box depending on what the line said.

## Decision
The first line of the list has its text box top 4px under the list's top edge from 960px (y 142 at 1280px) and 6px under it in the drawer (y 136). Its text starts at x 84, with the caret glyph centered at x 76.

- A Services list has 4px of left padding, so its text and carets line up with the headings of the other views. The right edge is unchanged: a count ends where a Packages heading's count does.
- The first Packages heading takes 4px top and 8px bottom padding from 960px, so its row stays 32px tall.
- The first library heading (Framework and Related) takes 6px top padding below 960px.
- A status line that holds text and fits on one line is a 24px row, so the list is 28px lower than with no line (the 4px margin plus the row), whatever the line holds. Below 960px, a line whose buttons wrap grows by 24px for each extra line plus the 24px row gap.

The filter box, fonts, colors, counts, the Favorites view and the first-row heights on desktop (Services 28px, Packages 32px) do not change.

## Consequences
- Every Services row, at every depth, moves 4px right. Row widths shrink by 4px, which can wrap a long Services name that fitted before.
- The first Framework or Related heading is 2px taller in the drawer.
- The 4px and 8px padding of the first package heading is on its fold button, so it travels with the heading when it pins: the first package's pinned text sits 2px higher in the band than the text of a later package's pinned heading.
- The first line is tied to the 4px and 6px offsets above. A change to a row's padding or height at either breakpoint has to keep them equal, which the browser tests in `test/e2e/explorer-first-row.spec.ts` check.
