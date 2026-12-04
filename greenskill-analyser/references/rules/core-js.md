# Rules — pack `core-js`

Languages: JavaScript, TypeScript (Node >= 18, browsers). Matchers: `scripts/scan/rules/core-js.mjs`. Admission data: `eval/rule-admission/status.json` (Node 22.22.1).
Creedengo: no ID mapped (own wording only; cite IDs only if one is later identified).

## GS-001 — linear lookup in a loop
- **Detection**: `arr.includes(x)` or `arr.indexOf(x) !== -1 / >= 0 / === -1 ...` inside a loop or iterator callback, receiver is an identifier / property chain not derived from the loop variable, not mutated in the loop, not string-like by name, not a literal.
- **Fix class**: `codemod` when the receiver is a plain identifier and `includes` is used (TypeScript checker must confirm an array type at fix time); otherwise `template`.
- **Before/after**: `for (const u of users) if (allowed.includes(u.id)) ...` -> `const allowedSet = new Set(allowed);` before the loop and `allowedSet.has(u.id)`.
- **Semantic risks**: a string receiver means substring search (never rewrite); `indexOf` uses `===` (NaN never found) while `Set.has` uses SameValueZero, so `indexOf` is not rewritten by the codemod; the receiver must not change during the loop (async code that mutates it between awaits); `includes(x, fromIndex)` has no Set equivalent.
- **False-positive guard**: receiver per item (`item.tags.includes`), string names, array literals, receivers reassigned or mutated (`push/splice/...`) in the loop.
- **Metric**: CPU time, wall time (scenario region).
- **Admission**: admitted. Threshold n >= 1000 (7.2-8.5x at 1000, 110x at 10,000; at n=100 the gain is borderline). Triage requires static size evidence (input-derived collections) for `FIX`; otherwise `MEASURE-FIRST`.

## GS-002 — accumulator spread / concat in `reduce`
- **Detection**: `reduce` callback whose returned expression is `{...acc, ...}`, `[...acc, ...]`, `acc.concat(...)` or `Object.assign({}, acc, ...)`.
- **Fix class**: `template` (mutate a fresh accumulator).
- **Before/after**: `rows.reduce((acc, r) => ({ ...acc, [r.id]: r }), {})` -> `rows.reduce((acc, r) => { acc[r.id] = r; return acc; }, {})`.
- **Semantic risks**: the initial value must be a fresh literal (not a caller-owned object); the accumulator must not be captured or aliased by the callback; key order and duplicate-key behavior are preserved by assignment, getters/setters are not.
- **False-positive guard**: none beyond the shape; size evidence in triage.
- **Metric**: CPU time, peak heap.
- **Admission**: admitted. Threshold n >= 100 (30x at 100, ~1000x at 1000, >10,000x at 5000: quadratic).

## GS-003 — sequential `await` of independent calls in a loop
- **Detection**: `await call()` directly inside a `for/for-of/for-in/while/do` body of the same function.
- **Fix class**: `template` (capped concurrency, limit 5, inline helper, results kept by index).
- **Before/after**: `for (const id of ids) out.push(await get(id))` -> small worker pool of 5 writing `out[i]`.
- **Semantic risks**: ordering of side effects; error timing (first rejection vs partial progress); load on the downstream service; rate limits; early exits (`break/return`) mean the sequential code may skip calls the parallel code makes.
- **False-positive guard**: loop-carried dependency (pagination, accumulation), stream reads (`read/next/...`), intentional delays (`sleep/delay/wait`), `for await`, a result that controls loop exit (`const r = await f(); if (r) break/return`). Early-exit loops are reported but capped at `MEASURE-FIRST`.
- **Metric**: wall time (latency-bound), call count.
- **Admission**: admitted as a latency PROXY (2 ms simulated call: ~2x at n=2, ~5x from n=10). Real gain depends on real latency and on server limits.

## GS-005 — `new RegExp(<constant>)` inside a loop
- **Detection**: `new RegExp('literal'[, flags])` with a constant string and no `g`/`y` flag, inside a loop.
- **Fix class**: `codemod` (hoist to a `const` before the loop).
- **Semantic risks**: `g`/`y` flags keep `lastIndex` state: never hoisted; a dynamic pattern cannot be hoisted.
- **False-positive guard**: dynamic patterns, stateful flags. Regex LITERALS in a loop are NOT flagged (V8 caches them: GS-006 dropped, ~1x).
- **Metric**: CPU time.
- **Admission**: admitted (2.3x at n=100, 3-5x from n=10,000). The "regex is cached" assumption holds for literals only.

## Dropped / not rules (benchmarked)
- String `+=` in a loop (GS-004): V8 ropes make it free (0.5-0.9x).
- `JSON.parse(JSON.stringify(x))` -> `structuredClone` (GS-007): slower here (0.45x) and not behavior-preserving (Dates, `undefined`, `toJSON`, class instances, functions).
- `readFileSync` in a request handler (GS-008): no wall-time gain (event-loop blocking is the real cost); pending a re-benchmark with the event-loop-lag metric; never auto-fixed.
- Whole-library import to subpath import (GS-009): benchmark admitted (6x fewer bundle bytes for `lodash`), but the matcher is not implemented yet.
