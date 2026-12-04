// Behavior check: changed lines covered by tests (lcov) or, failing that, a differential run (same inputs, before vs after).
import ts from '../vendor/ts.mjs';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { git, sh } from './util.mjs';

/** Changed (new-side) line numbers per file from `git diff -U0`. */
export function changedLines(wtDir) {
  const out = {}; let file = null;
  for (const l of git(wtDir, ['diff', '-U0']).split('\n')) {
    let m;
    if ((m = /^\+\+\+ b\/(.+)$/.exec(l))) { file = m[1]; out[file] = []; }
    else if ((m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(l)) && file) { const s = Number(m[1]), n = m[2] === undefined ? 1 : Number(m[2]); for (let i = 0; i < n; i++) out[file].push(s + i); }
  }
  return out;
}
export function parseLcov(text) {
  const files = {}; let cur = null;
  for (const l of text.split('\n')) {
    if (l.startsWith('SF:')) { cur = l.slice(3).trim(); files[cur] = new Map(); }
    else if (l.startsWith('DA:') && cur) { const [n, h] = l.slice(3).split(','); files[cur].set(Number(n), Number(h)); }
  }
  return files;
}
/** Are all executable changed lines hit? `lcov` maps path -> Map(line -> hits). */
export function coverageVerdict(changed, lcov, wtDir) {
  const detail = [];
  let any = false, all = true;
  for (const [file, lines] of Object.entries(changed)) {
    const key = Object.keys(lcov).find((k) => resolve(wtDir, k) === resolve(wtDir, file));
    if (!key) { detail.push(`${file}: no coverage record`); all = false; continue; }
    const exec = lines.filter((n) => lcov[key].has(n));
    if (!exec.length) { detail.push(`${file}: changed lines are not executable statements`); all = false; continue; }
    any = true;
    const miss = exec.filter((n) => lcov[key].get(n) === 0);
    if (miss.length) { all = false; detail.push(`${file}: changed lines not executed by tests: ${miss.join(',')}`); } else detail.push(`${file}: ${exec.length} changed executable lines covered`);
  }
  return { covered: any && all, detail };
}

export async function coverageCheck(wtDir, config) {
  if (!config.coverage_cmd) return { status: 'unavailable', detail: ['no coverage_cmd configured'] };
  const r = await sh(config.coverage_cmd, wtDir, { timeout: 900_000 });
  const lcovPath = join(wtDir, config.coverage_lcov ?? 'coverage/lcov.info');
  if (!existsSync(lcovPath)) return { status: 'unavailable', detail: [`coverage run exit ${r.code}, no ${config.coverage_lcov ?? 'coverage/lcov.info'}`] };
  const v = coverageVerdict(changedLines(wtDir), parseLcov(readFileSync(lcovPath, 'utf8')), wtDir);
  return { status: v.covered ? 'covered' : 'not-covered', detail: v.detail };
}

/** Differential check for self-contained modules: spec = { file, export, inputs: [[args...], ...] }. */
export async function differential(wtDir, spec) {
  if (!spec) return { status: 'unavailable', detail: ['no differential spec'] };
  const tmp = mkdtempSync(join(tmpdir(), 'gs-diff-'));
  const compile = (text, name) => { const js = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText; const p = join(tmp, name); writeFileSync(p, js); return p; };
  const before = git(wtDir, ['show', `HEAD:${spec.file}`]), after = readFileSync(join(wtDir, spec.file), 'utf8');
  let A, B;
  try { A = await import(pathToFileURL(compile(before, 'before.mjs')).href); B = await import(pathToFileURL(compile(after, 'after.mjs')).href); }
  catch (e) { return { status: 'unavailable', detail: [`module not loadable standalone: ${String(e.message).split('\n')[0]}`] }; }
  const fa = A[spec.export], fb = B[spec.export];
  if (typeof fa !== 'function' || typeof fb !== 'function') return { status: 'unavailable', detail: [`export ${spec.export} is not a function`] };
  const run = async (fn, args) => { try { return { v: await fn(...structuredClone(args)) }; } catch (e) { return { err: String(e?.message ?? e) }; } };
  const diffs = [];
  for (const [i, args] of spec.inputs.entries()) {
    const ra = await run(fa, args), rb = await run(fb, args);
    if (!isDeepStrictEqual(ra, rb)) diffs.push(`input #${i}: before=${JSON.stringify(ra)} after=${JSON.stringify(rb)}`);
  }
  return diffs.length ? { status: 'differs', detail: diffs } : { status: 'differential-pass', detail: [`${spec.inputs.length} inputs identical (values, rejections, thrown errors)`] };
}
