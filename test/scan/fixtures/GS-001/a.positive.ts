export function link(items: string[], allowed: string[]) {
  const out: string[] = [];
  for (const it of items) { if (allowed.includes(it)) out.push(it); }
  return items.filter((x) => allowed.indexOf(x) !== -1).length + out.length;
}
