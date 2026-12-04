// hotness = frequency x unit_cost x confidence(1-5 scale). Defaults documented in references/triage.md.
import ts from '../vendor/ts.mjs';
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
/**
 * Names whose size is plausibly large because it comes from input.
 *  strong: request objects (req/request/ctx/event), values produced by `await`, and anything derived from them (`const { items } = req`).
 *  weak:   plain function parameters (a helper's argument can just as well be a 6-element config list).
 * Only strong evidence lets an algorithmic rule reach FIX; weak evidence stays MEASURE-FIRST.
 */
function inputNames(node) {
  const strong = new Set(['req', 'request', 'ctx', 'event']), weak = new Set();
  const fns = []; for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p)) fns.push(p);
  for (const p of fns) for (const prm of p.parameters) bindingNames(prm.name, weak);
  for (const p of fns) {
    const decls = [];
    const visit = (x) => { if (ts.isVariableDeclaration(x) && x.initializer) decls.push(x); if (x === p || !ts.isFunctionLike(x)) ts.forEachChild(x, visit); };
    if (p.body) visit(p.body);
    for (let changed = true; changed;) { // fixpoint: derivations of derivations
      changed = false;
      for (const x of decls) {
        let i = x.initializer; while (ts.isParenthesizedExpression(i) || ts.isAsExpression(i) || ts.isNonNullExpression(i)) i = i.expression;
        const awaited = ts.isAwaitExpression(i) || (ts.isCallExpression(i) && ts.isPropertyAccessExpression(i.expression) && i.expression.name.text === 'then');
        const refs = collectRefs(i);
        const fromStrong = refs.size > 0 && [...refs].every((r) => strong.has(r));
        if (awaited || fromStrong) { const before = strong.size; bindingNames(x.name, strong); if (strong.size !== before) changed = true; }
      }
    }
  }
  return { strong, weak };
}
/** Static evidence that n is large (strong), or merely that it is input-shaped (weak). */
function sizeEvidence(rule, node) {
  if (!['GS-001', 'GS-002', 'GS-005'].includes(rule)) return { needed: false };
  const loop = loopOf(node); if (!loop) return { needed: true, ok: false, why: 'no loop found' };
  const { strong, weak } = inputNames(node);
  let src = null;
  if (loop.kind === 'callback') src = loop.call.expression.expression;
  else if (loop.node.expression && (ts.isForOfStatement(loop.node) || ts.isForInStatement(loop.node))) src = loop.node.expression;
  else if (loop.node.expression || loop.node.condition) src = loop.node.expression ?? loop.node.condition;
  const refs = src ? collectRefs(src) : new Set();
  const loopStrong = [...refs].some((n) => strong.has(n)), loopWeak = [...refs].some((n) => weak.has(n));
  let recvOk = true;
  if (rule === 'GS-001') {
    let c = node; while (c && !(ts.isCallExpression(c) && ts.isPropertyAccessExpression(c.expression) && /^(includes|indexOf)$/.test(c.expression.name.text))) c = c.parent;
    recvOk = !!c && [...collectRefs(c.expression.expression)].every((n) => strong.has(n) || weak.has(n));
  }
  const ok = loopStrong && recvOk;
  const why = ok ? 'iterated collection derives from request/await data' : !recvOk ? 'searched array is not input-derived (config, hook or constant)' : loopWeak ? 'iterated collection is only a function parameter: its size is unknown (could be a short config list)' : 'iterated collection is not input-derived (config, hook or constant)';
  return { needed: true, ok, why: ok ? why : `collection size not derivable statically (${why})` };
}
const level = (s) => (s >= THRESHOLDS.FIX ? 'FIX' : s >= THRESHOLDS.MEASURE_FIRST ? 'MEASURE-FIRST' : 'SKIP');

/** Length of the loop's iterable when it is an array literal or a same-file const initialised by one (<= 10 elements), else null. */
function literalLoopSize(node) {
  const loop = loopOf(node); if (!loop || loop.kind !== 'statement' || !loop.node.expression) return null;
  let e = loop.node.expression;
  const arrLen = (x) => { while (x && (ts.isAsExpression(x) || ts.isParenthesizedExpression(x) || ts.isSatisfiesExpression?.(x))) x = x.expression; return x && ts.isArrayLiteralExpression(x) ? x.elements.length : null; };
  if (ts.isIdentifier(e)) {
    let found = null;
    const visit = (x) => { if (ts.isVariableDeclaration(x) && ts.isIdentifier(x.name) && x.name.text === e.text && x.initializer) found = x.initializer; ts.forEachChild(x, visit); };
    visit(node.getSourceFile());
    e = found;
  }
  const n = e ? arrLen(e) : null;
  return n !== null && n <= 10 ? n : null;
}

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
    const lit = f.rule === 'GS-003' ? literalLoopSize(node) : null;
    if (verdict === 'FIX' && lit !== null) { verdict = 'MEASURE-FIRST'; notes.push(`capped: loop iterates a constant list of ${lit} literals (bounded: concurrency cannot pay off)`); }
    if (verdict === 'FIX' && /ordering-sensitive/.test(f.risk ?? '')) { verdict = 'MEASURE-FIRST'; notes.push('capped: iteration order is observable (writes or multi-step body); parallelizing needs a human check'); }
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
