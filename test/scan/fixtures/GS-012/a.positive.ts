import { createClient } from '@supabase/supabase-js';
const db = createClient('u', 'k');
export async function save(rows: { a: number }[]) { for (const r of rows) { await db.from('t').insert(r); } }
