// Cases are separated by blank lines. A marker labels the code up to the next blank line.

// @planted GS-001
export function dedupeAgainst(rows: string[], blocked: string[]) {
  return rows.filter((r) => !blocked.includes(r));
}

// @planted GS-001
export function countKnown(events: { id: string }[], knownIds: string[]) {
  let n = 0;
  for (const e of events) { if (knownIds.indexOf(e.id) !== -1) n++; }
  return n;
}

// @planted GS-001
export function missing(a: number[], b: number[]) {
  const out: number[] = [];
  a.forEach((x) => { if (!b.includes(x)) out.push(x); });
  return out;
}

// @planted GS-001
export class Index {
  private seen: string[] = [];
  mark(items: string[]) { return items.map((i) => (this.seen.includes(i) ? 1 : 0)); }
}

// @planted GS-001
export function intersect(xs: string[], ys: string[]) {
  let i = 0; const out: string[] = [];
  while (i < xs.length) { if (ys.indexOf(xs[i]) >= 0) out.push(xs[i]); i++; }
  return out;
}

// @decoy GS-001
export function perItemTags(items: { tags: string[] }[], t: string) {
  return items.filter((i) => i.tags.includes(t));
}

// @decoy GS-001
export function containsWord(lines: string[], word: string) {
  return lines.filter((line) => line.includes(word));
}

// @decoy GS-001
export function kindOk(items: { kind: string }[]) {
  return items.filter((i) => ['a', 'b', 'c'].includes(i.kind));
}

// @decoy GS-001
export function once(list: string[], x: string) {
  return list.includes(x);
}

// @decoy GS-001
export function uniq(items: string[]) {
  const out: string[] = [];
  for (const i of items) { if (!out.includes(i)) out.push(i); }
  return out;
}

// @decoy GS-001
export function useSet(xs: string[], allowed: Set<string>) {
  return xs.filter((x) => allowed.has(x));
}
