#!/usr/bin/env node
// Interactive-use token ledger from the Claude Code session transcript. Labelled source: transcript, approximate.
//   node ledger-from-transcript.mjs --run <run-dir> [--session <file.jsonl>] [--from <ISO timestamp>]
// Without --session the most recently modified transcript of the current project is used.
import { readdirSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseTranscript } from './transcript.mjs';

const a = process.argv.slice(2); const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
const run = resolve(opt('--run') ?? '.');
let session = opt('--session');
if (!session) {
  const slug = process.cwd().replace(/[/_.]/g, '-');
  const dir = join(homedir(), '.claude', 'projects', slug);
  if (!existsSync(dir)) { console.error(`tokens: UNAVAILABLE (no transcript directory ${dir}); pass --session <file>. Nothing is estimated.`); process.exit(3); }
  const files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => [f, statSync(join(dir, f)).mtimeMs]).sort((x, y) => y[1] - x[1]);
  if (!files.length) { console.error('tokens: UNAVAILABLE (no transcript files). Nothing is estimated.'); process.exit(3); }
  session = join(dir, files[0][0]);
}
const t = parseTranscript(session, { fromTimestamp: opt('--from') });
mkdirSync(run, { recursive: true });
writeFileSync(join(run, 'tokens.json'), JSON.stringify({ ...t, transcript: session, calibration: null }, null, 2));
console.log(`wrote tokens.json from ${session} (source: transcript, approximate); phases: ${t.phases.map((p) => p.phase).join(', ')}`);
