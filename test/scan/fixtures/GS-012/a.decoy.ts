import { createClient } from '@supabase/supabase-js';
const db = createClient('u', 'k');
export async function save(rows: { a: number }[]) {
  await db.from('t').insert(rows);                                  // batched
  await db.from('t').insert(rows.map((r) => ({ a: r.a })));         // batched
  for (const _ of rows) { await db.from('log').insert({ at: 1 }); } // row does not depend on the loop
}
