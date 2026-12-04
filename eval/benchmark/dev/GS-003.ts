declare function getUser(id: string): Promise<unknown>;
declare function save(row: unknown): Promise<void>;
declare function page(c: string | null): Promise<{ next: string | null }>;
declare function check(x: string): Promise<boolean>;
declare function sleep(ms: number): Promise<void>;
declare const reader: { read(): Promise<{ done: boolean }> };

// @planted GS-003
export async function loadAll(ids: string[]) {
  const out = [];
  for (const id of ids) out.push(await getUser(id));
  return out;
}

// @planted GS-003
export async function saveAll(rows: unknown[]) {
  for (let i = 0; i < rows.length; i++) { await save(rows[i]); }
}

// @planted GS-003
export async function indexed(ids: string[]) {
  const m: Record<string, unknown> = {};
  for (const id of ids) { m[id] = await getUser(id); }
  return m;
}

// @planted GS-003
export async function whileLoop(queue: string[]) {
  let i = 0;
  while (i < queue.length) { await getUser(queue[i]); i++; }
}

// @planted GS-003
export async function nested(groups: string[][]) {
  for (const g of groups) { for (const id of g) { await getUser(id); } }
}

// @decoy GS-003
export async function paginate() {
  let cursor: string | null = null;
  do { const r = await page(cursor); cursor = r.next; } while (cursor);
}

// @decoy GS-003
export async function throttled(ids: string[]) {
  for (const id of ids) { await sleep(100); void id; }
}

// @decoy GS-003
export async function firstValid(ids: string[]) {
  for (const id of ids) { const ok = await check(id); if (ok) return id; }
  return null;
}

// @decoy GS-003
export async function drain() {
  while (true) { const { done } = await reader.read(); if (done) break; }
}

// @decoy GS-003
export async function parallel(ids: string[]) {
  return Promise.all(ids.map((id) => getUser(id)));
}

// @decoy GS-003
export async function noLoop(id: string) {
  return await getUser(id);
}
