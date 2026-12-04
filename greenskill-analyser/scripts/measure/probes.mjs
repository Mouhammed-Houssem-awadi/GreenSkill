// Scenario-hits-changed-code verification: inject a probe before the statement containing each changed line (in a COPY, not the timed run).
import ts from '../vendor/ts.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

/** New-side changed line numbers of `file` between two directories. */
export function changedLinesBetween(beforeDir, afterDir, file) {
  const r = spawnSync('git', ['diff', '--no-index', '-U0', '--', join(beforeDir, file), join(afterDir, file)], { encoding: 'utf8' });
  const lines = [];
  for (const l of r.stdout.split('\n')) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (m) { const s = Number(m[1]), n = m[2] === undefined ? 1 : Number(m[2]); for (let i = 0; i < Math.max(n, 1); i++) lines.push(s + i); }
  }
  return lines;
}

/** Insert `globalThis.__gs?.hit('<id>')` before the innermost statement containing each changed line. Returns probe ids. */
export function injectProbes(dir, file, lines) {
  const p = join(dir, file);
  const text = readFileSync(p, 'utf8');
  const sf = ts.createSourceFile(p, text, ts.ScriptTarget.Latest, true);
  const stmts = new Map(); // statement start -> id
  for (const ln of lines) {
    const pos = sf.getPositionOfLineAndCharacter(Math.max(ln - 1, 0), 0);
    let best = null;
    const v = (n) => {
      if (ts.isStatement(n) && !ts.isBlock(n) && n.getStart(sf) <= pos + 1e9 && sf.getLineAndCharacterOfPosition(n.getStart(sf)).line <= ln - 1 && sf.getLineAndCharacterOfPosition(n.getEnd()).line >= ln - 1) best = n;
      ts.forEachChild(n, v);
    };
    v(sf);
    const isList = (x) => ts.isBlock(x) || ts.isSourceFile(x) || ts.isCaseClause(x) || ts.isDefaultClause(x) || ts.isModuleBlock(x);
    while (best && best.parent && !isList(best.parent)) best = best.parent; // e.g. `if (c) stmt;` -> probe before the `if`
    if (best && (ts.isBlock(best.parent) || ts.isSourceFile(best.parent) || ts.isCaseClause(best.parent) || ts.isDefaultClause(best.parent))) stmts.set(best.getStart(sf), `${file}:${sf.getLineAndCharacterOfPosition(best.getStart(sf)).line + 1}`);
  }
  let out = text; const ids = [];
  for (const [start, id] of [...stmts].sort((a, b) => b[0] - a[0])) { out = out.slice(0, start) + `globalThis.__gs?.hit(${JSON.stringify(id)}); ` + out.slice(start); ids.push(id); }
  writeFileSync(p, out);
  return ids;
}
