// Token ledger totals, energy assumptions and break-even sensitivity. Every energy number here is an ASSUMPTION-based estimate.
export const FIELDS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];

// Assumptions (NOT measurements). Order-of-magnitude placeholders spanning two decades; replace with your provider/hardware figures
// in .greenskill.json -> report.assumptions.
export const DEFAULT_ASSUMPTIONS = {
  wh_per_1k_tokens: { low: 0.05, mid: 0.3, high: 1.5 },   // inference energy per 1000 tokens processed
  cpu_watts: { low: 10, mid: 30, high: 65 },              // power attributable to one busy CPU core
};

export function totalsOf(tokens) {
  const t = Object.fromEntries(FIELDS.map((f) => [f, 0])); let cost = 0, dur = 0;
  for (const p of tokens.phases) { for (const f of FIELDS) t[f] += p.usage?.[f] ?? 0; cost += p.cost_usd ?? 0; dur += p.duration_ms ?? 0; }
  const all = FIELDS.reduce((a, f) => a + t[f], 0);
  const cal = tokens.calibration?.usage;
  const calls = tokens.phases.filter((p) => p.llm && p.source !== 'transcript').length;
  const overhead = cal ? calls * FIELDS.reduce((a, f) => a + (cal[f] ?? 0), 0) : null;
  return { ...t, total: all, fresh: t.input_tokens + t.cache_creation_input_tokens + t.output_tokens, cost_usd: +cost.toFixed(4), duration_ms: dur,
    overhead_per_call: cal ? FIELDS.reduce((a, f) => a + (cal[f] ?? 0), 0) : null, overhead_total: overhead, net_total: overhead == null ? null : Math.max(0, all - overhead), calls };
}

/** Energy saved per execution (Wh) from measured CPU time (ms), under an assumed core power. Null for proxies / no CPU gain. */
export const whPerExecution = (cpuMsSaved, watts) => (cpuMsSaved / 1000) * watts / 3600;
export const analysisWh = (tokens, whPer1k) => (tokens / 1000) * whPer1k;

/** Sensitivity tables for one aggregate gain (cpu ms saved per execution). */
export function sensitivity({ tokens, cpuMsSaved, executionsPerDay, assumptions = DEFAULT_ASSUMPTIONS }) {
  const L = ['low', 'mid', 'high'];
  if (!tokens || !(cpuMsSaved > 0)) return null;
  const executionsToBreakEven = L.map((te) => L.map((cw) => {
    const e = whPerExecution(cpuMsSaved, assumptions.cpu_watts[cw]);
    return Math.ceil(analysisWh(tokens, assumptions.wh_per_1k_tokens[te]) / e);
  }));
  let days = null;
  if (executionsPerDay) days = L.map((ex) => L.map((te) => +(analysisWh(tokens, assumptions.wh_per_1k_tokens[te]) / (whPerExecution(cpuMsSaved, assumptions.cpu_watts.mid) * executionsPerDay[ex])).toFixed(3)));
  return { levels: L, executions_to_break_even: executionsToBreakEven, days_to_break_even: days, rows_executions_per_day: executionsPerDay ?? null, assumptions };
}
