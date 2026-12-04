import { supabase } from './supabase';
export async function two() { const a = await supabase.auth.getSession(); const b = await supabase.auth.getSession(); return [a, b]; }
