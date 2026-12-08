import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '../../types/educore';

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

export function getSupabaseEnv() {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

export function isServerSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return isValidSupabaseUrl(url) && isRealKey(anonKey);
}

export function createServerUserClient(accessToken?: string): SupabaseClient | null {
  const { url, anonKey } = getSupabaseEnv();
  if (!isValidSupabaseUrl(url) || !isRealKey(anonKey)) return null;

  return createClient(url, anonKey, {
    global: accessToken
      ? {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      : undefined,
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createServerAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseEnv();
  if (!isValidSupabaseUrl(url) || !isRealKey(serviceRoleKey)) return null;

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function getProfileFromBearerToken(
  authHeader: string | undefined
): Promise<{ userId: string; profile: Profile } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const client = createServerUserClient(token);
  if (!client) return null;

  try {
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser(token);

    if (authError || !user) return null;

    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('id, role, full_name, nisn, nip, phone, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) return null;
    return { userId: user.id, profile: profile as Profile };
  } catch {
    return null;
  }
}
