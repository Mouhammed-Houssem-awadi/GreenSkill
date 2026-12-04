import type { SupabaseClient } from '@supabase/supabase-js';
export async function load(client: SupabaseClient, ids: string[]) {
  const out = [];
  for (const id of ids) { const { data } = await client.from('profiles').select('id,name').eq('id', id).single(); out.push(data); }
  return out;
}
