# Rules — pack `supabase`

Matchers: `scripts/scan/rules/supabase.mjs`. A Supabase client is recognised syntactically: results of `createClient`-like calls, imports/identifiers named `*supabase*`, parameters/properties typed `SupabaseClient`. Untyped clients are not claimed.

## GS-011 — query by key inside a loop (N+1)
- **Detection**: `client.from(t).select(...)` with an `eq/match/filter/like/single/maybeSingle` whose arguments depend on the loop variable (or a counter mutated in the loop), inside a loop or iterator callback. Chains with `.in()` or writes are skipped.
- **Fix class**: `template` -> one `.in('col', ids)` query, then map rows back to inputs by key.
- **Semantic risks**: result order is no longer per iteration; rows missing from the result must be handled like the per-id "not found"; `.in()` is limited by URL length (chunk thousands of ids); RLS applies per row identically.
- **Metric**: query count (exact, via `__gs.instrument`), wall time (proxy).
- **Admission**: admitted as PROXY (mock client, 2 ms/query): 5x at 5 ids, 106x at 100.

## GS-012 — one insert/upsert per loop iteration
- **Detection**: `client.from(t).insert|upsert(row)` where `row` depends on the loop, inside a loop or iterator callback. Array arguments and `.map(...)` arguments are skipped (already batched).
- **Fix class**: `template` -> collect rows, one batched `insert(rows)`.
- **Semantic risks**: a batch is atomic (all or none) while sequential inserts partially succeed; per-row error handling and returned ids must be re-mapped; chunk to respect payload limits; triggers run once per statement in some setups.
- **Metric**: query count (exact), wall time (proxy).
- **Admission**: admitted as PROXY (5x at 5 rows, 102x at 100).

## Report-only rules (no admission benchmark yet: never auto-fixed)
| ID | What | Notes |
|---|---|---|
| GS-013 | `createClient(...)` per render or per iteration | moving it to module scope is wrong for per-request SSR clients |
| GS-014 | `channel(...)` with no `removeChannel`/`removeAllChannels`/`unsubscribe` in the file | file-level heuristic |
| GS-015 | repeated `auth.getSession()` in one function or in a loop | reuse can expose an expired token |
| GS-021 | `select('*')` or `select()` | consumers may rely on unlisted columns |
| GS-022 | awaited read with no `limit/range/single/maybeSingle`, not a count-only/`head` query and not an `eq('id', ...)` lookup | adding a limit truncates results: needs a product decision |

Status `pending`: benchmark with a bytes proxy (GS-021/022) or lifecycle counters (GS-013/014/015) before promoting any of them.
