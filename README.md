# GreenSkill

`greenskill-analyser` — a Claude Code / Cowork skill that finds resource waste in JavaScript/TypeScript projects, fixes it with minimal gated patches, proves each gain with measurements, and reports what the analysis itself cost in tokens.

## What it does

1. **Scan** — AST scanner (TypeScript compiler API) flags hot-loop and I/O patterns (`includes` in a loop, sequential `await`, N+1 Supabase queries, …).
2. **Triage** — computed score (`frequency × unit_cost × confidence`) yields `FIX`, `MEASURE-FIRST`, `SKIP`, or `REPORT`.
3. **Fix** — one pattern per attempt in a git worktree, with typecheck/lint/test gates and a public-API check. Failures are reverted, never retried blind.
4. **Measure** — interleaved before/after runs; a gain is claimed only when ranges do not overlap. Proxies are labelled as proxies.
5. **Report** — findings, fixes, measured gains, real token cost, and an explicit break-even estimate.

## Layout

| Path | Purpose |
|---|---|
| `greenskill-analyser/` | The skill: `SKILL.md`, rule references, CLI scripts |
| `test/` | Vitest suite for scan, fix, measure, report |
| `eval/` | Rule admission benchmarks, sealed scanner benchmark, OSS targets, run archives |
| `docs/restitution/` | French project write-up and measured results |

## Requirements

- Node.js >= 22
- git
- The target project's own test/typecheck commands (used as fix gates)

## Setup

```bash
npm ci
```

## Commands

```bash
npm test                # full test suite
npm run validate-skill  # validate SKILL.md and reference links
npm run bench:admit     # re-run rule-admission micro-benchmarks
npm run bench:dev       # scanner benchmark (tuning set)
npm run bench:test      # scanner benchmark (sealed set — reporting only)
npm run results         # rebuild eval/results/summary.md from eval/runs
```

### Using the skill

Symlink or copy the skill into your agent's skills directory, then invoke `/greenskill-analyser` (or ask to reduce resource usage). The skill walks through scan → triage → fix → measure → report; details are in [`greenskill-analyser/SKILL.md`](greenskill-analyser/SKILL.md).

Standalone CLIs (used by the skill and by eval):

```bash
node greenskill-analyser/scripts/scan/index.mjs <root> --out findings.json
node greenskill-analyser/scripts/scan/triage.mjs findings.json --out findings.triaged.json
node greenskill-analyser/scripts/fix/fix.mjs --repo <root> --findings findings.triaged.json --fingerprint <fp> --out fix.json
node greenskill-analyser/scripts/measure/run.mjs --repo <root> --base <base> --commit <commit> --scenario "<cmd>" --file <file> --out measure.json
node greenskill-analyser/scripts/report/report.mjs --run <run-dir>
```

## Rule catalogue (summary)

Admitted (fixable after measurement): GS-001, GS-002, GS-003, GS-005, GS-010, GS-011, GS-012.

Report-only (no admission benchmark yet): GS-013–GS-022 (Supabase/React).

Full table: [`greenskill-analyser/references/catalogue.md`](greenskill-analyser/references/catalogue.md).

## Evaluation

- Sealed scanner benchmark: **recall 96.7%**, **precision 100%**, 0 decoy flags (`eval/results/bench-test.json`).
- Real-repo runs (atomic-crm, CollabNote, QuantiteQualite, demo target): [`eval/results/summary.md`](eval/results/summary.md).
- Write-up with measured gains, token costs, and limits: [`docs/restitution/restitution.md`](docs/restitution/restitution.md).

## Non-negotiables

- Script first, model second — only flagged snippets are read.
- Only admitted rules are patched.
- No claim without a measurement that passes the noise rule.
- Never change a public API, add a dependency, or push fix branches.

## License

See individual target repositories under `eval/targets/` for their own licenses (not redistributed here).
