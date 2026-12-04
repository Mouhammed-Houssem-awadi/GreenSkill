// File walker honoring include/exclude globs. No dependencies.
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts']);
export const DEFAULT_EXCLUDE = [
  '**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/.git/**', '**/.next/**', '**/out/**',
  '**/*.d.ts', '**/*.min.js', '**/*.test.*', '**/*.spec.*', '**/__tests__/**', '**/__mocks__/**', '**/e2e/**',
];

export function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { i++; if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*'; }
      else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

export function* walk(root, { include = [], exclude = DEFAULT_EXCLUDE } = {}) {
  const ex = exclude.map(globToRegex), inc = include.map(globToRegex);
  const rel = (p) => relative(root, p).split(sep).join('/');
  function* rec(dir) {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      const r = rel(p);
      let st; try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (ex.some((x) => x.test(r + '/x'))) continue; yield* rec(p); }
      else if (st.isFile()) {
        const dot = name.lastIndexOf('.');
        if (dot < 0 || !EXTS.has(name.slice(dot))) continue;
        if (ex.some((x) => x.test(r))) continue;
        if (inc.length && !inc.some((x) => x.test(r))) continue;
        yield p;
      }
    }
  }
  yield* rec(root);
}
