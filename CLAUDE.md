# CLAUDE.md — greenskill-analyser (JS/TS)

How to work **in this repo**. The skill's runtime behavior (workflow, triage, rule text) has a single source of
truth: `greenskill-analyser/SKILL.md` and `references/`. This file records design constraints, decisions and dev
commands; do not duplicate runtime instructions here, link to them.

## Project

`greenskill-analyser` is a Claude skill that finds code wasting resources (CPU, memory, I/O, network, energy) in
**JavaScript/TypeScript** codebases, fixes it safely, **proves the gain with measurements**, and **reports the
token cost of the analysis**. Target: real projects, not only a demo.

- Triggers: `/greenskill-analyser`, "réduis la consommation de ce code", "éco-conception", "reduce resource usage", "find N+1", "memory leak".
- Stack: Node >=18, browsers; React/Next, Express/Fastify/Nest, Prisma/TypeORM/Sequelize/Knex/Mongoose.
- **Target runtime of the skill itself: Claude Code (or Cowork)**, because it needs a real shell, git worktrees,
  test runs, profilers and subagents. It is not designed for claude.ai chat.
- "National subject" = the competition subject our team built code for; that code is evaluation target B.
- Reference points: Creedengo (cite IDs only, own wording), SCI formula, built-in `/code-review` and existing perf skills as baselines.

## Delivery (single phase)

No Alpha/Beta split. Work in priority order; the **cut line** is: `core-js`, `io`, `supabase`, `react` packs + gates +
measure + report + ledger, demonstrated on QuantiteQualite and >=1 OSS repo with the French restitution. After that, in
order: full 5-condition A/B, more OSS repos, `game-loop`, `web-perf`, description optimization. Stretch: SARIF, CI baseline, monorepo, Vue/Angular/Svelte.

## Repo layout

```
greenskill-analyser/              # THE DELIVERABLE
  SKILL.md                        # runtime workflow (< 500 lines); source of truth
  references/
    catalogue.md                  # index of admitted rules
    rules/<pack>.md               # each > 300 lines needs a table of contents
    measure.md  triage.md  config.md
  scripts/                        # Node ESM; deps vendored
    scan/ fix/ measure/ report/
  assets/report-template.md
eval/
  benchmark/dev/                  # planted cases + decoys used to tune the scanner
  benchmark/test/                 # SEALED: never read while tuning; run only for reporting
  rule-admission/                 # one micro-benchmark per rule (see below)
  targets/                        # national-subject code + 2–3 OSS repos
  driver/                         # runs conditions headlessly, writes tokens.json
  runs/<condition>/<run-id>/      # raw outputs, never hand-edited
  results/                        # regenerated from runs
docs/restitution/
```

## Design principles (non-negotiable)

1. **Script first, LLM second.** Scanner picks candidates; Claude reads only flagged snippets.
2. **AST, not regex.** One parser: the TypeScript compiler API with `allowJs` for both JS and TS. Regex fallback
   only in degraded mode, confidence capped at `low`.
3. **Triage before fixing**, using the hotness model below (a computed score, not LLM judgment). The LLM may only
   override with a written rationale.
4. **Minimal, behavior-preserving patches**, one pattern each, no public API change, no new dependencies
   (e.g. no `p-limit`; use a small inline helper).
5. **Gates on every fix** (see Fix pipeline). Failing patch is reverted, never adjusted until green.
6. **Measure before claiming**, with the noise rule below. Proxies are labelled as proxies.
7. **Token ledger on every run**, from a real data source (below).
8. **Progressive disclosure**: load only the pack matching the detected stack.
9. **Description**: bilingual and pushy but within the packaging validator's length limit (check it); must not collide with `/code-review`.

## Rule admission (a rule must earn its place)

Modern V8 makes some "classic" anti-patterns free (`+=` string building uses ropes; regex literals and
`new RegExp(str)` are cached; chained array passes are constant-factor). So every rule needs, in `eval/rule-admission/GS-xxx/`:

- a micro-benchmark on **current Node LTS** (and a browser engine for front rules) showing a gain beyond the noise rule,
- the **threshold** where it matters (input size, iteration count) and a matcher/triage condition that encodes it,
- status `admitted` / `demoted` (report-only, never auto-fixed) / `dropped`, with the benchmark numbers recorded.

Rules failing the benchmark are demoted or dropped. This also prevents "zero fixes on decoys" being met trivially by
rules that never matter. Re-run admission when the Node LTS changes.

Rule schema (in `references/rules/<pack>.md`): ID `GS-xxx`, pack, languages, framework/version constraints,
Creedengo ID if any, detection (AST matcher, loop/hot requirement), **fix class**, fix before/after, **semantic risks**,
false-positive guard, metric, admission status + threshold.

