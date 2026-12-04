import { supabase } from './supabase';
export async function load(ids: string[]) {
  const { data } = await supabase.from('items').select('id,name').in('id', ids);            // already batched
  for (const _ of ids) { await supabase.from('config').select('v').eq('k', 'x'); }          // does not depend on the loop
  for (const id of ids) { await supabase.from('items').update({ seen: true }).eq('id', id); } // write, not a read
  const other = { from: () => ({ select: () => ({ eq: async (_k: string, _v: string) => ({}) }) }) };
  for (const id of ids) { await other.from().select().eq('id', id); }                        // not a supabase client
  return data;
}
