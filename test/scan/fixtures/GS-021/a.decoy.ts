import { supabase } from './supabase';
export const some = () => supabase.from('t').select('id,name').eq('a', 1);
export const w = () => supabase.from('t').insert({ a: 1 }).select();
