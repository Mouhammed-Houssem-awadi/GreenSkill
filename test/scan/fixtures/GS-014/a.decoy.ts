import { supabase } from './supabase';
export function listen() { const ch = supabase.channel('room').subscribe(); return () => supabase.removeChannel(ch); }
