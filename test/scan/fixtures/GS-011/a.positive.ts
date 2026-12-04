import { supabase } from './supabase';
export async function load(ids: string[]) {
  const out = [];
  for (const id of ids) { const { data } = await supabase.from('items').select('id,name').eq('id', id).single(); out.push(data); }
  return out;
}
