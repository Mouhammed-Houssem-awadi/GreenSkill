export default {
  id: 'GS-001', title: 'Array.includes/indexOf in loop vs Set', sizes: [10, 100, 1000, 10000],
  setup(n) { const a = Array.from({ length: n }, (_, i) => 'k' + i); const q = Array.from({ length: n }, (_, i) => 'k' + (i * 2)); return { a, q }; },
  before({ a, q }) { let c = 0; for (const x of q) if (a.includes(x)) c++; return c; },
  after({ a, q }) { const s = new Set(a); let c = 0; for (const x of q) if (s.has(x)) c++; return c; },
};
