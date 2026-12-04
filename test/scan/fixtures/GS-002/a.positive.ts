export const byId = (rows: { id: string; v: number }[]) => rows.reduce((acc, r) => ({ ...acc, [r.id]: r.v }), {} as Record<string, number>);
export const flat = (xs: number[][]) => xs.reduce(function (acc, x) { return [...acc, ...x]; }, [] as number[]);
export const cc = (xs: number[][]) => xs.reduce((acc, x) => acc.concat(x), [] as number[]);
