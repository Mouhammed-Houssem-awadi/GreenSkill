// core-js pack matchers. Admission status recorded in eval/rule-admission/status.json.
import ts from '../../vendor/ts.mjs';
import { loopOf, loopBoundNames, collectRefs, assignedNames, carriedNames, bindingNames } from '../ast.mjs';

const STRINGISH = /(str|string|text|name|url|uri|path|msg|message|content|line|html|query|title|label|key|id)$/i;
const isNum = (n, v) => (ts.isNumericLiteral(n) && Number(n.text) === v) ||
  (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand) && -Number(n.operand.text) === v);

/** GS-001: linear lookup (includes / indexOf) on a loop-invariant array inside a loop. */
export const GS001 = {
  id: 'GS-001', pack: 'core-js', severity: 'medium', creedengo: null,
  risk: 'Set drops duplicates/order (fine for membership only); NaN and -0 compare via SameValueZero in both includes and Set; indexOf uses === so NaN differs. Receiver must not be mutated inside the loop.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.arguments.length < 1) return;
    const method = node.expression.name.text;
    let matchNode = node;
    if (method === 'indexOf') {
      const par = node.parent;
      if (!ts.isBinaryExpression(par)) return;
      const other = par.left === node ? par.right : par.left;
      if (!(isNum(other, -1) || isNum(other, 0))) return;
      matchNode = par;
    } else if (method !== 'includes') return;
    const loop = loopOf(node);
    if (!loop) return;
    const recv = node.expression.expression;
    if (!(ts.isIdentifier(recv) || ts.isPropertyAccessExpression(recv) || ts.isElementAccessExpression(recv))) return; // literals, calls: skip
    const tail = ts.isIdentifier(recv) ? recv.text : ts.isPropertyAccessExpression(recv) ? recv.name.text : '';
    if (STRINGISH.test(tail) && !/s$/i.test(tail)) return; // likely a string: String#includes is not a linear-in-n lookup
    const refs = collectRefs(recv);
    const bound = loopBoundNames(loop);
    if ([...refs].some((r) => bound.has(r))) return; // receiver depends on loop variable: usually a small per-item array
    const body = loop.kind === 'callback' ? loop.node.body : loop.node.statement;
    const mutated = assignedNames(body);
    if ([...refs].some((r) => mutated.has(r))) return; // receiver reassigned in loop
    if (hasMutatingCall(body, refs)) return;
    report({ node: matchNode, loop, fix_class: ts.isIdentifier(recv) ? 'codemod' : 'template' });
  },
};

function hasMutatingCall(body, refs) {
  let found = false;
  const MUT = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin']);
  const visit = (x) => {
    if (found) return;
    if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && MUT.has(x.expression.name.text)) {
      const r = collectRefs(x.expression.expression);
      if ([...r].some((n) => refs.has(n))) { found = true; return; }
    }
    ts.forEachChild(x, visit);
  };
  visit(body);
  return found;
}

/** GS-002: accumulator spread / concat inside reduce (O(n^2)). */
export const GS002 = {
  id: 'GS-002', pack: 'core-js', severity: 'high', creedengo: null,
  risk: 'Mutating the accumulator is only safe if the initial value is a fresh literal (not a caller-owned object) and the accumulator is not captured/aliased.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
    const m = node.expression.name.text;
    if (m !== 'reduce' && m !== 'reduceRight') return;
    const cb = node.arguments[0];
    if (!cb || !(ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) return;
    const acc = cb.parameters[0]?.name;
    if (!acc || !ts.isIdentifier(acc)) return;
    const accName = acc.text;
    const returns = [];
    if (ts.isBlock(cb.body)) {
      const visit = (x) => { if (ts.isReturnStatement(x) && x.expression) returns.push(x.expression); if (!ts.isFunctionLike(x) || x === cb) ts.forEachChild(x, visit); };
      visit(cb.body);
    } else returns.push(cb.body);
    for (let r of returns) {
      while (ts.isParenthesizedExpression(r)) r = r.expression;
      if (isAccGrowth(r, accName)) { report({ node: r, loop: { node: cb, kind: 'callback', method: m }, fix_class: 'template' }); return; }
    }
  },
};
function isAccGrowth(e, acc) {
  if (ts.isObjectLiteralExpression(e)) return e.properties.some((p) => ts.isSpreadAssignment(p) && ts.isIdentifier(p.expression) && p.expression.text === acc);
  if (ts.isArrayLiteralExpression(e)) return e.elements.some((p) => ts.isSpreadElement(p) && ts.isIdentifier(p.expression) && p.expression.text === acc);
  if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    const o = e.expression.expression;
    if (e.expression.name.text === 'concat' && ts.isIdentifier(o) && o.text === acc) return true;
    if (ts.isIdentifier(o) && o.text === 'Object' && e.expression.name.text === 'assign') return e.arguments.length >= 2 && ts.isObjectLiteralExpression(e.arguments[0]) && e.arguments.slice(1).some((a) => ts.isIdentifier(a) && a.text === acc);
  }
  return false;
}

