import { supabase } from './supabase';
export async function all() { return await supabase.from('events').select('id,at'); }
