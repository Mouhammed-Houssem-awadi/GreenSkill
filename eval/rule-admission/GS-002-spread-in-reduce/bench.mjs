export default {
  id: 'GS-002', title: 'Spread accumulator in reduce vs mutation', sizes: [10, 100, 1000, 5000],
  setup(n) { return { items: Array.from({ length: n }, (_, i) => ({ id: 'k' + i, v: i })) }; },
  before({ items }) { return items.reduce((acc, it) => ({ ...acc, [it.id]: it.v }), {}); },
  after({ items }) { const o = {}; for (const it of items) o[it.id] = it.v; return o; },
};
