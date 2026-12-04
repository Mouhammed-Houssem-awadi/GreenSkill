// Scanner core: parse with the TypeScript compiler API (allowJs), run matchers, emit findings.
import ts from '../vendor/ts.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, extname } from 'node:path';
import { walk, DEFAULT_EXCLUDE } from './walk.mjs';
import { enclosingSymbol, normalizedAst, hash, loopBoundNames } from './ast.mjs';
import { suppressionFor } from './suppress.mjs';
import { GS001, GS002, GS003, GS005 } from './rules/core-js.mjs';
import { GS010 } from './rules/io.mjs';
import { GS011, GS012, GS013, GS014, GS015, GS021, GS022 } from './rules/supabase.mjs';
import { GS016, GS017, GS018, GS019 } from './rules/react.mjs';

// admission: 'admitted' = benchmark in eval/rule-admission passed; 'pending' = no benchmark yet -> report-only, never auto-fixed.
for (const r of [GS001, GS002, GS003, GS005, GS010]) { r.admission = 'admitted'; r.loop = true; }
GS002.loop = true;
export const RULES = [GS001, GS002, GS003, GS005, GS010, GS011, GS012, GS013, GS014, GS015, GS016, GS017, GS018, GS019, GS021, GS022];
const SCRIPT_KIND = { '.js': ts.ScriptKind.JS, '.mjs': ts.ScriptKind.JS, '.cjs': ts.ScriptKind.JS, '.jsx': ts.ScriptKind.JSX, '.ts': ts.ScriptKind.TS, '.mts': ts.ScriptKind.TS, '.cts': ts.ScriptKind.TS, '.tsx': ts.ScriptKind.TSX };
const CONF_SYNTACTIC = 0.7, CONF_DEGRADED = 0.4;

const pkgCache = new Map();
function packageOf(file, root) {
  let dir = dirname(file);
  const stop = dirname(root);
  while (dir.length >= stop.length) {
    if (pkgCache.has(dir)) return pkgCache.get(dir);
    const pj = join(dir, 'package.json');
    if (existsSync(pj)) { try { const n = JSON.parse(readFileSync(pj, 'utf8')).name ?? null; pkgCache.set(dir, n); return n; } catch { /* ignore */ } }
    const up = dirname(dir); if (up === dir) break; dir = up;
  }
  return null;
}

/** Scan one source text. Pure (no fs). Returns { findings, suppressed, degraded }. */
export function scanSource(text, file, { rules = RULES, pkg = null } = {}) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, SCRIPT_KIND[extname(file)] ?? ts.ScriptKind.TS);
  const degraded = (sf.parseDiagnostics?.length ?? 0) > 0;
  const lines = text.split(/\r?\n/);
  const findings = [], suppressed = [];
  const ordinals = new Map();
  const seen = new Set();

  const make = (rule, hit) => {
    const { node } = hit;
    const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    const end = sf.getLineAndCharacterOfPosition(node.getEnd());
    const symbol = enclosingSymbol(node);
    const base = hash(`${rule.id}|${symbol}|${normalizedAst(node)}`);
    const dedupe = `${rule.id}:${node.pos}:${node.end}`;
    if (seen.has(dedupe)) return null; seen.add(dedupe);
    const n = (ordinals.get(base) ?? 0); ordinals.set(base, n + 1); // disambiguates identical matches in one symbol
    const snippet = node.getText(sf);
    return {
      fingerprint: n === 0 ? base : `${base}#${n}`,
      rule: rule.id, pack: rule.pack, package: pkg, file,
      line: start.line + 1, end_line: end.line + 1, column: start.character + 1, end_column: end.character + 1,
      symbol,
      snippet: snippet.length > 400 ? snippet.slice(0, 400) + '…' : snippet,
      in_loop: !!hit.loop, loop_kind: hit.loop ? (hit.loop.kind === 'callback' ? `.${hit.loop.method}()` : ts.SyntaxKind[hit.loop.node.kind]) : null,
      hot_context: null,              // filled by triage (Phase 5)
      confidence: degraded ? CONF_DEGRADED : CONF_SYNTACTIC,
      severity: rule.severity, admission: rule.admission, fix_class: rule.admission === 'admitted' ? (hit.fix_class ?? 'template') : 'report-only',
      hotness: null, verdict: null, rationale: null,
      risk: [rule.risk, hit.extraRisk].filter(Boolean).join(' '),
    };
  };

  const visit = (node) => {
    for (const rule of rules) {
      rule.check(node, { sf }, (hit) => {
        const f = make(rule, hit);
        if (!f) return;
        const s = suppressionFor(lines, f.line, rule.id);
        if (s) suppressed.push({ ...f, suppressed_reason: s.reason }); else findings.push(f);
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  findings.sort((a, b) => a.line - b.line || a.column - b.column);
  return { findings, suppressed, degraded };
}

export function scanDir(root, { include = [], exclude = DEFAULT_EXCLUDE, rules = RULES, base = root } = {}) {
  // `base`: finding paths are relative to it (the git top level when scanning a sub-directory), so fix/measure can address files.
  const out = { version: 1, root, base, files_scanned: 0, degraded_files: [], findings: [], suppressed: [] };
  for (const abs of walk(root, { include, exclude })) {
    const rel = relative(base, abs).split('\\').join('/');
    let text; try { text = readFileSync(abs, 'utf8'); } catch { continue; }
    const r = scanSource(text, rel, { rules, pkg: packageOf(abs, root) });
    out.files_scanned++;
    if (r.degraded) out.degraded_files.push(rel);
    out.findings.push(...r.findings); out.suppressed.push(...r.suppressed);
  }
  return out;
}
