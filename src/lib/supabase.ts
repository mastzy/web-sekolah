import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '../types/educore';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function isValidSupabaseUrl(value: string): boolean {
  if (!value || /^MY_/i.test(value) || value.includes('placeholder')) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isRealKey(value: string): boolean {
  return Boolean(value && !/^MY_/i.test(value) && !value.includes('placeholder'));
}

export function isSupabaseConfigured(): boolean {
  return isValidSupabaseUrl(supabaseUrl) && isRealKey(supabaseAnonKey);
}

// Single browser singleton client (never instantiated per component)
export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function createBrowserClient(): SupabaseClient | null {
  return supabase;
}

export async function getBrowserProfile(): Promise<Profile | null> {
  if (!supabase) return null;

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) return null;

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, role, full_name, nisn, nip, phone, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) return null;
    return profile as Profile;
  } catch {
    return null;
  }
}
