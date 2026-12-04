#!/usr/bin/env node
// greenskill-analyser demo: runs the REAL pipeline (scan -> triage -> fix -> measure -> report) on a small
// sample project and replays a recorded real analysis: the GS-003 patch (demo/gs-003-edits.json) and the token ledger
// (demo/recorded/tokens.json) come from the Claude Code session that analysed this same project; everything else is the shipped code, run live.
//   node demo/run-demo.mjs [--pause] [--keep] [--runs 9]
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import readline from 'node:readline/promises';

const ws = resolve(import.meta.dirname, '..');
const S = join(ws, 'greenskill-analyser', 'scripts');
const args = process.argv.slice(2);
const pause = args.includes('--pause'), keep = args.includes('--keep');
const runs = args.includes('--runs') ? args[args.indexOf('--runs') + 1] : '9';
const c = (n, s) => (process.stdout.isTTY || process.env.FORCE_COLOR ? `\x1b[${n}m${s}\x1b[0m` : s);
const bold = (s) => c('1', s), dim = (s) => c('2', s), green = (s) => c('32', s), yellow = (s) => c('33', s), red = (s) => c('31', s), cyan = (s) => c('36', s);
const rl = pause ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const step = async (n, title, why) => { console.log('\n' + bold(cyan(`━━ ${n}. ${title}`))); console.log(dim(why)); if (rl) await rl.question(dim('   [Enter] ')); };
const node = (script, a, opts = {}) => { const r = spawnSync('node', [join(S, script), ...a], { encoding: 'utf8', cwd: opts.cwd, env: { ...process.env, ...opts.env } }); if (r.status !== 0 && !opts.allowFail) throw new Error(`${script} failed:\n${r.stdout}\n${r.stderr}`); return r; };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=demo', '-c', 'user.email=demo@example.com', ...a], { cwd, encoding: 'utf8' });
const rd = (p) => JSON.parse(readFileSync(p, 'utf8'));

console.log(bold('\ngreenskill-analyser: démonstration'));
console.log('Trouver le gaspillage de ressources dans du code JS/TS, le corriger sans casser, PROUVER le gain, et dire ce que l\'analyse a coûté.');

// ── sample project ──
const proj = mkdtempSync(join(tmpdir(), 'greenskill-demo-'));
cpSync(join(ws, 'eval', 'driver', 'demo-target'), proj, { recursive: true });
symlinkSync(join(ws, 'node_modules'), join(proj, 'node_modules'));
writeFileSync(join(proj, '.gitignore'), 'node_modules\ncoverage\n.greenskill\n');
git(proj, 'init', '-q', '-b', 'main'); git(proj, 'add', '-A'); git(proj, 'commit', '-q', '-m', 'sample project');
const run = join(proj, '.greenskill', 'runs', 'demo'); mkdirSync(join(run, 'fix'), { recursive: true }); mkdirSync(join(run, 'measure'), { recursive: true });
console.log(dim(`\nProjet d'exemple (API Express fictive: 4 fichiers + tests): ${proj}`));

// ── 1 scan ──
await step(1, 'SCAN', 'Un scanner AST (compilateur TypeScript) trouve les motifs gaspilleurs. Claude ne lit ensuite que les extraits signalés.');
const sc = node('scan/index.mjs', [join(proj, 'src'), '--out', join(run, 'findings.json')]);
console.log(sc.stdout.trim());

// ── 2 triage ──
await step(2, 'TRIAGE', 'Score calculé = fréquence × coût unitaire × confiance. Une règle algorithmique ne passe FIX qu\'avec une preuve de taille; sinon MEASURE-FIRST.');
node('scan/triage.mjs', [join(run, 'findings.json'), '--out', join(run, 'findings.triaged.json')]);
const triaged = rd(join(run, 'findings.triaged.json'));
for (const f of triaged.findings) {
  console.log(`  ${f.verdict === 'FIX' ? green(f.verdict.padEnd(13)) : yellow(f.verdict.padEnd(13))} ${bold(f.rule)}  ${f.file}:${f.line}  score ${f.hotness}  [${f.hot_context.kind}]`);
  console.log(dim(`      ${f.snippet.split('\n')[0].trim().slice(0, 100)}`));
  console.log(dim(`      ${f.rationale}`));
}

