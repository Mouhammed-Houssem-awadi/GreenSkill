export function f(items: { tags: string[]; name: string }[], q: string, s: Set<string>) {
  const out = [];
  for (const it of items) {
    if (it.tags.includes(q)) out.push(it);          // receiver depends on loop variable
    if (it.name.includes(q)) out.push(it);          // string
    if (['a', 'b'].includes(it.name)) out.push(it); // literal
    if (s.has(it.name)) out.push(it);
  }
  const seen: string[] = [];
  for (const it of items) { if (!seen.includes(it.name)) seen.push(it.name); } // receiver mutated in loop
  return out.length + (items.length ? 0 : 1) + ['x'].includes(q as string as never ? 'x' : 'y' as never ? 1 : 0 as never) as unknown as number;
}
export const once = (list: string[], x: string) => list.includes(x); // not in a loop
