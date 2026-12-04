// Entry-point detection and a lightweight import graph (v0: intra-file + import graph + framework conventions).
import ts from '../vendor/ts.mjs';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { walk, DEFAULT_EXCLUDE } from './walk.mjs';
import { fnName } from './rules/supabase.mjs';

const EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'];
const SCRIPT_PATH = /(^|\/)(scripts?|migrations?|seeds?|bin|tools|e2e|tests?|__tests__|fixtures|mocks?|__mocks__|benchmarks?)\//;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const NEXT_ROUTE = /(^|\/)app\/(?:.*\/)?route\.[cm]?[jt]sx?$/;
const NEXT_API = /(^|\/)pages\/api\//;
const NEXT_PAGE = /(^|\/)(app\/(?:.*\/)?(page|layout)|pages\/(?!api\/)(?:.*\/)?[^/]+)\.[jt]sx$/;
const EDGE_FN = /(^|\/)supabase\/functions\/[^/_][^/]*\/index\.[cm]?[jt]sx?$/;
const RENDER_ROOT = /(^|\/)(src\/)?(main|index)\.[jt]sx?$/;
const HTTP_VERBS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const ROUTER_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'use', 'route', 'head', 'options']);
const INIT_NAME = /^(main|bootstrap|init|initialize|setup|start|configure|seed|migrate|run)$/i;

export function parseFile(abs, text) {
  const ext = abs.slice(abs.lastIndexOf('.'));
  const kind = { '.tsx': ts.ScriptKind.TSX, '.jsx': ts.ScriptKind.JSX, '.ts': ts.ScriptKind.TS, '.mts': ts.ScriptKind.TS, '.cts': ts.ScriptKind.TS }[ext] ?? ts.ScriptKind.JS;
  return ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, kind);
}

function importsOf(sf) {
  const out = [];
  const visit = (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) out.push(n.moduleSpecifier.text);
    if (ts.isCallExpression(n) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0]) &&
        ((ts.isIdentifier(n.expression) && n.expression.text === 'require') || n.expression.kind === ts.SyntaxKind.ImportKeyword)) out.push(n.arguments[0].text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
function resolveSpec(spec, fromAbs, root, aliases) {
  let base;
  if (spec.startsWith('.')) base = resolve(dirname(fromAbs), spec);
  else { const a = aliases.find(([p]) => spec.startsWith(p)); if (!a) return null; base = join(root, a[1], spec.slice(a[0].length)); }
  const cands = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => join(base, 'index' + e)), base.replace(/\.[cm]?js$/, '.ts'), base.replace(/\.[cm]?js$/, '.tsx')];
  for (const c of cands) { try { if (existsSync(c) && statSync(c).isFile()) return c; } catch { /* ignore */ } }
  return null;
}

