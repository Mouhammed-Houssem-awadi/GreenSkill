// Usage: node score.mjs dev|test
// Labels are inline markers in the benchmark files: `// @planted GS-xxx` / `// @decoy GS-xxx`.
// A marker labels the lines after it up to the first blank line. A file named GS-xxx*.<ext> is scored for rule GS-xxx only
// (other rules' findings in the same file are reported as `cross`, not counted).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanDir } from '../../greenskill-analyser/scripts/scan/scan.mjs';
import { triage } from '../../greenskill-analyser/scripts/scan/hotness.mjs';
import { DEFAULT_EXCLUDE } from '../../greenskill-analyser/scripts/scan/walk.mjs';

const set = process.argv[2];
if (!['dev', 'test'].includes(set)) { console.error('usage: score.mjs dev|test'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, set);

const labels = [], expects = [];
for (const f of readdirSync(root, { recursive: true }).filter((f) => /\.(m?[jt]sx?|cjs)$/.test(f))) {
  const rule = /^(?:.*\/)?(GS-\d+)/.exec(f)?.[1];
  const lines = readFileSync(join(root, f), 'utf8').split(/\r?\n/);
  lines.forEach((t, i) => {
    const e = /@expect\s+(FIX|MEASURE-FIRST|SKIP|REPORT)/.exec(t);
    if (e) { let end = i + 1; while (end < lines.length && lines[end].trim() !== '') end++; expects.push({ file: f.split('\\').join('/'), verdict: e[1], start: i + 2, end }); return; }
    const m = /@(planted|decoy)\s+(GS-\d+)/.exec(t);
    if (!m) return;
    let end = i + 1;
    while (end < lines.length && lines[end].trim() !== '') end++;
    labels.push({ file: f.split('\\').join('/'), kind: m[1], rule: m[2], start: i + 2, end }); // 1-based, inclusive
  });
}

const res = scanDir(root, { exclude: DEFAULT_EXCLUDE.filter((g) => !g.includes('test') && !g.includes('spec')) });
// Triage check: every finding inside an @expect span must get the expected verdict, and each span must contain >=1 finding.
triage(res);
const tri = expects.map((x) => {
  const inside = res.findings.filter((f) => f.file === x.file && f.line >= x.start && f.line <= x.end && (x.verdict === 'REPORT' || f.verdict !== 'REPORT')); // report-only findings (pending rules) do not count against actionable expectations
  const bad = inside.filter((f) => f.verdict !== x.verdict);
  return { ...x, findings: inside.length, got: inside.map((f) => `${f.rule}:${f.verdict}(${f.hotness})`), ok: inside.length > 0 && bad.length === 0 };
});
const rules = [...new Set(labels.map((l) => l.rule))].sort();
const per = {};
for (const rule of rules) {
  const own = labels.filter((l) => l.rule === rule);
  const files = new Set(own.map((l) => l.file));
  const found = res.findings.filter((f) => f.rule === rule && files.has(f.file));
  const inSpan = (f, l) => f.file === l.file && f.line >= l.start && f.line <= l.end;
  const planted = own.filter((l) => l.kind === 'planted'), decoys = own.filter((l) => l.kind === 'decoy');
  const tp = planted.filter((l) => found.some((f) => inSpan(f, l)));
  const missed = planted.filter((l) => !tp.includes(l));
  const decoyHits = decoys.filter((l) => found.some((f) => inSpan(f, l)));
  const labelled = (f) => own.some((l) => inSpan(f, l));
  const unlabelled = found.filter((f) => !labelled(f));
  const tpFindings = found.filter((f) => planted.some((l) => inSpan(f, l)));
  const fp = found.filter((f) => !planted.some((l) => inSpan(f, l)));
  per[rule] = {
    planted: planted.length, decoys: decoys.length, tp: tp.length, fn: missed.length,
    decoy_flags: decoyHits.length, unlabelled_findings: unlabelled.length,
    recall: planted.length ? tp.length / planted.length : null,
    precision: found.length ? tpFindings.length / found.length : null,
    missed: missed.map((l) => `${l.file}:${l.start}`), decoy_flagged: decoyHits.map((l) => `${l.file}:${l.start}`),
    unlabelled: unlabelled.map((f) => `${f.file}:${f.line}`),
  };
}
const sum = (k) => Object.values(per).reduce((a, r) => a + r[k], 0);
const tp = sum('tp'), planted = sum('planted'), fn = sum('fn');
const flagged = Object.values(per).reduce((a, r) => a + (r.tp + r.decoy_flags + r.unlabelled_findings), 0); // all findings on target files
const overall = { set, rules: rules.length, planted, tp, fn, decoy_flags: sum('decoy_flags'), unlabelled: sum('unlabelled_findings'),
  recall: planted ? +(tp / planted).toFixed(3) : null, precision: flagged ? +(tp / flagged).toFixed(3) : null };
overall.pass = { recall: overall.recall >= 0.85, precision: overall.precision >= 0.8, decoy_flags_zero: overall.decoy_flags === 0 };

overall.triage = { cases: tri.length, ok: tri.filter((t) => t.ok).length };
const decoyFix = Object.values(per).reduce((a, r) => a, 0);
const out = { overall, per_rule: per, triage: tri, generated_by: 'eval/benchmark/score.mjs' };
mkdirSync(join(here, '..', 'results'), { recursive: true });
writeFileSync(join(here, '..', 'results', `bench-${set}.json`), JSON.stringify(out, null, 2));
for (const [r, v] of Object.entries(per)) console.log(`${r}  planted ${v.planted} tp ${v.tp} fn ${v.fn} | decoys ${v.decoys} flagged ${v.decoy_flags} | unlabelled ${v.unlabelled_findings}${v.missed.length ? ' | MISSED ' + v.missed.join(',') : ''}${v.decoy_flagged.length ? ' | DECOY-HIT ' + v.decoy_flagged.join(',') : ''}${v.unlabelled.length ? ' | EXTRA ' + v.unlabelled.join(',') : ''}`);
for (const t of tri) if (!t.ok) console.log(`TRIAGE MISMATCH ${t.file}:${t.start} expected ${t.verdict} got ${t.got.join(' ') || 'no findings'}`);
console.log(JSON.stringify(overall));
