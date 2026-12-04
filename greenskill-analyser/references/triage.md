# Triage: hotness model and defaults

Implemented in `scripts/scan/hotness.mjs` + `scripts/scan/entrypoints.mjs`. Verdicts come from a computed score, not
from judgment. Claude may override a verdict only with a written rationale (`overrides.json`:
`{ "<fingerprint>": { "verdict": "...", "rationale": "..." } }`; an override without both fields is ignored).

```
hotness = frequency x unit_cost x confidence
```

All three are on a 1-5 scale. Confidence 1.0 / 0.7 / 0.4 is mapped x5 onto that scale: type-confirmed 5 (the v0
scanner has no type checker, so never used), syntactic 3.5, degraded parse 2.

## frequency (how often the code runs)

| value | context | how it is detected |
|---|---|---|
| 5 | request handler | callback of `app/router/server/fastify.<verb>(...)`, `Deno.serve`/`serve`, Nest `@Get`-style methods, Next `app/**/route.*` exports `GET/POST/...` and `pages/api/**`, `getServerSideProps`, Supabase edge function `supabase/functions/<fn>/index.*` |
| 5 | render | React component (capitalised, returns JSX) or hook (`use*`) body |
| 5 | event handler | JSX `onX={fn}`, `addEventListener` callback |
| 5 | reducer | function named `*Reducer`, first arg of `useReducer`/`createReducer` |
| 4 | reachable (unconfirmed) | file is reachable through the import graph from a request root (Express/Fastify/Next/edge) or a render root (`main`/`index`, Next pages/layouts), but the call itself is not confirmed |
| 3 | effect / unknown | `useEffect` body; or no entry point and no import path |
| 2 | init | module top level, `getStaticProps`, functions named `main/bootstrap/init/setup/...` |
| 1 | script / test | path under `scripts/ migrations/ seeds/ bin/ tools/ e2e/ tests/`, or `*.test.*` |

Reachability is `confirmed` (the finding is inside the entry point), `plausible` (import graph only) or `unknown`.

## unit_cost (cost of one execution of the wasteful operation)

Per-rule base, refined where the node tells more (`hotness.mjs`, table `UNIT`):

| rule | cost | note |
|---|---|---|
| GS-003 | 5 or 3 | 5 when the awaited call name looks like network/DB I/O, else 3 |
| GS-010, 011, 012, 022 | 5 | network/DB call per item, or unbounded rows |
| GS-002 | 4 | quadratic copy |
| GS-021 | 4 | extra columns over the network |
| GS-001, 013, 014, 017, 019 | 3 | |
| GS-005, 015, 016, 018 | 2 | |

## Caps (applied after the score)

1. Reachability `unknown` never yields `FIX` -> `MEASURE-FIRST`.
2. **Size evidence** for algorithmic rules (GS-001, GS-002, GS-005): these only pay off above a threshold (GS-001 n>=1000,
   GS-002/005 n>=100, see `eval/rule-admission/status.json`). `FIX` requires **strong** evidence that the iterated collection
   is large: it derives from a request object (`req`/`request`/`ctx`/`event`, including `const { items } = req.body`) or from
   an `await` result. A plain **function parameter is only weak evidence** (a helper's argument can be a 6-element config
   list: on atomic-crm three GS-002 findings over deal stages / search columns would have been `FIX` on parameters alone),
   and a collection from a hook, config or constant has none. Weak or no evidence -> `MEASURE-FIRST` (measure with a
   realistic scenario before touching it). For GS-001 the searched array may be any input-shaped value.
3. A loop with `break`/`return` (GS-003) -> `MEASURE-FIRST`: parallelizing changes which calls run.
4. Rules without an admission benchmark (`admission: pending`, `fix_class: report-only`) get verdict `REPORT`
   (never auto-fixed) instead of `FIX`/`MEASURE-FIRST`. A would-be `SKIP` stays `SKIP`.

## Thresholds

`FIX >= 40`, `MEASURE-FIRST 20-39`, `SKIP < 20`.

Deviation from the first draft (FIX >= 30, MEASURE-FIRST 12-29, SKIP < 12): with confidence <= 1 the draft thresholds were
unreachable (max 5x5x1.0 = 25). With confidence x5 they were reachable but classified a network call in startup code
(2 x 5 x 3.5 = 35) as `FIX`, which breaks "do not optimize cold paths". Chosen so that, with syntactic confidence 3.5:
a network/DB call is `FIX` from frequency 3 up (>= 52), a render/handler-path O(n) pass of cost 2 is `MEASURE-FIRST`
(35), startup/init network calls are `MEASURE-FIRST` (35), script loops are `SKIP` (17.5). Calibrated on the 9 triage
cases in `eval/benchmark/dev/triage/` (tiny set) and to be re-checked on the real repos.

## v0 scope and limits

Intra-file analysis + import graph (relative imports and the `@/` -> `src/` alias) + framework conventions. No claim about
DI containers (Nest providers), dynamic `import()` with computed paths, or dynamic dispatch: those fall to `unknown` ->
`MEASURE-FIRST`. Barrel files and path aliases other than `@/`/`~/` are not resolved.
