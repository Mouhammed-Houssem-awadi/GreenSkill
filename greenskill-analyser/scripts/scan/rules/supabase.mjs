// supabase pack matchers. Client identification is syntactic: createClient() results, imports/identifiers named *supabase*.
import ts from '../../vendor/ts.mjs';
import { loopOf, loopBoundNames, collectRefs, assignedNames } from '../ast.mjs';

const CREATE = new Set(['createClient', 'createBrowserClient', 'createServerClient', 'createClientComponentClient', 'createServerComponentClient', 'createRouteHandlerClient']);
const nameCache = new WeakMap();

export function supabaseNames(sf) {
  if (nameCache.has(sf)) return nameCache.get(sf);
  const names = new Set();
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      let i = n.initializer; while (ts.isAwaitExpression(i) || ts.isParenthesizedExpression(i) || ts.isNonNullExpression(i) || ts.isAsExpression(i)) i = i.expression;
      if (ts.isCallExpression(i) && ts.isIdentifier(i.expression) && CREATE.has(i.expression.text)) names.add(n.name.text);
    }
    // clients passed around as typed parameters/properties: `client: SupabaseClient`
    if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isPropertyDeclaration(n) || ts.isPropertySignature(n)) && n.type && /\bSupabaseClient\b/.test(n.type.getText(sf)) && n.name && ts.isIdentifier(n.name)) names.add(n.name.text);
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && /supabase/i.test(n.moduleSpecifier.text) && !n.moduleSpecifier.text.startsWith('@supabase/') && n.importClause) {
      const c = n.importClause;
      if (c.name && /supabase|^sb$/i.test(c.name.text)) names.add(c.name.text);
      if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const el of c.namedBindings.elements) if (/supabase|^sb$/i.test(el.name.text)) names.add(el.name.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  nameCache.set(sf, names);
  return names;
}

export function isClient(e, names) {
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e) || ts.isAwaitExpression(e)) e = e.expression;
  if (ts.isIdentifier(e)) return names.has(e.text) || /supabase/i.test(e.text);
  if (ts.isPropertyAccessExpression(e)) return /supabase/i.test(e.name.text) || (e.expression.kind === ts.SyntaxKind.ThisKeyword && names.has(e.name.text));
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression)) return /^use.*supabase.*$/i.test(e.expression.text) || /^get.*supabase.*$/i.test(e.expression.text);
  return false;
}

/** Parse `client.a(x).b(y)` into { root, segs:[{name,args}] }. */
export function parseChain(top) {
  const segs = []; let e = top;
  for (;;) {
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) { segs.unshift({ name: e.expression.name.text, args: e.arguments, node: e }); e = e.expression.expression; }
    else if (ts.isPropertyAccessExpression(e)) { segs.unshift({ name: e.name.text, args: null, node: e }); e = e.expression; }
    else if (ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    else break;
  }
  return { root: e, segs };
}
const isChainTop = (n) => ts.isCallExpression(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n);
const has = (segs, ...names) => segs.some((s) => names.includes(s.name));
function chainAt(node, sf) {
  if (!isChainTop(node)) return null;
  const c = parseChain(node);
  if (!isClient(c.root, supabaseNames(sf))) return null;
  return c;
}
function argRefs(segs) { const r = new Set(); for (const s of segs) for (const a of s.args ?? []) collectRefs(a, r); return r; }

/** GS-011: select-by-key query inside a loop (N+1) -> single `.in()` query. */
export const GS011 = {
  id: 'GS-011', pack: 'supabase', severity: 'high', loop: true, admission: 'admitted', creedengo: null,
  risk: 'Result order is no longer per-iteration: re-map rows to inputs by key. `.in()` has URL-length limits for thousands of ids (chunk them). Rows missing in the result must be handled like the per-id "not found" case.',
  check(node, { sf }, report) {
    const c = chainAt(node, sf); if (!c) return;
    const { segs } = c;
    if (segs[0]?.name !== 'from' || !has(segs, 'select') || has(segs, 'in', 'range', 'limit', 'insert', 'update', 'upsert', 'delete')) return; // range/limit = pagination: sequential by design, not N+1
    if (!has(segs, 'eq', 'match', 'filter', 'ilike', 'like', 'contains', 'single', 'maybeSingle')) return;
    const loop = loopOf(node); if (!loop) return;
    const bound = new Set([...loopBoundNames(loop), ...assignedNames(loop.kind === 'callback' ? loop.node.body : loop.node.statement)]); // iteration vars + counters mutated in the loop
    if (![...argRefs(segs)].some((r) => bound.has(r))) return; // same query each iteration is GS-010-like, not N+1 by key
    report({ node, loop, fix_class: 'template' });
  },
};

/** GS-012: insert/upsert of one row per iteration -> one batched insert. */
export const GS012 = {
  id: 'GS-012', pack: 'supabase', severity: 'high', loop: true, admission: 'admitted', creedengo: null,
  risk: 'A batch insert is atomic (all rows or none) while sequential inserts partially succeed; per-row error handling and returned ids need re-mapping. Respect payload limits (chunk).',
  check(node, { sf }, report) {
    const c = chainAt(node, sf); if (!c) return;
    const { segs } = c;
    if (segs[0]?.name !== 'from') return;
    const w = segs.find((s) => s.name === 'insert' || s.name === 'upsert'); if (!w) return;
    const arg = w.args?.[0]; if (!arg || ts.isArrayLiteralExpression(arg)) return;
    if (ts.isCallExpression(arg) && ts.isPropertyAccessExpression(arg.expression) && arg.expression.name.text === 'map') return; // already batched
    const loop = loopOf(node); if (!loop) return;
    const bound = new Set([...loopBoundNames(loop), ...assignedNames(loop.kind === 'callback' ? loop.node.body : loop.node.statement)]);
    if (![...collectRefs(arg)].some((r) => bound.has(r))) return;
    report({ node, loop, fix_class: 'template' });
  },
};

