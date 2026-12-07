# Explorer Filter History, Recalled With Up and Down

## Status

Accepted

## Context

The sidebar filter box filters as the reader types. A reader who looks for the same names again and again (`Queue`,
`Bucket`) types them each time. The VS Code Find, Search and Settings boxes keep a history that Up and Down recall,
and readers of this site use those boxes.

Up and Down did nothing in the box: it has one line, so the browser only moved the caret to the start or the end.

A history that records on every key press, or after a pause in typing, fills with half-typed words: a reader who types
`Que`, reads the list, then finishes `Queue` would leave both. The record has to be tied to the reader acting on the
filter.

## Decision

- **Recorded when the reader acts on the filter.** A filter is added when Enter opens a match (also through the
  `Enter opens …` button), when the box loses focus while the filter is active (a click on a result row is one), and on
  `pagehide` while it is active. Nothing is recorded on a key press or after a pause, when Escape or the `×` button
  clears the box, or for text under the 2-character minimum. Focus moving between the input and its own `×` button
  stays inside the box, so tabbing to `×` to clear records nothing; the `×` press also keeps focus in the input. Any
  other move of focus out of the box records, a move to the Filter settings button included: a reader who types `Que`,
  opens the settings and then finishes `Queue` keeps both.
- **The list.** Trimmed text, newest first, at most 20 entries. A repeat (case ignored) is removed and the new spelling
  goes first. An entry is never edited: recalling `Queue`, adding `Policy` and pressing Enter adds `QueuePolicy` and
  keeps `Queue`.
- **Storage.** `localStorage` key `cdk-docs-explorer-filter-history`, a JSON array of strings, shared by every page
  and tab of the site. It is written at once when an entry is added and read again when a recall starts, so another
  tab's entries are seen. A missing, malformed or wrongly typed value gives an empty list. When storage cannot be read
  or written the history lives in memory for the page. Like the favorites and collapse choices, it is reader state
  that never leaves the browser, so it falls under the "no consent surface needed" position of the
  [sidebar navigation ADR](./2026-10-15-sidebar-navigation.md).
- **Up and Down.** Only the plain keys, and only while they do something: a modifier, IME composition or an empty
  history leaves the browser default, and so does a key that would change nothing when no recall is in progress
  (Down on the reader's own text, or Up when the only entry equals it). During a recall, Up at the oldest entry stays
  put. The first Up keeps the reader's text as a draft in memory and shows the newest entry, skipping one equal to the
  draft. Up walks to older entries and stops at the oldest. Down walks back, and from the newest returns the draft (or
  an empty box). A recalled text filters like typed text, with the caret at the end. Typing, deleting, clearing or
  leaving the box ends the recall. The draft is never stored.
- **Hint and accessible text.** With history, where `(any-pointer: fine)` matches, the placeholder is `Filter` and the
  right end of the box shows a hint: the lucide `arrow-up-down` icon (16px, stroke 2) and the words `for history` (12px,
  weight 500, 4px after the icon, no wrapping), in `--vp-c-text-2` like the placeholder (the words are text, and
  `--vp-c-text-3` misses 4.5:1 on the box fill). The hint takes the clear button's slot, so it shows only while the box
  is empty; it is `aria-hidden` and not a control, and a press on it focuses the input. The icon is an SVG mask rather
  than a text arrow: the site font has no glyph for an up-down arrow, so each system drew it from a different fallback
  font. Otherwise, or with no history, the placeholder is `Filter navigation…` and there is no hint. The accessible name
  stays `Filter navigation in the sidebar`, which still starts with the visible `Filter`; with history the input is
  described by a hidden `Use Up and Down arrows for filter history`. The description is not gated on pointer type: a
  screen reader user on a tablet with a hardware keyboard can recall, and `(any-pointer: fine)` may not match there, so
  the spoken hint errs toward telling. The span renders only with history, so the server-rendered page does not carry
  it. A hidden polite live region, mounted empty, says `<entry>, <n> of <total>` after each recall and `Back to your
  text` when the draft returns, since a value that script sets in a focused input is not reliably read.
- **Code.** The list rules, the parse, the Up and Down steps and the storage wrapper are pure functions in
  `docs/.vitepress/theme/filter-history.ts`; `NavFilter.vue` wires them to the box.

## Consequences

- Readers who search the same names again reach them with one or two presses of Up.
- There is no clear control. The Filter settings menu lists what the rows show, and the history is not one of those.
  A reader clears the history with the browser's site data. A control can be added if readers ask.
- Down still does not move focus into the result list; the list is reached with Tab, as before.
- 20 entries, not VS Code's 100: Up walks the list one entry at a time, and 100 is too far to walk with one key.
- A reader on a touch-only device records filters the same way but sees no arrow hint, since there is no arrow key to
  press. A hardware keyboard on a tablet still recalls with Up and Down.
