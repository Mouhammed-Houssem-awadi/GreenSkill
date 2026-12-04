#!/usr/bin/env node
// measure({ before, after, scenario, ... }): same scenario, data and machine state for both sides.
//  - 1 warm-up per side (discarded), >= 7 measured runs, runs interleaved (B A B A ...) to cancel machine drift.
//  - metrics: wall (or marked region), cpu, peak heap (sampled), event-loop lag, call counts, custom counters.
//  - noise rule: gain claimed only if before/after min-max ranges do not overlap.
//  - scenario-hits-changed-code verification via probes (a separate untimed run); void if the probe never fires.
import { isMain } from '../is-main.mjs';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sh } from '../fix/util.mjs';
import { summarize, judge, pct } from './stats.mjs';
import { changedLinesBetween, injectProbes } from './probes.mjs';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'hook.mjs');
const METRICS = [
  ['wall_ms', 'ms'], ['cpu_ms', 'ms'], ['peak_heap_mb', 'MB'], ['lag_p99_ms', 'ms'], ['lag_max_ms', 'ms'],
];

async function once(dir, scenario, env, timeout) {
  const f = join(mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-m-')), 'metrics.jsonl');
  writeFileSync(f, '');
  const nodeOpts = `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(HOOK).href}`.trim();
  const r = await sh(scenario, dir, { timeout, env: { ...env, NODE_OPTIONS: nodeOpts, GS_METRICS_FILE: f } });
  const recs = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  // If the scenario marks a region, only that process is the subject (wrappers like npx/tsx/npm are overhead, not the code under test).
  const subject = recs.some((x) => x.region_ms != null) ? recs.filter((x) => x.region_ms != null) : recs;
  const counts = {}, probes = {};
  for (const x of recs.filter((r) => subject.includes(r) || Object.keys(r.probes).length)) { for (const [k, v] of Object.entries(x.counts)) counts[k] = (counts[k] ?? 0) + v; for (const [k, v] of Object.entries(x.probes)) probes[k] = (probes[k] ?? 0) + v; }
  const region = recs.map((x) => x.region_ms).filter((x) => x != null);
  return {
    code: r.code, out: r.out, procs: recs.length,
    wall_ms: region.length ? Math.max(...region) : r.ms, wall_is_region: region.length > 0,
    cpu_ms: subject.reduce((a, x) => a + x.cpu_ms, 0), peak_heap_mb: Math.max(0, ...subject.map((x) => x.peak_heap_mb)),
    lag_p99_ms: Math.max(0, ...subject.map((x) => x.lag_p99_ms)), lag_max_ms: Math.max(0, ...subject.map((x) => x.lag_max_ms)), counts, probes,
  };
}

/**
 * @param {object} o { before, after, scenario, runs=9, warmup=1, files=[changed files], env, fetchMock, timeout }
 */
export async function measure(o) {
  const runs = Math.max(o.runs ?? 9, 7), warmup = o.warmup ?? 1;
  const env = { ...(o.env ?? {}), ...(o.fetchMock ? { GS_FETCH_MOCK: JSON.stringify(o.fetchMock) } : {}) };
  const res = { scenario: o.scenario, runs, warmup, interleaved: true, node: process.version, platform: `${process.platform}-${process.arch}`, proxy: !!o.fetchMock || !!o.proxy, proxy_note: o.fetchMock ? `fetch replaced by a ${o.fetchMock.latency_ms ?? 0} ms mock: call counts are exact, time is a latency PROXY` : (o.proxy ? 'the scenario simulates latency / uses a mocked client: time and counts are a PROXY for the real dependency' : null) };

  // 1. scenario must execute the changed code (untimed run on a probed copy of the AFTER tree)
  res.scenario_hits = { checked: false };
  if (o.files?.length) {
    const copy = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-probe-'));
    cpSync(o.after, copy, { recursive: true, dereference: false, filter: (s) => !/(^|\/)(\.git)$/.test(s) });
    const ids = [];
    for (const file of o.files) { const lines = changedLinesBetween(o.before, o.after, file); if (lines.length) ids.push(...injectProbes(copy, file, lines)); }
    const r = await once(copy, o.scenario, env, o.timeout ?? 300_000);
    const hits = ids.map((id) => [id, r.probes[id] ?? 0]);
    res.scenario_hits = { checked: true, probes: Object.fromEntries(hits), executed: hits.some(([, n]) => n > 0), exit_code: r.code };
    rmSync(copy, { recursive: true, force: true });
    if (!res.scenario_hits.executed) { res.verdict = 'void'; res.reason = 'scenario does not execute the changed code (no probe hit): measurement is void'; return res; }
  }

  // 2. warm-up (discarded) then interleaved measured runs
  for (let i = 0; i < warmup; i++) { await once(o.before, o.scenario, env, o.timeout ?? 300_000); await once(o.after, o.scenario, env, o.timeout ?? 300_000); }
  const B = [], A = [];
  for (let i = 0; i < runs; i++) { B.push(await once(o.before, o.scenario, env, o.timeout ?? 300_000)); A.push(await once(o.after, o.scenario, env, o.timeout ?? 300_000)); }
  const failed = [...B, ...A].filter((r) => r.code !== 0);
  if (failed.length) { res.verdict = 'void'; res.reason = `scenario exited non-zero in ${failed.length}/${B.length + A.length} runs: ${failed[0].out.slice(-400)}`; return res; }

  res.metrics = {};
  for (const [k, unit] of METRICS) {
    const b = summarize(B.map((r) => r[k])), a = summarize(A.map((r) => r[k]));
    res.metrics[k] = { unit, before: b, after: a, delta_pct: pct(b, a), verdict: judge(b, a) };
  }
  res.wall_is_region = B[0].wall_is_region;
  const keys = new Set([...B, ...A].flatMap((r) => Object.keys(r.counts)));
  res.counters = {};
  for (const k of keys) {
    const b = summarize(B.map((r) => r.counts[k] ?? 0)), a = summarize(A.map((r) => r.counts[k] ?? 0));
    res.counters[k] = { before: b, after: a, delta_pct: pct(b, a), verdict: judge(b, a), exact: b.min === b.max && a.min === a.max };
  }
  const primary = res.metrics[o.primary ?? 'wall_ms'];
  res.primary = o.primary ?? 'wall_ms';
  res.verdict = primary.verdict === 'gain' ? 'gain' : primary.verdict === 'regression' ? 'regression' : 'no measurable gain';
  return res;
}

if (isMain(import.meta.url)) {
  const a = process.argv.slice(2); const opt = (n, d = null) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  let [beforeDir, afterDir, cleanup] = [opt('--before'), opt('--after'), []];
  if (opt('--repo')) { // measure two commits of a repo in detached worktrees
    const { createDetached, removeWorktree } = await import('../fix/worktree.mjs');
    const cfg = opt('--config') ? JSON.parse(readFileSync(opt('--config'), 'utf8')) : {};
    const b = await createDetached(resolve(opt('--repo')), opt('--base'), 'base', cfg.fix ?? {}), c = await createDetached(resolve(opt('--repo')), opt('--commit'), 'fixed', cfg.fix ?? {});
    [beforeDir, afterDir, cleanup] = [b.dir, c.dir, [b, c]];
    process.on('exit', () => cleanup.forEach(removeWorktree));
  }
  const r = await measure({ before: resolve(beforeDir), after: resolve(afterDir), scenario: opt('--scenario'), runs: Number(opt('--runs', 9)), files: a.filter((x, i) => a[i - 1] === '--file'), primary: opt('--primary') ?? undefined, proxy: a.includes('--proxy'),
    fetchMock: opt('--fetch-mock') ? JSON.parse(opt('--fetch-mock')) : undefined });
  if (opt('--out')) { mkdirSync(dirname(resolve(opt('--out'))), { recursive: true }); writeFileSync(opt('--out'), JSON.stringify(r, null, 2)); }
  console.log(JSON.stringify({ verdict: r.verdict, reason: r.reason, primary: r.primary && r.metrics?.[r.primary], scenario_hits: r.scenario_hits, counters: r.counters && Object.fromEntries(Object.entries(r.counters).map(([k, v]) => [k, [v.before.median, v.after.median]])) }, null, 1));
}
