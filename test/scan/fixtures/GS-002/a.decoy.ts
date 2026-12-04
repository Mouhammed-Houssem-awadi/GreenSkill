export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const byId = (rows: { id: string; v: number }[]) => rows.reduce((acc, r) => { acc[r.id] = r.v; return acc; }, {} as Record<string, number>);
export const copy = (o: object) => ({ ...o });
