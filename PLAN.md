# PLAN.md — greenskill-analyser build checklist

Spec: `CLAUDE.md`. Tick a box only when its **check** passes. Cut line = end of Phase 10.
Legend: `[x]` done · `[ ]` todo · `[!]` blocked (reason noted)

## Phase 0 — Setup
- [x] Create `greenskill/` layout, move `CLAUDE.md` in, refresh spec (single phase, supabase/io packs, targets)
- [x] Clone OSS candidates, pin SHAs, check licenses
  - atomic-crm `3db4d5befc143a8def15ce4c1f504b0918a287fc` (MIT) · alfa-leetcode-api `783321143eb21b847a9b0119a37920f04ba3324a` (MIT)
- [x] Workspace `package.json` + `.gitignore`
- [x] `git init` in `greenskill/` (`eval/targets/*/` gitignored; clones pinned by SHA in this file)
- [x] Install workspace deps (tsc 5.9.3, vitest 3.2.7 verified) — **check**: `npx tsc -v` and `npx vitest --version` work
- [x] Baseline gates on alfa-leetcode-api: ci ok, tsc ok, 247/247 tests green (sandboxed, loopback up); results in `eval/targets/baselines.md`
- [x] Baseline gates on atomic-crm: ci ok, typecheck ok, tests 937 pass / 12 baseline failures in sandbox (network + load timing; 41/41 pass alone unsandboxed ×3); see `eval/targets/baselines.md`
- [ ] **User inputs**: QuantiteQualite GitHub URL + branch; user's own repo URL

## Phase 1 — Rule admission (gate for every rule)
- [x] Harness `eval/rule-admission/run.mjs`: runs each micro-benchmark on Node 22, writes `status.json` (admitted/demoted/dropped + threshold + numbers)
- [x] Micro-benchmarks for candidate rules: includes-in-loop vs Set, spread-in-reduce, await-in-loop vs capped concurrency, string concat, regex in loop, structuredClone vs JSON clone, sync fs in handler, whole-library import size (esbuild)
- [x] Call-count proxy benchmarks with mocked client: fetch in loop, supabase query in loop (N+1 → `.in()`), sequential inserts → batch
- [x] **Check**: every candidate rule has a recorded status; dropped/demoted rules documented with numbers; ≥5 rules admitted

## Phase 2 — Scanner core
- [x] TS compiler API with `allowJs`; file walker honoring include/exclude
- [x] Loop/hot-context analysis (for/while/map/forEach/reduce, async callbacks)
- [x] Findings schema with stable `fingerprint` (no line numbers), end line/column, `fix_class`, `severity`
- [x] Suppressions `// greenskill-ignore GS-xxx: reason`; degraded mode (see log: no regex fallback)
- [x] Matchers for admitted `core-js` + `io` rules, one fixture test file per rule
- [x] **Check**: `npm test` green; each matcher has ≥1 positive and ≥1 decoy fixture; fingerprint unchanged after inserting unrelated lines

## Phase 3 — Supabase + React matchers
- [x] `supabase` matchers: query in loop, `select('*')`/no columns, no limit/range, client per call/render, channel without `removeChannel`, repeated `auth.getSession`
- [x] `react` matchers: unstable effect deps, missing cleanup, derived state in effect, work in render
- [x] **Check**: fixtures green; scan of atomic-crm `src/` completes and produces a findings file

## Phase 4 — Benchmark
- [x] `eval/benchmark/dev`: planted cases + decoys per admitted rule, `labels.json`
- [x] `eval/benchmark/test` (sealed): written once, not read during tuning
- [x] `eval/benchmark/score.mjs`: recall / precision / decoy-fix count
- [x] **Check**: dev meets recall ≥85%, precision ≥80%, 0 decoy fixes. Sealed test run **once** at Phase 11

## Phase 5 — Hotness and triage
- [x] `hotness.mjs`: frequency × unit_cost × confidence (1–5 scales); thresholds FIX ≥40, MEASURE-FIRST 20–39, SKIP <20 (deviation, see log)
- [x] Entry-point detection: React components, Express handlers, Vite/Next conventions, Supabase edge functions; unknown reachability → MEASURE-FIRST
- [x] `references/triage.md`
- [x] **Check**: on dev benchmark all decoys → SKIP/MEASURE-FIRST, planted hot cases → FIX; calibrated on dev only

