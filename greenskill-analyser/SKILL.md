---
name: greenskill-analyser
description: Finds code that wastes resources (CPU, memory, I/O, network, energy) in JavaScript/TypeScript projects (Node, React, Next, Express, Supabase), fixes it with minimal gated patches, proves each gain with measurements, and reports the token cost of the analysis. Use for resource-usage reduction and eco-design, not for general code review. Triggers - /greenskill-analyser, reduce resource usage, find N+1 queries, memory leak, sequential awaits, wasted renders, over-fetching, éco-conception, réduis la consommation de ce code, gaspillage de ressources, optimise la consommation énergétique. Do not use for PR review, formatting, or explaining a concept.
---

# greenskill-analyser

Find resource waste in JS/TS, fix it safely, **prove** the gain, and **report what the analysis itself cost**. It needs a real shell, git, the project's tests, and Node >= 18 (Claude Code or Cowork; not claude.ai chat).

Respond in the user's language (French or English). The report is generated in `report.lang` from the config (default French).

## Non-negotiable rules
1. **Script first, you second.** Scripts pick candidates; you read only the flagged snippets. Never grep the whole repo for patterns yourself.
2. **Triage before fixing.** The verdict comes from a computed score ([triage](references/triage.md)). You may override it only with a written rationale in `overrides.json`.
3. **Only admitted rules are fixed.** Findings with `fix_class: report-only` or verdict `REPORT` are listed, never patched ([catalogue](references/catalogue.md)).
4. **One pattern per patch, one attempt.** A reverted or refused patch is reported, never "adjusted until green".
5. **No claim without a measurement** that passes the noise rule ([measure](references/measure.md)). Proxies are labelled proxies. Never invent an energy figure.
6. **Never** change a public API, add a dependency, parallelize without a cap, optimize a cold path, or touch the user's `.github/` or CI files.
7. **Never read or tune against** `eval/benchmark/test` (sealed).
8. Tokens come from real data only. If unavailable, say "unavailable"; do not estimate silently.
9. Do not push, publish or open PRs. Fixes stay on local branches `green/<rule-id>`.

## Phase 0 - Frame (no scripts yet)
1. Locate the skill directory (the folder containing this file); below it is `$SKILL`. The project root is the git top level of the code to analyse. If the user named a sub-folder, scan only that.
2. Create a run directory outside tracked files: `RUN=<root>/.greenskill/runs/<YYYYMMDD-HHMM>` and suggest (do not do) adding `.greenskill/` to `.gitignore`.
3. Read `.greenskill.json` if present ([config](references/config.md)). Validate with `node $SKILL/scripts/config-check.mjs <root>`.
4. Detect the stack from `package.json` (`react`, `next`, `express`, `fastify`, `@supabase/supabase-js`, ...) and read **only** the matching rule files: always `references/rules/core-js.md`; add `io.md`, `supabase.md`, `react.md` as relevant.
5. Needed inputs, ask once, only if missing and only if a claim depends on it: the **scenario** command per rule (without it a fix can be committed but no gain is claimed), and `executions_per_day` (without it no break-even in days is given). Do not guess either.
6. Token ledger: in an interactive session the ledger is built at the end from the transcript (Phase 5). Note the current time (ISO) now: it is the `--from` boundary.

## Phase 1 - Scan
```
node $SKILL/scripts/scan/index.mjs <scan-root> --out $RUN/findings.json [--diff <git-ref>] [--rules GS-001,GS-003]
```
Parses with the TypeScript compiler API (JS and TS), intra-file analysis, confidence 0.7 (syntactic) or 0.4 (file with syntax errors). Paths in `findings.json` are relative to the git top level. Use `--diff <ref>` for "only what changed vs main". Report the count per rule in one line.

## Phase 2 - Triage
```
node $SKILL/scripts/scan/triage.mjs $RUN/findings.json --out $RUN/findings.triaged.json [--overrides $RUN/overrides.json]
```
Each finding gets `hotness = frequency x unit_cost x confidence`, a `verdict` (`FIX >= 40`, `MEASURE-FIRST 20-39`, `SKIP < 20`, or `REPORT` for non-admitted rules), `hot_context` and a `rationale` string.
- Read the code around every `FIX` and `MEASURE-FIRST` finding (snippet plus ~20 lines). Look for what the script cannot know: tiny bounded input, dead code, test-only path, intentional serialization.
- Override only with evidence: write `$RUN/overrides.json` as `{"<fingerprint>": {"verdict": "...", "rationale": "..."}}` and rerun triage with `--overrides`. An override without a rationale is ignored.
- `MEASURE-FIRST` is not a fix verdict: it means "measure before touching". Leave it unless the user asks you to measure it ([measure](references/measure.md)).

