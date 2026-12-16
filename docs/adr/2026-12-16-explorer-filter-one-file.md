# Explorer Filter Fetches Every Chunk in One File

## Status

Accepted

## Context

The sidebar tree is served as a skeleton plus one chunk file per section ([sidebar navigation ADR](./2026-10-15-sidebar-navigation.md)). The filter searches the whole corpus, so its first keystroke fetched every chunk the page did not hold yet: 321 requests (330 chunk files less the 9 the page held), about 6.9MB raw, each landing merged its chunk into the whole tree again, and the list was ranked and drawn about every 250ms while chunks landed. On a full-data build of `aws-cdk-lib` 2.279.0, the version pinned at commit `d518873` (330 chunk files in this build, 9 of them already loaded when the filter started; the 323 of the filter settings ADR came from an earlier build of main, and the count follows the sections docgen writes), the time went to the requests and to merging the tree once per chunk, not to matching: once every row is loaded, typing again draws the list from memory.

## Decision

Docgen writes one more file, `api-sidebar/chunks.<hash>.js`, next to the skeleton. It is a JSON object keyed by chunk file name whose values are the chunk's items, so it holds exactly the data of the chunk files. The first skeleton root names it in `allChunks`, as it names each chunk file.

The filter of every view except Framework and Related fetches that file once per session when it loads (memoized, so later filter activations and view switches share the request; a failed fetch is not kept, so the next filter activation, or a view switch while filtering, asks for it again while any chunk is still missing) and puts every chunk that has not landed into the tree in one pass (`withChunks`). The result list is ranked and drawn once the rows have landed, or up to 250ms later when another chunk landed in the 250ms before the file (the rank throttle of the [filter settings ADR](./2026-12-04-explorer-filter-settings.md)). If the file cannot be fetched, the filter falls back to one fetch per chunk, which notes each failure on its section row as before. The Framework view still fetches only its five chunks, and a heading, an open section or a navigation still fetches only the chunks it needs. A section row whose chunk failed can now get its rows from the file while its Try again has focus; the line with the button then goes, so focus moves to the row's own button. A Framework library heading, a Packages heading or an open Packages module row whose rows come from the file while its Try again has focus moves focus to its own button the same way.

The chunk files stay: the file with every chunk is not read until a filter starts. The file is not inside `chunks/` so that tools that read a directory of sections keep seeing sections only.

## Consequences

- The first filter fetches the combined file in one request, where the per-chunk path made one request per missing chunk: 321 derived from the Context's build (330 chunk files less the 9 the page held), and 318 to 330 in the timing runs below, which count from network idle. At CPU 4x, heading preloads still in flight add a few chunk requests. The file is 6.9MB raw and 425,842 bytes gzip. Gzipped one by one, the 330 chunk files come to 506,388 bytes, and the 321 a filter fetched come to between 390,301 (all but the 9 largest) and 506,388, depending on which 9 the page already held. So a filter downloads about the same bytes as before, in one request. All sizes are gzip level 6 on the output of `npx projen docs:generate`, measured on this change's branch merged with main at `b5d4913`. A session that already holds some chunks (the page's own, preloaded headings) downloads those again inside the file.
- The built site grows by the raw size of the file (6.9MB), since the chunk files stay for every other use. Every build shard holds it twice (its workspace copy of `docs/public` and its VitePress `dist`), and `scripts/merge-shards.cjs` copies it once more per shard, so with 72 shards about 3 x 6.9MB x 72, roughly 1.5GB more written per `docs:build:ci` run and about 1GB more disk held until the shard workspaces are removed after the merge (derived from `scripts/local-shard-build.sh`, not measured).
- With a warm cache, a filter after a release that changes any chunk downloads the whole file again (425,842 bytes gzip), where before it fetched only the changed chunks. This trade is accepted for the single request.
- A failed fetch of the file, or a body that is not an object, costs the old behavior, not a broken filter; a chunk the file lacks is fetched on its own.
- Timings, measured on commit `d518873` with the fixture build of `npx projen docs:e2e` (its sidebar assets are the full data) and `E2E_SERVE_GZIP=1`, so `scripts/e2e-serve.cjs` gzips the `.js` assets, run with `MEASURE_FILTER=1 E2E_SERVE_GZIP=1 npx playwright test --config test/e2e/playwright.config.ts --workers=1 test/e2e/explorer-filter-timing.spec.ts`, a spec that only prints its timings and is skipped unless `MEASURE_FILTER` is set, on a 16-core arm64 Linux build host. Each run opens the Topic page in the Services view at 1280x900, sets Chrome DevTools network and CPU throttling, waits for network idle, types `s3`, and records the time until the row count last changed, the measure of a stable list the slow first filter was reported with (231 rows here). The run ends once the filter status line is no longer busy and the count has held for 500ms, which is not counted. The old path is the same build with the combined file refused, which is the per-chunk fallback. Three runs per condition; the table gives the median and the range.

  | Condition | One file | Per chunk |
  |---|---|---|
  | No throttle | 0.44s (0.44-0.45), 1 request | 1.10s (1.00-1.12), 318 requests |
  | 100ms latency | 0.55s (0.55-0.56), 1 request | 5.41s (5.41-5.42), 318 requests |
  | 100ms latency, 2.5MB/s | 0.67s (0.66-0.67), 1 request | 5.65s (5.65-5.65), 318 requests |
  | 100ms latency, CPU 4x slower | 2.38s (2.05-2.51), 4 to 13 requests | 8.56s (8.04-8.57), 318 to 330 requests |

  At CPU 4x the one-file runs also count chunk preloads of headings in view that were still in flight when typing began. The tests check the request count, the rows listed and the warm-list time.
