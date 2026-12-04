// @planted GS-002
export const byEmail = (users) => users.reduce((map, u) => ({ ...map, [u.email]: u }), {});

// @planted GS-002
export function collectTags(posts) {
  return posts.reduce((all, p) => [...all, ...p.tags], []);
}

// @planted GS-002
export const counts = (words) => words.reduce(function (acc, w) { return { ...acc, [w]: (acc[w] || 0) + 1 }; }, {});

// @planted GS-002
export const concatAll = (chunks) => chunks.reduce((out, c) => out.concat(c), []);

// @planted GS-002
export const merged = (layers) => layers.reduce((cfg, l) => Object.assign({}, cfg, l), {});

// @planted GS-002
export function nestedGroup(rows) {
  return rows.reduce((acc, r) => {
    const bucket = acc[r.k] ? [...acc[r.k], r] : [r];
    return { ...acc, [r.k]: bucket };
  }, {});
}

// @decoy GS-002
export const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// @decoy GS-002
export const keyed = (users) => users.reduce((map, u) => { map[u.email] = u; return map; }, {});

// @decoy GS-002
export const longest = (words) => words.reduce((best, w) => (w.length > best.length ? w : best), '');

// @decoy GS-002
export const clone = (o) => ({ ...o });

// @decoy GS-002
export const appendEach = (chunks) => chunks.reduce((out, c) => { out.push(...c); return out; }, []);

// @decoy GS-002
export const total = (items) => items.reduce((t, i) => t + i.price * i.qty, 0);
