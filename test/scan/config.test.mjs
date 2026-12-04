import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { loadConfig } from '../../greenskill-analyser/scripts/config.mjs';

const T = process.env.TMPDIR ?? tmpdir();
const S = resolve(import.meta.dirname, '..', '..', 'greenskill-analyser', 'scripts');
const tmp = () => mkdtempSync(join(T, 'gs-cfg-'));

describe('.greenskill.json', () => {
  it('defaults when absent', () => { const r = loadConfig(tmp()); expect(r.errors).toEqual([]); expect(r.config.measure.runs).toBe(9); expect(r.config.report.executions_per_day).toBeNull(); });
  it('rejects unknown sections/keys, runs < 7, and a partial executions_per_day', () => {
    const d = tmp();
    writeFileSync(join(d, '.greenskill.json'), JSON.stringify({ scn: {}, measure: { runs: 3, runz: 1 }, report: { lang: 'de', executions_per_day: { low: 1 } } }));
    const e = loadConfig(d).errors.join('\n');
    expect(e).toMatch(/unknown section "scn"/); expect(e).toMatch(/unknown key "measure.runz"/); expect(e).toMatch(/runs must be >= 7/); expect(e).toMatch(/lang/); expect(e).toMatch(/executions_per_day/);
  });
});

describe('scan CLI scope', () => {
  it('--diff scans only files changed vs the ref; config.scan.rules restricts rules; findings are git-top-relative', () => {
    const d = tmp(); mkdirSync(join(d, 'src'));
    const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, encoding: 'utf8' });
    const bad = (n) => `export async function f${n}(ids: string[]) { for (const id of ids) { await fetch('/x/' + id); } }\n`;
    writeFileSync(join(d, 'src/a.ts'), bad('a')); writeFileSync(join(d, 'src/b.ts'), bad('b'));
    g('init', '-q', '-b', 'main'); g('add', '-A'); g('commit', '-q', '-m', 'init');
    writeFileSync(join(d, 'src/b.ts'), bad('b') + '// touched\n');
    const run = (...args) => JSON.parse((() => { const out = join(d, 'o.json'); const r = spawnSync('node', [join(S, 'scan/index.mjs'), join(d, 'src'), '--out', out, ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return execFileSync('cat', [out], { encoding: 'utf8' }); })());
    const full = run(); expect(full.findings.map((f) => f.file).sort()).toEqual(['src/a.ts', 'src/b.ts']);
    const diff = run('--diff', 'HEAD'); expect(diff.findings.map((f) => f.file)).toEqual(['src/b.ts']); expect(diff.scope).toEqual({ diff: 'HEAD' });
    writeFileSync(join(d, '.greenskill.json'), JSON.stringify({ scan: { rules: ['GS-001'] } }));
    expect(run().findings).toEqual([]);
  }, 60_000);
});