## Phase 6 — Fix pipeline
- [x] `worktree.mjs`: create worktree, setup step (deps, env files, pnpm symlinks), cleanup
- [x] `gate.mjs`: baseline gates on unpatched tree first, flaky rerun ×3, revert on new failure
- [x] Deterministic codemods (hoist, Set/Map, subpath import) + template-guided patch flow (await-loop, N+1)
- [x] Changed-line coverage check, differential fallback; no new dependencies
- [x] **Check**: on benchmark, a deliberately breaking patch is reverted; a good patch commits as `fix(GS-xxx)` on `green/<id>`; diff is minimal

## Phase 7 — Measurement
- [x] `measure/run.mjs`: warm-up discarded, ≥7 runs, min/median/max, noise rule (non-overlapping ranges)
- [x] Call counters (fetch, supabase, fs) via mock/hook; React render counter; bundle diff via esbuild metafile
- [x] Scenario-hits-changed-code verification
- [x] **Check**: known fixed case shows gain passing the noise rule; a no-op change reports "no measurable gain"

## Phase 8 — Report and token ledger
- [x] `eval/driver/`: each phase as headless `claude -p --output-format json`, usage written to `tokens.json`
- [x] Transcript-parse fallback labelled `approximate`; missing data reported "unavailable"
- [x] `report.mjs` + `assets/report-template.md`: gains, ledger, gain per 10k tokens, break-even sensitivity (`executions_per_day` × low/mid/high)
- [x] **Check**: one full run yields before/after + real `tokens.json` + sensitivity table, no hand entry

## Phase 9 — SKILL.md and references
- [ ] `SKILL.md` (<500 lines) encoding frame → scan → triage → fix → measure → report
- [ ] Bilingual description within validator length; `references/catalogue.md`, `rules/<pack>.md` (TOC if >300 lines), `measure.md`, `config.md`
- [ ] `.greenskill.json` support, diff scope; `validate-skill` script
- [ ] **Check**: `npm run validate-skill` passes; skill loads in Claude Code; `/greenskill-analyser` runs on the benchmark

## Phase 10 — End-to-end on real code (CUT LINE)
- [ ] QuantiteQualite latest GitHub clone, SHA pinned, full pipeline
- [ ] alfa-leetcode-api full pipeline (`io`, `core-js`)
- [ ] atomic-crm scoped to `src/` (`supabase`, `react`)
- [ ] Package `.skill`; check size
- [ ] **Check**: ≥1 verified fix with measured gain on QuantiteQualite **and** ≥1 OSS repo; gates green; tokens recorded

## Phase 11 — Evaluation
- [ ] 5 conditions (naive, `/code-review`, existing perf skill, static-analysis only, ours) × targets × ≥3 runs
- [ ] Blind labeling with rubric (comparator agent + human spot-check)
- [ ] Sealed benchmark/test run once; results via `npm run results`
- [ ] **Check**: tables regenerate from `eval/runs`; targets met or misses reported honestly

## Phase 12 — Triggers and restitution
- [ ] Trigger evals FR + EN incl. near-misses ("explain N+1", generic PR review)
- [ ] Description optimization (last, `claude` CLI)
- [ ] French restitution in `docs/restitution/`: detection, fixes, before/after, token ledger, break-even, limits; demo script
- [ ] **Check**: trigger pass rates recorded; restitution reviewed by the team

## Stretch
- [ ] `game-loop` pack (phaser/pixi/howler) · `web-perf` pack · user's own repo + 1–2 more OSS · SARIF · CI baseline · monorepo

