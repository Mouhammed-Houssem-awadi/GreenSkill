export function List({ items, hidden }: { items: { id: string }[]; hidden: string[] }) {
  // @expect MEASURE-FIRST
  const visible = items.filter((i) => !hidden.includes(i.id));
  return <ul>{visible.map((i) => <li key={i.id}>{i.id}</li>)}</ul>;
}

export function Config({ items }: { items: { id: string }[] }) {
  const LOCKED = useLocked();
  // @expect MEASURE-FIRST
  const shown = items.filter((i) => LOCKED.includes(i.id));
  return <ul>{shown.map((i) => <li key={i.id}>{i.id}</li>)}</ul>;
}
declare function useLocked(): string[];