/** GS-003: sequential await of independent calls in a statement loop. */
export const GS003 = {
  id: 'GS-003', pack: 'core-js', severity: 'high', creedengo: null,
  risk: 'Concurrency changes ordering of side effects, error timing (first rejection vs. partial progress) and load on the downstream service; use a capped helper (e.g. 5) and keep result order by index.',
  check(node, ctx, report) {
    if (!ts.isAwaitExpression(node)) return;
    const loop = loopOf(node);
    if (!loop || loop.kind !== 'statement') return;
    const ln = loop.node;
    if ((ts.isForOfStatement(ln)) && ln.awaitModifier) return; // for await: stream semantics
    const call = unwrapCall(node.expression);
    if (!call) return;
    const callee = ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '';
    if (/^(sleep|delay|wait|timeout|nextTick|tick|setTimeout)$/i.test(callee)) return; // intentional serialization
    if (/^(read|next|pop|shift|recv|receive|poll|readline|cancel|release|acquire|lock)$/i.test(callee)) return; // stream/queue consumption is sequential by nature
    if (resultControlsFlow(node, ln)) return; // `const r = await f(); if (r...) break/return`: each iteration decides whether to continue
    // loop-carried dependency: loop condition / call args use a variable assigned inside the loop
    const assigned = carriedNames(ln.statement);
    const bound = loopBoundNames(loop);
    const carried = new Set([...assigned].filter((n) => !bound.has(n)));
    const depRefs = new Set();
    if (ln.expression && !ts.isForOfStatement(ln) && !ts.isForInStatement(ln)) collectRefs(ln.expression, depRefs);
    if (ts.isForStatement(ln)) { if (ln.condition) collectRefs(ln.condition, depRefs); }
    for (const a of call.arguments) collectRefs(a, depRefs);
    collectRefs(call.expression, depRefs);
    if ([...depRefs].some((n) => carried.has(n))) return; // pagination / accumulation chain
    // risk annotation, not exclusion
    let early = false;
    const visit = (x) => { if (ts.isBreakStatement(x) || ts.isReturnStatement(x)) early = true; if (!ts.isFunctionLike(x)) ts.forEachChild(x, visit); };
    visit(ln.statement);
    // One finding per loop: report the first await only; several awaits in one body are an ordered sequence of steps.
    const awaits = [];
    const collectAwaits = (x) => { if (ts.isAwaitExpression(x)) awaits.push(x); if (!ts.isFunctionLike(x)) ts.forEachChild(x, collectAwaits); };
    collectAwaits(ln.statement);
    if (awaits[0] !== node) return;
    const risks = [];
    const shared = sharedStateWrites(ln.statement, node, bound);
    if (shared) risks.push(`ordering-sensitive: the loop body also writes shared state (${shared}), so results are consumed in iteration order and a pool would need a larger rewrite.`);
    if (early) risks.push('Loop has break/return: parallelizing may run calls that sequential code would have skipped.');
    if (awaits.length > 1) risks.push('ordering-sensitive: the loop body awaits several steps in sequence (later steps may depend on earlier side effects).');
    else if (MUTATING.test(callee)) risks.push('ordering-sensitive: the awaited call writes data (create/update/delete/send), so iteration order is observable.');
    report({ node, loop, fix_class: 'template', extraRisk: risks.length ? risks.join(' ') : null });
  },
};
/** First write to state declared outside the loop body (push/assign/set...), ignoring pure counters and `acc.push(await ...)` result collection. */
function sharedStateWrites(body, awaitNode, bound) {
  const local = new Set(bound);
  const decl = (x) => { if ((ts.isVariableDeclaration(x) || ts.isParameter(x) || ts.isBindingElement(x)) ) bindingNames(x.name, local); ts.forEachChild(x, decl); };
  decl(body);
  const root = (e) => { while (e && (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e))) e = e.expression; return e && ts.isIdentifier(e) ? e.text : null; };
  const WRITERS = /^(push|unshift|splice|add|set|delete|clear|pop|shift|sort|reverse|fill|write|emit)$/;
  const fromAwait = new Set(); // names bound by the await itself: `const { data } = await q; out.push(data)` is plain result collection
  if (ts.isVariableDeclaration(awaitNode.parent)) bindingNames(awaitNode.parent.name, fromAwait);
  const usesOnlyAwait = (e) => { const r = collectRefs(e); return r.size > 0 && [...r].every((n) => fromAwait.has(n)); };
  let found = null;
  const visit = (x) => {
    if (found) return;
    if (ts.isBinaryExpression(x) && x.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && x.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      const counter = x.operatorToken.kind !== ts.SyntaxKind.EqualsToken && ts.isNumericLiteral(x.right);
      const r = root(x.left); const holdsAwait = x.right === awaitNode || (x.pos <= awaitNode.pos && awaitNode.end <= x.end);
      if (!counter && !holdsAwait && !usesOnlyAwait(x.right) && r && !local.has(r)) found = `${r} assigned`;
    } else if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && WRITERS.test(x.expression.name.text)) {
      const r = root(x.expression.expression); const holdsAwait = x.pos <= awaitNode.pos && awaitNode.end <= x.end;
      if (r && !local.has(r) && !holdsAwait && !(x.arguments.length && x.arguments.every(usesOnlyAwait))) found = `${r}.${x.expression.name.text}()`;
    }
    if (!ts.isFunctionLike(x)) ts.forEachChild(x, visit);
  };
  visit(body);
  return found;
}
const MUTATING = /^(create|insert|update|upsert|delete|remove|save|write|post|put|patch|send|publish|emit|increment|enqueue|dispatch|commit|apply|process|handle)/i;
function resultControlsFlow(awaitNode, loopNode) {
  const decl = awaitNode.parent;
  let names = new Set();
  if (ts.isVariableDeclaration(decl)) bindingNames(decl.name, names);
  else if (ts.isBinaryExpression(decl) && decl.operatorToken.kind === ts.SyntaxKind.EqualsToken) collectRefs(decl.left, names);
  if (!names.size) return false;
  let ctl = false;
  const exits = (x) => { let e = false; const v = (y) => { if (ts.isBreakStatement(y) || ts.isReturnStatement(y) || ts.isContinueStatement(y) || ts.isThrowStatement(y)) e = true; if (!ts.isFunctionLike(y)) ts.forEachChild(y, v); }; v(x); return e; };
  const visit = (x) => {
    if (ts.isIfStatement(x) && exits(x.thenStatement)) { const r = collectRefs(x.expression); if ([...r].some((n) => names.has(n))) ctl = true; }
    if (!ts.isFunctionLike(x)) ts.forEachChild(x, visit);
  };
  visit(loopNode.statement);
  return ctl;
}
function unwrapCall(e) {
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
  return ts.isCallExpression(e) || ts.isNewExpression(e) ? e : null;
}

/** GS-005: new RegExp(<constant>) constructed inside a loop. */
export const GS005 = {
  id: 'GS-005', pack: 'core-js', severity: 'low', creedengo: null,
  risk: 'Hoisting is safe for non-global regexes; if the pattern has the g or y flag, lastIndex state would be shared — reset it or keep per-call construction.',
  check(node, ctx, report) {
    if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 'RegExp') return;
    const a0 = node.arguments?.[0];
    if (!a0 || !(ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0))) return;
    const flags = node.arguments[1];
    if (flags && ts.isStringLiteralLike(flags) && /[gy]/.test(flags.text)) return;
    if (flags && !ts.isStringLiteralLike(flags)) return;
    const loop = loopOf(node);
    if (!loop) return;
    report({ node, loop, fix_class: 'codemod' });
  },
};