Packs, priority order (each rule subject to admission): `core-js` (linear lookup in loops, O(n²) spread in reducers,
repeated parse/serialize, heavy sync work on hot paths, sequential await in loop with capped concurrency), `io`
(HTTP/fetch/LLM/MCP/file calls in loops or map, client recreated per call, repeated idempotent calls, `*Sync` fs in
handlers), `supabase` (query in loop → `.in()`/single query, `.select('*')`/no columns, no `.limit()/.range()`, sequential
inserts → batch, client created per call/render, realtime channel without `removeChannel`, repeated `auth.getSession`),
`react`, then `game-loop` (phaser/pixi/howler) and `web-perf`. No ORM/SQL pack: the national subject uses Supabase.
I/O and Supabase rules are admitted on a **call-count proxy** with a mocked client, labelled as proxy.

### Fix classes

1. **Deterministic codemod** (mechanical, TS-compiler based): hoisting, Set/Map conversion, whole-library import → subpath.
2. **Template-guided patch** (LLM-authored from a rule template, still gated): N+1 batching, sequential awaits →
   capped concurrency, effect cleanup. Needs written rationale and extra review of semantic risks.

Listed semantic risks must be checked per rule. Examples: `JSON.parse(JSON.stringify(x))` → `structuredClone` is **not**
behavior-preserving (Dates, `toJSON`, `undefined`, class instances, functions throw); `Promise.all` changes ordering,
error timing and rejection behavior; lazy → eager evaluation changes side effects.

## Findings schema

`findings.json` entry: `fingerprint` (stable hash of rule + enclosing symbol + normalized AST of the match, **not**
line numbers), `rule`, `pack`, `package`, `file`, `line`, `end_line`, `column`, `end_column`, `snippet`, `in_loop`,
`hot_context`, `confidence`, `severity`, `fix_class`, `hotness`, `verdict`, `rationale`, `risk`. Baselines,
idempotent reruns, suppressions (`// greenskill-ignore GS-xxx: reason`) and SARIF key off `fingerprint`.

## Hotness model

`hotness = frequency × unit_cost × confidence`, each on a 1–5 scale with defaults documented in `references/triage.md`:

- **frequency**: 5 request handler / render / reducer / event handler, 4 loop over unbounded input, 3 loop over
  bounded-but-large input, 2 startup/init, 1 script/test/migration.
- **unit_cost**: 5 network/DB call, 4 file I/O or sync CPU block, 3 allocation-heavy, 2 O(n) extra pass, 1 trivial.
- **confidence**: 1.0 type-confirmed, 0.7 syntactic only, 0.4 regex fallback.

Defaults: `FIX` ≥ 40, `MEASURE-FIRST` 20–39, `SKIP` < 20, with confidence mapped ×5 onto the 1–5 scale (5 / 3.5 / 2); the earlier 30/12 defaults were unreachable or classified cold network calls as FIX (see `references/triage.md`). Thresholds are calibrated on `benchmark/dev` and re-checked on real repos. Algorithmic rules also need static size evidence to reach `FIX`.
**v0 scope**: intra-file analysis + import graph + framework-convention entry points (Express route registration,
Next file-based routes/handlers, React components). No claims about DI containers (Nest) or dynamic dispatch;
unknown reachability → `MEASURE-FIRST`, never `FIX`.

## Fix pipeline

1. Create a git worktree; **setup step**: install deps (offline cache if needed), copy required untracked env files,
   handle pnpm symlinks/workspaces.
2. **Run gates on the unpatched worktree first** (typecheck, lint, tests). Pre-existing failures and flaky tests
   are recorded as baseline and never blamed on a patch; flaky tests are rerun 3×.
3. Apply patch, rerun gates; revert on any new failure. Commit `fix(GS-xxx): …` on `green/<rule-id>`.
4. **Behavior check**: changed lines must be covered by tests (coverage report) or by the measurement scenario; else
   run a differential check (same inputs, compare outputs before/after). Green tests alone do not prove safety on weak suites.
5. Test and scenario commands come from config and execute arbitrary code: fine on the user's repo, but run OSS
   targets in a sandbox (container or no-network, throwaway user).

## Measurement and claims

- Same scenario, data, machine state; 1 warm-up discarded; ≥7 runs; keep min/median/max.
- **Noise rule**: a gain is claimed only if the before and after ranges (min–max, or IQR) do not overlap; otherwise
  report "no measurable gain".
- **Scenario must execute the changed code**: verify with counter hits or coverage; otherwise the measurement is void.
- Metrics: wall/CPU time, peak heap, event-loop lag, SQL/HTTP/fs call counts, bytes, render counts, bundle bytes (esbuild metafile).
- Energy: optional tools (RAPL, Scaphandre, CodeCarbon, Lighthouse/EcoIndex) need extra installs and conflict with
  "no runtime network"; they are **optional**, otherwise SCI-based estimate labelled as estimate.
- **Break-even needs a frequency**: `executions_per_day` is an explicit config input (no default claim). Report
  break-even = analysis cost ÷ gain per execution as a sensitivity table (low/mid/high executions × low/mid/high
  token→energy assumptions). Token→energy conversion is an assumption, never a fact. Also report gain per 10k tokens.

