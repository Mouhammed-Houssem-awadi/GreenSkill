import { createClient } from '@supabase/supabase-js';
const client = createClient('https://x.supabase.co', 'anon');

// @planted GS-012
export async function importRows(rows: { name: string }[]) {
  for (const row of rows) {
    const { error } = await client.from('people').insert(row);
    if (error) console.warn(error);
  }
}

// @planted GS-012
export async function seed(items: { sku: string; qty: number }[]) {
  await Promise.all(items.map((it) => client.from('stock').upsert({ sku: it.sku, qty: it.qty })));
}

// @planted GS-012
export async function logEach(events: { type: string }[]) {
  for (let i = 0; i < events.length; i++) await client.from('events').insert({ type: events[i].type });
}

// @decoy GS-012
export async function importBatch(rows: { name: string }[]) {
  await client.from('people').insert(rows);
}

// @decoy GS-012
export async function importBatchMapped(rows: { name: string }[]) {
  await client.from('people').insert(rows.map((r) => ({ name: r.name.trim() })));
}

// @decoy GS-012
export async function heartbeat(times: number[]) {
  for (const _ of times) { await client.from('pings').insert({ at: Date.now() }); }
}
