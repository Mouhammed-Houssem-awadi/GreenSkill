#!/usr/bin/env node
// validate-skill: mirrors the packaging validator (name kebab-case <=64, description <=1024, no angle brackets, allowed keys)
// plus project rules: SKILL.md < 500 lines, reference files > 300 lines need a table of contents, every script path in SKILL.md exists,
// the skill is not named code-review.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const errors = [], notes = [];
const skill = join(root, 'SKILL.md');
if (!existsSync(skill)) { console.error('SKILL.md not found'); process.exit(1); }
const text = readFileSync(skill, 'utf8');
const lines = text.split('\n');
const m = /^---\n([\s\S]*?)\n---/.exec(text);
if (!m) errors.push('no YAML frontmatter');
else {
  const fm = {}; let key = null;
  for (const l of m[1].split('\n')) {
    const kv = /^([A-Za-z-]+):\s*(.*)$/.exec(l);
    if (kv) { key = kv[1]; fm[key] = kv[2].replace(/^(>|\|)[+-]?$/, ''); }
    else if (key && /^\s+/.test(l)) fm[key] = (fm[key] + ' ' + l.trim()).trim();
  }
  const unquote = (s) => s.replace(/^"([\s\S]*)"$/, '$1').replace(/^'([\s\S]*)'$/, '$1');
  const ALLOWED = ['name', 'description', 'license', 'allowed-tools', 'metadata', 'compatibility'];
  for (const k of Object.keys(fm)) if (!ALLOWED.includes(k)) errors.push(`unexpected frontmatter key: ${k}`);
  const name = unquote(fm.name ?? '').trim(), desc = unquote(fm.description ?? '').trim();
  if (!name) errors.push('missing name'); else {
    if (!/^[a-z0-9-]+$/.test(name) || name.startsWith('-') || name.endsWith('-') || name.includes('--')) errors.push(`bad name "${name}"`);
    if (name.length > 64) errors.push('name > 64 chars');
    if (name === 'code-review') errors.push('the skill must not be named code-review');
  }
  if (!desc) errors.push('missing description'); else {
    if (desc.length > 1024) errors.push(`description is ${desc.length} chars (max 1024)`);
    if (/[<>]/.test(desc)) errors.push('description contains angle brackets');
    notes.push(`description: ${desc.length}/1024 chars`);
    for (const need of [/r[ée]duis|[ée]co-conception/i, /reduce resource|resource usage/i]) if (!need.test(desc)) errors.push(`description lacks bilingual trigger ${need}`);
  }
}
if (lines.length >= 500) errors.push(`SKILL.md has ${lines.length} lines (must be < 500)`); else notes.push(`SKILL.md: ${lines.length} lines`);
// reference files
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const refs = existsSync(join(root, 'references')) ? walk(join(root, 'references')).filter((f) => f.endsWith('.md')) : [];
for (const f of refs) {
  const n = readFileSync(f, 'utf8').split('\n');
  if (n.length > 300 && !/^#{1,3}\s*(table of contents|contents|sommaire)/im.test(n.join('\n'))) errors.push(`${f.slice(root.length + 1)}: ${n.length} lines and no table of contents`);
}
// every path mentioned in SKILL.md must exist
for (const p of new Set([...text.matchAll(/`((?:scripts|references|assets)\/[A-Za-z0-9_./-]+)`/g)].map((x) => x[1]))) if (!existsSync(join(root, p))) errors.push(`SKILL.md mentions missing file ${p}`);
for (const r of [...text.matchAll(/\]\((references\/[^)#]+)/g)].map((x) => x[1])) if (!existsSync(join(root, r))) errors.push(`SKILL.md links to missing ${r}`);
if (errors.length) { console.error('validate-skill FAILED:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('validate-skill OK (' + notes.join('; ') + `; ${refs.length} reference files)`);
