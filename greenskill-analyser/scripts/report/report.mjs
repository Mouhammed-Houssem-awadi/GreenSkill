#!/usr/bin/env node
// report.mjs --run <run-dir> [--lang fr|en]
// Reads (all produced by scripts, nothing typed by hand): findings.triaged.json, fix/<fp>.json, measure/<fp>.json, tokens.json, config.json.
// Writes report.md + report.json.
import { isMain } from '../is-main.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.mjs';
import { spawnSync } from 'node:child_process';
import { totalsOf, sensitivity, whPerExecution, analysisWh, DEFAULT_ASSUMPTIONS } from './ledger.mjs';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets');
const rd = (p) => JSON.parse(readFileSync(p, 'utf8'));
const dir = (p) => (existsSync(p) ? readdirSync(p).filter((f) => f.endsWith('.json')).map((f) => [f.replace(/\.json$/, ''), rd(join(p, f))]) : []);
const fmt = (n, d = 2) => (n == null ? '—' : Number.isInteger(n) ? String(n) : Number(n).toFixed(d));
const range = (s, d = 2) => `${fmt(s.min, d)} / ${fmt(s.median, d)} / ${fmt(s.max, d)}`;
const table = (head, rows) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`;

const T = {
  fr: {
    n: (x) => x.toLocaleString('fr-FR'), measured: 'mesuré', est: 'estimation', proxy: 'PROXY',
    verdicts: 'Verdict', count: 'Nombre', rule: 'Règle', where: 'Emplacement', status: 'Statut',
    committed: 'commité', reverted: 'annulé (revert)', refused: 'refusé',
    behavior: 'Contrôle de comportement', verified: 'vérifié', unverified: 'NON vérifié', diff: 'Diff', gates: 'Portes',
    metric: 'Métrique (min / médiane / max)', before: 'Avant', after: 'Après', delta: 'Δ médiane', claim: 'Conclusion',
    gain: 'gain mesuré', regression: 'régression', none: 'aucun gain mesurable', void: 'mesure invalide',
    phase: 'Phase', fresh: 'Entrée (frais)', cacheW: 'Cache (écriture)', cacheR: 'Cache (lecture)', out: 'Sortie', total: 'Total', cost: 'Coût (USD)',
    source: 'Source des jetons', unavailable: 'Jetons : INDISPONIBLES (aucune donnée d\'usage réelle) — rien n\'est estimé.',
    noFixes: 'Aucun correctif appliqué.', noGain: 'Aucun gain mesuré passant la règle de bruit : pas de calcul d\'efficacité ni de rentabilité.',
  },
  en: {
    n: (x) => x.toLocaleString('en-US'), measured: 'measured', est: 'estimate', proxy: 'PROXY',
    verdicts: 'Verdict', count: 'Count', rule: 'Rule', where: 'Location', status: 'Status',
    committed: 'committed', reverted: 'reverted', refused: 'refused',
    behavior: 'Behavior check', verified: 'verified', unverified: 'NOT verified', diff: 'Diff', gates: 'Gates',
    metric: 'Metric (min / median / max)', before: 'Before', after: 'After', delta: 'Δ median', claim: 'Conclusion',
    gain: 'measured gain', regression: 'regression', none: 'no measurable gain', void: 'measurement void',
    phase: 'Phase', fresh: 'Input (fresh)', cacheW: 'Cache write', cacheR: 'Cache read', out: 'Output', total: 'Total', cost: 'Cost (USD)',
    source: 'Token source', unavailable: 'Tokens: UNAVAILABLE (no real usage data) — nothing is estimated.',
    noFixes: 'No fix applied.', noGain: 'No measured gain passing the noise rule: no efficiency or break-even computation.',
  },
};

/** Report config: run/config.json (eval driver copy) wins; otherwise the project's .greenskill.json (git top level above the run dir). */
export function readCfg(run) {
  if (existsSync(join(run, 'config.json'))) return rd(join(run, 'config.json'));
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: run, encoding: 'utf8' });
  const { config, errors } = loadConfig(top.status === 0 ? top.stdout.trim() : run);
  if (errors.length) console.error('.greenskill.json problems (report uses defaults for bad keys):\n- ' + errors.join('\n- '));
  return config;
}

export function buildReport(run, { lang = 'fr' } = {}) {
  const t = T[lang] ?? T.fr;
  const cfg = readCfg(run);
  const doc = existsSync(join(run, 'findings.triaged.json')) ? rd(join(run, 'findings.triaged.json')) : { findings: [], root: '?' };
  const fixes = Object.fromEntries(dir(join(run, 'fix')));
  const meas = Object.fromEntries(dir(join(run, 'measure')));
  const tokens = existsSync(join(run, 'tokens.json')) ? rd(join(run, 'tokens.json')) : null;
  const byFp = Object.fromEntries(doc.findings.map((f) => [f.fingerprint, f]));
  const out = { run_id: run.split('/').slice(-1)[0], findings: doc.findings.length, fixes: [], tokens: null, efficiency: null, breakeven: null, limits: [] };

  // verdict table
  const counts = {}; for (const f of doc.findings) counts[f.verdict] = (counts[f.verdict] ?? 0) + 1;
  const verdict_table = table([t.verdicts, t.count], Object.entries(counts).map(([k, v]) => [k, v]));

  // fixes
  const fixBlocks = []; let cpuSavedTotal = 0; const gains = [];
  for (const [fp, fx] of Object.entries(fixes)) {
    const f = byFp[fp]; const where = f ? `${f.file}:${f.line}` : fx.file;
    const m = meas[fp];
    const status = t[fx.status] ?? fx.status;
    const beh = fx.behavior?.status ? `${fx.behavior.status} (${fx.verified ? t.verified : t.unverified})` : '—';
    let b = `### ${fx.rule} — \`${where}\`\n\n- ${t.status}: **${status}**${fx.reasons?.length ? ` — ${fx.reasons.join(' | ').slice(0, 300)}` : ''}\n`;
    if (fx.status === 'committed') b += `- ${fx.description}\n- ${t.behavior}: ${beh}\n- ${t.diff}: +${fx.patch_checks?.stat?.added ?? '?'} / −${fx.patch_checks?.stat?.deleted ?? '?'} (${fx.patch_checks?.stat?.files ?? '?'} fichier·s) · branche \`${fx.branch}\` · commit \`${(fx.commit ?? '').slice(0, 8)}\`\n- ${t.gates}: ${Object.entries(fx.gates?.results ?? {}).map(([k, v]) => `${k} ${v.code === 0 ? 'OK' : 'KO'}`).join(', ')}\n`;
    const rec = { fingerprint: fp, rule: fx.rule, where, status: fx.status, verified: !!fx.verified, behavior: fx.behavior?.status ?? null, measured: null };
    if (m) {
      if (m.verdict === 'void') b += `\n- ${t.void}: ${m.reason}\n`;
      else {
        const rows = ['wall_ms', 'cpu_ms', 'peak_heap_mb', 'lag_p99_ms'].map((k) => { const x = m.metrics[k]; return [`${k} (${x.unit})${k === m.primary ? ' ★' : ''}`, range(x.before), range(x.after), x.delta_pct == null ? '—' : `${x.delta_pct}%`, t[{ gain: 'gain', regression: 'regression', 'no-measurable-difference': 'none' }[x.verdict]]]; });
        for (const [k, c] of Object.entries(m.counters ?? {})) rows.push([`${k}${c.exact ? ' (exact)' : ''}`, range(c.before, 0), range(c.after, 0), c.delta_pct == null ? '—' : `${c.delta_pct}%`, t[{ gain: 'gain', regression: 'regression', 'no-measurable-difference': 'none' }[c.verdict]]]);
        b += `\n${m.runs} runs (+${m.warmup} warm-up discarded, interleaved) · ${m.node} · ${m.platform} · scenario \`${m.scenario}\`${m.wall_is_region ? ' (region)' : ''}\n\n` + table([t.metric, t.before, t.after, t.delta, t.claim], rows) + '\n';
        if (m.proxy) b += `\n> **${t.proxy}** — ${m.proxy_note ?? 'call counts through a mocked client'}\n`;
        const concl = m.verdict === 'gain' ? t.gain : m.verdict === 'regression' ? t.regression : t.none;
        b += `\n**${t.claim} (${m.primary}) : ${concl}**` + (m.scenario_hits?.checked ? ` · scenario → code modifié : ${m.scenario_hits.executed ? 'exécuté' : 'NON exécuté'}` : '') + '\n';
        rec.measured = { verdict: m.verdict, primary: m.primary, proxy: !!m.proxy, wall_saved_ms: m.metrics.wall_ms.before.median - m.metrics.wall_ms.after.median, cpu_saved_ms: m.metrics.cpu_ms.before.median - m.metrics.cpu_ms.after.median, cpu_verdict: m.metrics.cpu_ms.verdict, counters: Object.fromEntries(Object.entries(m.counters ?? {}).map(([k, c]) => [k, { before: c.before.median, after: c.after.median, verdict: c.verdict }])) };
        if (fx.status === 'committed' && m.verdict === 'gain') gains.push(rec);
        if (fx.status === 'committed' && !m.proxy && m.metrics.cpu_ms.verdict === 'gain') cpuSavedTotal += rec.measured.cpu_saved_ms;
      }
    }
    fixBlocks.push(b); out.fixes.push(rec);
  }

  // ledger
  let ledger = t.unavailable, tot = null;
  if (tokens?.phases?.length) {
    tot = totalsOf(tokens);
    const rows = tokens.phases.map((p) => { const u = p.usage; return [p.phase, t.n(u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 0), t.n(u.cache_creation_input_tokens), t.n(u.cache_read_input_tokens), t.n(u.output_tokens), p.cost_usd != null ? p.cost_usd.toFixed(4) : '—']; });
    rows.push([`**${t.total}**`, t.n(tot.input_tokens), t.n(tot.cache_creation_input_tokens), t.n(tot.cache_read_input_tokens), t.n(tot.output_tokens), tot.cost_usd ? tot.cost_usd.toFixed(4) : '—']);
    ledger = `${t.source}: **${tokens.source}**${tokens.approximate ? ' (approximate)' : ''}${tokens.note ? ` — ${tokens.note}` : ''}\n\n` + table([t.phase, 'input', 'cache write', 'cache read', 'output', t.cost], rows);
    ledger += `\n\n${lang === 'fr' ? 'Total des jetons traités' : 'Total tokens processed'}: **${t.n(tot.total)}** (${lang === 'fr' ? 'dont frais hors cache' : 'of which fresh'}: ${t.n(tot.fresh)}).`;
    if (tot.overhead_total != null) ledger += `\n${lang === 'fr' ? 'Surcoût fixe mesuré d\'un appel à vide' : 'Measured fixed overhead of an empty call'}: ${t.n(tot.overhead_per_call)} × ${tot.calls} ${lang === 'fr' ? 'appels' : 'calls'} = ${t.n(tot.overhead_total)} → ${lang === 'fr' ? 'net' : 'net'}: ${t.n(tot.net_total)}.`;
    out.tokens = { source: tokens.source, approximate: !!tokens.approximate, ...tot };
  }

  // efficiency + break-even
  let efficiency = t.noGain, breakeven = t.noGain;
  const tokenBase = tot?.total;
  if (!tot) { efficiency = breakeven = t.unavailable; }
  else if (gains.length) {
    const per10k = tokenBase / 10000;
    const rows = gains.map((g) => { const me = g.measured; const cnt = Object.entries(me.counters).filter(([, c]) => c.verdict === 'gain').map(([k, c]) => `${k}: −${c.before - c.after}`).join(', ') || '—';
      return [g.rule, me.proxy ? `${fmt(me.wall_saved_ms)} (${t.proxy})` : fmt(me.wall_saved_ms), me.cpu_verdict === 'gain' && !me.proxy ? fmt(me.cpu_saved_ms) : '—', cnt, me.cpu_verdict === 'gain' && !me.proxy ? fmt(me.cpu_saved_ms / per10k, 3) : '—']; });
    efficiency = table([t.rule, 'Δ wall ms / exec', 'Δ CPU ms / exec', 'Δ calls / exec', 'Δ CPU ms / exec / 10k tokens'], rows) +
      `\n\n${lang === 'fr' ? 'Base de jetons' : 'Token base'}: ${t.n(tokenBase)} (${lang === 'fr' ? 'toute l\'analyse' : 'whole analysis'}) = ${fmt(per10k)} × 10k. ${lang === 'fr' ? 'Les gains proxy (latence/appels simulés) ne sont pas convertis en énergie.' : 'Proxy gains (simulated latency/calls) are not converted to energy.'}`;
    out.efficiency = { token_base: tokenBase, cpu_saved_ms_per_exec: cpuSavedTotal, per_10k_tokens: cpuSavedTotal ? cpuSavedTotal / per10k : null };
    const ass = { ...DEFAULT_ASSUMPTIONS, ...(cfg.report?.assumptions ?? {}) };
    const epd = cfg.report?.executions_per_day;
    const s = sensitivity({ tokens: tokenBase, cpuMsSaved: cpuSavedTotal, executionsPerDay: epd, assumptions: ass });
    if (!s) breakeven = lang === 'fr' ? 'Aucun gain CPU mesuré hors proxy : pas de conversion énergétique, pas de seuil de rentabilité chiffrable.' : 'No measured non-proxy CPU gain: no energy conversion, no break-even can be quantified.';
    else {
      const head = [`${lang === 'fr' ? 'Énergie/1k jetons' : 'Energy/1k tokens'} \\ ${lang === 'fr' ? 'Watts CPU' : 'CPU watts'}`, ...s.levels.map((l) => `${l} (${ass.cpu_watts[l]} W)`)];
      const rows1 = s.levels.map((l, i) => [`${l} (${ass.wh_per_1k_tokens[l]} Wh)`, ...s.executions_to_break_even[i].map((x) => t.n(x))]);
      breakeven = `**${t.est}** — ${lang === 'fr' ? 'hypothèses, jamais des faits' : 'assumptions, never facts'} : ${lang === 'fr' ? 'Wh par 1000 jetons' : 'Wh per 1000 tokens'} ${JSON.stringify(ass.wh_per_1k_tokens)} ; ${lang === 'fr' ? 'watts par cœur CPU occupé' : 'watts per busy CPU core'} ${JSON.stringify(ass.cpu_watts)}. ${lang === 'fr' ? 'Gain utilisé' : 'Gain used'}: ${fmt(cpuSavedTotal)} ms CPU / ${lang === 'fr' ? 'exécution' : 'execution'}.\n\n` +
        `${lang === 'fr' ? 'Exécutions nécessaires pour amortir l\'analyse' : 'Executions needed to amortise the analysis'}:\n\n` + table(head, rows1);
      if (s.days_to_break_even) {
        const rows2 = s.levels.map((l, i) => [`${l} (${t.n(epd[l])}/${lang === 'fr' ? 'jour' : 'day'})`, ...s.days_to_break_even[i].map((x) => (x < 0.001 ? `<0.001 ${lang === 'fr' ? 'j' : 'd'}` : `${t.n(x)} ${lang === 'fr' ? 'j' : 'd'}`))]);
        breakeven += `\n\n${lang === 'fr' ? 'Jours pour amortir (watts CPU = mid), exécutions/jour fournies par la config' : 'Days to amortise (CPU watts = mid), executions/day supplied by the config'}:\n\n` + table([`exec/${lang === 'fr' ? 'jour' : 'day'} \\ ${lang === 'fr' ? 'énergie/1k jetons' : 'energy/1k tokens'}`, ...s.levels.map((l) => `${l} (${ass.wh_per_1k_tokens[l]} Wh)`)], rows2);
      } else breakeven += `\n\n${lang === 'fr' ? '`executions_per_day` non fourni : aucune conclusion en jours (pas de valeur par défaut).' : '`executions_per_day` not provided: no conclusion in days (no default value).'}`;
      out.breakeven = s;
    }
  }

  // limits
  const lim = [];
  if (tokens?.approximate) lim.push(lang === 'fr' ? 'Jetons approximatifs (transcription, attribution heuristique par phase).' : 'Approximate tokens (transcript, heuristic phase attribution).');
  if (out.fixes.some((f) => f.status === 'committed' && !f.verified)) lim.push(lang === 'fr' ? 'Certains correctifs sont commités sans contrôle de comportement concluant (couverture/différentiel indisponibles).' : 'Some fixes are committed without a conclusive behavior check (coverage/differential unavailable).');
  if (out.fixes.some((f) => f.measured?.proxy)) lim.push(lang === 'fr' ? 'Mesures PROXY : latence/appels simulés par un client mock ; le gain réel dépend de la latence réelle.' : 'PROXY measurements: latency/calls simulated by a mock client; real gain depends on real latency.');
  lim.push(lang === 'fr' ? 'Les chiffres d\'énergie sont des estimations fondées sur des hypothèses explicites ; aucune mesure d\'énergie directe (RAPL/Scaphandre) n\'a été faite.' : 'Energy figures are estimates from explicit assumptions; no direct energy measurement (RAPL/Scaphandre) was made.');
  lim.push(lang === 'fr' ? 'Analyse statique intra-fichier + graphe d\'imports, sans vérificateur de types sauf au moment du correctif.' : 'Static intra-file analysis + import graph, no type checker except at fix time.');
  out.limits = lim;

  const summary = out.fixes.length === 0 ? `${doc.findings.length} ${lang === 'fr' ? 'constats' : 'findings'}. ${t.noFixes}`
    : `${doc.findings.length} ${lang === 'fr' ? 'constats' : 'findings'} · ${out.fixes.filter((f) => f.status === 'committed').length}/${out.fixes.length} ${lang === 'fr' ? 'correctifs commités' : 'fixes committed'} · ${gains.length} ${lang === 'fr' ? 'gains mesurés (règle de bruit)' : 'measured gains (noise rule)'}${tot ? ` · ${t.n(tot.total)} ${lang === 'fr' ? 'jetons' : 'tokens'} (${tokens.source})` : ` · ${t.unavailable}`}`;

  const tpl = readFileSync(join(ASSETS, `report-template.${lang}.md`), 'utf8');
  const vars = { run_id: out.run_id, target: doc.root, node: process.version, date: new Date().toISOString().slice(0, 10), summary, verdict_table, fixes: fixBlocks.join('\n') || t.noFixes, ledger, efficiency, breakeven, limits: lim.map((l) => `- ${l}`).join('\n') };
  return { md: tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? ''), json: out };
}

if (isMain(import.meta.url)) {
  const a = process.argv.slice(2); const opt = (n, d = null) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
  const run = resolve(opt('--run'));
  const cfg = readCfg(run);
  const { md, json } = buildReport(run, { lang: opt('--lang') ?? cfg.report?.lang ?? 'fr' });
  writeFileSync(join(run, 'report.md'), md); writeFileSync(join(run, 'report.json'), JSON.stringify(json, null, 2));
  console.log(`wrote ${join(run, 'report.md')}`);
}