// ── 3 fix ──
await step(3, 'CORRECTIF (un motif par patch, dans un worktree git, avec garde-fous)', 'Baseline typecheck+tests sur le code NON modifié, patch, mêmes garde-fous, contrôle de couverture des lignes modifiées. Échec = annulé, jamais "ajusté jusqu\'au vert".');
const fixed = [];
for (const f of triaged.findings.filter((x) => x.verdict === 'FIX')) {
  const out = join(run, 'fix', `${f.fingerprint}.json`);
  const a = ['--repo', proj, '--findings', join(run, 'findings.triaged.json'), '--fingerprint', f.fingerprint, '--config', join(proj, '.greenskill.json'), '--out', out];
  if (f.fix_class !== 'codemod') a.push('--edits', join(ws, 'demo', 'gs-003-edits.json'));
  const r = node('fix/fix.mjs', a, { cwd: proj, allowFail: true });
  const res = existsSync(out) ? rd(out) : { status: 'error', reasons: [r.stderr.slice(-300)] };
  const how = f.fix_class === 'codemod' ? 'codemod déterministe' : 'patch guidé par gabarit, écrit par Claude lors de l\'analyse réelle et rejoué ici';
  console.log(`  ${res.status === 'committed' ? green('✔ committed') : red('✘ ' + res.status)} ${bold(f.rule)} ${dim('(' + how + ')')}  branche ${res.branch ?? '-'}  contrôle de comportement: ${res.behavior?.status ?? '-'}${res.behavior?.status === 'covered' ? ' (lignes modifiées couvertes par les tests)' : ''}`);
  if (res.reasons?.length) console.log(red('      ' + res.reasons.join('\n      ')));
  if (res.status === 'committed') { fixed.push({ f, res }); const d = git(proj, 'show', '--format=', '--unified=1', res.commit).split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l)); console.log(dim(d.slice(0, 12).map((l) => '      ' + l).join('\n'))); }
}

// ── 4 measure ──
await step(4, 'MESURE (même scénario avant/après, entrelacé, règle du bruit)', `1 échauffement écarté + ${runs} mesures. Un gain n'est revendiqué que si les plages min–max ne se chevauchent pas. Le scénario doit exécuter la ligne modifiée (sonde).`);
const cfg = rd(join(proj, '.greenskill.json'));
for (const { f, res } of fixed) {
  const out = join(run, 'measure', `${f.fingerprint}.json`);
  const proxy = (cfg.measure.proxy ?? []).includes(f.rule);
  node('measure/run.mjs', ['--repo', proj, '--base', res.base, '--commit', res.commit, '--config', join(proj, '.greenskill.json'), '--scenario', cfg.measure.scenarios[f.rule], '--file', f.file, '--runs', runs, ...(proxy ? ['--proxy'] : []), '--out', out], { cwd: proj });
  const m = rd(out);
  console.log(bold(`  ${f.rule}`) + (proxy ? yellow('  PROXY (client simulé, 2 ms/appel)') : ''));
  for (const [k, label] of [['wall_ms', 'temps mur '], ['cpu_ms', 'CPU       '], ['peak_heap_mb', 'tas (Mo)  ']]) {
    const x = m.metrics?.[k]; if (!x) continue;
    const v = x.verdict === 'gain' ? green('gain mesuré') : x.verdict === 'regression' ? red('régression') : yellow('pas de différence mesurable');
    console.log(`    ${label} avant ${x.before.min}–${x.before.max} (méd ${x.before.median})  →  après ${x.after.min}–${x.after.max} (méd ${x.after.median})  ${x.delta_pct}%  ${v}`);
  }
  console.log(dim(`    ligne modifiée exécutée par le scénario: ${m.scenario_hits?.executed ? 'oui' : 'NON (mesure nulle)'}`));
}

// ── 5 report ──
await step(5, 'RAPPORT', 'report.md : constats, diffs, tableaux min / médiane / max par métrique, verdict de la règle du bruit, mention PROXY quand le client est simulé.');
mkdirSync(run, { recursive: true }); cpSync(join(ws, 'demo', 'recorded', 'tokens.json'), join(run, 'tokens.json'));
node('report/report.mjs', ['--run', run]);
const rep = readFileSync(join(run, 'report.md'), 'utf8').split('\n');
console.log(rep.slice(0, Number(process.env.GS_DEMO_REPORT_LINES ?? 48)).join('\n'));
console.log(dim('   […]'));

await step(6, 'COÛT DE L\'ANALYSE EN TOKENS ET SEUIL DE RENTABILITÉ', 'Tokens réels relevés par phase (session Claude Code enregistrée), gain pour 10 000 tokens, et combien d\'exécutions du code corrigé amortissent l\'analyse (hypothèses énergétiques affichées, estimation).');
const i4 = rep.findIndex((l) => l.startsWith('## 4.')), i6 = rep.findIndex((l) => l.startsWith('Jours pour amortir'));
const ledger = rep.slice(i4, i6).filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
console.log(ledger.filter((l) => l.trim() && !/^Source des jetons|^Base de jetons|^\*\*estimation|^\|[-| ]+\|$/.test(l)).join('\n'));
console.log(dim('(estimation: hypothèses Wh/1k tokens et watts CPU explicites dans le rapport; jamais des faits)'));
const where = join(run, 'report.md');
console.log('\n' + bold(green('Terminé.')) + ` Rapport complet: ${where}`);
console.log(dim(`Branches de correctif (rien n'est poussé): ${git(proj, 'branch', '--list', 'green/*').trim().replace(/\s+/g, ' ')}`));
if (rl) rl.close();
