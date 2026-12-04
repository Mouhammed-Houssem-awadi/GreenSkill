#!/usr/bin/env node
// Condition 4: Creedengo ESLint rules only (no LLM). node run.mjs <label> <dir> [--out file]. Writes eval/runs/condition-4/<label>/{eslint.json,summary.json}.
import { ESLint } from 'eslint';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
const [label, dir] = process.argv.slice(2);
const target = resolve(dir);
const eslint = new ESLint({ cwd: target, overrideConfigFile: join(import.meta.dirname, 'eslint.config.mjs'), errorOnUnmatchedPattern: false, ignorePatterns: ['**/node_modules/**', '**/dist/**', '**/.greenskill/**', '**/.claude/**', '**/coverage/**', '**/*.test.*', '**/*.min.js', 'public/**'] });
const results = await eslint.lintFiles(['.']);
const hits = results.flatMap((r) => r.messages.filter((m) => m.ruleId?.startsWith('@creedengo/')).map((m) => ({ rule: m.ruleId, file: r.filePath.replace(target + '/', ''), line: m.line, message: m.message })));
const byRule = hits.reduce((a, h) => ((a[h.rule] = (a[h.rule] ?? 0) + 1), a), {});
const out = join(import.meta.dirname, '..', 'runs', 'condition-4', label); mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'eslint.json'), JSON.stringify(hits, null, 1));
writeFileSync(join(out, 'summary.json'), JSON.stringify({ target: dir, files: results.length, findings: hits.length, by_rule: byRule, tokens: 0, note: 'static analysis only, no model calls' }, null, 1));
console.log(label, `files ${results.length}`, `findings ${hits.length}`, JSON.stringify(byRule));
