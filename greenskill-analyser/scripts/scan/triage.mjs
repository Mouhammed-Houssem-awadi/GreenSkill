#!/usr/bin/env node
// CLI: node scan/triage.mjs <findings.json> [--overrides overrides.json] [--out triaged.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { triage } from './hotness.mjs';
const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
const doc = JSON.parse(readFileSync(a.find((x) => !x.startsWith('--') && a[a.indexOf(x) - 1] !== '--overrides' && a[a.indexOf(x) - 1] !== '--out'), 'utf8'));
const ov = opt('--overrides') ? JSON.parse(readFileSync(opt('--overrides'), 'utf8')) : {};
const out = triage(doc, { overrides: ov });
if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.triage.counts));
for (const f of out.findings.slice(0, 15)) console.log(`${String(f.hotness).padStart(5)} ${f.verdict.padEnd(13)} ${f.rule} ${f.file}:${f.line} [${f.hot_context.kind}]`);
