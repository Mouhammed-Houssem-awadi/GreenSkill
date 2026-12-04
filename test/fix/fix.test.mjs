import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { scanDir } from '../../greenskill-analyser/scripts/scan/scan.mjs';
import { triage } from '../../greenskill-analyser/scripts/scan/hotness.mjs';
import { runFix } from '../../greenskill-analyser/scripts/fix/fix.mjs';
import { parseLcov, coverageVerdict } from '../../greenskill-analyser/scripts/fix/behavior.mjs';
import { failingNames } from '../../greenskill-analyser/scripts/fix/gate.mjs';
import { apiSurface } from '../../greenskill-analyser/scripts/fix/patch-checks.mjs';

const WS = resolve(import.meta.dirname, '..', '..');
let repo, findings;
const sh = (c, cwd = repo) => execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const FILTER = `export function pickAllowed(users: { id: string }[], allowed: string[]) {
  const out: { id: string }[] = [];
  for (const u of users) {
    if (allowed.includes(u.id)) out.push(u);
  }
  return out;
}
`;
const STR = `export function countHits(needles: string[], haystack: string) {
  let n = 0;
  for (const needle of needles) {
    if (haystack.includes(needle)) n++;
  }
  return n;
}
`;
const TEST = `import { expect, it } from 'vitest';
import { pickAllowed } from './filter';
import { countHits } from './str';
it('filters', () => { expect(pickAllowed([{ id: 'a' }, { id: 'b' }], ['b'])).toEqual([{ id: 'b' }]); });
it('counts', () => { expect(countHits(['ab', 'zz'], 'xxabxx')).toBe(1); });
`;

