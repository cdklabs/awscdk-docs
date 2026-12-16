# Explorer Filter Fetches Every Chunk in One File

## Status

Accepted

## Context

The sidebar tree is served as a skeleton plus one chunk file per section ([sidebar navigation ADR](./2026-10-15-sidebar-navigation.md)). The filter searches the whole corpus, so its first keystroke fetched every chunk the page did not hold yet: 321 requests, about 6.9MB raw, each landing merged its chunk into the whole tree again, and the list was ranked and drawn about every 250ms while chunks landed. On a full-data build of `aws-cdk-lib` 2.278.0 (330 chunk files in this build, 9 of them already loaded when the filter started; the 323 of the filter settings ADR came from an earlier build of main, and the count follows the sections docgen writes), the time went to the requests and to merging the tree once per chunk, not to matching: once every row is loaded, typing again draws the list from memory.

## Decision

Docgen writes one more file, `api-sidebar/chunks.<hash>.js`, next to the skeleton. It is a JSON object keyed by chunk file name whose values are the chunk's items, so it holds exactly the data of the chunk files. The first skeleton root names it in `allChunks`, as it names each chunk file.

The filter of every view except Framework and Related fetches that file once per session when it loads (memoized, so later filter activations and view switches share the request; a failed fetch is not kept, so the next filter activation, or a view switch while filtering, asks for it again while any chunk is still missing) and puts every chunk that has not landed into the tree in one pass (`withChunks`). The result list is ranked and drawn once the rows have landed, or up to 250ms later when another chunk landed in the 250ms before the file (the rank throttle of the [filter settings ADR](./2026-12-04-explorer-filter-settings.md)). If the file cannot be fetched, the filter falls back to one fetch per chunk, which notes each failure on its section row as before. The Framework view still fetches only its five chunks, and a heading, an open section or a navigation still fetches only the chunks it needs.

The chunk files stay: the file with every chunk is not read until a filter starts. The file is not inside `chunks/` so that tools that read a directory of sections keep seeing sections only.

## Consequences

- The first filter makes one request instead of 321. The file is 6.9MB raw and 425,842 bytes gzip. Gzipped one by one, the 330 chunk files come to 506,388 bytes, and the 321 a filter fetched to between 390,301 (without the 9 largest) and that, depending on which 9 the page already held. So a filter downloads about the same bytes as before, in one request. All sizes are gzip level 6 on the output of `npx projen docs:generate`, measured on this change's branch merged with main at `b5d4913`. A session that already holds some chunks (the page's own, preloaded headings) downloads those again inside the file.
- The built site grows by the raw size of the file (6.9MB), since the chunk files stay for every other use.
- With a warm cache, a filter after a release that changes any chunk downloads the whole file again (425,842 bytes gzip), where before it fetched only the changed chunks. This trade is accepted for the single request.
- A failure of the file costs the old behavior, not a broken filter.
- Timings, one run each, typing `s3` on the Topic page to a list of 231 rows that stays unchanged for 500ms: Playwright Chromium headless driving the `npx projen docs:e2e` fixture build (its sidebar assets are the full data) served by `scripts/e2e-serve.cjs`, which sends files uncompressed, on a 16-core arm64 Linux build host, on this branch at the commit that added this line. The per-chunk path was measured on the same build with the combined file refused, which is the fallback and the old behavior. With no throttle: 0.43s and 1 request, against 1.02s and 318 requests. With 100ms latency and the CPU 4x slower (Chrome DevTools throttling): 2.11s and 4 requests, against 8.46s and 330 requests. The 2.5MB/s case was not measured, since the server sends the 6.9MB file uncompressed, which a gzip-serving host does not. The tests check the request count, the row count and the warm-list time.
