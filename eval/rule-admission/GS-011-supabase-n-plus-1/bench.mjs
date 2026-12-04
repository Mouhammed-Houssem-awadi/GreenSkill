// Mocked supabase-like client (2ms/query). N+1 `.eq('id', x)` per item vs one `.in('id', ids)`. PROXY: call count + latency.
const mk = () => { const c = { calls: 0, from() { const q = { eq: async (_k, v) => { c.calls++; await new Promise(r => setTimeout(r, 2)); return { data: [{ id: v }] }; }, in: async (_k, vs) => { c.calls++; await new Promise(r => setTimeout(r, 2)); return { data: vs.map(id => ({ id })) }; } }; return { select: () => q }; } }; return c; };
export default {
  id: 'GS-011', title: "supabase query in loop (.eq per id) vs single .in() [PROXY: mocked client]", sizes: [5, 25, 100], minGain: 1.5,
  setup(n) { return { ids: Array.from({ length: n }, (_, i) => i), c: mk() }; },
  async before(x) { x.c.calls = 0; const out = []; for (const id of x.ids) out.push(...(await x.c.from('t').select('*').eq('id', id)).data); return out.length; },
  async after(x) { x.c.calls = 0; return (await x.c.from('t').select('id').in('id', x.ids)).data.length; },
  counts: (x) => x.c.calls,
};
