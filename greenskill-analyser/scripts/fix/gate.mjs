// Gates: typecheck / lint / tests. Baseline on the unpatched tree first; flaky tests rerun; regressions = new failures only.
import { sh } from './util.mjs';

/** Stable failure identifiers from tool output (line/column numbers stripped so shifts do not look like new failures). */
export function failingNames(out) {
  const names = new Set();
  for (const raw of out.split('\n')) {
    const l = raw.trim();
    let m;
    if ((m = /^(?:FAIL|✗|×|✖)\s+(.+?)(?:\s+\d+(?:ms|s))?$/.exec(l)) && !/^Test (Files|Suites)/i.test(m[1])) names.add('test: ' + m[1].trim());
    else if ((m = /^●\s+(.+)$/.exec(l))) names.add('test: ' + m[1].trim());
    else if ((m = /^(.+?)[(:]\d+[,:]\d+\)?:?\s+(error|warning)\s+(.*)$/.exec(l)) || (m = /^(.+?)\(\d+,\d+\):\s+(error)\s+(.*)$/.exec(l))) names.add(`${m[2]}: ${m[1]} ${m[3]}`);
    else if ((m = /^\s*\d+:\d+\s+(error|warning)\s+(.*)$/.exec(raw))) names.add(`lint: ${m[1]} ${m[2]}`);
  }
  return names;
}
const inter = (a, b) => new Set([...a].filter((x) => b.has(x)));
const union = (a, b) => new Set([...a, ...b]);

export async function runGates(gates, cwd, opts = {}) {
  const res = {};
  for (const [name, cmd] of Object.entries(gates)) {
    const r = await sh(cmd, cwd, opts);
    res[name] = { cmd, code: r.code, ms: r.ms, failing: failingNames(r.out), tail: r.out.slice(-1500) };
  }
  return res;
}

/** Baseline: run once; any failing gate is rerun to separate consistent failures from flaky ones. */
export async function baseline(gates, cwd, { reruns = 3, ...opts } = {}) {
  const first = await runGates(gates, cwd, opts);
  const out = {};
  for (const [name, r] of Object.entries(first)) {
    let consistent = new Set(r.failing), seen = new Set(r.failing), code = r.code, noName = r.code !== 0 && r.failing.size === 0;
    if (r.code !== 0) {
      for (let i = 0; i < reruns; i++) {
        const again = (await runGates({ [name]: gates[name] }, cwd, opts))[name];
        consistent = inter(consistent, again.failing); seen = union(seen, again.failing);
        if (again.code === 0) code = 0;
      }
    }
    out[name] = { cmd: gates[name], code: r.code, failing: consistent, flaky: new Set([...seen].filter((x) => !consistent.has(x))), unparsed_failure: noName, passed: r.code === 0, tail: r.tail };
  }
  return out;
}

/** Compare a patched tree against the baseline. Only NEW failures (after reruns) count as regressions. */
export async function compare(gates, cwd, base, { reruns = 3, ...opts } = {}) {
  const now = await runGates(gates, cwd, opts);
  const regressions = [], flaky = [], notes = [];
  for (const [name, r] of Object.entries(now)) {
    const b = base[name];
    if (r.code === 0) continue;
    const known = union(b.failing, b.flaky);
    let fresh = new Set([...r.failing].filter((x) => !known.has(x)));
    if (r.failing.size === 0) { // failed without parsable names
      if (b.passed) { regressions.push({ gate: name, new: ['(gate failed, no parsable failure names)'], tail: r.tail }); continue; }
      notes.push(`${name}: baseline already failing and output not parsable; cannot isolate -> treated as regression`);
      regressions.push({ gate: name, new: ['(inconclusive: baseline failing, no parsable names)'], tail: r.tail }); continue;
    }
    if (fresh.size) {
      let still = new Set(fresh);
      for (let i = 0; i < reruns && still.size; i++) {
        const again = (await runGates({ [name]: gates[name] }, cwd, opts))[name];
        still = inter(still, again.failing);
        if (again.code === 0) still = new Set();
      }
      for (const x of fresh) if (!still.has(x)) flaky.push({ gate: name, name: x });
      if (still.size) regressions.push({ gate: name, new: [...still], tail: r.tail });
    }
  }
  return { ok: regressions.length === 0, regressions, flaky, notes, results: Object.fromEntries(Object.entries(now).map(([k, v]) => [k, { code: v.code, ms: v.ms }])) };
}
