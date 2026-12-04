// NOTE: not behavior-preserving (Dates, undefined, toJSON, class instances, functions). Perf only; rule is report-only regardless.
export default {
  id: 'GS-007', title: 'JSON.parse(JSON.stringify(x)) vs structuredClone (perf only; NOT behavior-preserving)', sizes: [10, 1000, 20000], minGain: 1.5,
  setup(n) { return { o: Array.from({ length: n }, (_, i) => ({ id: i, name: 'n' + i, tags: ['a', 'b'], nested: { x: i, y: [1, 2, 3] } })) }; },
  before({ o }) { return JSON.parse(JSON.stringify(o)).length; },
  after({ o }) { return structuredClone(o).length; },
};
