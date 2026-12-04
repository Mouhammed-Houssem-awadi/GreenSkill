// react pack matchers (syntactic; hooks recognised by name).
import ts from '../../vendor/ts.mjs';
import { fnName } from './supabase.mjs';
import { collectRefs } from '../ast.mjs';

const HOOK = (call, names) => {
  const e = call.expression;
  const n = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'React' ? e.name.text : null;
  return n && names.includes(n) ? n : null;
};
const enclosingFn = (n) => { let p = n.parent; while (p && !ts.isFunctionLike(p)) p = p.parent; return p; };
const isComponent = (fn) => { const n = fn && fnName(fn); return !!n && /^[A-Z]/.test(n); };
const isLiteralUnstable = (e) => ts.isObjectLiteralExpression(e) || ts.isArrayLiteralExpression(e) || ts.isArrowFunction(e) || ts.isFunctionExpression(e) || ts.isNewExpression(e);

/** GS-016: dependency array element that is a fresh object/array/function every render. */
export const GS016 = {
  id: 'GS-016', pack: 'react', severity: 'medium', admission: 'pending', creedengo: null,
  risk: 'Memoizing the dependency (useMemo/useCallback or hoisting) must keep the same values semantically; stale closures appear if its own deps are wrong.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !HOOK(node, ['useEffect', 'useLayoutEffect', 'useMemo', 'useCallback', 'useImperativeHandle'])) return;
    const deps = node.arguments[1]; if (!deps || !ts.isArrayLiteralExpression(deps)) return;
    const fn = enclosingFn(node);
    for (const el of deps.elements) {
      let bad = isLiteralUnstable(el);
      if (!bad && ts.isIdentifier(el) && fn && ts.isBlock(fn.body)) {
        for (const st of fn.body.statements) if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.name.text === el.text && d.initializer && isLiteralUnstable(d.initializer) && ts.isFunctionLike(fn) && isComponent(fn)) bad = true;
      }
      if (bad) { report({ node: el, fix_class: 'template' }); }
    }
  },
};

const SUBSCRIBE = new Set(['addEventListener', 'setInterval', 'subscribe', 'channel']);
const OBSERVERS = new Set(['IntersectionObserver', 'ResizeObserver', 'MutationObserver', 'WebSocket', 'EventSource']);
/** GS-017: effect starts a subscription/timer/listener and returns no cleanup. */
export const GS017 = {
  id: 'GS-017', pack: 'react', severity: 'high', admission: 'pending', creedengo: null,
  risk: 'The cleanup must undo exactly what the effect set up (same handler reference, same channel/timer id); StrictMode double-invokes effects in dev, which exposes mistakes.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !HOOK(node, ['useEffect', 'useLayoutEffect'])) return;
    const cb = node.arguments[0]; if (!cb || !(ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) return;
    if (!ts.isBlock(cb.body)) return;
    let returnsSomething = false; const hits = [];
    const v = (x) => {
      if (ts.isReturnStatement(x) && x.expression) returnsSomething = true;
      if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && SUBSCRIBE.has(x.expression.name.text)) hits.push(x);
      if (ts.isNewExpression(x) && ts.isIdentifier(x.expression) && OBSERVERS.has(x.expression.text)) hits.push(x);
      if (ts.isCallExpression(x) && ts.isIdentifier(x.expression) && x.expression.text === 'setInterval') hits.push(x);
      if (!ts.isFunctionLike(x) || x === cb) ts.forEachChild(x, v);
    };
    v(cb.body);
    if (returnsSomething || !hits.length) return;
    report({ node: hits[0], fix_class: 'template' });
  },
};

/** GS-018: effect whose only job is setState(derived value) — an extra render. */
export const GS018 = {
  id: 'GS-018', pack: 'react', severity: 'medium', admission: 'pending', creedengo: null,
  risk: 'Computing during render removes the intermediate render but changes first-paint value; expensive derivations need useMemo; if the state is also set elsewhere it is not purely derived.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node) || !HOOK(node, ['useEffect', 'useLayoutEffect'])) return;
    const cb = node.arguments[0], deps = node.arguments[1];
    if (!cb || !(ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) || !deps || !ts.isArrayLiteralExpression(deps) || deps.elements.length === 0) return;
    let stmt;
    if (ts.isBlock(cb.body)) { if (cb.body.statements.length !== 1 || !ts.isExpressionStatement(cb.body.statements[0])) return; stmt = cb.body.statements[0].expression; }
    else stmt = cb.body;
    if (!ts.isCallExpression(stmt) || !ts.isIdentifier(stmt.expression) || !/^set[A-Z]/.test(stmt.expression.text) || stmt.arguments.length !== 1) return;
    let impure = false;
    const v = (x) => { if (ts.isAwaitExpression(x) || ts.isFunctionLike(x) || (ts.isCallExpression(x) && ts.isIdentifier(x.expression) && /^(fetch|set[A-Z]|setTimeout|dispatch)/.test(x.expression.text))) impure = true; ts.forEachChild(x, v); };
    v(stmt.arguments[0]);
    if (impure) return;
    const used = collectRefs(stmt.arguments[0]), depNames = new Set();
    for (const el of deps.elements) collectRefs(el, depNames);
    if (![...used].some((n) => depNames.has(n))) return; // setX(null/false/constant): a reset on change, not a derivation
    report({ node: stmt, fix_class: 'template' });
  },
};

const RENDER_WORK = (c) => {
  const e = c.expression;
  if (ts.isPropertyAccessExpression(e) && (e.name.text === 'sort' || e.name.text === 'reduce')) return e.name.text + '()';
  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'JSON' && e.name.text === 'parse') return 'JSON.parse';
  return null;
};
/** GS-019: heavy work directly in a component body (re-run every render). */
export const GS019 = {
  id: 'GS-019', pack: 'react', severity: 'low', admission: 'pending', creedengo: null,
  risk: 'useMemo needs the full dependency list; `.sort()` mutates its receiver — copy first or it would now mutate props/state.',
  check(node, ctx, report) {
    if (!ts.isCallExpression(node)) return;
    const what = RENDER_WORK(node); if (!what) return;
    const fn = enclosingFn(node);
    if (!fn || !isComponent(fn)) return; // nested callbacks/handlers/hooks are excluded: enclosingFn is the nearest function
    let jsx = false; const v = (x) => { if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) jsx = true; if (!jsx) ts.forEachChild(x, v); }; v(fn);
    if (!jsx) return;
    report({ node, fix_class: 'template', extraRisk: `${what} runs on every render.` });
  },
};
