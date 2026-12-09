import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '../types/educore';
import { env, isSupabaseConfigured } from './env';

export { isSupabaseConfigured };

// Single browser singleton client (never instantiated per component)
export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(env.supabaseUrl, env.supabaseAnonKey, {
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

export function getSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di environment, lalu reload.'
    );
  }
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
