// Call-count + latency proxy with a mocked client (2ms/call). Fix = dedupe identical idempotent calls + capped concurrency (5).
const mk = () => { const c = { calls: 0, get: async (u) => { c.calls++; await new Promise(r => setTimeout(r, 2)); return u; } }; return c; };
async function pool(items, limit, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }
export default {
  id: 'GS-010', title: 'fetch per item (50% duplicate URLs) sequential vs dedupe + capped concurrency [PROXY: mocked client]', sizes: [4, 20, 60], minGain: 1.5,
  setup(n) { return { urls: Array.from({ length: n }, (_, i) => '/u/' + (i >> 1)), c: mk() }; },
  async before(x) { x.c.calls = 0; const o = []; for (const u of x.urls) o.push(await x.c.get(u)); return o.length; },
  async after(x) { x.c.calls = 0; const uniq = [...new Set(x.urls)]; const m = new Map(await pool(uniq, 5, async u => [u, await x.c.get(u)])); return x.urls.map(u => m.get(u)).length; },
  counts: (x) => x.c.calls,
};
