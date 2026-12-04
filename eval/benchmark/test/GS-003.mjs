const api = { get: async (_) => ({}), put: async (_a, _b) => ({}), list: async (_c) => ({ next: null, items: [] }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// @planted GS-003
export async function hydrate(ids) {
  const users = [];
  for (const id of ids) {
    const u = await api.get('/users/' + id);
    users.push(u);
  }
  return users;
}

// @planted GS-003
export async function renameAll(files) {
  for (let i = 0; i < files.length; i++) await api.put(files[i].id, { name: files[i].next });
}

// @planted GS-003
export async function warmCaches(keys) {
  const out = {};
  for (const k of keys) out[k] = await api.get(k);
  return out;
}

// @planted GS-003
export async function nestedWalk(tree) {
  for (const branch of tree) { for (const leaf of branch.leaves) { await api.get(leaf); } }
}

// @planted GS-003
export async function retryEach(jobs) {
  let n = 0;
  while (n < jobs.length) { await api.put(jobs[n].id, jobs[n]); n += 1; }
}

// @decoy GS-003
export async function allPages() {
  let cursor = null; const all = [];
  do { const page = await api.list(cursor); all.push(...page.items); cursor = page.next; } while (cursor);
  return all;
}

// @decoy GS-003
export async function rateLimited(ids) {
  for (const id of ids) { await wait(250); void id; }
}

// @decoy GS-003
export async function findFirst(ids) {
  for (const id of ids) { const r = await api.get(id); if (r.ok) return r; }
  return null;
}

// @decoy GS-003
export async function concurrent(ids) {
  return Promise.all(ids.map((id) => api.get(id)));
}

// @decoy GS-003
export async function chain(steps, seed) {
  let acc = seed;
  for (const s of steps) { acc = await api.put(s, acc); }
  return acc;
}

// @decoy GS-003
export async function single(id) { return await api.get(id); }
