// Shared AST helpers: loop/hot-context analysis, reference collection, fingerprinting.
import ts from '../vendor/ts.mjs';
import { createHash } from 'node:crypto';

const K = ts.SyntaxKind;
export const LOOP_STATEMENTS = new Set([K.ForStatement, K.ForInStatement, K.ForOfStatement, K.WhileStatement, K.DoStatement]);
export const ITER_METHODS = new Set(['map', 'forEach', 'reduce', 'reduceRight', 'filter', 'flatMap', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex']);
export const isFunctionLike = (n) => ts.isFunctionLike(n) && !ts.isOverloadDeclaration?.(n);

/** Names bound by a binding name (identifier or destructuring pattern). */
export function bindingNames(name, out = new Set()) {
  if (!name) return out;
  if (ts.isIdentifier(name)) out.add(name.text);
  else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const el of name.elements) if (ts.isBindingElement(el)) bindingNames(el.name, out);
  }
  return out;
}

/** Callback passed directly to an iteration method (map/forEach/reduce...)? Returns the call or null. */
export function iterCallOf(fn) {
  const call = fn.parent;
  if (call && ts.isCallExpression(call) && call.arguments.includes(fn) &&
      ts.isPropertyAccessExpression(call.expression) && ITER_METHODS.has(call.expression.name.text)) return call;
  return null;
}

/**
 * Innermost loop enclosing `node` within the same function (or the iterator callback itself).
 * Returns { node, kind: 'statement'|'callback', method? } or null.
 * Evaluated-once parts (for-of iterable, for initializer) are NOT in the loop.
 */
export function loopOf(node) {
  let child = node;
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (LOOP_STATEMENTS.has(p.kind)) {
      if (ts.isForOfStatement(p) || ts.isForInStatement(p)) { if (child === p.statement) return { node: p, kind: 'statement' }; }
      else if (ts.isForStatement(p)) { if (child !== p.initializer) return { node: p, kind: 'statement' }; }
      else return { node: p, kind: 'statement' };
    }
    if (ts.isFunctionLike(p)) {
      const call = iterCallOf(p);
      if (call) return { node: p, kind: 'callback', method: call.expression.name.text, call };
      return null; // function boundary: unknown call frequency
    }
    if (ts.isSourceFile(p)) return null;
  }
  return null;
}

/** Identifiers declared by the loop itself (iteration variables, callback params, body-level declarations). */
export function loopBoundNames(loop) {
  const names = new Set();
  const n = loop.node;
  if (loop.kind === 'callback') for (const prm of n.parameters) bindingNames(prm.name, names);
  else if ((ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isForStatement(n)) && n.initializer && ts.isVariableDeclarationList(n.initializer))
    for (const d of n.initializer.declarations) bindingNames(d.name, names);
  const body = loop.kind === 'callback' ? n.body : n.statement;
  const visit = (x) => {
    if (ts.isVariableDeclaration(x)) bindingNames(x.name, names);
    if (ts.isFunctionLike(x) && x !== n) for (const prm of x.parameters ?? []) bindingNames(prm.name, names);
    ts.forEachChild(x, visit);
  };
  if (body) visit(body);
  return names;
}

/** Identifier references (value positions only). */
export function collectRefs(node, out = new Set()) {
  const visit = (x) => {
    if (ts.isIdentifier(x)) { out.add(x.text); return; }
    if (ts.isPropertyAccessExpression(x)) return visit(x.expression);
    if (ts.isPropertyAssignment(x)) return visit(x.initializer);
    if (ts.isShorthandPropertyAssignment(x)) { out.add(x.name.text); return; }
    if (ts.isTypeNode(x)) return;
    ts.forEachChild(x, visit);
  };
  visit(node);
  return out;
}

/** Identifiers assigned (=, op=, ++, --) anywhere inside `root`. */
export function assignedNames(root) {
  const out = new Set();
  const visit = (x) => {
    if (ts.isBinaryExpression(x) && x.operatorToken.kind >= K.FirstAssignment && x.operatorToken.kind <= K.LastAssignment) collectRefs(x.left, out);
    if ((ts.isPrefixUnaryExpression(x) || ts.isPostfixUnaryExpression(x)) && (x.operator === K.PlusPlusToken || x.operator === K.MinusMinusToken)) collectRefs(x.operand, out);
    ts.forEachChild(x, visit);
  };
  visit(root);
  return out;
}

/** Like assignedNames, but ignores pure counters (i++, i += 1): those carry no data dependency between iterations. */
export function carriedNames(root) {
  const out = new Set();
  const lit = (n) => ts.isNumericLiteral(n);
  const visit = (x) => {
    if (ts.isBinaryExpression(x) && x.operatorToken.kind >= K.FirstAssignment && x.operatorToken.kind <= K.LastAssignment) {
      const counter = x.operatorToken.kind !== K.EqualsToken && lit(x.right);
      if (!counter) collectRefs(x.left, out);
    }
    ts.forEachChild(x, visit);
  };
  visit(root);
  return out;
}

/** Nearest enclosing named symbol path, e.g. "UserService.load" or "handler". */
export function enclosingSymbol(node) {
  const parts = [];
  for (let p = node.parent; p; p = p.parent) {
    let name;
    if ((ts.isFunctionDeclaration(p) || ts.isClassDeclaration(p) || ts.isMethodDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name) name = p.name.getText();
    else if (ts.isConstructorDeclaration(p)) name = 'constructor';
    else if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.initializer && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer) || ts.isClassExpression(p.initializer))) name = p.name.text;
    else if (ts.isPropertyAssignment(p) && p.name && ts.isIdentifier(p.name) && p.initializer && ts.isFunctionLike(p.initializer)) name = p.name.text;
    if (name) parts.unshift(name);
  }
  return parts.join('.') || '<module>';
}

/** Position-independent serialization: kinds + identifier/literal text. */
export function normalizedAst(node) {
  const out = [];
  const visit = (x) => {
    out.push(K[x.kind]);
    if (ts.isIdentifier(x) || ts.isStringLiteralLike(x) || ts.isNumericLiteral(x) || ts.isPrivateIdentifier(x)) out.push(x.text);
    out.push('(');
    ts.forEachChild(x, visit);
    out.push(')');
  };
  visit(node);
  return out.join(' ');
}

export const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
