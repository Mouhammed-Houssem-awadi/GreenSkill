#!/usr/bin/env node
// Fix pipeline orchestrator.
//   worktree -> baseline gates (unpatched) -> patch (codemod | template-guided edits/diff) -> structural checks
//   -> gates again (new failures only) -> behavior check (coverage | differential) -> commit `fix(GS-xxx): ...` on green/<rule> | revert.
// A failing patch is reverted, never adjusted until green.
import { isMain } from '../is-main.mjs';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { createWorktree, removeWorktree, detectGates } from './worktree.mjs';
import { baseline, compare } from './gate.mjs';
import { CODEMODS } from './codemods.mjs';
import { checkPatch } from './patch-checks.mjs';
import { coverageCheck, differential } from './behavior.mjs';
import { git } from './util.mjs';

const ID = ['-c', 'user.name=greenskill', '-c', 'user.email=greenskill@localhost'];

function revert(dir) { git(dir, ['checkout', '--', '.']); git(dir, ['clean', '-fdq']); }

/** Apply exact-match edits [{file, old, new}]; each `old` must occur exactly once. */
export function applyEdits(dir, edits) {
  for (const e of edits) {
    const p = join(dir, e.file); const t = readFileSync(p, 'utf8');
    const n = t.split(e.old).length - 1;
    if (n !== 1) throw new Error(`edit for ${e.file}: old text occurs ${n} times (must be exactly once)`);
    writeFileSync(p, t.replace(e.old, () => e.new));
  }
}

/**
 * @param {object} o { repo, finding, edits?, patch?, config?, differentialSpec?, keepWorktree? }
 * @returns result object (also describes why a fix was refused/reverted).
 */
export async function runFix({ repo, finding, edits, patch, config = {}, differentialSpec, keepWorktree = false }) {
  const res = { rule: finding.rule, fingerprint: finding.fingerprint, file: finding.file, status: null, reasons: [], steps: [] };
  const allowed = config.allow_verdicts ?? ['FIX'];
  if (finding.fix_class === 'report-only' || finding.admission !== 'admitted') return { ...res, status: 'refused', reasons: [`rule ${finding.rule} is not admitted (report-only): never auto-fixed`] };
  if (!allowed.includes(finding.verdict)) return { ...res, status: 'refused', reasons: [`verdict ${finding.verdict} is not in allowed verdicts ${allowed.join('/')}`] };

  const wt = await createWorktree(repo, { rule: finding.rule, config });
  res.branch = wt.branch; res.base = wt.base; res.steps.push({ step: 'setup', log: wt.setup });
  try {
    const gates = config.gates ?? detectGates(wt.dir);
    if (!Object.keys(gates).length) return { ...res, status: 'refused', reasons: ['no gates configured/detected (typecheck/lint/test): refusing to fix blind'] };
    const base = await baseline(gates, wt.dir, { reruns: config.flaky_reruns ?? 3 });
    res.baseline = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, { passed: v.passed, failing: [...v.failing], flaky: [...v.flaky] }]));

    // 1. produce the patch
    let description;
    if (edits) { applyEdits(wt.dir, edits); description = 'template-guided patch'; }
    else if (patch) { writeFileSync(join(wt.dir, '.gs.patch'), patch); try { git(wt.dir, ['apply', '--whitespace=nowarn', '.gs.patch']); } finally { git(wt.dir, ['clean', '-fq', '.gs.patch'], { allowFail: true }); } description = 'template-guided patch'; }
    else if (finding.fix_class === 'codemod' && CODEMODS[finding.rule]) {
      const r = CODEMODS[finding.rule](wt.dir, finding);
      if (r.refused) return { ...res, status: 'refused', reasons: [r.refused] };
      writeFileSync(join(wt.dir, r.file), r.newText); description = r.description;
    } else return { ...res, status: 'refused', reasons: [`no codemod for ${finding.rule}; supply a template-guided patch (edits/patch)`] };
    res.description = description;
    res.diff = git(wt.dir, ['diff']);

    // 2. structural checks
    const pc = checkPatch(wt.dir, { allowFiles: [finding.file, ...(config.allow_files ?? [])], maxFiles: config.max_files, maxChanged: config.max_changed_lines });
    res.patch_checks = pc;
    if (!pc.ok) { revert(wt.dir); return { ...res, status: 'reverted', reasons: pc.problems }; }

    // 3. gates (new failures only)
    const cmp = await compare(gates, wt.dir, base, { reruns: config.flaky_reruns ?? 3 });
    res.gates = { ok: cmp.ok, results: cmp.results, flaky: cmp.flaky, notes: cmp.notes };
    if (!cmp.ok) { revert(wt.dir); return { ...res, status: 'reverted', reasons: cmp.regressions.map((r) => `gate ${r.gate}: new failures: ${r.new.slice(0, 5).join(' | ')}`) }; }

    // 4. behavior check: coverage of changed lines, else differential, else unverified
    let beh = await coverageCheck(wt.dir, config);
    res.behavior = { coverage: beh };
    if (beh.status !== 'covered') {
      const d = await differential(wt.dir, differentialSpec ?? config.differential);
      res.behavior.differential = d;
      if (d.status === 'differs') { revert(wt.dir); return { ...res, status: 'reverted', reasons: ['differential check: behavior differs', ...d.detail] }; }
      beh = d.status === 'differential-pass' ? { status: 'differential-pass' } : { status: 'unverified' };
    }
    res.behavior.status = beh.status; // covered | differential-pass | unverified
    res.verified = beh.status === 'covered' || beh.status === 'differential-pass';

    // 5. commit on green/<rule>
    git(wt.dir, ['add', '-A']);
    const msg = `fix(${finding.rule}): ${description}\n\nFile: ${finding.file}:${finding.line}\nFingerprint: ${finding.fingerprint}\nGates: ${Object.keys(gates).join(', ')} (no new failures)\nBehavior-check: ${res.behavior.status}`;
    git(wt.dir, [...ID, 'commit', '-q', '-m', msg]);
    res.commit = git(wt.dir, ['rev-parse', 'HEAD']).trim();
    res.status = 'committed';
    return res;
  } finally {
    if (!keepWorktree) removeWorktree(wt);
  }
}

// CLI
if (isMain(import.meta.url)) {
  const a = process.argv.slice(2); const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
  const doc = JSON.parse(readFileSync(opt('--findings'), 'utf8'));
  const finding = doc.findings.find((f) => f.fingerprint === opt('--fingerprint'));
  if (!finding) { console.error('fingerprint not found'); process.exit(2); }
  const config = opt('--config') ? JSON.parse(readFileSync(opt('--config'), 'utf8')).fix ?? {} : {};
  const r = await runFix({
    repo: resolve(opt('--repo') ?? '.'), finding, config,
    edits: opt('--edits') ? JSON.parse(readFileSync(opt('--edits'), 'utf8')) : undefined,
    patch: opt('--patch') ? readFileSync(opt('--patch'), 'utf8') : undefined,
    differentialSpec: opt('--differential') ? JSON.parse(readFileSync(opt('--differential'), 'utf8')) : undefined,
  });
  if (opt('--out')) { mkdirSync(dirname(resolve(opt('--out'))), { recursive: true }); writeFileSync(opt('--out'), JSON.stringify(r, null, 2)); }
  console.log(JSON.stringify({ status: r.status, reasons: r.reasons, branch: r.branch, commit: r.commit, behavior: r.behavior?.status, verified: r.verified }, null, 1));
  process.exit(r.status === 'committed' ? 0 : 1);
}
