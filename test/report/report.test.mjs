import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildReport } from '../../greenskill-analyser/scripts/report/report.mjs';
import { parseTranscript } from '../../greenskill-analyser/scripts/report/transcript.mjs';
import { sensitivity, totalsOf } from '../../greenskill-analyser/scripts/report/ledger.mjs';

const S = (min, median, max) => ({ n: 7, min, median, max, q1: min, q3: max, runs: [] });
const run = (extra = {}) => {
  const d = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-rep-')); mkdirSync(join(d, 'fix')); mkdirSync(join(d, 'measure'));
  writeFileSync(join(d, 'config.json'), JSON.stringify({ report: { lang: 'en', executions_per_day: { low: 1000, mid: 100000, high: 10000000 } } }));
  writeFileSync(join(d, 'findings.triaged.json'), JSON.stringify({ root: '/t', findings: [{ fingerprint: 'fp1', rule: 'GS-001', file: 'src/a.ts', line: 5, verdict: 'FIX' }, { fingerprint: 'fp2', rule: 'GS-003', file: 'src/b.ts', line: 9, verdict: 'MEASURE-FIRST' }] }));
  writeFileSync(join(d, 'fix/fp1.json'), JSON.stringify({ rule: 'GS-001', file: 'src/a.ts', status: 'committed', description: 'hoist set', branch: 'green/GS-001', commit: 'abcdef123456', verified: true, behavior: { status: 'covered' }, patch_checks: { stat: { files: 1, added: 2, deleted: 1 } }, gates: { results: { test: { code: 0 }, typecheck: { code: 0 } } } }));
  writeFileSync(join(d, 'measure/fp1.json'), JSON.stringify({ scenario: 'node s.js', runs: 9, warmup: 1, node: 'v22', platform: 'linux-x64', verdict: 'gain', primary: 'wall_ms', wall_is_region: true, scenario_hits: { checked: true, executed: true },
    metrics: { wall_ms: { unit: 'ms', before: S(100, 110, 120), after: S(10, 11, 12), delta_pct: -90, verdict: 'gain' }, cpu_ms: { unit: 'ms', before: S(100, 110, 120), after: S(10, 11, 12), delta_pct: -90, verdict: 'gain' }, peak_heap_mb: { unit: 'MB', before: S(10, 10, 10), after: S(10, 10, 10), delta_pct: 0, verdict: 'no-measurable-difference' }, lag_p99_ms: { unit: 'ms', before: S(1, 1, 1), after: S(1, 1, 1), delta_pct: 0, verdict: 'no-measurable-difference' } }, counters: {} }));
  if (extra.tokens !== false) writeFileSync(join(d, 'tokens.json'), JSON.stringify({ source: 'headless-usage', approximate: false, calibration: { usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 9000, output_tokens: 4 } },
    phases: [{ phase: 'scan', llm: true, usage: { input_tokens: 3, cache_creation_input_tokens: 2000, cache_read_input_tokens: 20000, output_tokens: 300 }, cost_usd: 0.05 }, { phase: 'fix', llm: true, usage: { input_tokens: 5, cache_creation_input_tokens: 3000, cache_read_input_tokens: 40000, output_tokens: 900 }, cost_usd: 0.1 }] }));
  return d;
};

