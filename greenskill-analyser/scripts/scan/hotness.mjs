// hotness = frequency x unit_cost x confidence(1-5 scale). Defaults documented in references/triage.md.
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { buildGraph, classify, parseFile } from './entrypoints.mjs';
import { loopOf, collectRefs, bindingNames } from './ast.mjs';

// confidence 1.0 / 0.7 / 0.4 mapped onto a 1-5 scale (x5): type-confirmed 5, syntactic 3.5, regex/degraded 2.
export const CONF_SCALE = 5;
export const THRESHOLDS = { FIX: 40, MEASURE_FIRST: 20 };
const NET = /(fetch|axios|request|http|api|get|post|put|query|select|insert|upsert|save|load|find|read|write|send|call|supabase|db|sql|rpc|invoke|download|upload|list)/i;

/** Per-rule base unit cost (1-5): see references/triage.md. A function may refine it using the matched node. */
const UNIT = {
  'GS-001': { base: 3, why: 'O(n) lookup per iteration (quadratic CPU, no I/O)' },
  'GS-002': { base: 4, why: 'quadratic allocation/copy in reducer' },
  'GS-005': { base: 2, why: 'regex compile per iteration' },
  'GS-003': { base: 3, why: 'sequential awaits', refine: (n) => (awaitedCallName(n) && NET.test(awaitedCallName(n)) ? [5, 'awaited call looks like network/DB I/O'] : null) },
  'GS-010': { base: 5, why: 'repeated network call' },
  'GS-011': { base: 5, why: 'DB query per item (N+1)' },
  'GS-012': { base: 5, why: 'DB write per item' },
  'GS-013': { base: 3, why: 'client allocation per render/iteration' },
  'GS-014': { base: 3, why: 'leaked realtime channel' },
  'GS-015': { base: 2, why: 'redundant session lookup' },
  'GS-016': { base: 2, why: 'effect/memo re-runs every render' },
  'GS-017': { base: 3, why: 'leaked listener/timer/subscription' },
  'GS-018': { base: 2, why: 'extra render pass' },
  'GS-019': { base: 3, why: 'heavy work on every render' },
  'GS-021': { base: 4, why: 'extra columns over the network' },
  'GS-022': { base: 5, why: 'unbounded rows over the network' },
};
function awaitedCallName(n) {
  let e = ts.isAwaitExpression(n) ? n.expression : null; if (!e) return null;
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
  if (ts.isCallExpression(e)) {
    // chain root-most call name, e.g. api.get(...).then(...) -> 'get'
    let c = e; while (ts.isPropertyAccessExpression(c.expression) && ts.isCallExpression(c.expression.expression)) c = c.expression.expression;
    const f = c.expression; return ts.isIdentifier(f) ? f.text : ts.isPropertyAccessExpression(f) ? f.expression.getText() + '.' + f.name.text : null;
  }
  return null;
}
function nodeAt(sf, line, col) {
  const pos = sf.getPositionOfLineAndCharacter(line - 1, col - 1);
  let best = sf;
  const visit = (n) => { if (pos >= n.getStart(sf) && pos < n.getEnd()) { best = n; ts.forEachChild(n, visit); } };
  ts.forEachChild(sf, visit);
  return best;
}
/** Names whose size is driven by input: parameters of enclosing functions, request objects, values produced by await. */
function inputNames(node) {
  const names = new Set(['req', 'request', 'ctx', 'event']);
  for (let p = node.parent; p; p = p.parent) {
    if (!ts.isFunctionLike(p)) continue;
    for (const prm of p.parameters) bindingNames(prm.name, names);
    const visit = (x) => {
      if (ts.isVariableDeclaration(x) && x.initializer) {
        let i = x.initializer; while (ts.isParenthesizedExpression(i) || ts.isAsExpression(i) || ts.isNonNullExpression(i)) i = i.expression;
        if (ts.isAwaitExpression(i) || (ts.isCallExpression(i) && ts.isPropertyAccessExpression(i.expression) && i.expression.name.text === 'then')) bindingNames(x.name, names);
      }
      if (x === p || !ts.isFunctionLike(x)) ts.forEachChild(x, visit);
    };
    if (p.body) visit(p.body);
  }
  return names;
}
const derived = (expr, names) => { const r = collectRefs(expr); return r.size > 0 && [...r].every((n) => names.has(n)) ; };
/** Static evidence that n is large: the iterated collection (and, for GS-001, the searched array) derive from input. */
function sizeEvidence(rule, node) {
  if (!['GS-001', 'GS-002', 'GS-005'].includes(rule)) return { needed: false };
  const loop = loopOf(node); if (!loop) return { needed: true, ok: false, why: 'no loop found' };
  const names = inputNames(node);
  let src = null;
  if (loop.kind === 'callback') src = loop.call.expression.expression;
  else if (loop.node.expression && (ts.isForOfStatement(loop.node) || ts.isForInStatement(loop.node))) src = loop.node.expression;
  else if (loop.node.expression || loop.node.condition) { const c = loop.node.expression ?? loop.node.condition; src = c; }
  const loopOk = !!src && [...collectRefs(src)].some((n) => names.has(n));
  let recvOk = true;
  if (rule === 'GS-001') {
    let c = node; while (c && !(ts.isCallExpression(c) && ts.isPropertyAccessExpression(c.expression) && /^(includes|indexOf)$/.test(c.expression.name.text))) c = c.parent;
    recvOk = !!c && [...collectRefs(c.expression.expression)].every((n) => names.has(n));
  }
  const ok = loopOk && recvOk;
  return { needed: true, ok, why: ok ? 'iterated collection derives from input (param/await/request)' : `collection size not derivable statically (${!loopOk ? 'loop source' : 'searched array'} is not input-derived)` };
}
const level = (s) => (s >= THRESHOLDS.FIX ? 'FIX' : s >= THRESHOLDS.MEASURE_FIRST ? 'MEASURE-FIRST' : 'SKIP');

