import { useMemo } from 'react';
export function List({ rows }: { rows: { n: number }[] }) {
  const sorted = useMemo(() => [...rows].sort((a, b) => a.n - b.n), [rows]);
  const onClick = () => rows.sort((a, b) => b.n - a.n);
  return <ul onClick={onClick}>{sorted.map((r) => <li key={r.n}>{r.n}</li>)}</ul>;
}
export const util = (rows: number[]) => rows.sort();   // not a component
