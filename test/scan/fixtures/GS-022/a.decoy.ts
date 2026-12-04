import { supabase } from './supabase';
export async function a() { return await supabase.from('events').select('id').limit(50); }
export async function b() { return await supabase.from('events').select('id').range(0, 49); }
export async function c() { return await supabase.from('events').select('id').eq('id', 'x').single(); }
export async function d() { return await supabase.from('events').select('id', { count: 'exact', head: true }); }
export function e() { return supabase.from('events').select('id'); }  // builder, refined later
