import { supabase } from './supabase';
export function listen() { return supabase.channel('room').on('postgres_changes', {}, () => {}).subscribe(); }
