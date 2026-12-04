// @planted GS-005
export function validateAll(codes) {
  const bad = [];
  for (const c of codes) { if (!new RegExp('^[A-Z]{3}-\\d{4}$').test(c)) bad.push(c); }
  return bad;
}

// @planted GS-005
export const slugs = (titles) => titles.map((t) => t.replace(new RegExp('[^a-z0-9]+', 'gi'), '-'));

// @planted GS-005
export function firstComment(lines) {
  let i = 0;
  while (i < lines.length) { if (new RegExp('^\\s*//').test(lines[i])) return i; i++; }
  return -1;
}

// @planted GS-005
export const hasDigit = (xs) => xs.filter((x) => new RegExp(`\\d`).test(x));

// @decoy GS-005
export const matching = (xs, pattern) => xs.filter((x) => new RegExp(pattern).test(x));

// @decoy GS-005
export const literalInLoop = (xs) => xs.filter((x) => /^\d+$/.test(x));

// @decoy GS-005
export const sticky = (xs) => { const out = []; for (const x of xs) { if (new RegExp('a', 'y').test(x)) out.push(x); } return out; };

// @decoy GS-005
export const compiledOnce = () => { const re = new RegExp('^x'); return (s) => re.test(s); };