beforeAll(async () => {
  repo = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-fixrepo-'));
  mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'fx', type: 'module', private: true, scripts: { test: 'vitest run', typecheck: 'tsc --noEmit' }, devDependencies: { typescript: '*', vitest: '*' } }));
  writeFileSync(join(repo, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', noEmit: true, skipLibCheck: true, types: [] }, include: ['src'] }));
  writeFileSync(join(repo, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(repo, 'src/filter.ts'), FILTER);
  writeFileSync(join(repo, 'src/str.ts'), STR);
  writeFileSync(join(repo, 'src/filter.test.ts'), TEST);
  symlinkSync(join(WS, 'node_modules'), join(repo, 'node_modules'));
  sh('git init -q -b main && git add -A && git -c user.name=t -c user.email=t@t commit -q -m init');
  // scan the fixture the way the skill would; mark the findings FIX (triage context is covered elsewhere)
  const doc = scanDir(repo, { exclude: ['**/node_modules/**', '**/*.test.*'] });
  doc.findings.forEach((f) => { f.verdict = 'FIX'; });
  findings = doc.findings;
}, 120_000);
afterAll(() => { try { rmSync(repo, { recursive: true, force: true }); } catch { /* ignore */ } });

const spec = { file: 'src/filter.ts', export: 'pickAllowed', inputs: [[[{ id: 'a' }, { id: 'b' }, { id: 'c' }], ['b', 'c']], [[], ['x']], [[{ id: 'a' }], []]] };
const branchLog = (b) => sh(`git log --format=%s ${b}`).trim().split('\n');

describe('fix pipeline (fixture repo with real vitest + tsc gates)', () => {
  it('scanner finds both fixture patterns', () => {
    expect(findings.map((f) => `${f.file}:${f.rule}`).sort()).toEqual(['src/filter.ts:GS-001', 'src/str.ts:GS-001']);
  });

  it('refuses the codemod when the receiver is a string (type-confirmed array required)', async () => {
    const f = findings.find((x) => x.file === 'src/str.ts');
    const r = await runFix({ repo, finding: f, config: {} });
    expect(r.status).toBe('refused');
    expect(r.reasons[0]).toMatch(/not a type-confirmed array/);
  }, 300_000);

  it('reverts a deliberately breaking template patch; nothing is committed', async () => {
    const f = findings.find((x) => x.file === 'src/filter.ts');
    const r = await runFix({ repo, finding: { ...f, fix_class: 'template' }, edits: [{ file: 'src/filter.ts', old: 'if (allowed.includes(u.id))', new: 'if (!allowed.includes(u.id))' }] });
    expect(r.status).toBe('reverted');
    expect(r.reasons.join(' ')).toMatch(/gate test/);
    const refs = sh('git branch --list "green/*"').trim();
    expect(refs === '' || !branchLog('green/GS-001').some((s) => s.startsWith('fix('))).toBe(true);
  }, 300_000);

  it('refuses a patch that changes the public API', async () => {
    const f = findings.find((x) => x.file === 'src/filter.ts');
    const r = await runFix({ repo, finding: { ...f, fix_class: 'template' }, edits: [{ file: 'src/filter.ts', old: 'allowed: string[])', new: 'allowed: readonly string[], extra = 1)' }] });
    expect(r.status).toBe('reverted');
    expect(r.reasons.join(' ')).toMatch(/public API changed/);
  }, 300_000);

  it('refuses a patch that adds an undeclared dependency', async () => {
    const f = findings.find((x) => x.file === 'src/filter.ts');
    const r = await runFix({ repo, finding: { ...f, fix_class: 'template' }, edits: [{ file: 'src/filter.ts', old: 'export function pickAllowed', new: "import pLimit from 'p-limit';\nexport function pickAllowed" }] });
    expect(r.status).toBe('reverted');
    expect(r.reasons.join(' ')).toMatch(/undeclared package "p-limit"/);
  }, 300_000);

  it('commits the good codemod as fix(GS-001) on green/GS-001 with a minimal diff and a differential-verified behavior', async () => {
    const f = findings.find((x) => x.file === 'src/filter.ts');
    const r = await runFix({ repo, finding: f, differentialSpec: spec });
    expect(r.status).toBe('committed');
    expect(r.behavior.status).toBe('differential-pass');
    expect(r.verified).toBe(true);
    expect(branchLog('green/GS-001')[0]).toMatch(/^fix\(GS-001\):/);
    const diff = sh('git diff main green/GS-001 -- src/filter.ts');
    expect(diff).toContain('+  const allowedSet = new Set(allowed);');
    expect(diff).toContain('allowedSet.has(u.id)');
    expect(r.patch_checks.stat).toMatchObject({ files: 1, added: 2, deleted: 1 });
    expect(sh('git status --porcelain')).toBe(''); // original checkout untouched
  }, 300_000);
});

describe('building blocks', () => {
  it('lcov coverage verdict', () => {
    const l = parseLcov('SF:src/a.ts\nDA:1,3\nDA:2,0\nDA:5,1\nend_of_record\n');
    expect(coverageVerdict({ 'src/a.ts': [1, 5] }, l, '/x').covered).toBe(true);
    const v = coverageVerdict({ 'src/a.ts': [2, 5] }, l, '/x');
    expect(v.covered).toBe(false); expect(v.detail[0]).toMatch(/not executed.*2/);
  });
  it('failing-name extraction strips line numbers', () => {
    const n = failingNames('src/a.ts(10,5): error TS2322: Type x\nFAIL  src/a.test.ts > suite > case\n  12:3  error  no-undef');
    expect([...n]).toContain('error: src/a.ts TS2322: Type x');
    expect([...n]).toContain('test: src/a.test.ts > suite > case');
    expect(failingNames('src/a.ts(99,1): error TS2322: Type x').has('error: src/a.ts TS2322: Type x')).toBe(true);
  });
  it('api surface ignores bodies, sees signature changes', () => {
    const a = apiSurface('export function f(a: number): number { return a; }', 'x.ts');
    expect(apiSurface('export function f(a: number): number { return a + 1; }', 'x.ts')).toEqual(a);
    expect(apiSurface('export function f(a: number, b = 1): number { return a; }', 'x.ts')).not.toEqual(a);
  });
});

describe('GS-005 codemod (no gates)', () => {
  it('hoists a constant RegExp out of the loop with a minimal edit, and refuses g/y flags', async () => {
    const { CODEMODS } = await import('../../greenskill-analyser/scripts/fix/codemods.mjs');
    const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'gs-cm-'));
    writeFileSync(join(dir, 'a.ts'), "export function f(xs: string[]) {\n  let c = 0;\n  for (const x of xs) {\n    if (new RegExp('^a+$').test(x)) c++;\n  }\n  return c;\n}\n");
    const doc = scanDir(dir, { exclude: [] });
    const r = CODEMODS['GS-005'](dir, doc.findings.find((x) => x.rule === 'GS-005'));
    expect(r.newText).toContain("  const re = new RegExp('^a+$');\n  for (const x of xs) {");
    expect(r.newText).toContain('if (re.test(x)) c++;');
    writeFileSync(join(dir, 'b.ts'), "export function g(xs: string[]) {\n  for (const x of xs) {\n    new RegExp('a', 'g').test(x);\n  }\n}\n");
    const b = scanDir(dir, { exclude: [] }).findings.filter((x) => x.file === 'b.ts' && x.rule === 'GS-005');
    expect(b).toEqual([]); // scanner already skips stateful regexes
  });
});
