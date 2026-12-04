declare function page(c: string | null): Promise<{ next: string | null; items: number[] }>;
declare function sleep(ms: number): Promise<void>;
declare function check(x: string): Promise<boolean>;
declare const reader: { read(): Promise<{ done: boolean }> };
export async function paginate() {
  let cursor: string | null = null; const all: number[] = [];
  do { const r = await page(cursor); all.push(...r.items); cursor = r.next; } while (cursor);   // loop-carried
  return all;
}
export async function poll(ids: string[]) { for (const _ of ids) { await sleep(10); } }          // intentional delay
export async function first(ids: string[]) { for (const id of ids) { const ok = await check(id); if (ok) return id; } } // result controls flow
export async function drain() { while (true) { const { done } = await reader.read(); if (done) break; } }
export async function parallel(ids: string[]) { return Promise.all(ids.map(async (id) => await check(id))); }
