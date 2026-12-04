# Measurement: how to claim (or not claim) a gain

Runner: `scripts/measure/run.mjs`. A gain is a claim; these rules decide whether the claim may be made.

## Protocol
- Same scenario, same data, same machine state for both sides. 1 warm-up per side (discarded), >= 7 measured runs (default 9), runs interleaved before/after/before/after to cancel drift.
- Report min / median / max (and quartiles). **Noise rule**: claim a gain only if the before and after ranges (min-max) do not overlap; otherwise the verdict is `no measurable gain`. An overlap-free increase is reported as a regression (e.g. heap +8% for a Set).
- Counters (query/fetch/fs calls) are exact when variance is zero: report them as such.
- **The scenario must execute the changed code.** The runner injects probes on the changed lines in a copy of the patched tree and runs the scenario once, untimed. No probe hit -> verdict `void`, nothing is claimed.

## Writing a scenario
A scenario is any command (`node scenarios/x.mjs`, `./node_modules/.bin/tsx scenarios/x.ts`, a vitest bench). It must be deterministic, offline, and exit non-zero if its own sanity check fails. Inside it, `globalThis.__gs` is available (the runner preloads `scripts/measure/hook.mjs` through `NODE_OPTIONS`):
- `__gs.mark('start')` / `__gs.mark('end')`: time (and CPU) only the region under test. With marks, only the marking process is the subject (wrappers like npx/tsx are excluded).
- `__gs.instrument(client)`: counts `from()`/`rpc()` calls on a Supabase-like client (use a mocked client with fixed latency).
- `__gs.count(name, n)`: custom counter (bytes, renders via a React `Profiler` callback).
- Fetch mock: `--fetch-mock '{"latency_ms":2}'` replaces `fetch` with a latency mock (counts stay exact; the time becomes a PROXY).

## Metrics
`wall_ms` (region), `cpu_ms` (region), `peak_heap_mb` (sampled every 5 ms, no forced GC: short allocations can be missed), `lag_p99_ms`/`lag_max_ms` (event-loop delay), counters, bundle bytes (`scripts/measure/bundle.mjs`, esbuild metafile, deterministic).

## Proxies and estimates
- Mocked clients, simulated latency and fetch mocks make time numbers PROXIES: say so (`--proxy`); do not convert them to energy.
- Energy is never measured by default. RAPL/Scaphandre/CodeCarbon/Lighthouse are optional installs. Otherwise report an SCI-style estimate from CPU time x assumed watts, labelled `estimate`.
- Break-even needs a frequency: `report.executions_per_day` is an explicit config input with no default. Without it, report break-even in executions only.

## Commands
```
node scripts/measure/run.mjs --repo <repo> --base <sha> --commit <sha> --config <repo>/.greenskill.json \
  --scenario "<cmd>" --file <changed file> --runs 9 [--proxy] [--primary cpu_ms] --out <run>/measure/<fingerprint>.json
```