## Log (append dated entries)
- 2026-12-04: Phase 0 layout, spec refresh, clones and package.json done; installs/baselines blocked on permission.
- 2026-12-04: git init, workspace deps installed. Admission harness + 5 benchmarks run on Node 22.22: GS-001 includes→Set admitted (n≥1000), GS-002 spread-in-reduce admitted (n≥100), GS-003 await-loop→capped pool admitted (latency proxy), GS-004 string `+=` dropped (ropes, confirmed), GS-005 regex-in-loop: `new RegExp(str)` still 2–5x slower than hoisted, contradicting the 'cached' assumption in CLAUDE.md for the constructor form; needs a literal-vs-constructor split before admission.
- 2026-12-04: GS-005/006 split resolved: `new RegExp(constant)` in a loop is admitted (2–5x), regex literal in a loop is dropped (≈1x, noise). CLAUDE.md "regex literals and `new RegExp(str)` are cached" holds for literals only. Threshold for GS-001 varies between runs (n=100 vs 1000 at the margin): use n≥1000 as the conservative matcher condition. Admitted so far: GS-001, 002, 003 (proxy), 005 (4 of the ≥5 needed); dropped: 004, 006.
- 2026-12-04: Phase 1 benchmarks complete (GS-001..012, Node 22.22.1). Admitted (8): GS-001 includes→Set (n≥1000 conservative), 002 spread-in-reduce, 003 await-loop→capped pool (proxy), 005 `new RegExp` in loop, 009 whole-lodash import → subpath (6.06x bytes), 010 fetch dedupe+cap (proxy), 011 supabase `.eq` loop→`.in()` (proxy, 5–106x), 012 sequential inserts→batch (proxy, 5–102x). Dropped: 004 string `+=`, 006 regex literal in loop, 007 structuredClone (0.45x: it is SLOWER than JSON clone here, and not behavior-preserving, so no rule). GS-008 sync fs: wall time shows no gain (~), but the real cost is event-loop blocking, which wall time doesn't capture; status kept 'dropped' on wall time, to be re-benchmarked with event-loop-lag metric in Phase 7 before final call (do not auto-fix meanwhile). Proxy rules (003, 010–012) are call-count/latency on a mocked 2ms client, labelled proxy; real gain depends on real latency.
- 2026-12-04: Phase 0 baselines done (alfa 247/247; atomic-crm 12 sandbox-dependent baseline failures recorded). Remaining Phase 0: QuantiteQualite URL+branch, user's own repo (C3) URL.
- 2026-12-04: Phase 2 scanner core done (greenskill-analyser/scripts/scan/: ast, walk, suppress, scan, index, rules/core-js, rules/io; GS-001/002/003/005/010). 24 tests green (fixture positive+decoy per rule, fingerprint stability under inserted lines, suppressions, degraded mode). DEVIATION: no regex fallback implemented; 'degraded' = AST on a file with syntax errors, confidence capped 0.4. Matchers are intra-file/syntactic (no type checker), confidence 0.7. Scan results: atomic-crm src/ 387 files → 19 findings (GS-001 10, GS-003 5, GS-002 4 after adding stream/flow-control guards); alfa-leetcode-api src/ 45 files → 0 findings (no loops over I/O; plausible, not yet verified by hand). GS-003/GS-001 guards are heuristics and unvalidated against a labelled set until Phase 4. `typescript` is imported from node_modules; vendoring is a Phase 9 packaging task. GS-005 admission threshold/GS-001 n≥1000 condition cannot be encoded statically; left to hotness.
- 2026-12-04: Phase 3 done. supabase pack GS-011 (query-by-key in loop), 012 (insert in loop), 013 (client per render/loop), 014 (channel w/o removeChannel/unsubscribe in file), 015 (repeated getSession), 021 (select('*')/no cols), 022 (awaited read w/o limit/range/single); react pack GS-016 (unstable deps), 017 (effect w/o cleanup), 018 (derived state in effect), 019 (sort/reduce/JSON.parse in render). 57 tests green (positive+decoy per rule). ADMISSION: only GS-011/012 (plus core-js/io) have benchmarks (mocked-client proxy). GS-013..022 have NO admission benchmark yet: findings carry `admission: 'pending'` and `fix_class: 'report-only'` (never auto-fixed) until benchmarked (select('*')/limit need a bytes proxy; react rules need the Phase 7 render counter). atomic-crm src/ scan: 387 files → 26 findings (GS-001 10, GS-002 4, GS-003 5, GS-019 4, GS-017 1, GS-018 1, GS-022 1); NO supabase N+1/insert findings, because atomic-crm routes almost all data access through ra-supabase and has only ~4 direct `.from()` calls — it validates the react pack well but the supabase pack only weakly; QuantiteQualite is the real supabase target. Review fixes from real output: GS-018 skipped resets like setX(null/false) (3 FPs); GS-022 requires an awaited chain (returned builders may be refined later). No labelled precision/recall yet (Phase 4).
- 2026-12-04: Phase 4 done. dev: 31 planted + 36 decoys over 7 admitted rules (GS-001/002/003/005/010/011/012). First run recall 93.5% (2 misses), precision 100%; tuned on dev only: (1) GS-003 treats pure counters (`i++`, `i += 1`) as non-dependencies (`carriedNames`), (2) GS-011/012 treat variables mutated in the loop as loop-dependent (`while` loops with index counters). Result: dev recall 100%, precision 100%, 0 decoy flags. CAUTION: dev was written by the same author as the matchers and the first miss/fix cycle is the only evidence of tuning; 100% on a small dev set is not a generalization claim. Sealed test written AFTER dev tuning (6+6 cases per rule in different idioms: .js/.mjs/.ts, classes, nested loops, `got`, `upsert`, `forEach`), hashed in `eval/benchmark/test.sha256`, NOT run. It is run once at Phase 11. Decoy gate is currently 'decoy flags = 0' (scanner-level); becomes 'decoy FIX verdicts = 0' after Phase 5.
- 2026-12-04: Phase 5 done. `scripts/scan/{hotness,entrypoints,triage}.mjs`, `references/triage.md`. SPEC DEVIATIONS (CLAUDE.md edited to match): (1) thresholds FIX>=30/MF 12-29/SKIP<12 are unreachable with confidence<=1 (max 25) and, with confidence x5, classified startup network calls as FIX; now confidence x5 (5/3.5/2) and FIX>=40, MF 20-39, SKIP<20. (2) Added verdict `REPORT` for rules without an admission benchmark. (3) Added static size-evidence cap: algorithmic rules (GS-001/002/005) reach FIX only if the iterated collection derives from input (param/await/request), since admission thresholds (n>=1000/100) can't otherwise be checked; (4) GS-003 with early exit capped at MEASURE-FIRST. Real-repo effect on atomic-crm: before size cap 19 FIX of 26 (mostly GS-001 against small config arrays like dealPipelineStatuses) -> after: 8 FIX / 11 MEASURE-FIRST / 7 REPORT. Dev check: 9 triage cases (Next route, Express + import-graph helper, component render, script, module init, orphan util, pending rule) all match; 63 tests green. CAVEATS: thresholds chosen by reasoning about these cases and are NOT validated beyond 9 cases; entry-point detection is conventions only (aliases other than @/ and ~/ and barrel files unresolved); GS-003 unit cost relies on a name regex for 'looks like I/O'. The 8 remaining atomic-crm FIX verdicts have not been checked by hand.
- 2026-12-04: Phase 6 done (greenskill-analyser/scripts/fix/: util, worktree, gate, codemods, patch-checks, behavior, fix). Check evidence (test/fix/fix.test.mjs, real tsc + vitest gates in a throwaway fixture repo, 73 tests green): a breaking template patch is reverted (gate test: new failures), an API-changing patch and an undeclared-dependency patch are refused/reverted, the good GS-001 codemod commits `fix(GS-001): ...` on `green/GS-001` (+2/-1 lines, differential-pass) and the original checkout stays clean. Design points: (1) baseline gates run on the unpatched worktree first; failing gates rerun x3 to split consistent failures from flaky; only NEW failures count, matched by line-number-free names; a failure with no parsable names is treated as a regression (conservative). (2) GS-001 codemod handles only `.includes()` on a plain identifier whose TS-checker type is an array (a string receiver is refused; indexOf is refused: NaN/-0 differ) — this is the first type-confirmed check in the pipeline. (3) GS-005 codemod hoists constant `new RegExp` (g/y refused). (4) Template-guided fixes are supplied as exact-match `edits` or a unified diff and go through the same checks (<=3 files, <=60 changed lines, no whole-file rewrite, no manifest/lockfile change, no undeclared imports, public API surface of changed files identical, only the finding's file). (5) Behavior check: lcov changed-line coverage if `coverage_cmd` is configured, else a differential run (same inputs, before vs after, values/rejections/throws) for self-contained modules, else the fix is committed with `Behavior-check: unverified` and `verified:false` — never reported as verified. (6) Setup: node_modules hardlink-copied (`cp -al`, keeps pnpm relative symlinks) else lockfile-based install with --ignore-scripts; .env* copied. LIMITS/NOT DONE: no whole-library-import -> subpath codemod (no scanner rule GS-009 yet); no GS-002/003/010/011/012 codemods (these are template-guided, rule templates come in Phase 9 references/rules); coverage path untested against a real lcov run (only the parser/verdict are unit-tested); differential needs hand-written inputs and self-contained modules; OSS targets still need the sandboxed run (no network-less execution implemented in sh()).
- 2026-12-04: Phase 7 done (scripts/measure/: hook, run, stats, probes, bundle; 7 tests, 80 total across the repo). Design: `hook.mjs` is injected with NODE_OPTIONS=--import into every node process of the scenario (works for `node x.js`, `npx tsx`, `npm run`), collecting cpu, sampled peak heap (5 ms), event-loop delay (p99/max), fs/http/fetch call counts, custom counters and probe hits; scenarios use `globalThis.__gs` (`mark('start'|'end')` for region timing, `count`, `instrument(client)` counts supabase-like `from()/rpc()` calls). Runner: 1 warm-up/side discarded, >=7 measured runs, interleaved B/A/B/A to cancel drift, min/median/max (+ q1/q3), noise rule = min-max ranges must not overlap else 'no measurable gain'; counters are exact when variance is 0. Scenario-hits-changed-code: probes are injected before the statement containing each changed line in a COPY of the after tree and the scenario runs once untimed; no probe hit => verdict `void`. Bundle diff via esbuild metafile (deterministic bytes). Checks: includes->Set shows gain with non-overlapping ranges and probe hits; a no-op change (`push` -> index assign) gives 'no measurable gain' (stable over 5 reruns); scenario that skips the code is void; N+1 -> batched gives exact 50 -> 1 query counts (labelled proxy); fetch dedupe+parallel gives exact 20 -> 1 with the 5 ms latency mock labelled PROXY; lodash whole -> subpath bundle bytes drop >2x. LIMITS: heap is sampled (short allocations can be missed) and per-process, no forced GC; `wall_ms` for a whole command includes process startup unless the scenario marks a region (use marks); energy not measured (SCI estimate is the report phase); React render counts need a scenario-side Profiler calling `__gs.count` (no built-in React helper yet); probes need the scenario to run the changed file through the same entry (a bundled/transpiled copy would hide hits); event-loop lag for GS-008 (sync fs) is measured but GS-008 was not re-benchmarked yet; not yet run against QuantiteQualite or the OSS targets, and OSS scenarios must still run in a sandbox.
- 2026-12-04: Phase 8 done. Code: eval/driver/{run.mjs,prompts/*,demo-target/}, scripts/report/{report,ledger,transcript}.mjs, assets/report-template.{fr,en}.md (+ report-template.md = en). CHECK RUN (eval/runs/condition-5/phase8-demo, gitignored): 6 headless `claude -p --output-format json` calls (calibration + scan, triage, fix, measure, report), real usage written to tokens.json by the driver, report regenerated afterwards by script with the full ledger. Demo target = tiny TS app with 2 planted patterns. Results: both fixes committed (GS-001 codemod +2/-1, coverage-verified; GS-003 template patch written by Claude, +10/-4, capped concurrency 5, coverage-verified, passed all structural checks, one attempt), both measured (GS-001 wall 172 -> 5.4 ms, CPU -170 ms/exec, passes noise rule, probe confirms scenario hits changed lines; GS-003 wall -55 ms but PROXY, simulated 2 ms latency). TOKEN COST of this tiny demo: 715,760 tokens processed (fresh non-cache 128,956; cache read 586,804; output 6,551; $0.61 as reported by the CLI), of which a fixed per-call harness overhead measured with an empty call is 27,951 x 5 = 139,755. Break-even (assumption-based, NOT facts): 25k-2.3M executions of the fixed path depending on tokens->Wh (0.05/0.3/1.5 Wh per 1k tokens) x core watts (10/30/65 W); with the demo's configured executions/day (1k/100k/10M) that is 0.003 to 760,000 days. i.e. an analysis of two findings only pays off for code executed ~10^5+ times; say so in the restitution. FINDINGS DURING THE RUN: (1) finding paths were relative to the scanned sub-directory, so fix could not address files; scan CLI now emits paths relative to the git top level (`base`). (2) whole-file-rewrite check misfired on a 22-line file; ratio now applies only to files > 50 lines. (3) CPU now measured over the marked region (process startup of tsx/node dominated cpu_ms). (4) wrapper processes (npx/tsx) are excluded from metrics when the scenario marks a region. LIMITS: transcript fallback attribution is a heuristic and only unit-tested on a synthetic transcript (the real session JSONL structure was inspected, not parsed end-to-end); energy conversion uses placeholder assumptions spanning two decades; the demo is the author's own tiny target, so it shows the pipeline works, not that it generalizes; the scan/triage calls are LLM calls that just run a script (kept to follow the 'each phase is a headless call' spec; they cost ~160k tokens of mostly cache reads for no analysis work).
