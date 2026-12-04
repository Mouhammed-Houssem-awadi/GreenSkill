import { describe, it, expect } from 'vitest';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanDir } from '../../greenskill-analyser/scripts/scan/scan.mjs';
import { triage, THRESHOLDS } from '../../greenskill-analyser/scripts/scan/hotness.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'eval', 'benchmark', 'dev', 'triage');
const run = (o) => triage(scanDir(dir), { overrides: o });
const by = (d, file, rule) => d.findings.find((f) => f.file === file && f.rule === rule);

describe('triage', () => {
  it('request handler loop with DB call is FIX with confirmed reachability', () => {
    const f = by(run(), 'app/api/users/route.ts', 'GS-003');
    expect(f.verdict).toBe('FIX');
    expect(f.hot_context.kind).toBe('request-handler');
    expect(f.hotness).toBeGreaterThanOrEqual(THRESHOLDS.FIX);
  });
  it('script paths are SKIP and unknown reachability never FIX', () => {
    const d = run();
    expect(by(d, 'scripts/backfill.ts', 'GS-003').verdict).toBe('SKIP');
    expect(by(d, 'lib/orphan.ts', 'GS-003').verdict).toBe('MEASURE-FIRST');
  });
  it('import graph marks helper reachable from an express root', () => {
    const f = by(run(), 'server/services/enrich.ts', 'GS-003');
    expect(f.hot_context.kind).toBe('reachable-from-request');
  });
  it('pending rules are REPORT, never FIX', () => {
    expect(by(run(), 'src/components/Panel.tsx', 'GS-017').verdict).toBe('REPORT');
  });
  it('size evidence caps algorithmic rules on non-input collections', () => {
    const f = run().findings.find((x) => x.file === 'src/components/List.tsx' && x.rule === 'GS-001' && x.snippet.includes('LOCKED'));
    expect(f.verdict).toBe('MEASURE-FIRST');
    expect(f.rationale).toMatch(/capped: collection size/);
  });
  it('override needs a written rationale', () => {
    const f0 = by(run(), 'lib/orphan.ts', 'GS-003');
    const ignored = by(run({ [f0.fingerprint]: { verdict: 'FIX' } }), 'lib/orphan.ts', 'GS-003');
    expect(ignored.verdict).toBe('MEASURE-FIRST');
    const ok = by(run({ [f0.fingerprint]: { verdict: 'FIX', rationale: 'called from the nightly API job' } }), 'lib/orphan.ts', 'GS-003');
    expect(ok.verdict).toBe('FIX'); expect(ok.rationale).toMatch(/OVERRIDE/);
  });
});
