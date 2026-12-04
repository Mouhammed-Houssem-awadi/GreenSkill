// Proxy: simulated 2ms latency I/O. Capped concurrency (5) preserves result order.
const io = (x) => new Promise(r => setTimeout(() => r(x * 2), 2));
async function pool(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}
export default {
  id: 'GS-003', title: 'Sequential await in loop vs capped concurrency (latency proxy)', sizes: [2, 10, 50],
  setup(n) { return { items: Array.from({ length: n }, (_, i) => i) }; },
  async before({ items }) { const o = []; for (const x of items) o.push(await io(x)); return o; },
  after({ items }) { return pool(items, 5, io); },
};
