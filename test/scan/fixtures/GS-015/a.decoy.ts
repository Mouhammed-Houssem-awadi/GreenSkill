import { supabase } from './supabase';
export async function one() { return supabase.auth.getSession(); }
export async function other() { return supabase.auth.getSession(); }
