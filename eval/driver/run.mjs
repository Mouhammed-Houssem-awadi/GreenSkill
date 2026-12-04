#!/usr/bin/env node
// Eval driver: runs each phase of greenskill-analyser as a separate headless `claude -p --output-format json` call and writes the
// REAL usage of each call to tokens.json (no hand entry). Usage:
//   node eval/driver/run.mjs --target demo --run-id r1 [--condition 5] [--model sonnet] [--skip-calibration]
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ws = resolve(here, '..', '..');
const S = join(ws, 'greenskill-analyser', 'scripts');
const a = process.argv.slice(2); const opt = (n, d = null) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
const condition = opt('--condition', '5'), runId = opt('--run-id', `r${Date.now()}`), model = opt('--model');
const run = join(ws, 'eval', 'runs', `condition-${condition}`, runId);
if (existsSync(run)) { console.error(`run dir exists: ${run} (runs are never overwritten)`); process.exit(2); }
mkdirSync(join(run, 'raw'), { recursive: true });

const PHASES = [['scan', 4], ['triage', 12], ['fix', 24], ['measure', 12], ['report', 4]];
const TOOLS = ['Bash(node:*)', 'Bash(git:*)', 'Read', 'Write', 'Edit'];

// --- target
const targetName = opt('--target', 'demo');
const target = join(run, 'target');
if (targetName === 'demo') {
  cpSync(join(here, 'demo-target'), target, { recursive: true });
  symlinkSync(join(ws, 'node_modules'), join(target, 'node_modules'));
  const g = (args) => { const r = spawnSync('git', ['-c', 'user.name=eval', '-c', 'user.email=eval@localhost', ...args], { cwd: target, encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim(); };
  g(['init', '-q', '-b', 'main']); g(['add', '-A']); g(['commit', '-q', '-m', 'demo target']);
  writeFileSync(join(run, 'target.sha'), g(['rev-parse', 'HEAD']));
} else throw new Error('only --target demo is wired in Phase 8 (real targets are added in Phase 10)');
writeFileSync(join(run, 'config.json'), readFileSync(join(target, '.greenskill.json'), 'utf8'));

function claude(prompt, maxTurns) {
  return new Promise((res) => {
    const args = ['-p', prompt, '--output-format', 'json', '--max-turns', String(maxTurns), '--allowedTools', TOOLS.join(' '), '--max-budget-usd', '3', ...(model ? ['--model', model] : [])];
    const p = spawn('claude', args, { cwd: run, env: { ...process.env } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => p.kill('SIGKILL'), 20 * 60_000);
    p.on('close', (code) => { clearTimeout(t); res({ code, out, err }); });
  });
}
const USAGE = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];
const entry = (phase, r) => {
  let j; try { j = JSON.parse(r.out); } catch { return { phase, llm: true, error: `unparsable output (exit ${r.code}): ${(r.err || r.out).slice(0, 300)}`, usage: Object.fromEntries(USAGE.map((k) => [k, 0])) }; }
  return { phase, llm: true, source: 'headless-usage', usage: Object.fromEntries(USAGE.map((k) => [k, j.usage?.[k] ?? 0])), total_tokens: USAGE.reduce((x, k) => x + (j.usage?.[k] ?? 0), 0),
    cost_usd: j.total_cost_usd ?? null, duration_ms: j.duration_ms ?? null, num_turns: j.num_turns ?? null, session_id: j.session_id ?? null, is_error: !!j.is_error, subtype: j.subtype ?? null, model_usage: j.modelUsage ?? null, result: String(j.result ?? '').slice(0, 600) };
};

const tokens = { source: 'headless-usage', approximate: false, run_id: runId, condition, model: model ?? 'default', phases: [], calibration: null };
const save = () => writeFileSync(join(run, 'tokens.json'), JSON.stringify(tokens, null, 2));

if (!a.includes('--skip-calibration')) { // fixed cost of one empty headless call (system prompt, tools): reported separately, not hidden in phases
  const r = await claude('Reply with the single word: ok', 1);
  writeFileSync(join(run, 'raw', 'calibration.json'), r.out);
  const e = entry('calibration', r); tokens.calibration = { usage: e.usage, cost_usd: e.cost_usd, note: 'one empty headless call (fixed overhead of the harness)' };
  save();
}
for (const [phase, turns] of PHASES) {
  const prompt = readFileSync(join(here, 'prompts', `${phase}.md`), 'utf8').replaceAll('{{S}}', S).replaceAll('{{RUN}}', run).replaceAll('{{TARGET}}', target);
  console.log(`[driver] phase ${phase} ...`);
  const t0 = Date.now(); const r = await claude(prompt, turns);
  writeFileSync(join(run, 'raw', `${phase}.json`), r.out);
  const e = entry(phase, r); e.wall_ms = Date.now() - t0; tokens.phases.push(e); save();
  console.log(`[driver] ${phase}: ${e.error ?? `${e.total_tokens} tokens, ${e.num_turns} turns, $${e.cost_usd}`} -> ${e.result?.split('\n')[0] ?? ''}`);
  if (e.error || e.is_error) { console.error(`[driver] phase ${phase} failed; stopping (partial tokens.json kept)`); break; }
}
// the report phase cannot contain its own usage: regenerate the report with the final ledger (script, no LLM)
spawnSync('node', [join(S, 'report', 'report.mjs'), '--run', run], { stdio: 'inherit' });
console.log(`[driver] done: ${run}`);
