import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '../../types/educore';
import { resolveSupabaseUrl, sanitizeEnvValue } from './url';

function isValidSupabaseUrl(value: string): boolean {
  return resolveSupabaseUrl([{ name: 'url', raw: value }]).url !== null;
}

function isRealKey(value: string): boolean {
  return Boolean(value && !/^MY_/i.test(value) && !value.includes('placeholder'));
}

function firstValidKey(names: readonly string[]): string {
  for (const name of names) {
    const value = sanitizeEnvValue(process.env[name]);
    if (isRealKey(value)) return value;
  }
  return '';
}

export function getSupabaseEnv() {
  const url =
    resolveSupabaseUrl(
      ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'].map(
        (name) => ({ name, raw: process.env[name] })
      )
    ).url ?? '';
  const anonKey = firstValidKey([
    'SUPABASE_ANON_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]);
  const serviceRoleKey = firstValidKey(['SUPABASE_SERVICE_ROLE_KEY']);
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