/** Build { files: Map<abs,{rel,rootKind}>, reach: Map<abs,{kind,via}> } */
export function buildGraph(root) {
  root = resolve(root);
  const aliases = [['@/', 'src'], ['~/', 'src']];
  const files = new Map(), edges = new Map();
  for (const abs of walk(root, { exclude: DEFAULT_EXCLUDE.filter((g) => !g.includes('test') && !g.includes('spec') && !g.includes('__tests__') && !g.includes('e2e') && !g.includes('mocks')) })) {
    const rel = relative(root, abs).split('\\').join('/');
    const text = readFileSync(abs, 'utf8');
    let rootKind = null;
    if (NEXT_ROUTE.test(rel) || NEXT_API.test(rel)) rootKind = 'request';
    else if (EDGE_FN.test(rel)) rootKind = 'request';
    else if (/\bexpress\s*\(|\bfastify\s*\(|\bNestFactory\b|\.listen\s*\(|\bKoa\s*\(|\bnew Hono\b|\bhono\b.*\bnew\b/.test(text) && !SCRIPT_PATH.test(rel)) rootKind = 'request';
    else if (NEXT_PAGE.test(rel) || RENDER_ROOT.test(rel)) rootKind = 'render';
    files.set(abs, { rel, rootKind });
    try { edges.set(abs, importsOf(parseFile(abs, text)).map((s) => resolveSpec(s, abs, root, aliases)).filter(Boolean)); } catch { edges.set(abs, []); }
  }
  const reach = new Map();
  for (const kind of ['request', 'render']) { // request roots win
    const q = [...files].filter(([, v]) => v.rootKind === kind).map(([a]) => a);
    for (const a of q) if (!reach.has(a) || kind === 'request') reach.set(a, { kind, via: files.get(a).rel, depth: 0 });
    for (let i = 0; i < q.length; i++) {
      const cur = q[i], d = reach.get(cur).depth;
      for (const nx of edges.get(cur) ?? []) if (!reach.has(nx) || (kind === 'request' && reach.get(nx).kind !== 'request')) { reach.set(nx, { kind, via: files.get(q[0] === cur ? cur : cur).rel, depth: d + 1 }); q.push(nx); }
    }
  }
  return { root, files, reach };
}

const jsxIn = (fn) => { let j = false; const v = (x) => { if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) j = true; if (!j) ts.forEachChild(x, v); }; v(fn); return j; };
const isExported = (n) => !!(ts.getCombinedModifierFlags?.(n) & ts.ModifierFlags.Export) || ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** Classify the execution context of a node. */
export function classify(sf, node, rel, graph, abs) {
  if (TEST_FILE.test(rel) || /(^|\/)(__tests__|e2e)\//.test(rel)) return mk('test', 1, 'confirmed', 'test file');
  if (SCRIPT_PATH.test(rel)) return mk('script', 1, 'confirmed', 'scripts/migrations/seeds path');
  // walk enclosing functions, innermost first
  let firstFn = null;
  for (let p = node.parent; p; p = p.parent) {
    if (!ts.isFunctionLike(p) && !ts.isClassDeclaration(p)) continue;
    if (ts.isClassDeclaration(p)) continue;
    firstFn ??= p;
    const par = p.parent;
    // express/fastify style: router.get('/x', handler)
    if (par && ts.isCallExpression(par) && par.arguments.includes(p) && ts.isPropertyAccessExpression(par.expression) && ROUTER_METHODS.has(par.expression.name.text) &&
        /^(app|router|server|fastify|api|route|routes|r)$|router|app$/i.test(par.expression.expression.getText()) && par.arguments.some((a) => ts.isStringLiteralLike(a) || ts.isIdentifier(a) || ts.isArrayLiteralExpression(a)))
      return mk('request-handler', 5, 'confirmed', `${par.expression.expression.getText()}.${par.expression.name.text}() route callback`);
    // Deno.serve / Bun.serve / serve(...)
    if (par && ts.isCallExpression(par) && par.arguments.includes(p) && /^(Deno\.serve|Bun\.serve|serve|createServer|http\.createServer)$/.test(par.expression.getText()))
      return mk('request-handler', 5, 'confirmed', `${par.expression.getText()} callback`);
    // Nest decorators @Get/@Post...
    if (ts.isMethodDeclaration(p) && ts.getDecorators?.(p)?.some((d) => /^(Get|Post|Put|Patch|Delete|All|Head|Options)\b/.test(d.expression.getText())))
      return mk('request-handler', 5, 'confirmed', 'decorated controller method');
    // Next route handlers / SSR
    const top = topLevelName(p);
    if (NEXT_ROUTE.test(rel) || NEXT_API.test(rel)) { if (top && (HTTP_VERBS.has(top) || top === 'handler' || top === 'default')) return mk('request-handler', 5, 'confirmed', `Next route handler ${top}`); }
    if (top === 'getServerSideProps') return mk('request-handler', 5, 'confirmed', 'getServerSideProps');
    if (top === 'getStaticProps' || top === 'generateStaticParams') return mk('init', 2, 'confirmed', `${top} (build time)`);
    if (EDGE_FN.test(rel) && top) return mk('request-handler', 5, 'confirmed', 'supabase edge function');
    // reducer
    const nm = ts.isFunctionLike(p) ? fnName(p) : null;
    if (nm && /reducer$/i.test(nm)) return mk('reducer', 5, 'confirmed', `reducer ${nm}`);
    if (par && ts.isCallExpression(par) && /^(useReducer|createReducer)$/.test(par.expression.getText()) && par.arguments[0] === p) return mk('reducer', 5, 'confirmed', 'reducer passed to useReducer');
    // JSX event handler / DOM listener
    if (par && ts.isJsxExpression(par) && ts.isJsxAttribute(par.parent) && /^on[A-Z]/.test(par.parent.name.getText())) return mk('event-handler', 5, 'confirmed', `JSX ${par.parent.name.getText()}`);
    if (par && ts.isCallExpression(par) && ts.isPropertyAccessExpression(par.expression) && par.expression.name.text === 'addEventListener' && par.arguments.includes(p)) return mk('event-handler', 5, 'confirmed', 'addEventListener callback');
    // React component / hook
    if (nm && /^[A-Z]/.test(nm) && jsxIn(p)) return mk('render', 5, 'confirmed', `component ${nm}`);
    if (nm && /^use[A-Z]/.test(nm)) return mk('render', 5, 'confirmed', `hook ${nm}`);
    // effects
    if (par && ts.isCallExpression(par) && /^(useEffect|useLayoutEffect)$/.test(par.expression.getText()) && par.arguments[0] === p) {
      let outer = par.parent; while (outer && !ts.isFunctionLike(outer)) outer = outer.parent;
      const on = outer && fnName(outer); if (on && (/^[A-Z]/.test(on) || /^use[A-Z]/.test(on))) return mk('effect', 3, 'confirmed', `effect in ${on}`);
    }
    if (nm && INIT_NAME.test(nm) && !p.parent?.parent?.parent) return mk('init', 2, 'plausible', `function ${nm}`);
  }
  if (!firstFn) return mk('init', 2, 'confirmed', 'module top level (runs once at import)');
  // not an entry point itself: use the import graph
  const r = graph?.reach.get(abs);
  if (r) return mk(r.kind === 'request' ? 'reachable-from-request' : 'reachable-from-render', 4, 'plausible', `file reachable from ${r.kind} root via import graph (call not confirmed)`);
  return mk('unknown', 3, 'unknown', 'no entry point or import path found');
}
function mk(kind, frequency, reachability, reason) { return { kind, frequency, reachability, reason }; }
function topLevelName(fn) {
  // name of the top-level declaration this function belongs to (exported function/const), or 'default'
  let n = fn; while (n.parent && !ts.isSourceFile(n.parent)) n = n.parent;
  if (ts.isFunctionDeclaration(n)) return n.name?.text ?? (isExported(n) ? 'default' : null);
  if (ts.isVariableStatement(n)) { const d = n.declarationList.declarations[0]; return ts.isIdentifier(d.name) ? d.name.text : null; }
  if (ts.isExportAssignment(n)) return 'default';
  return null;
}
