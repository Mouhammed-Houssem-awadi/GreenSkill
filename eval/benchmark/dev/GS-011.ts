import { supabase } from './supabase';

// @planted GS-011
export async function profiles(ids: string[]) {
  const out = [];
  for (const id of ids) { const { data } = await supabase.from('profiles').select('id,name').eq('id', id).single(); out.push(data); }
  return out;
}

// @planted GS-011
export async function orders(users: { id: string }[]) {
  return Promise.all(users.map(async (u) => (await supabase.from('orders').select('id,total').eq('user_id', u.id)).data));
}

// @planted GS-011
export async function maybe(keys: string[]) {
  for (const k of keys) { await supabase.from('kv').select('v').eq('k', k).maybeSingle(); }
}

// @planted GS-011
export async function whileQ(ids: string[]) {
  let i = 0;
  while (i < ids.length) { await supabase.from('t').select('a').match({ id: ids[i] }); i++; }
}

// @decoy GS-011
export async function batched(ids: string[]) {
  return supabase.from('profiles').select('id,name').in('id', ids);
}

// @decoy GS-011
export async function sameEveryTime(ids: string[]) {
  for (const _ of ids) { await supabase.from('config').select('v').eq('k', 'theme'); }
}

// @decoy GS-011
export async function writes(ids: string[]) {
  for (const id of ids) { await supabase.from('t').update({ seen: true }).eq('id', id); }
}

// @decoy GS-011
export async function single(id: string) {
  return supabase.from('profiles').select('id,name').eq('id', id).single();
}

// @decoy GS-011
const store = { from: (_: string) => ({ select: (_c: string) => ({ eq: async (_k: string, _v: string) => ({}) }) }) };
export async function notSupabase(ids: string[]) {
  for (const id of ids) { await store.from('t').select('a').eq('id', id); }
}
