# Shared Page Frame

## Status

Accepted

## Context

A type page, a module overview and a package overview have a 42px title, a header row under it with Copy Markdown and the favorite star, a divider, the Focus mode switch and the Explorer. Four other pages did not: the API reference overview (`/v2/`, also served at its historical address `/v2/docs/aws-construct-library.html`), Agent Skills, API Stability and AWS CDK Versions. There Copy Markdown and the star sat above the title in a slot of their own or were missing, the title had the stock size, there was no divider and no Focus mode switch, and the text column was 672px to 688px wide. A reader who moved from a type page to the overview or to Agent Skills saw a different site.

The cause was how each part was decided. Docgen wrote the header row and a `typeHeader` frontmatter flag into the pages it generates, and three theme components read that flag. The star was keyed to routes under `/v2/`. Copy Markdown needs a Markdown twin, and only generated pages had one. So every part reached generated pages only, and each new part missed the other pages again.

## Decision

- **One rule says which pages have the frame.** `hasPageFrame()` in `src/page-frame.ts` is true for every page in the doc layout, which is the layout of a page that names none. That is every page of the site except the homepage (layout `home`) and the not-found page. Docgen, the site config and the theme all read it. No page states in its frontmatter that it has the frame, so a page added later has it by default. The `typeHeader` flag is removed. A page that opts into another layout (`page`, `false`) is outside the frame: the controls render in slots only the doc layout has, so the row would stay empty there and a reader arriving in focus mode would have no switch to leave it. The site has no such page.
- **The header row is in the served HTML of every page with the frame.** Docgen still writes the row of a generated page, since only it knows the chips and the deprecation note. For every other page a markdown-it core rule (`docs/.vitepress/page-frame-rule.ts`) inserts the same block, with no chips, after the page's first `#` heading, or at the top of a page that has none, unless the header block already follows that heading. Both build the markup from one helper (`pageHeaderRow()`), so the two cannot drift. The title treatment, the divider and the pills are styled from that markup as before, so every value of the frame is the one a type page has. Copy Markdown and the star render nothing visible until their mount point in the row resolves; their placement above the title is gone.
- **The Explorer follows the route alone, as it already did.** The rail, the list and the Favorites view show on routes under `/v2/`, the overview at both addresses included. Agent Skills, API Stability and AWS CDK Versions have the frame without them.
- **Every page with the frame can be a favorite.** The star stores an API page under its `/v2/...` path, as before, and any other page under its route without the site base and without `.html`: `/skills`, `/stability`, `/versions`. Such an entry has no category in the map, so it is in Ungrouped, and its row shows the page title with no service name. A starred guide page ranks first in search like a starred API page. The search boost gets the site base at startup and reads each result's path with the same `pagePathFrom()` the star uses, so a result counts only when its path is exactly the stored one.
- **Every hand-written page with the frame gets a Markdown twin.** One rule (`authoredTwinFor()` in `src/authored-twins.ts`) gives a hand-written page its twin at the page's route with `.md` for `.html`: `/skills.md`, `/stability.md`, `/versions.md` and, for the page served through a rewrite, `/v2/docs/aws-construct-library.md`. The site config sets the `agentMarkdown` key of those pages from the rule, so the source files carry no key, and docgen walks `docs/` and writes the twin files beside the generated ones. A page added later has Copy Markdown without a list to add it to. The generated reference, the decision records, the proof pages and the static assets are not walked. A page's `script` and `style` blocks are left out of its twin. AWS CDK Versions is a table drawn from data, so its twin is built from the same data, with the page's own opening text and absolute links; without the version snapshot the twin is the opening text alone, so the page's link to it still resolves.
- **A page without the Explorer has the frame's widths at every desktop width.** From 960px its column is at most 992px and its running text at most 784px, and the column and the outline are centered in the window as one group. The column is 832px at 960px, 896px at 1280px and 992px from 1440px. The stock 32px paddings and the 256px outline stay, which is why the column is 896px and not 992px at 1280px. AWS CDK Versions was placed in the lane right of a sidebar it does not have; that offset and its `pageClass` hook are removed, so the three guide pages share one geometry.
- **Focus mode on a page without the Explorer** hides the top bar and the footer. There is no list to collapse.

Alternatives considered:

- **The theme draws the row for pages docgen does not write.** Rejected: the row's markup would exist twice, and a row drawn on mount is not in the served HTML, so the page shifts when it appears.
- **Hand-written pages set a frontmatter flag.** Rejected: it is the mechanism that failed. A new page without the flag would miss the frame again.
- **Docgen writes the `agentMarkdown` key into the hand-written sources.** Rejected: docgen would rewrite committed files on every run.
- **A fixed list of the pages that have a twin.** Rejected: a page added later would have the row, the star and the switch but no Copy Markdown until someone added it to the list.
- **Keep AWS CDK Versions in the sidebar lane.** Rejected: the lane exists for pages that sit beside the Explorer, and the page would differ from the two other guide pages for no reason a reader can see.

## Consequences

- The API reference overview, Agent Skills, API Stability and AWS CDK Versions gain the 42px title, the header row, the divider and the Focus mode switch. Their content starts lower by the height of the row and the divider.
- Below 1280px every page with the frame is 40px taller at the top, for the Focus mode strip.
- Focus mode turns off on a page outside the frame: the homepage, the not-found page, and a page in a layout other than doc. The switch is on every other page, so it no longer has to stay behind on a page without a row.
- The text column of the guide pages is wider than before at every desktop width. Running text is capped at 784px there, and tables and code use the whole column.
- A page pushed aside by a browser extension lays a page without a sidebar out by the same rules as a real window, so `page-room.css` restates nothing for it.
- The stored favorites gain entries whose path is outside `/v2/`. A tab that still runs an earlier theme shows such an entry in its list, and its star for that page does not exist.
- `test/e2e/page-frame.spec.ts` opens one page of each kind and compares the parts, `test/page-frame.test.ts` renders pages through the markdown pipeline, and `test/authored-twins.test.ts` reads the written twins.
- Out of scope: the homepage and the not-found page, and any change to the frame's values, the chips, the Focus mode behavior or the Explorer views.
