import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { measure } from '../../greenskill-analyser/scripts/measure/run.mjs';
import { summarize, judge } from '../../greenskill-analyser/scripts/measure/stats.mjs';
import { bundleDiff } from '../../greenskill-analyser/scripts/measure/bundle.mjs';

const T = process.env.TMPDIR ?? tmpdir();
const mk = (files) => { const d = mkdtempSync(join(T, 'gs-mt-')); writeFileSync(join(d, 'package.json'), '{"type":"module"}'); for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c); return d; };

const PICK_BEFORE = `export function pick(users, allowed) {
  const out = [];
  for (const u of users) {
    if (allowed.includes(u.id)) out.push(u);
  }
  return out;
}
`;
const PICK_AFTER = `export function pick(users, allowed) {
  const out = [];
  const allowedSet = new Set(allowed);
  for (const u of users) {
    if (allowedSet.has(u.id)) out.push(u);
  }
  return out;
}
`;
const SCENARIO = `import { pick } from './pick.js';
const users = Array.from({ length: 6000 }, (_, i) => ({ id: 'u' + i }));
const allowed = Array.from({ length: 6000 }, (_, i) => 'u' + i * 2);
globalThis.__gs.mark('start');
let n = 0; for (let i = 0; i < 3; i++) n += pick(users, allowed).length;
globalThis.__gs.mark('end');
if (n !== 9000) process.exit(3);
`;

describe('stats / noise rule', () => {
  it('claims only on non-overlapping ranges', () => {
    expect(judge(summarize([10, 11, 12]), summarize([1, 2, 3]))).toBe('gain');
    expect(judge(summarize([10, 11, 12]), summarize([11, 12, 13]))).toBe('no-measurable-difference');
    expect(judge(summarize([1, 2, 3]), summarize([10, 11, 12]))).toBe('regression');
    const s = summarize([5, 1, 3]); expect([s.min, s.median, s.max]).toEqual([1, 3, 5]);
  });
});

describe('measure()', () => {
  it('known fixed case (includes -> Set) shows a gain that passes the noise rule, and the scenario hits the changed lines', async () => {
    const before = mk({ 'pick.js': PICK_BEFORE, 'scenario.js': SCENARIO }), after = mk({ 'pick.js': PICK_AFTER, 'scenario.js': SCENARIO });
    const r = await measure({ before, after, scenario: 'node scenario.js', files: ['pick.js'], runs: 7 });
    expect(r.scenario_hits.executed).toBe(true);
    expect(Object.values(r.scenario_hits.probes)[0]).toBeGreaterThan(0);
    expect(r.verdict).toBe('gain');
    expect(r.metrics.wall_ms.after.max).toBeLessThan(r.metrics.wall_ms.before.min);
    expect(r.wall_is_region).toBe(true);
    expect(r.metrics.wall_ms.before.n).toBe(7);
  }, 300_000);

  it('a no-op change reports "no measurable gain"', async () => {
    const same = PICK_BEFORE.replace('out.push(u)', 'out[out.length] = u');
    const before = mk({ 'pick.js': PICK_BEFORE, 'scenario.js': SCENARIO }), after = mk({ 'pick.js': same, 'scenario.js': SCENARIO });
    const r = await measure({ before, after, scenario: 'node scenario.js', files: ['pick.js'], runs: 7 });
    expect(r.scenario_hits.executed).toBe(true);
    expect(r.verdict).toBe('no measurable gain');
  }, 300_000);

  it('is void when the scenario never executes the changed code', async () => {
    const other = `import './pick.js'; globalThis.__gs.mark('start'); globalThis.__gs.mark('end');`;
    const before = mk({ 'pick.js': PICK_BEFORE, 'scenario.js': other }), after = mk({ 'pick.js': PICK_AFTER, 'scenario.js': other });
    const r = await measure({ before, after, scenario: 'node scenario.js', files: ['pick.js'], runs: 7 });
    expect(r.verdict).toBe('void');
    expect(r.reason).toMatch(/does not execute the changed code/);
  }, 300_000);

  it('counts queries exactly (N+1 -> batched), labelled as proxy', async () => {
    const lib = (body) => `export async function load(db, ids) {\n${body}\n}\n`;
    const BEFORE = lib(`  const out = [];\n  for (const id of ids) { const r = await db.from('t').select('id').eq('id', id); out.push(...r.data); }\n  return out;`);
    const AFTER = lib(`  const r = await db.from('t').select('id').in('id', ids);\n  return r.data;`);
    const sc = `import { load } from './load.js';
const db = globalThis.__gs.instrument({ from() { const q = { select: () => q, eq: async (_k, v) => ({ data: [{ id: v }] }), in: async (_k, vs) => ({ data: vs.map((id) => ({ id })) }) }; return q; } });
globalThis.__gs.mark('start'); const r = await load(db, Array.from({ length: 50 }, (_, i) => i)); globalThis.__gs.mark('end');
if (r.length !== 50) process.exit(3);`;
    const before = mk({ 'load.js': BEFORE, 'scenario.js': sc }), after = mk({ 'load.js': AFTER, 'scenario.js': sc });
    const r = await measure({ before, after, scenario: 'node scenario.js', files: ['load.js'], runs: 7, proxy: true, primary: 'cpu_ms' });
    const c = r.counters['supabase.from'];
    expect([c.before.median, c.after.median]).toEqual([50, 1]);
    expect(c.exact).toBe(true); expect(c.verdict).toBe('gain');
    expect(r.proxy).toBe(true);
  }, 300_000);

  it('counts fetch calls with a latency mock and labels time as a proxy', async () => {
    const BEFORE = `export async function go(urls) { for (const u of urls) await fetch(u); }\n`;
    const AFTER = `export async function go(urls) { await Promise.all([...new Set(urls)].map((u) => fetch(u))); }\n`;
    const sc = `import { go } from './go.js'; const urls = Array.from({ length: 20 }, () => 'http://x.test/a');
globalThis.__gs.mark('start'); await go(urls); globalThis.__gs.mark('end');`;
    const before = mk({ 'go.js': BEFORE, 'scenario.js': sc }), after = mk({ 'go.js': AFTER, 'scenario.js': sc });
    const r = await measure({ before, after, scenario: 'node scenario.js', files: ['go.js'], runs: 7, fetchMock: { latency_ms: 5 } });
    expect([r.counters.fetch.before.median, r.counters.fetch.after.median]).toEqual([20, 1]);
    expect(r.verdict).toBe('gain');
    expect(r.proxy_note).toMatch(/PROXY/);
  }, 300_000);
});

describe('bundle diff', () => {
  it('reports exact bytes for whole-library vs subpath import', async () => {
    const before = mk({ 'index.js': "import _ from 'lodash'; console.log(_.debounce(() => 1, 10));\n" });
    const after = mk({ 'index.js': "import debounce from 'lodash/debounce'; console.log(debounce(() => 1, 10));\n" });
    for (const d of [before, after]) symlinkSync(resolve(import.meta.dirname, '..', '..', 'node_modules'), join(d, 'node_modules'));
    const r = await bundleDiff(before, after, 'index.js');
    expect(r.delta_bytes).toBeLessThan(0);
    expect(r.after_bytes * 2).toBeLessThan(r.before_bytes);
    expect(r.deterministic).toBe(true);
  }, 120_000);
});