export function triage(findingsDoc, { overrides = {} } = {}) {
  const root = findingsDoc.root;
  const graph = buildGraph(root);
  const cache = new Map();
  for (const f of findingsDoc.findings) {
    const abs = resolve(findingsDoc.base ?? root, f.file);
    if (!cache.has(abs)) cache.set(abs, parseFile(abs, readFileSync(abs, 'utf8')));
    const sf = cache.get(abs);
    const node = nodeAt(sf, f.line, f.column);
    const ctx = classify(sf, node, f.file, graph, abs);
    const u = UNIT[f.rule] ?? { base: 2, why: 'default' };
    let [cost, costWhy] = [u.base, u.why];
    const ref = u.refine?.(node); if (ref) [cost, costWhy] = ref;
    const conf = +(f.confidence * CONF_SCALE).toFixed(2);
    const hotness = +(ctx.frequency * cost * conf).toFixed(1);
    let verdict = level(hotness);
    const notes = [];
    const se = sizeEvidence(f.rule, node); f.size_evidence = se.needed ? se.why : null;
    if (verdict === 'FIX' && se.needed && !se.ok) { verdict = 'MEASURE-FIRST'; notes.push('capped: ' + se.why + `; admission threshold needs n>=${f.rule === 'GS-001' ? 1000 : 100}`); }
    if (verdict === 'FIX' && /break\/return/.test(f.risk ?? '')) { verdict = 'MEASURE-FIRST'; notes.push('capped: loop has early exit, parallelizing changes which calls run'); }
    if (verdict === 'FIX' && ctx.reachability === 'unknown') { verdict = 'MEASURE-FIRST'; notes.push('capped: reachability unknown'); }
    if (f.fix_class === 'report-only' || f.admission !== 'admitted') { if (verdict === 'FIX') notes.push('capped: rule not admitted (report-only)'); verdict = verdict === 'SKIP' ? 'SKIP' : 'REPORT'; }
    f.hot_context = { kind: ctx.kind, reachability: ctx.reachability, reason: ctx.reason };
    f.hotness = hotness;
    f.hotness_parts = { frequency: ctx.frequency, unit_cost: cost, confidence: conf };
    f.verdict = verdict;
    f.rationale = `frequency ${ctx.frequency} (${ctx.kind}: ${ctx.reason}) x unit_cost ${cost} (${costWhy}) x confidence ${conf} = ${hotness} -> ${verdict}${notes.length ? ' [' + notes.join('; ') + ']' : ''}`;
    const ov = overrides[f.fingerprint];
    if (ov) {
      if (ov.rationale && ov.rationale.trim() && ['FIX', 'MEASURE-FIRST', 'SKIP', 'REPORT'].includes(ov.verdict)) {
        f.rationale += ` | OVERRIDE ${verdict} -> ${ov.verdict}: ${ov.rationale.trim()}`; f.verdict = ov.verdict; f.overridden = true;
      } else f.rationale += ' | override ignored (needs verdict + written rationale)';
    }
  }
  findingsDoc.findings.sort((a, b) => b.hotness - a.hotness);
  findingsDoc.triage = { thresholds: THRESHOLDS, conf_scale: CONF_SCALE, counts: findingsDoc.findings.reduce((m, f) => ((m[f.verdict] = (m[f.verdict] ?? 0) + 1), m), {}) };
  return findingsDoc;
}
