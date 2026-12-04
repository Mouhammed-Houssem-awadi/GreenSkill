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
