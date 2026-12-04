# Rules — pack `io`

Matchers: `scripts/scan/rules/io.mjs`. I/O rules are admitted on a call-count / latency PROXY with a mocked client and are labelled so in every report.

## GS-010 — repeated idempotent network call in a loop
- **Detection**: `fetch`, `$fetch`, `ky`, `got` or `axios/got/ky/http(s)/request/superagent.<get|head|request|fetch>` inside a loop or iterator callback, with arguments that do not depend on the loop variable or on anything the loop mutates. POST/PUT/PATCH/DELETE and `method` options other than GET/HEAD are skipped.
- **Fix class**: `template` (hoist the call before the loop, or dedupe identical requests with a `Map`).
- **Before/after**: `for (const x of xs) { const cfg = await fetch('/config') ... }` -> one fetch before the loop; or `new Map` keyed by URL.
- **Semantic risks**: freshness (the value is no longer re-fetched per iteration); only for idempotent reads; error handling moves from per-iteration to once.
- **False-positive guard**: per-item URLs, non-idempotent verbs.
- **Metric**: HTTP call count (exact), wall time (proxy with a fetch mock).
- **Admission**: admitted as PROXY (20 calls -> 1 with dedupe + capped concurrency; 3.8-9.7x time with a 2 ms mock).

## Not yet implemented
Client recreated per call (axios/Octokit/LLM clients), `*Sync` fs in handlers (see GS-008 in `core-js.md`), LLM/MCP calls in loops: no matcher.
