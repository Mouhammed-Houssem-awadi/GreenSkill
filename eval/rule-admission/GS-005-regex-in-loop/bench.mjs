export default {
  id: 'GS-005', title: 'new RegExp(constant string) in loop vs hoisted', sizes: [100, 10000, 200000], minGain: 1.5,
  setup(n) { return { xs: Array.from({ length: n }, (_, i) => 'item-' + i) }; },
  before({ xs }) { let c = 0; for (const x of xs) if (new RegExp('^item-\\d+$').test(x)) c++; return c; },
  after({ xs }) { const re = /^item-\d+$/; let c = 0; for (const x of xs) if (re.test(x)) c++; return c; },
};
