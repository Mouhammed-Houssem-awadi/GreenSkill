# Baseline gates on unpatched clean clones (Node 22.22.1)

Tests run in a network-less namespace: `unshare -rn sh -c 'ip link set lo up; <cmd>'`
(loopback must be brought up, otherwise integration tests fail with ENETUNREACH on 127.0.0.1).
Install uses `npm ci --ignore-scripts`.

## alfa-leetcode-api @ 783321143eb21b847a9b0119a37920f04ba3324a
| gate | result |
|---|---|
| `npm ci --ignore-scripts` | ok |
| `tsc --noEmit` | ok |
| `npm test` (vitest run) | 247/247 passed, 19 files, ~5s |
Lint (`biome check`) not run yet.

## atomic-crm @ 3db4d5befc143a8def15ce4c1f504b0918a287fc
Browser project needs Chromium matching the project's Playwright (1.64.1): install with
`node node_modules/playwright/cli.js install chromium-headless-shell` (NOT `npx playwright`, which resolves to an
alpha build from `@playwright/mcp` and fetches the wrong browser revision).
| gate | result |
|---|---|
| `npm ci --ignore-scripts` | ok (first attempt hit a socket timeout; retry with `--fetch-timeout=300000 --fetch-retries=5`) |
| `npm run typecheck` | ok |
| full vitest, sandboxed (no network, loopback up) | 937 passed, **12 failed**, 1 skipped (94 files, 4 failing) |
| the 4 failing files, unsandboxed, run alone ×3 | 41/41 passed each time |

Known baseline failures in the sandboxed full run (never blame on a patch; compare by test name):
- `getContactAvatar.test.ts` ×2: needs real network (gravatar lookup).
- `ContactShow.test.tsx` ×8, `DataImportButton.test.tsx` ×1: "Matcher did not succeed in time" and
  "Cannot verify that chromium request interception is active after 5s" — timing/load-dependent under the full parallel run.
- `.claude/hooks/test/circuit-breaker.test.mjs` ×1 (main session never throttled): not diagnosed.
Gate policy for this target: compare the failing-test set before/after a patch; treat only new failures as regressions.

## QuantiteQualite @ 66a5da671d95e13ae7ce9f4b8003366b88758553 (clone of AzizMejbri/QuantiteQualite, main; push URL disabled locally)
No LICENSE file in the repo (the team's own national-subject code: evaluation target B, not redistributed).
Node 22.22.1 (a transitive dependency declares `^22.22.2`: EBADENGINE warning only).
| gate | result |
|---|---|
| `npm ci --ignore-scripts` | ok |
| `npm run typecheck` | ok |
| `npm run typecheck:server` | ok |
| `npm test` (sandboxed: no network, loopback up) | 192/192 passed, 24 files |
| `npm run build` | ok; single 652 kB JS chunk (190 kB gzip), Vite warns about >500 kB |

## Live skill runs (Phase 10, interactive `claude -p /greenskill-analyser`, transcript ledger = approximate)
| target | files | findings | FIX | fixes committed | tokens | cost |
|---|---|---|---|---|---|---|
| quantite-qualite 66a5da67 | 54 | 2 (GS-001) | 0 | 0 | ~491k | $0.58 |
| atomic-crm 3db4d5be `src/` | 387 | 26 | 0 | 0 | ~0.9M | $1.02 |
| alfa-leetcode-api 78332114 `src/` | 45 | 0 (scanner only) | 0 | 0 | - | - |

## QuantiteQualite re-pinned to 6bb8f1157cb4a01652326863a9416b721d17f1fb (upstream main after PR #18, fast-forward only; push still disabled)
Gates: ci ok, typecheck ok, typecheck:server ok, tests 183/183 (24 files; fewer than before: the old server/mcp files were removed upstream), build ok.
Scan: 52 files, 3 findings: GS-001 x2 (same constant-ERAS arrays, MEASURE-FIRST) and GS-022 x1 (`server/routes/era-events.ts:78`, REPORT: per-era read with named columns, no limit; bounded by the era's event count, a limit would truncate content). No FIX.

## C3 candidate: hoangsonww/CollabNote-Fullstack-App @ 2925e88ba21d3b23b259a6b18a40238e26307898 (MIT, shallow clone, push disabled)
Gates available: `cd backend && npx tsc --noEmit` (ok on clean clone). No usable test suite (`test` = start:dev; jest not installed; one `app.test.ts` with `@ts-nocheck`): behavior check = `unverified` + a mocked-Supabase scenario that asserts the recorded update set.
Live `/greenskill-analyser` run: 23 files, 1 finding (GS-003 `NotesService.reorderNotes`, request handler, N independent UPDATEs, score 70 FIX). Fix on `green/GS-003` (commit d4379ca, local only): capped concurrency 5, duplicate ids deduped to last position. Measured (PROXY, 2 ms mock latency, 9 runs, probe hit 20x): wall median 48.7 ms -> 13.1 ms (-73%), ranges 46.2-54.6 vs 9.5-19.1 do not overlap; supabase updates 20 -> 20. Tokens ~1.40M (transcript, approximate). No energy claim (proxy).
