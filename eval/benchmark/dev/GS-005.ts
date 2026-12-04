// @planted GS-005
export const countItems = (xs: string[]) => { let c = 0; for (const x of xs) if (new RegExp('^item-\\d+$').test(x)) c++; return c; };

// @planted GS-005
export const matchAll = (xs: string[]) => xs.filter((x) => new RegExp('[a-z]+@[a-z]+\\.com', 'i').test(x));

// @planted GS-005
export function scan(lines: string[]) {
  let i = 0;
  while (i < lines.length) { if (new RegExp(`^#`).test(lines[i])) return i; i++; }
  return -1;
}

// @planted GS-005
export const mapped = (xs: string[]) => xs.map((x) => x.replace(new RegExp('\\s+'), ' '));

// @decoy GS-005
export const dynamic = (xs: string[], p: string) => xs.filter((x) => new RegExp(p).test(x));

// @decoy GS-005
export const literal = (xs: string[]) => xs.filter((x) => /^item-\d+$/.test(x));

// @decoy GS-005
export const stateful = (xs: string[]) => xs.filter((x) => new RegExp('a', 'g').test(x));

// @decoy GS-005
export const hoisted = (() => { const re = new RegExp('^a$'); return (xs: string[]) => xs.filter((x) => re.test(x)); })();

// @decoy GS-005
export const single = () => new RegExp('^a$');