/** GS-013: client constructed per render / per iteration. */
export const GS013 = {
  id: 'GS-013', pack: 'supabase', severity: 'medium', admission: 'pending', creedengo: null,
  risk: 'Moving to module scope changes lifetime: env/config must be available at import time; per-request clients (SSR with user cookies/JWT) must NOT be shared across requests.',
  check(node, { sf }, report) {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !CREATE.has(node.expression.text) || node.arguments.length < 1) return;
    const loop = loopOf(node);
    if (loop) return report({ node, loop, fix_class: 'template' });
    let fn = node.parent; while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
    if (!fn) return; // module scope: fine
    if (isHookCallback(fn)) return; // useMemo/useState/useRef initializer
    const nm = fnName(fn);
    if (nm && /^[A-Z]/.test(nm)) report({ node, fix_class: 'template', extraRisk: 'Created on every render of a component.' });
  },
};
function isHookCallback(fn) { const c = fn.parent; return c && ts.isCallExpression(c) && ts.isIdentifier(c.expression) && /^use[A-Z]/.test(c.expression.text); }
export function fnName(fn) {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name) return fn.name.text;
  let p = fn.parent;
  while (p && ts.isCallExpression(p) && /^(memo|forwardRef|React\.memo|React\.forwardRef)$/.test(p.expression.getText())) p = p.parent;
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  return null;
}

/** GS-014: realtime channel with no removeChannel/unsubscribe anywhere in the file. */
export const GS014 = {
  id: 'GS-014', pack: 'supabase', severity: 'medium', admission: 'pending', creedengo: null,
  risk: 'Cleanup must run exactly when the subscription is no longer needed (effect cleanup / unmount / sign-out); removing too early drops events.',
  check(node, { sf }, report) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'channel') return;
    if (!isClient(node.expression.expression, supabaseNames(sf))) return;
    if (/\bremoveChannel\s*\(|\bremoveAllChannels\s*\(|\.unsubscribe\s*\(/.test(sf.text)) return;
    report({ node, fix_class: 'template' });
  },
};

const fnCalls = new WeakMap();
/** GS-015: repeated auth.getSession() in one function or in a loop. */
export const GS015 = {
  id: 'GS-015', pack: 'supabase', severity: 'low', admission: 'pending', creedengo: null,
  risk: 'Reusing a session across awaits can use an expired token; refresh handling must stay in one place.',
  check(node, { sf }, report) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'getSession') return;
    const a = node.expression.expression;
    if (!(ts.isPropertyAccessExpression(a) && a.name.text === 'auth' && isClient(a.expression, supabaseNames(sf)))) return;
    const loop = loopOf(node);
    if (loop) return report({ node, loop, fix_class: 'template' });
    let fn = node.parent; while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
    if (!fn) return;
    if (!fnCalls.has(fn)) {
      const list = [];
      const v = (x) => { if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && x.expression.name.text === 'getSession') list.push(x); if (x === fn || !ts.isFunctionLike(x)) ts.forEachChild(x, v); };
      v(fn); fnCalls.set(fn, list);
    }
    const list = fnCalls.get(fn);
    if (list.length >= 2 && list[0] !== node) report({ node, fix_class: 'template' });
  },
};

/** GS-021: select('*') / select() — fetches every column. */
export const GS021 = {
  id: 'GS-021', pack: 'supabase', severity: 'low', admission: 'pending', creedengo: null,
  risk: 'Callers may rely on columns that are not listed; listing columns requires checking every consumer of the result (including spreads into updates).',
  check(node, { sf }, report) {
    const c = chainAt(node, sf); if (!c) return;
    const { segs } = c;
    if (segs[0]?.name !== 'from') return;
    const sel = segs.find((s) => s.name === 'select'); if (!sel) return;
    if (has(segs, 'insert', 'update', 'upsert', 'delete') && sel.args.length === 0) return; // return=representation noise on writes
    const a = sel.args[0];
    if (!a || ((ts.isStringLiteralLike(a)) && a.text.trim() === '*')) report({ node: sel.node, fix_class: 'template' });
  },
};

/** GS-022: read with no limit/range/single on an awaited chain. */
export const GS022 = {
  id: 'GS-022', pack: 'supabase', severity: 'medium', admission: 'pending', creedengo: null,
  risk: 'Adding a limit silently truncates results; pick it from the product requirement (pagination), not from a guess.',
  check(node, { sf }, report) {
    const c = chainAt(node, sf); if (!c) return;
    const { segs } = c;
    if (segs[0]?.name !== 'from' || !has(segs, 'select')) return;
    if (has(segs, 'insert', 'update', 'upsert', 'delete', 'limit', 'range', 'single', 'maybeSingle', 'csv', 'explain')) return;
    const sel = segs.find((s) => s.name === 'select');
    const opt = sel.args[1];
    if (opt && ts.isObjectLiteralExpression(opt) && opt.properties.some((p) => p.name?.getText() === 'head')) return; // count-only
    for (const s of segs) if (s.name === 'eq' && s.args?.[0] && ts.isStringLiteralLike(s.args[0]) && /^(id|uuid)$/.test(s.args[0].text)) return; // primary-key lookup
    if (!ts.isAwaitExpression(node.parent)) return; // returned/stored builders may still be refined by the caller
    report({ node, fix_class: 'template' });
  },
};
