export default {
  id: 'GS-006', title: 'Regex LITERAL in loop body vs hoisted (expected: no gain)', sizes: [100, 10000, 200000], minGain: 1.5,
  setup(n) { return { xs: Array.from({ length: n }, (_, i) => 'item-' + i) }; },
  before({ xs }) { let c = 0; for (const x of xs) if (/^item-\d+$/.test(x)) c++; return c; },
  after({ xs }) { const re = /^item-\d+$/; let c = 0; for (const x of xs) if (re.test(x)) c++; return c; },
};