describe('report', () => {
  it('builds before/after, ledger, gain per 10k tokens and a break-even table from run artefacts', () => {
    const { md, json } = buildReport(run(), { lang: 'en' });
    expect(md).toContain('measured gain');
    expect(md).toContain('10 / 11 / 12');
    expect(md).toMatch(/Token source: \*\*headless-usage\*\*/);
    expect(md).toMatch(/Executions needed to amortise/);
    expect(md).toMatch(/Days to amortise/);
    expect(json.tokens.total).toBe(3 + 2000 + 20000 + 300 + 5 + 3000 + 40000 + 900);
    expect(json.efficiency.cpu_saved_ms_per_exec).toBe(99);
    expect(md).toMatch(/estimate/i);
  });
  it('says tokens are unavailable instead of estimating them', () => {
    const { md, json } = buildReport(run({ tokens: false }), { lang: 'en' });
    expect(md).toMatch(/UNAVAILABLE/);
    expect(json.tokens).toBeNull();
    expect(md).not.toMatch(/Executions needed to amortise/);
  });
  it('french report renders', () => {
    const { md } = buildReport(run(), { lang: 'fr' });
    expect(md).toContain('Seuil de rentabilité');
    expect(md).toContain('gain mesuré');
  });
  it('break-even is monotonic in the assumptions', () => {
    const s = sensitivity({ tokens: 100000, cpuMsSaved: 50, executionsPerDay: { low: 1, mid: 10, high: 100 } });
    expect(s.executions_to_break_even[0][1]).toBeLessThan(s.executions_to_break_even[2][1]); // more energy per token -> more executions
    expect(s.executions_to_break_even[1][0]).toBeGreaterThan(s.executions_to_break_even[1][2]); // more CPU watts -> fewer executions
    expect(sensitivity({ tokens: 1000, cpuMsSaved: 0 })).toBeNull();
  });
  it('totals subtract the measured overhead as a separate figure', () => {
    const t = totalsOf({ calibration: { usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 9000, output_tokens: 4 } }, phases: [{ phase: 'a', llm: true, usage: { input_tokens: 1, cache_creation_input_tokens: 2000, cache_read_input_tokens: 20000, output_tokens: 10 } }] });
    expect(t.total).toBe(22011); expect(t.overhead_total).toBe(10006); expect(t.net_total).toBe(12005);
  });
});

describe('transcript fallback', () => {
  it('dedupes streamed messages and attributes usage to the next marker phase', () => {
    const d = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-tr-'));
    const line = (id, usage, content, ts) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, usage, content } });
    const u = (o) => ({ input_tokens: 1, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: o });
    const f = join(d, 's.jsonl');
    writeFileSync(f, [
      line('m1', u(5), [{ type: 'tool_use', input: { command: 'node s/scan/index.mjs src' } }], '1'),
      line('m1', u(5), [{ type: 'text', text: 'dup' }], '1'),             // streamed duplicate: counted once
      line('m2', u(7), [{ type: 'text', text: 'reading snippets' }], '2'), // belongs to the next marker (triage)
      line('m3', u(9), [{ type: 'tool_use', input: { command: 'node s/scan/triage.mjs f.json' } }], '3'),
      line('m4', u(11), [{ type: 'text', text: 'summary' }], '4'),        // after the last marker -> report
    ].join('\n'));
    const t = parseTranscript(f);
    expect(t.source).toBe('transcript'); expect(t.approximate).toBe(true);
    const by = Object.fromEntries(t.phases.map((p) => [p.phase, p.usage.output_tokens]));
    expect(by).toEqual({ scan: 5, triage: 16, report: 11 });
  });
});

describe('CLI entry through a symlinked skill folder (regression from the first live /greenskill-analyser run)', () => {
  it('report.mjs runs via a symlink and reads report.lang / executions_per_day from the project .greenskill.json', async () => {
    const { symlinkSync, readFileSync } = await import('node:fs');
    const { execFileSync, spawnSync } = await import('node:child_process');
    const proj = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-sym-'));
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: proj });
    writeFileSync(join(proj, '.greenskill.json'), JSON.stringify({ report: { lang: 'en', executions_per_day: { low: 10, mid: 1000, high: 100000 } } }));
    const rdir = join(proj, '.greenskill', 'runs', 'r1'); mkdirSync(rdir, { recursive: true });
    writeFileSync(join(rdir, 'findings.triaged.json'), JSON.stringify({ root: proj, findings: [] }));
    const link = join(proj, 'skill-link'); symlinkSync(resolve(import.meta.dirname, '..', '..', 'greenskill-analyser'), link);
    const r = spawnSync('node', [join(link, 'scripts/report/report.mjs'), '--run', rdir], { encoding: 'utf8' });
    expect(r.stdout).toMatch(/wrote .*report\.md/);
    expect(readFileSync(join(rdir, 'report.md'), 'utf8')).toMatch(/^# greenskill-analyser report/);
  });
});
