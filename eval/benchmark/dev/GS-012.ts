import { supabase } from './supabase';

// @planted GS-012
export async function saveAll(rows: { a: number }[]) {
  for (const r of rows) { await supabase.from('t').insert(r); }
}

// @planted GS-012
export async function upsertEach(rows: { id: string; v: number }[]) {
  for (const r of rows) { await supabase.from('kv').upsert({ id: r.id, v: r.v }); }
}

// @planted GS-012
export async function viaMap(rows: { a: number }[]) {
  await Promise.all(rows.map((r) => supabase.from('t').insert({ a: r.a })));
}

// @planted GS-012
export async function indexed(rows: { a: number }[]) {
  for (let i = 0; i < rows.length; i++) { await supabase.from('t').insert(rows[i]); }
}

// @decoy GS-012
export async function batch(rows: { a: number }[]) {
  await supabase.from('t').insert(rows);
}

// @decoy GS-012
export async function batchMapped(rows: { a: number }[]) {
  await supabase.from('t').insert(rows.map((r) => ({ a: r.a })));
}

// @decoy GS-012
export async function audit(rows: unknown[]) {
  for (const _ of rows) { await supabase.from('audit').insert({ at: Date.now() }); }
}

// @decoy GS-012
export async function one(r: { a: number }) {
  await supabase.from('t').insert(r);
}
