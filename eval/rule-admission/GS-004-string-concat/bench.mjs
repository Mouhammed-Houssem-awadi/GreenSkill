export default {
  id: 'GS-004', title: 'String += in loop vs array join', sizes: [100, 10000, 200000], minGain: 1.5,
  setup(n) { return { n }; },
  before({ n }) { let s = ''; for (let i = 0; i < n; i++) s += 'line ' + i + '\n'; return s.length; },
  after({ n }) { const p = []; for (let i = 0; i < n; i++) p.push('line ' + i + '\n'); return p.join('').length; },
};
