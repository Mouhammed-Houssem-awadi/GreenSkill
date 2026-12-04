#!/usr/bin/env node
// CLI: node scan/index.mjs <dir> [--out findings.json] [--include glob]... [--exclude glob]... [--rules GS-001,GS-003]
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { scanDir, RULES } from './scan.mjs';
import { DEFAULT_EXCLUDE } from './walk.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const v = []; for (let i = 0; i < args.length; i++) if (args[i] === name) v.push(args[++i]); return v; };
const root = resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? '.');
const only = opt('--rules')[0]?.split(',');
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' });
const base = top.status === 0 ? top.stdout.trim() : root;
const res = scanDir(root, {
  base,
  include: opt('--include'),
  exclude: [...DEFAULT_EXCLUDE, ...opt('--exclude')],
  rules: only ? RULES.filter((r) => only.includes(r.id)) : RULES,
});
const out = opt('--out')[0];
if (out) writeFileSync(out, JSON.stringify(res, null, 2));
const by = {}; for (const f of res.findings) by[f.rule] = (by[f.rule] ?? 0) + 1;
console.log(`scanned ${res.files_scanned} files, ${res.findings.length} findings, ${res.suppressed.length} suppressed, ${res.degraded_files.length} degraded`);
console.log(Object.entries(by).map(([k, v]) => `${k}:${v}`).join(' '));
if (!out) console.log(JSON.stringify(res.findings.slice(0, 20).map(({ rule, file, line, symbol, loop_kind }) => ({ rule, file, line, symbol, loop_kind })), null, 1));
