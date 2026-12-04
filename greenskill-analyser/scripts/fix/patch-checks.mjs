// Structural checks on a candidate patch (applied to the worktree, not yet committed).
import ts from '../vendor/ts.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { builtinModules } from 'node:module';
import { git } from './util.mjs';

const LOCKS = /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json)$/;

/** Exported surface: name + kind + parameter/return text. Changes mean a public API change. */
export function apiSurface(text, file) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const sig = (n) => `(${(n.parameters ?? []).map((p) => p.getText(sf)).join(', ')})${n.type ? ': ' + n.type.getText(sf) : ''}`;
  const exported = (n) => !!ts.getModifiers?.(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && exported(st)) out.push(`fn ${st.name?.text ?? 'default'}${sig(st)}${st.asteriskToken ? '*' : ''}${st.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ? ' async' : ''}`);
    else if (ts.isClassDeclaration(st) && exported(st)) {
      out.push(`class ${st.name?.text}`);
      for (const m of st.members) if (m.name && !m.modifiers?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword)) out.push(`  member ${m.name.getText(sf)}${ts.isMethodDeclaration(m) ? sig(m) : m.type ? ': ' + m.type.getText(sf) : ''}`);
    } else if (ts.isVariableStatement(st) && exported(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer; const fnInit = init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
        out.push(`var ${d.name.getText(sf)}${d.type ? ': ' + d.type.getText(sf) : ''}${fnInit ? sig(init) + (init.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ? ' async' : '') : ''}`);
      }
    } else if ((ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) && exported(st)) out.push(`type ${st.name.text} ${st.getText(sf).replace(/\s+/g, ' ')}`);
    else if (ts.isExportDeclaration(st) || ts.isExportAssignment(st)) out.push(st.getText(sf).replace(/\s+/g, ' '));
  }
  return out.sort();
}

/** Run all structural checks. Returns { ok, problems[], stat }. */
export function checkPatch(wtDir, { allowFiles, maxFiles = 3, maxChanged = 60 } = {}) {
  const problems = [];
  const names = git(wtDir, ['diff', '--name-only']).split('\n').filter(Boolean);
  const untracked = git(wtDir, ['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean);
  const files = [...names, ...untracked];
  if (!files.length) return { ok: false, problems: ['patch is empty'], stat: { files: 0, added: 0, deleted: 0 } };
  if (untracked.length) problems.push(`patch creates new files: ${untracked.join(', ')}`);
  if (files.length > maxFiles) problems.push(`patch touches ${files.length} files (max ${maxFiles})`);
  for (const f of files) {
    if (LOCKS.test(f) || f.startsWith('node_modules/')) problems.push(`patch touches dependency/manifest file ${f} (no new dependencies allowed)`);
    if (allowFiles && !allowFiles.includes(f)) problems.push(`patch touches ${f}, outside the finding's file(s) ${allowFiles.join(', ')} (one pattern per patch)`);
  }
  const num = git(wtDir, ['diff', '--numstat']).split('\n').filter(Boolean).map((l) => l.split('\t'));
  const added = num.reduce((a, r) => a + Number(r[0]), 0), deleted = num.reduce((a, r) => a + Number(r[1]), 0);
  if (added + deleted > maxChanged) problems.push(`patch changes ${added + deleted} lines (max ${maxChanged}): not minimal`);
  for (const f of names.filter((n) => /\.[cm]?[jt]sx?$/.test(n))) {
    const before = git(wtDir, ['show', `HEAD:${f}`], { allowFail: true }) ?? '', after = readFileSync(join(wtDir, f), 'utf8');
    const total = before.split('\n').length;
    const fileNum = num.find((r) => r[2] === f);
    if (fileNum && total > 50 && (Number(fileNum[0]) + Number(fileNum[1])) / total > 0.5) problems.push(`${f}: more than half of the file changed (whole-file rewrite)`);
    const a = apiSurface(before, f), b = apiSurface(after, f);
    if (JSON.stringify(a) !== JSON.stringify(b)) problems.push(`${f}: public API changed:\n  - ${a.filter((x) => !b.includes(x)).join('\n  - ') || '(none removed)'}\n  + ${b.filter((x) => !a.includes(x)).join('\n  + ') || '(none added)'}`);
    // no new dependencies: bare imports added by the patch must already be declared
    const pj = existsSync(join(wtDir, 'package.json')) ? JSON.parse(readFileSync(join(wtDir, 'package.json'), 'utf8')) : {};
    const declared = new Set(Object.keys({ ...pj.dependencies, ...pj.devDependencies, ...pj.peerDependencies, ...pj.optionalDependencies }));
    const imp = (t) => new Set([...t.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'".][^'"]*)['"]/g)].map((m) => m[1]));
    const old = imp(before);
    for (const spec of imp(after)) {
      if (old.has(spec)) continue;
      const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (spec.startsWith('node:') || builtinModules.includes(pkg) || declared.has(pkg)) continue;
      problems.push(`${f}: new import of undeclared package "${pkg}" (no new dependencies)`);
    }
  }
  return { ok: problems.length === 0, problems, stat: { files: files.length, added, deleted } };
}
