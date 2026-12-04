# Rule catalogue (index)

Load only the pack that matches the detected stack: `core-js` always, `io` for Node/HTTP code, `supabase` when `@supabase/supabase-js` is a dependency, `react` when `react` is.

| ID | Pack | Rule | Fix class | Admission | Threshold / proxy |
|---|---|---|---|---|---|
| GS-001 | core-js | `includes/indexOf` in a loop | codemod (Set) | admitted | n >= 1000 |
| GS-002 | core-js | spread/concat accumulator in `reduce` | template | admitted | n >= 100 |
| GS-003 | core-js | sequential `await` in a loop | template (cap 5) | admitted (proxy) | latency-bound |
| GS-005 | core-js | `new RegExp(constant)` in a loop | codemod (hoist) | admitted | n >= 100 |
| GS-010 | io | repeated idempotent fetch in a loop | template | admitted (proxy) | call count |
| GS-011 | supabase | query by key in a loop (N+1) | template (`.in()`) | admitted (proxy) | call count |
| GS-012 | supabase | insert/upsert per iteration | template (batch) | admitted (proxy) | call count |
| GS-013 | supabase | client created per render/iteration | report-only | pending | - |
| GS-014 | supabase | realtime channel never removed | report-only | pending | - |
| GS-015 | supabase | repeated `auth.getSession()` | report-only | pending | - |
| GS-016..019 | react | unstable deps, missing cleanup, derived state in effect, work in render | report-only | pending | needs render counter |
| GS-021 | supabase | `select('*')` / no columns | report-only | pending | needs bytes proxy |
| GS-022 | supabase | read without limit/range | report-only | pending | needs bytes proxy |

Benchmarked and dropped / no rule: GS-004 string `+=`, GS-006 regex literal in loop, GS-007 `structuredClone` swap, GS-008 sync fs (pending event-loop-lag re-benchmark), GS-009 whole-library import (benchmark admitted, no matcher yet).

Admission = a micro-benchmark on the current Node LTS with a gain beyond the noise rule (`eval/rule-admission/`). Re-run `npm run bench:admit` when the LTS changes. Rules not `admitted` are report-only (`fix_class: report-only`, verdict `REPORT`).
Rule files: [core-js](rules/core-js.md), [io](rules/io.md), [supabase](rules/supabase.md), [react](rules/react.md). Triage model: [triage.md](triage.md).
