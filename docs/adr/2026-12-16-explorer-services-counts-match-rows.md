# Explorer Services Counts Match The Rows Listed

## Status

Accepted

Supersedes the count of a service row in 'The count in the skeleton' and the service row's accessible name in
'Screen readers' of the [Services view](./2026-11-28-explorer-services-view.md), and the module row count in its
'An open service'. Supersedes the closed-count note of 'Status', the service-row sentence of 'Unchanged' and the
closed-count consequence of
[Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md), and, for the
Services view, the sentence of 'Applying the settings' in the [filter settings](./2026-12-04-explorer-filter-settings.md)
that keeps every service and module row, and its 8% bound on the Services `facts` in 'Row facts'.

## Context

In the Services view a service row counted only its constructs, and a module row counted every type of its module
whatever the filter settings. Both can read a number that is not what is listed under the row. Under `Show only L2s`
with helper types on, a service with only L1 constructs read `0` above dozens of type rows (`Agent Registry` read `0`
above 52 rows). A service with only types read `0` above its `Types` part. `aws_s3_deployment` under `S3` read `16`
above 4 rows under `Show only L2s`, and a module row whose types the settings all hide read a number above nothing.
A service with no row left read `0` and opened to nothing, or to its `Overview` alone.

## Decision

- **A count is the rows listed.** A row's count is the number of rows the reader sees under it with the current filter
  settings, and a row whose count would be 0 is not listed.
- **Service row.** It counts the construct rows and type rows listed under it, each once: the rows of its `Constructs`
  part, the construct rows and kind-group rows inside its resource folds, and the rows of its `Types` part. `Overview`,
  module rows and a kind group's `Type index` row are not counted. A closed service reads the same number as when it
  is open, so docgen writes the facts of all these rows on the service node of the skeleton (`facts`,
  `serviceFactCounts` in `src/sidebar-rows.ts`), not only those of its constructs.
- **Module row.** It counts the type rows of its module that the list shows. It carries the facts of those rows
  (`facts`, built by the client from the open service's rows), so the filter settings sum them as for any other row
  with facts. A module row with 0 is not listed, and the `Modules` part goes when no module row is left.
- **Service with nothing to count.** A service that would count 0 (no row left, or only `Overview`) is not listed.
  The service that holds the current page stays, with its rows and no number, as the row of the current page stays
  when the settings hide it; a module row of the current page with 0 stays the same way, with no number. While that
  service is still closed (its chunk in flight, or its fetch failed) it is listed as a closed row with no number, so
  a press fetches its rows again; the client tells it from the page path by the module stems the skeleton lists
  for it (`modules`).
- **Size limit.** The closed count must equal the open count, so each service's `facts` must hold its type rows. The
  bound on the Services `facts` in `test/api-layout.test.ts` rises from 8% to 13% of the skeleton without them
  (`SERVICE_FACTS_FACTOR` 1.08 to 1.13). The Jest test `skeleton metadata stays within its gzip limits` checks it on
  the four-package build its suite generates (ratio 1.104); the full site measures 1.1199 to 1.1201 (figures under
  Consequences). 1.13 covers both with headroom, so the bound also holds if a check ever runs on full data. Keeping
  8% would mean counting only constructs on a closed row, so a closed row and its open list would read different
  numbers.
- **Accessible name.** A service row names what its number counts: `S3, 88 constructs and types` (`1 construct or
  type` for one); while filtering it still reads `S3, 5 matches`.
- **Unchanged.** Parts, resource folds and kind groups count as before and go when they are empty. The filter results
  already count the matching rows under each service, part, fold row and kind group and leave out one with none
  ([Services filter results structure](./2026-12-16-explorer-services-filter-results-structure.md)), so they are
  unchanged. Look, order and indent of every row stay as they are, and the Framework, Packages and Related views are
  not changed.

## Consequences

- Every number in the Services view counts what it says, under every filter setting, closed or open: a service row
  the construct and type rows listed under it (not its `Overview`, module or `Type index` rows), a module row the
  type rows of its module listed under the service, and a part, fold or kind group the rows under it as before.
- A service or module row can come and go as the filter settings change, so the list is shorter under strict settings
  (`Show only L2s` leaves out the services that list only an `Overview`).
- The skeleton carries more fact keys per service, since types add stability and helper keys beside the construct
  keys. Sizes are gzip at Node's default level of `JSON.stringify` of the served skeleton, with the Services `facts`
  and with them stripped, on `aws-cdk-lib` 2.279.0 at commit `6a5c536`:
  - Full site, from `npx projen docs:generate` (`tsx src/docgen/cli.ts`): 17,741 bytes against 15,841 without the
    Services `facts`, ratio 1.1199. At commit `71ce584`, before the skeleton gained its `allChunks` name, it was 17,723
    against 15,822 (1.1201), and 16,604 with construct-only `facts` (1.049).
  - Test build, from `generateDocs` with the four packages of `test/api-layout.test.ts` (run with `npx tsx`, as its
    `beforeAll` does): 13,466 bytes against 12,198, ratio 1.104. At `71ce584` it was 13,446 against 12,177 (1.104),
    and 12,851 with construct-only `facts` (1.055).
  - A shorter encoding that leaves out a count of 1 (`osy` for `osy1`) came out larger on the test build, at 1.108,
    so the format stays as it is.
