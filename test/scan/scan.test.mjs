import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSource, RULES } from '../../greenskill-analyser/scripts/scan/scan.mjs';

const fx = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const scan = (text, file = 'x.ts') => scanSource(text, file);

describe('matchers: one positive and one decoy fixture per rule', () => {
  for (const rule of RULES) {
    const dir = join(fx, rule.id);
    const files = readdirSync(dir);
    it(`${rule.id} has fixtures`, () => {
      expect(files.some((f) => f.includes('.positive.'))).toBe(true);
      expect(files.some((f) => f.includes('.decoy.'))).toBe(true);
    });
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      if (f.includes('.positive.')) it(`${rule.id} flags ${f}`, () => {
        const hits = scan(text, f).findings.filter((x) => x.rule === rule.id);
        expect(hits.length).toBeGreaterThan(0);
        for (const h of hits) { if (rule.loop) expect(h.in_loop).toBe(true); expect(h.end_line).toBeGreaterThanOrEqual(h.line); }
      });
      else it(`${rule.id} ignores ${f}`, () => {
        expect(scan(text, f).findings.filter((x) => x.rule === rule.id)).toEqual([]);
      });
    }
  }
});

describe('fingerprints', () => {
  const src = readFileSync(join(fx, 'GS-003', 'a.positive.ts'), 'utf8');
  it('are unchanged when unrelated lines are inserted', () => {
    const a = scan(src).findings.map((f) => f.fingerprint);
    const b = scan('// header\n\nexport const unrelated = 1;\n' + src).findings.map((f) => f.fingerprint);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });
  it('change when the matched code changes', () => {
    const a = scan(src).findings[0].fingerprint;
    const b = scan(src.replace('getUser(id)', 'getUser(id, 1)')).findings[0].fingerprint;
    expect(a).not.toBe(b);
  });
  it('are distinct for identical matches in one symbol', () => {
    const t = 'async function f(a:string[]){ for(const x of a){ await g(x); await g(x); } }';
    const fp = scan(t).findings.map((f) => f.fingerprint);
    expect(new Set(fp).size).toBe(fp.length);
  });
});

describe('suppressions', () => {
  const body = 'for (const id of ids) {\n  out.push(await getUser(id));\n}';
  const wrap = (c) => `async function f(ids){ const out=[];\n${c}\n return out; }`;
  it('line above suppresses with reason', () => {
    const r = scan(wrap('for (const id of ids) {\n  // greenskill-ignore GS-003: order matters\n  out.push(await getUser(id));\n}'));
    expect(r.findings).toHaveLength(0);
    expect(r.suppressed[0].suppressed_reason).toBe('order matters');
  });
  it('same-line trailing comment suppresses', () => {
    const r = scan(wrap('for (const id of ids) {\n  out.push(await getUser(id)); // greenskill-ignore GS-003: rate limit\n}'));
    expect(r.findings).toHaveLength(0);
  });
  it('other rule id does not suppress', () => {
    const r = scan(wrap('for (const id of ids) {\n  // greenskill-ignore GS-001: n/a\n  out.push(await getUser(id));\n}'));
    expect(r.findings).toHaveLength(1);
  });
  it('unsuppressed baseline finds it', () => expect(scan(wrap(body)).findings).toHaveLength(1));
});

describe('degraded mode', () => {
  it('caps confidence at 0.4 on syntax errors', () => {
    const r = scan('async function f(ids){ for (const id of ids) { await getUser(id); } } }}}');
    expect(r.degraded).toBe(true);
    expect(r.findings[0]?.confidence).toBe(0.4);
  });
  it('normal files are 0.7 (syntactic only)', () => {
    expect(scan(readFileSync(join(fx, 'GS-003', 'a.positive.ts'), 'utf8')).findings[0].confidence).toBe(0.7);
  });
});