## Token ledger data source

Scripts cannot see model usage, and the model cannot reliably self-report. Therefore:

- **Eval runs**: `eval/driver` runs each phase (scan, triage, fix, measure, report) as a separate headless
  `claude -p --output-format json` call and writes the returned `usage` into `tokens.json`. No hand entry.
- **Interactive use**: `report` parses the Claude Code session transcript (JSONL) and attributes usage to phases by
  tool-call markers; the result is labelled `source: transcript` and `approximate`.
- If neither is available, tokens are reported as "unavailable", never estimated silently.

## Evaluation protocol

Targets: (A) planted benchmark, split **dev** (tuning) and **sealed test** (reporting only); (B) national-subject code;
(C) 2–3 OSS JS/TS repos (Node API, React app, library; <~50k lines, tests, runnable scenario, permissive license).
Real repos are the unbiased check against overfitting to our own planted cases.

Conditions (same targets and scenario, ≥3 runs each):
1. naive "optimize this code"; 2. built-in `/code-review`; 3. an existing generic perf skill (read its `SKILL.md` first);
4. static-analysis only (Creedengo JS plugin / ESLint rules, where they cover our rules), to show what the LLM and triage layers add; 5. `greenskill-analyser`.

Labeling: TP/FP/miss on real repos and baseline outputs are judged **blind** (condition hidden) against a written
rubric, since baselines do not emit our schema; skill-creator's blind-comparator agent can do the judging, with a human
spot-check. Record per run: TP, FP, misses, gates green, behavior regressions, measured gain, tokens, wall time.

Scanner targets on the **sealed test set**: recall ≥ 85%, precision ≥ 80%, zero fixes on decoys, zero behavior regressions.
Human-review the eval viewer before revising the skill. Trigger evals include **should-not-trigger near-misses**
("explain what N+1 is", generic PR review, "format this file") in FR and EN.

## Dev commands (fill in as built; keep this section accurate)

```bash
npm test                              # matcher unit tests (fixtures per rule)
npm run bench:admit -- GS-xxx         # rule-admission micro-benchmark
npm run bench:dev                     # scanner on benchmark/dev (tuning)
npm run bench:test                    # scanner on SEALED benchmark/test (reporting only)
npm run eval -- --condition <1..5> --target <A|B|C> --runs 3
npm run results                       # regenerate eval/results from eval/runs
npm run validate-skill                # frontmatter/description length, SKILL.md < 500 lines
npm run package                       # build the .skill (check size: typescript is large; esbuild is platform-specific)
```

Skill-run commands (`scan`, `fix/gate`, `measure/run`, `report`) are documented in `SKILL.md`, not here.

## Conventions

- English for skill files and comments; FR + EN triggers; restitution in French.
- Node ESM; deps vendored; no runtime network in the skill.
- One pattern per commit, branch `green/<rule-id>`, message `fix(GS-xxx): <what>`.
- Never hand-edit `eval/runs/` or `eval/results/`.

## Do not

- Do not optimize cold paths or code without a plausible hot path.
- Do not claim a gain without a measurement that passes the noise rule; do not invent energy figures.
- Do not claim "in a loop" from text matching; do not tune against `benchmark/test`.
- Do not add dependencies to the user's project; do not use unbounded parallelism (always cap).
- Do not copy Creedengo text (GPL); cite IDs only.
- Do not name any skill `code-review`; do not install third-party skills without reading their `SKILL.md`.
- Do not change public APIs or behavior to chase a gain; no whole-file rewrites.
- Do not commit secrets, tokens or personal data.

## Targets

- **B — QuantiteQualite** (national subject): React 19, Vite 8, TS 7, Vitest 5, Supabase. Local `QuantiteQualite-main/`
  is a v0 skeleton and not a git repo; evaluate on the **latest GitHub clone** in `eval/targets/quantite-qualite/`, SHA
  pinned per run. Gates: `npm run typecheck|test|test:coverage|build`. Do not modify its `.github/` (shared Sonar workflow).
- **C1 — marmelab/atomic-crm** (MIT): React + Vite + supabase-js + react-query, vitest (`npm run test:unit:app`).
  Large; scope scans to `src/`. Validates `supabase` + `react`.
- **C2 — alfaarghya/alfa-leetcode-api** (MIT): Express + outbound HTTP/GraphQL + MCP, `vitest run`, `tsc`. Validates `io` + `core-js`.
- **C3+**: the user's own repo (pending URL) and 1–2 more OSS later. Before adopting any target: check the LICENSE file,
  green tests on a clean clone, and a runnable scenario that exercises the I/O paths.

## Resolved decisions

Single phase; Supabase (no ORM); project in `greenskill/`; npm network available; headless `claude -p` allowed;
Node 22, git 2.53 and Claude Code 2.1 present. Still needed from the user: QuantiteQualite GitHub URL + branch; their own repo URL.
