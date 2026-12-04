// io pack matchers.
import ts from '../../vendor/ts.mjs';
import { loopOf, loopBoundNames, collectRefs, assignedNames } from '../ast.mjs';

const BARE = new Set(['fetch', '$fetch', 'ky', 'got']);
const CLIENTS = new Set(['axios', 'got', 'ky', 'http', 'https', 'request', 'superagent']);
const VERBS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'request', 'fetch']);

export function isNetworkCall(call) {
  const e = call.expression;
  if (ts.isIdentifier(e)) return BARE.has(e.text);
  return ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && CLIENTS.has(e.expression.text) && VERBS.has(e.name.text);
}

/** GS-010: network call in a loop whose arguments do not depend on the loop (repeated idempotent call). */
export const GS010 = {
  id: 'GS-010', pack: 'io', severity: 'high', creedengo: null,
  risk: 'Only safe for idempotent reads (GET/HEAD). Hoisting or dedupe changes freshness: results are no longer re-fetched per iteration. Never apply to POST/PUT/DELETE.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !isNetworkCall(node)) return;
    const loop = loopOf(node);
    if (!loop) return;
    const bound = loopBoundNames(loop);
    const body = loop.kind === 'callback' ? loop.node.body : loop.node.statement;
    const mutated = assignedNames(body);
    const refs = new Set();
    for (const a of node.arguments) collectRefs(a, refs);
    if ([...refs].some((r) => bound.has(r) || mutated.has(r))) return; // depends on the iteration
    const e = node.expression;
    const verb = ts.isPropertyAccessExpression(e) ? e.name.text : 'fetch';
    if (['post', 'put', 'patch', 'delete'].includes(verb)) return; // not idempotent
    const opt = node.arguments[1];
    if (opt && ts.isObjectLiteralExpression(opt) && opt.properties.some((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'method' && !/GET|HEAD/i.test(p.initializer.getText()))) return;
    report({ node, loop, fix_class: 'template' });
  },
};
