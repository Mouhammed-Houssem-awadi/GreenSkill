// @planted GS-001
export function pickAllowed(users, allowedRoles) {
  const result = [];
  for (let i = 0; i < users.length; i++) {
    if (allowedRoles.includes(users[i].role)) result.push(users[i]);
  }
  return result;
}

// @planted GS-001
export const stripBlocked = (emails, blocklist) => emails.filter((e) => blocklist.indexOf(e) === -1);

// @planted GS-001
export function annotate(orders, vipIds) {
  return orders.map((o) => ({ ...o, vip: vipIds.includes(o.customerId) }));
}

// @planted GS-001
export class Router {
  constructor(prefixes) { this.prefixes = prefixes; }
  match(paths) { return paths.filter((p) => this.prefixes.includes(p.split('/')[1])); }
}

// @planted GS-001
export function countHits(log, watched) {
  let n = 0;
  for (const entry of log) if (watched.includes(entry.key)) n++;
  return n;
}

// @planted GS-001
export function diff(next, prev) {
  const added = [];
  next.forEach((n) => { if (prev.indexOf(n) < 0) added.push(n); });
  return added;
}

// @decoy GS-001
export const hasTag = (posts, tag) => posts.filter((p) => p.tags.includes(tag));

// @decoy GS-001
export function titleMatches(posts, q) {
  return posts.filter((p) => p.title.includes(q));
}

// @decoy GS-001
export function weekend(days) {
  return days.filter((d) => ['sat', 'sun'].includes(d));
}

// @decoy GS-001
export function isAdmin(roles) {
  return roles.includes('admin');
}

// @decoy GS-001
export function collect(items) {
  const seen = [];
  for (const it of items) { if (seen.indexOf(it) === -1) seen.push(it); }
  return seen;
}

// @decoy GS-001
export const viaSet = (xs, allowed) => { const s = new Set(allowed); return xs.filter((x) => s.has(x)); };
