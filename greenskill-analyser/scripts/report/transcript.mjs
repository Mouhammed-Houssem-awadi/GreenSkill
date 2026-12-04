// Interactive fallback: derive an (approximate) token ledger from a Claude Code session transcript (JSONL).
// Usage is attributed to phases by tool-call markers: a message belongs to the phase of the next marker call at or after it
// (the work leading up to the call), messages after the last marker belong to `report`, messages before the first to `frame`.
import { readFileSync } from 'node:fs';

export const PHASE_MARKERS = [
  ['scan', /scan\/index\.mjs/], ['triage', /scan\/triage\.mjs/], ['fix', /fix\/fix\.mjs/],
  ['measure', /measure\/run\.mjs/], ['report', /report\/report\.mjs/],
];
const FIELDS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];

export function parseTranscript(file, { fromTimestamp = null } = {}) {
  const msgs = new Map(); // message.id -> { usage, markers:Set, ts, order }
  let order = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let x; try { x = JSON.parse(line); } catch { continue; }
    if (x.type !== 'assistant' || !x.message?.usage) continue;
    if (fromTimestamp && x.timestamp && x.timestamp < fromTimestamp) continue;
    const id = x.message.id ?? x.uuid;
    const cur = msgs.get(id) ?? { markers: new Set(), order: order++, ts: x.timestamp };
    cur.usage = x.message.usage; // streamed duplicates of one message carry the same (final) usage
    for (const c of x.message.content ?? []) {
      if (c.type !== 'tool_use') continue;
      const cmd = c.input?.command ?? c.input?.prompt ?? '';
      for (const [ph, re] of PHASE_MARKERS) if (re.test(cmd)) cur.markers.add(ph);
    }
    msgs.set(id, cur);
  }
  const list = [...msgs.values()].sort((a, b) => a.order - b.order);
  const phases = {};
  const add = (ph, u) => { const p = (phases[ph] ??= { phase: ph, llm: true, usage: Object.fromEntries(FIELDS.map((f) => [f, 0])), messages: 0 }); for (const f of FIELDS) p.usage[f] += u[f] ?? 0; p.messages++; };
  const seenMarker = list.some((m) => m.markers.size);
  list.forEach((m, i) => {
    let ph = [...m.markers][0];
    if (!ph) { const next = list.slice(i + 1).find((n) => n.markers.size); ph = next ? [...next.markers][0] : seenMarker ? 'report' : 'unattributed'; if (!list.slice(0, i).some((p) => p.markers.size) && next) ph = [...next.markers][0] === 'scan' ? 'frame' : ph; }
    add(ph, m.usage);
  });
  const order2 = ['frame', 'scan', 'triage', 'fix', 'measure', 'report', 'unattributed'];
  return {
    source: 'transcript', approximate: true,
    note: 'Usage per assistant message from the session JSONL (deduplicated by message id), attributed to phases by tool-call markers. Approximate: attribution is heuristic and sub-agent usage may be missing.',
    phases: order2.filter((p) => phases[p]).map((p) => phases[p]),
  };
}
