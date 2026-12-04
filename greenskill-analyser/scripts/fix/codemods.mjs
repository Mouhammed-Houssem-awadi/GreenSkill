// Deterministic codemods (TypeScript-compiler based, minimal text edits). Return { file, newText, description } or { refused }.
import ts from '../vendor/ts.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { loopOf } from '../scan/ast.mjs';

function program(absFile) {
  const cfgPath = ts.findConfigFile(dirname(absFile), ts.sys.fileExists, 'tsconfig.json');
  let options = { allowJs: true, checkJs: false, target: ts.ScriptTarget.ES2022, noEmit: true, skipLibCheck: true, strict: true };
  if (cfgPath) {
    const cfg = ts.readConfigFile(cfgPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, dirname(cfgPath));
    options = { ...parsed.options, allowJs: true, noEmit: true, skipLibCheck: true };
  }
  const p = ts.createProgram([absFile], options);
  return { p, checker: p.getTypeChecker(), sf: p.getSourceFile(absFile) };
}
function nodeStartingAt(sf, line, col, pred) {
  const pos = sf.getPositionOfLineAndCharacter(line - 1, col - 1);
  let found = null;
  const v = (n) => { if (n.getStart(sf) === pos && pred(n)) found = found ?? n; if (pos >= n.getFullStart() && pos < n.getEnd()) ts.forEachChild(n, v); };
  v(sf);
  return found;
}
/** Statement (child of a block/source file/case) that contains `node`; hoisted declarations go right before it. */
function enclosingStatement(node) {
  for (let n = node; n.parent; n = n.parent) if (ts.isBlock(n.parent) || ts.isSourceFile(n.parent) || ts.isCaseClause(n.parent) || ts.isDefaultClause(n.parent) || ts.isModuleBlock(n.parent)) return n;
  return null;
}
const lineIndent = (text, pos) => { const ls = text.lastIndexOf('\n', pos - 1) + 1; return { lineStart: ls, indent: /^[ \t]*/.exec(text.slice(ls))[0] }; };
const uniqueName = (text, base) => { let n = base, i = 1; while (new RegExp(`\\b${n}\\b`).test(text)) n = base + ++i; return n; };
const isArrayType = (checker, t) => {
  if (checker.isArrayType?.(t)) return true;
  const s = checker.typeToString(t);
  return /\[\]$/.test(s) || /^(Readonly)?Array</.test(s);
};

/** GS-001: arr.includes(x) in a loop -> hoisted `new Set(arr)` + `.has(x)`. Only for includes() on a type-confirmed array identifier. */
export function gs001(repoDir, f) {
  const abs = resolve(repoDir, f.file);
  const { checker, sf } = program(abs);
  if (!sf) return { refused: 'file not part of the program' };
  const call = nodeStartingAt(sf, f.line, f.column, (n) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'includes');
  if (!call) return { refused: 'only `.includes()` is rewritten deterministically (indexOf has NaN/-0 differences): needs a template-guided patch' };
  const recv = call.expression.expression;
  if (!ts.isIdentifier(recv)) return { refused: 'receiver is not a plain identifier (needs template-guided patch)' };
  if (call.arguments.length !== 1) return { refused: 'includes with fromIndex is not equivalent to Set.has' };
  const t = checker.getTypeAtLocation(recv);
  if (!isArrayType(checker, t)) return { refused: `receiver type is "${checker.typeToString(t)}", not a type-confirmed array (a string receiver would change meaning)` };
  const loop = loopOf(call); if (!loop) return { refused: 'no loop found at fix time' };
  const stmt = enclosingStatement(loop.node);
  if (!stmt) return { refused: 'cannot find a statement list to hoist into' };
  // receiver must be declared outside the hoist statement (a parameter or an earlier declaration)
  const decl = checker.getSymbolAtLocation(recv)?.declarations?.[0];
  if (!decl || (decl.getStart(sf) >= stmt.getStart(sf) && decl.getStart(sf) < stmt.getEnd())) return { refused: 'receiver declared inside the hoist statement' };
  const text = sf.text, name = uniqueName(text, `${recv.text}Set`);
  const { lineStart, indent } = lineIndent(text, stmt.getStart(sf));
  const hoist = `${indent}const ${name} = new Set(${recv.text});\n`;
  const callStart = call.getStart(sf), callEnd = call.getEnd();
  const repl = `${name}.has(${call.arguments[0].getText(sf)})`;
  let out;
  if (callStart >= lineStart) out = text.slice(0, lineStart) + hoist + text.slice(lineStart, callStart) + repl + text.slice(callEnd);
  else return { refused: 'unexpected layout' };
  return { file: f.file, newText: out, description: `hoist ${name} = new Set(${recv.text}) before the loop; ${recv.text}.includes(...) -> ${name}.has(...)` };
}

/** GS-005: new RegExp('const') in a loop -> hoisted constant. */
export function gs005(repoDir, f) {
  const abs = resolve(repoDir, f.file);
  const sf = ts.createSourceFile(abs, readFileSync(abs, 'utf8'), ts.ScriptTarget.Latest, true);
  const ne = nodeStartingAt(sf, f.line, f.column, (n) => ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'RegExp');
  if (!ne) return { refused: 'node not found' };
  const a0 = ne.arguments?.[0];
  if (!a0 || !(ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0))) return { refused: 'pattern is not constant' };
  const fl = ne.arguments[1];
  if (fl && (!ts.isStringLiteralLike(fl) || /[gy]/.test(fl.text))) return { refused: 'g/y flags keep state in lastIndex' };
  const loop = loopOf(ne); if (!loop) return { refused: 'no loop found' };
  const stmt = enclosingStatement(loop.node); if (!stmt) return { refused: 'cannot find a statement list' };
  const text = sf.text, name = uniqueName(text, 're');
  const { lineStart, indent } = lineIndent(text, stmt.getStart(sf));
  const hoist = `${indent}const ${name} = ${ne.getText(sf)};\n`;
  const s = ne.getStart(sf), e = ne.getEnd();
  return { file: f.file, newText: text.slice(0, lineStart) + hoist + text.slice(lineStart, s) + name + text.slice(e), description: `hoist ${ne.getText(sf)} into const ${name} before the loop` };
}

export const CODEMODS = { 'GS-001': gs001, 'GS-005': gs005 };
