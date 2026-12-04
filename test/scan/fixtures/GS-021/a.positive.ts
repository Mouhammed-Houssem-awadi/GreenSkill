import { supabase } from './supabase';
export const all = () => supabase.from('t').select('*').eq('a', 1);
export const none = () => supabase.from('t').select();
