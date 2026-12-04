# greenskill-analyser report — 20261204-0513

> Target: `/home/houssem/Documents/nuitDinfo/greenskill/eval/targets/collabnote` · Node v22.22.1 · generated 2026-12-04

## 1. Summary

1 findings · 1/1 fixes committed · 1 measured gains (noise rule) · 1,400,784 tokens (transcript)

## 2. Findings by verdict

| Verdict | Count |
|---|---|
| FIX | 1 |

## 3. Fixes and measurements

### GS-003 — `backend/src/notes/notes.service.ts:276`

- Status: **committed**
- template-guided patch
- Behavior check: unverified (NOT verified)
- Diff: +27 / −8 (1 fichier·s) · branche `green/GS-003` · commit `d4379ca2`
- Gates: typecheck OK

9 runs (+1 warm-up discarded, interleaved) · v22.22.1 · linux-x64 · scenario `/home/houssem/Documents/nuitDinfo/greenskill/node_modules/.bin/tsx --tsconfig backend/tsconfig.json /home/houssem/Documents/nuitDinfo/greenskill/eval/targets/collabnote/.greenskill/scenarios/gs003-reorder.mts` (region)

| Metric (min / median / max) | Before | After | Δ median | Conclusion |
|---|---|---|---|---|
| wall_ms (ms) ★ | 46.20 / 48.67 / 54.55 | 9.49 / 13.12 / 19.09 | -73.1% | measured gain |
| cpu_ms (ms) | 9.92 / 37.05 / 73.71 | 7.36 / 32.61 / 64.16 | -12% | no measurable gain |
| peak_heap_mb (MB) | 12.37 / 13.38 / 15.19 | 12.46 / 13.45 / 15.30 | 0.5% | no measurable gain |
| lag_p99_ms (ms) | 9.18 / 12.86 / 221.64 | 215.22 / 237.37 / 937.95 | 1745.7% | no measurable gain |
| fs.read:readFile:sync (exact) | 367 / 367 / 367 | 367 / 367 / 367 | 0% | no measurable gain |
| fs.read:exists:sync (exact) | 2 / 2 / 2 | 2 / 2 / 2 | 0% | no measurable gain |
| supabase.from (exact) | 20 / 20 / 20 | 20 / 20 / 20 | 0% | no measurable gain |
| supabase_updates (exact) | 20 / 20 / 20 | 20 / 20 / 20 | 0% | no measurable gain |

> **PROXY** — the scenario simulates latency / uses a mocked client: time and counts are a PROXY for the real dependency

**Conclusion (wall_ms) : measured gain** · scenario → code modifié : exécuté


## 4. Cost of the analysis (tokens)

Token source: **transcript** (approximate) — Usage per assistant message from the session JSONL (deduplicated by message id), attributed to phases by tool-call markers. Approximate: attribution is heuristic and sub-agent usage may be missing.

| Phase | input | cache write | cache read | output | Cost (USD) |
|---|---|---|---|---|---|
| frame | 10 | 7,611 | 188,044 | 1,350 | — |
| scan | 4 | 7,104 | 84,764 | 863 | — |
| triage | 2 | 551 | 47,133 | 284 | — |
| fix | 6 | 7,028 | 146,915 | 5,003 | — |
| report | 28 | 18,299 | 875,271 | 10,514 | — |
| **Total** | 50 | 40,593 | 1,342,127 | 18,014 | — |

Total tokens processed: **1,400,784** (of which fresh: 58,657).

## 5. Efficiency: gain per 10,000 tokens

| Rule | Δ wall ms / exec | Δ CPU ms / exec | Δ calls / exec | Δ CPU ms / exec / 10k tokens |
|---|---|---|---|---|
| GS-003 | 35.56 (PROXY) | — | — | — |

Token base: 1,400,784 (whole analysis) = 140.08 × 10k. Proxy gains (simulated latency/calls) are not converted to energy.

## 6. Break-even (sensitivity)

No measured non-proxy CPU gain: no energy conversion, no break-even can be quantified.

## 7. Limits and caveats

- Approximate tokens (transcript, heuristic phase attribution).
- Some fixes are committed without a conclusive behavior check (coverage/differential unavailable).
- PROXY measurements: latency/calls simulated by a mock client; real gain depends on real latency.
- Energy figures are estimates from explicit assumptions; no direct energy measurement (RAPL/Scaphandre) was made.
- Static intra-file analysis + import graph, no type checker except at fix time.