## Phase 3 - Fix (only `FIX` findings)
For each finding with verdict `FIX`, one at a time:
```
node $SKILL/scripts/fix/fix.mjs --repo <root> --findings $RUN/findings.triaged.json --fingerprint <fp> \
  --config <root>/.greenskill.json --out $RUN/fix/<fp>.json [--edits $RUN/edits/<fp>.json]
```
What it does: git worktree on branch `green/<rule>`, setup (dependencies, `.env*`), **baseline gates on the unpatched tree** (typecheck/lint/tests, flaky reruns x3), patch, structural checks (<= 3 files, <= 60 changed lines, no manifest/lockfile change, no undeclared import, public API of changed files identical, only the finding's file), gates again (new failures only), behavior check (coverage of changed lines, else a differential run, else `unverified`), then commit `fix(GS-xxx): ...` or revert.

- **Codemod** (`fix_class: codemod`, GS-001 and GS-005): the command does everything. A refusal is an answer (for example "receiver is not a type-confirmed array"): report it.
- **Template-guided** (everything else): the command refuses with "no codemod". Read the rule's section (fix before/after and **semantic risks**) and write `$RUN/edits/<fp>.json`: a list of `{"file","old","new"}` with each `old` occurring exactly once. Minimal change, same signatures, no new dependency, capped concurrency (limit 5, small inline helper), results kept in order. Check each listed semantic risk against the code and say in one line how you did. Then run the same command with `--edits`.
- Statuses: `committed` (with `behavior`: `covered` / `differential-pass` / `unverified`), `reverted` (reasons listed), `refused`. Never retry a reverted patch.
- Test and scenario commands execute arbitrary code: fine on the user's repo; for third-party repos run them in a sandbox (no network, throwaway user).

## Phase 4 - Measure (each committed fix with a scenario)
```
node $SKILL/scripts/measure/run.mjs --repo <root> --base <base> --commit <commit> --config <root>/.greenskill.json \
  --scenario "<cmd from measure.scenarios[rule]>" --file <changed file> --runs 9 [--proxy] --out $RUN/measure/<fp>.json
```
Use `base` and `commit` from `$RUN/fix/<fp>.json`. Read the verdict: `gain` (ranges do not overlap), `no measurable gain`, `regression`, or `void` (the scenario never executes the changed code). If there is no scenario, say so: the fix stays committed but unmeasured, with no gain claimed. A scenario you write yourself must follow [measure](references/measure.md) (offline, deterministic, `__gs.mark` around the region).

## Phase 5 - Report and token ledger
1. Tokens (interactive use): `node $SKILL/scripts/report/ledger-from-transcript.mjs --run $RUN --from <ISO time from Phase 0>`. It writes `tokens.json` labelled `source: transcript`, approximate. If it fails, the report says "unavailable".
2. `node $SKILL/scripts/report/report.mjs --run $RUN` writes `report.md` and `report.json`: findings by verdict, per-fix status and before/after (min/median/max), the token ledger by phase, gain per 10k tokens, and the break-even sensitivity (executions x energy assumptions, labelled estimates).
3. Give the user a short summary (findings, fixes committed/reverted/refused, measured gains with their proxy labels, tokens, break-even in one sentence) and the path to `report.md`. State honestly when the analysis cost more than it can pay back.
4. List the fix branches (`git branch --list 'green/*'`) and say nothing was pushed. Offer to remove worktrees (`git worktree prune`).

## When there is nothing to fix
That is a valid result. Say so with the counts: findings by verdict, why each `MEASURE-FIRST` was not touched, and which report-only findings exist. Do not stretch weak findings into fixes.

## Limits to state when relevant
Static, intra-file analysis plus an import graph (relative imports and the `@/` alias); no type checker except during a fix; no DI-container or dynamic-dispatch reasoning (unknown reachability is `MEASURE-FIRST`); I/O and Supabase gains are proxies unless measured against the real service; energy is an estimate unless measured with RAPL/Scaphandre; Vue/Angular/Svelte, game loops and web-perf rules are not implemented yet.

## Files
Rules: [catalogue](references/catalogue.md), `references/rules/*.md`. Triage model: [triage](references/triage.md). Measurement: [measure](references/measure.md). Config: [config](references/config.md). Report templates: `assets/report-template.fr.md`, `assets/report-template.en.md`.
