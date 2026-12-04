// .greenskill.json loader with defaults and validation. Sections: scan, fix, measure, report.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULTS = {
  scan: { include: [], exclude: [], rules: null, diff: null },
  fix: { gates: null, flaky_reruns: 3, max_files: 3, max_changed_lines: 60, allow_verdicts: ['FIX'], coverage_cmd: null, coverage_lcov: 'coverage/lcov.info' },
  measure: { runs: 9, warmup: 1, scenarios: {}, proxy: [] },
  report: { lang: 'fr', executions_per_day: null, assumptions: null },
};
const KNOWN = { scan: Object.keys(DEFAULTS.scan), fix: [...Object.keys(DEFAULTS.fix), 'install', 'copy_files', 'allow_files', 'differential'], measure: Object.keys(DEFAULTS.measure), report: Object.keys(DEFAULTS.report) };

export function loadConfig(dir) {
  const p = join(dir, '.greenskill.json');
  const raw = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  const errors = [];
  for (const k of Object.keys(raw)) if (!(k in DEFAULTS)) errors.push(`unknown section "${k}"`);
  const cfg = {};
  for (const sec of Object.keys(DEFAULTS)) {
    const r = raw[sec] ?? {};
    for (const k of Object.keys(r)) if (!KNOWN[sec].includes(k)) errors.push(`unknown key "${sec}.${k}"`);
    cfg[sec] = { ...DEFAULTS[sec], ...r };
  }
  if (cfg.measure.runs < 7) errors.push('measure.runs must be >= 7 (noise rule)');
  if (!['fr', 'en'].includes(cfg.report.lang)) errors.push('report.lang must be "fr" or "en"');
  const e = cfg.report.executions_per_day;
  if (e && !(typeof e === 'object' && ['low', 'mid', 'high'].every((k) => Number.isFinite(e[k]) && e[k] > 0))) errors.push('report.executions_per_day must be {low, mid, high} positive numbers (there is no default)');
  for (const [g, c] of Object.entries(cfg.fix.gates ?? {})) if (typeof c !== 'string') errors.push(`fix.gates.${g} must be a command string`);
  return { config: cfg, errors, path: existsSync(p) ? p : null };
}
