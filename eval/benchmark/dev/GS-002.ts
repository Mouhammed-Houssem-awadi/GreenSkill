// @planted GS-002
export const index = (rows: { id: string }[]) => rows.reduce((acc, r) => ({ ...acc, [r.id]: r }), {} as Record<string, unknown>);

// @planted GS-002
export const flatten = (xs: number[][]) => xs.reduce((acc, x) => [...acc, ...x], [] as number[]);

// @planted GS-002
export function group(items: { k: string; v: number }[]) {
  return items.reduce((acc, it) => {
    return { ...acc, [it.k]: [...(acc[it.k] ?? []), it.v] };
  }, {} as Record<string, number[]>);
}

// @planted GS-002
export const joinAll = (xs: string[][]) => xs.reduce((a, b) => a.concat(b), [] as string[]);

// @planted GS-002
export const merge = (objs: object[]) => objs.reduce((acc, o) => Object.assign({}, acc, o), {});

// @decoy GS-002
export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// @decoy GS-002
export const mutate = (rows: { id: string }[]) => rows.reduce((acc, r) => { acc[r.id] = r; return acc; }, {} as Record<string, unknown>);

// @decoy GS-002
export const pushing = (xs: number[][]) => xs.reduce((acc, x) => { acc.push(...x); return acc; }, [] as number[]);

// @decoy GS-002
export const shallowCopy = (o: object) => ({ ...o, extra: 1 });

// @decoy GS-002
export const maxOf = (xs: number[]) => xs.reduce((m, x) => (x > m ? x : m), -Infinity);
