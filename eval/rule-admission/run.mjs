// Rule-admission harness. Usage: node run.mjs [GS-xxx-prefix]
// Each GS-*/bench.mjs exports: { id, title, sizes:[n..], setup(n)->ctx, before(ctx), after(ctx), minGain? }
// before/after may be async. Noise rule: gain claimed only if [min,max] ranges do not overlap.
import { readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const RUNS = 9, WARMUP = 1;
const filter = process.argv[2];

let last;
async function time(fn, ctx) {
  const t0 = process.hrtime.bigint();
  last = await fn(ctx);
  return Number(process.hrtime.bigint() - t0) / 1e6;
}
async function sample(fn, ctx) {
  for (let i = 0; i < WARMUP; i++) await time(fn, ctx);
  const xs = [];
  for (let i = 0; i < RUNS; i++) xs.push(await time(fn, ctx));
  xs.sort((a, b) => a - b);
  return { min: xs[0], median: xs[xs.length >> 1], max: xs[xs.length - 1] };
}

const dirs = readdirSync(here).filter(d => d.startsWith('GS-') && (!filter || d.startsWith(filter)));
const results = {};
for (const d of dirs) {
  const file = join(here, d, 'bench.mjs');
  if (!existsSync(file)) continue;
  const b = (await import(pathToFileURL(file).href)).default;
  const rows = [];
  for (const n of b.sizes) {
    const ctx = b.setup(n);
    const before = await sample(b.before, ctx);
    const after = await sample(b.after, ctx);
    const significant = after.max < before.min;       // noise rule
    const speedup = before.median / after.median;
    const row = { n, before, after, significant, speedup: +speedup.toFixed(2) };
    if (b.counts) { row.before_calls = (await b.before(ctx), b.counts(ctx)); row.after_calls = (await b.after(ctx), b.counts(ctx)); }
    rows.push(row);
  }
  const minGain = b.minGain ?? 1.5;
  const winners = rows.filter(r => r.significant && r.speedup >= minGain);
  const threshold = winners.length ? winners[0].n : null;
  const status = !winners.length ? (rows.some(r => r.significant) ? 'demoted' : 'dropped') : 'admitted';
  results[b.id] = { title: b.title, node: process.version, status, threshold_n: threshold, minGain, rows };
  console.log(`${b.id} ${status} threshold_n=${threshold}  ` + rows.map(r => `n=${r.n}:${r.speedup}x${r.significant ? '' : '~'}`).join(' '));
}
const out = join(here, filter ? `status.${filter}.json` : 'status.json');
writeFileSync(out, JSON.stringify(results, null, 2));
console.log('wrote', out);
