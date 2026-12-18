import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';

export class SupabaseNotConfiguredError extends Error {
  constructor(
    message = 'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terlebih dahulu.'
  ) {
    super(message);
    this.name = 'SupabaseNotConfiguredError';
  }
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new SupabaseNotConfiguredError();
  }
  return supabase;
}

export async function safeQuery<T>(
  fn: (client: SupabaseClient) => Promise<T>,
  fallback: T
): Promise<T> {
  if (!supabase) return fallback;
  try {
    return await fn(supabase);
  } catch {
    return fallback;
  }
}
