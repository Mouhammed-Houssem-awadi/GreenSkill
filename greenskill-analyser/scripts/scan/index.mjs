#!/usr/bin/env node
// CLI: node scan/index.mjs <dir> [--out findings.json] [--include glob]... [--exclude glob]... [--rules GS-001,GS-003] [--diff <git-ref>]
// Reads <git top>/.greenskill.json (scan.include/exclude/rules/diff); command-line flags are added to it. --diff scans only files changed vs <ref>.
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { scanDir, RULES } from './scan.mjs';
import { DEFAULT_EXCLUDE } from './walk.mjs';
import { loadConfig } from '../config.mjs';
import { relative } from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => { const v = []; for (let i = 0; i < args.length; i++) if (args[i] === name) v.push(args[++i]); return v; };
const root = resolve(args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? '.');
const only = opt('--rules')[0]?.split(',');
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' });
const base = top.status === 0 ? top.stdout.trim() : root;
const { config, errors } = loadConfig(base);
if (errors.length) { console.error('.greenskill.json problems:\n- ' + errors.join('\n- ')); process.exit(2); }
const git = (args) => spawnSync('git', args, { cwd: base, encoding: 'utf8' });
let include = [...config.scan.include, ...opt('--include')];
const diffRef = opt('--diff')[0] ?? config.scan.diff;
if (diffRef) { // diff scope: files changed vs the ref (committed, staged, unstaged) plus untracked
  const names = new Set([...git(['diff', '--name-only', diffRef]).stdout.split('\n'), ...git(['ls-files', '--others', '--exclude-standard']).stdout.split('\n')].filter(Boolean));
  const rel = [...names].map((f) => relative(root, resolve(base, f)).split('\\').join('/')).filter((f) => !f.startsWith('..'));
  include = rel.length ? rel : ['__no_changed_files__'];
}
const ruleIds = only ?? config.scan.rules;
const res = scanDir(root, {
  base, include,
  exclude: [...DEFAULT_EXCLUDE, ...config.scan.exclude, ...opt('--exclude')],
  rules: ruleIds ? RULES.filter((r) => ruleIds.includes(r.id)) : RULES,
});
res.scope = diffRef ? { diff: diffRef } : null;
const out = opt('--out')[0];
if (out) writeFileSync(out, JSON.stringify(res, null, 2));
const by = {}; for (const f of res.findings) by[f.rule] = (by[f.rule] ?? 0) + 1;
console.log(`scanned ${res.files_scanned} files, ${res.findings.length} findings, ${res.suppressed.length} suppressed, ${res.degraded_files.length} degraded`);
console.log(Object.entries(by).map(([k, v]) => `${k}:${v}`).join(' '));
if (!out) console.log(JSON.stringify(res.findings.slice(0, 20).map(({ rule, file, line, symbol, loop_kind }) => ({ rule, file, line, symbol, loop_kind })), null, 1));
