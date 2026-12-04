// Mocked client: insert(row) per row vs insert(rows[]). PROXY: call count + latency.
const mk = () => { const c = { calls: 0, insert: async (rows) => { c.calls++; await new Promise(r => setTimeout(r, 2)); return { count: [].concat(rows).length }; } }; return c; };
export default {
  id: 'GS-012', title: 'sequential single-row inserts vs one batched insert [PROXY: mocked client]', sizes: [5, 25, 100], minGain: 1.5,
  setup(n) { return { rows: Array.from({ length: n }, (_, i) => ({ i })), c: mk() }; },
  async before(x) { x.c.calls = 0; for (const r of x.rows) await x.c.insert(r); return x.rows.length; },
  async after(x) { x.c.calls = 0; return (await x.c.insert(x.rows)).count; },
  counts: (x) => x.c.calls,
};
