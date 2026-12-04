export function List({ rows }: { rows: { n: number }[] }) {
  const sorted = rows.sort((a, b) => a.n - b.n);
  return <ul>{sorted.map((r) => <li key={r.n}>{r.n}</li>)}</ul>;
}
