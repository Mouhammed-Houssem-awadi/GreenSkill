# Phase 11 status and cost projection

Decision (user, 2026-12-04): do NOT spend Claude usage/credits on the full 5-condition evaluation, and no other-provider keys are available. Everything below that needs model calls is therefore **not run**; nothing is estimated silently.

## Done at zero model cost
| item | where |
|---|---|
| Sealed benchmark run once (hash verified first): recall 96.7% (29/30), precision 100%, 0 decoy flags; 1 miss at GS-005.js:9, not inspected, not tuned against | `eval/results/bench-test.json` |
| Dev benchmark (tuning set): recall 100%, precision 100%, triage 12/12 | `eval/results/bench-dev.json` |
| Results aggregator, regenerates tables from `eval/runs` | `npm run results` -> `eval/results/summary.md` |
| Archive of the 4 live skill runs (raw `claude -p` JSON + skill run dirs) | `eval/runs/condition-5/live-*` |
| Condition 4 (Creedengo ESLint, 4 targets): 0/2 demo, 0/1 CollabNote, 0 QuantiteQualite, 1 import-all on atomic-crm | `eval/static-analysis/`, `eval/runs/condition-4/` |

## Not run: needs Claude usage
Conditions 1 (naive prompt), 2 (built-in `/code-review`), 3 (an existing perf skill), and repeat runs of 5 (the 4 live runs are single runs; the rule is >= 3).

Projection from the measured cost of condition-5 live runs (list price per run: min $0.58, mean $0.87, max $1.23; 0.73M-1.66M tokens, 46k-85k non-cached). Conditions 1-3 have no measurements yet: the same range is used as an ASSUMPTION, not a prediction of their real cost.

| scope | LLM runs | list-price USD (min / mean / max) |
|---|---|---|
| 2 targets (demo, CollabNote) x conds 1,2,3,5 x 3 runs | 24 (minus the 2 already done) | 12.8 / 19.2 / 27.1 |
| 4 targets x conds 1,2,3,5 x 3 runs | 48 (minus 4 done) | 25.5 / 38.3 / 54.2 |

List price is not necessarily what is billed (plan vs credits); it is the only figure the CLI reports.

## Blind labeling
Needs a judge per output; with no model budget it is limited to the human spot-check on the rubric. Rubric: a finding is TP if it names a real waste at the right place, FP otherwise; a fix counts only if gates are green and the changed lines are executed by tests or the scenario.
