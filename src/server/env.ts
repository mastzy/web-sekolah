import {
  resolveSupabaseUrl,
  sanitizeEnvValue,
  type SupabaseUrlResolution,
} from '../lib/supabase/url';

export type EnvStatus = {
  ok: boolean;
  missing: string[];
};

export interface R2EnvConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

const SUPABASE_URL_CANDIDATES = [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
] as const;

const SUPABASE_ANON_KEY_CANDIDATES = [
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
] as const;

function readTrimmed(name: string): string | null {
  const val = sanitizeEnvValue(process.env[name]);
  if (!val || /^MY_/i.test(val) || val.includes('placeholder')) {
    return null;
  }
  return val;
}

function readSupabaseKey(name: string): string | null {
  const key = sanitizeEnvValue(process.env[name]);
  if (!key) return null;
  if (key.startsWith('eyJ')) {
    return key.length >= 40 ? key : null;
  }
  if (key.startsWith('sb_publishable_') || key.startsWith('sb_secret_')) {
    return key.length >= 20 ? key : null;
  }
  return null;
}

function firstValidKey(names: readonly string[]): string | null {
  for (const name of names) {
    const key = readSupabaseKey(name);
    if (key) return key;
  }
  return null;
}

export function getSupabaseUrlResolution(): SupabaseUrlResolution {
  return resolveSupabaseUrl(
    SUPABASE_URL_CANDIDATES.map((name) => ({ name, raw: process.env[name] }))
  );
}

export function getSupabaseUrl(): string | null {
  return getSupabaseUrlResolution().url;
}

export function getSupabaseAnonKey(): string | null {
  return firstValidKey(SUPABASE_ANON_KEY_CANDIDATES);
}

export function getSupabaseServiceRoleKey(): string | null {
  return readSupabaseKey('SUPABASE_SERVICE_ROLE_KEY');
}

export function getGeminiApiKey(): string | null {
  const key = readTrimmed('GEMINI_API_KEY');
  if (!key) return null;
  if (!key.startsWith('AIza') && key.length < 20) {
    return null;
  }
  return key;
}

export function getR2Config(): R2EnvConfig | null {
  const accountId = readTrimmed('R2_ACCOUNT_ID');
  const accessKeyId = readTrimmed('R2_ACCESS_KEY_ID');
  const secretAccessKey = readTrimmed('R2_SECRET_ACCESS_KEY');
  const bucketName = readTrimmed('R2_BUCKET_NAME') || 'educore-uploads';

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

export function getTurnstileSecret(): string | null {
  return readTrimmed('TURNSTILE_SECRET_KEY');
}

export function getBackupEncryptionKey(): string | null {
  const key = readTrimmed('BACKUP_ENCRYPTION_KEY');
  if (!key || key.length !== 64) {
    return null;
  }
  return key;
}

export function getApiWebhookSecret(): string | null {
  return readTrimmed('API_WEBHOOK_SECRET');
}

export function getSupabaseStatus(): EnvStatus {
  const missing: string[] = [];
  if (!getSupabaseUrl()) {
    missing.push('SUPABASE_URL (fallback: VITE_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL)');
  }
  if (!getSupabaseServiceRoleKey()) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY');
  }
  return { ok: missing.length === 0, missing };
}

export function getSupabaseEnvDiagnostics() {
  const urlResolution = getSupabaseUrlResolution();

  return {
    url: {
      SUPABASE_URL: Boolean(sanitizeEnvValue(process.env.SUPABASE_URL)),
      VITE_SUPABASE_URL: Boolean(sanitizeEnvValue(process.env.VITE_SUPABASE_URL)),
      NEXT_PUBLIC_SUPABASE_URL: Boolean(
        sanitizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL)
      ),
      resolved: Boolean(urlResolution.url),
      source: urlResolution.source,
      reason: urlResolution.reason,
      candidates: urlResolution.candidates,
    },
    anonKey: {
      SUPABASE_ANON_KEY: Boolean(sanitizeEnvValue(process.env.SUPABASE_ANON_KEY)),
      VITE_SUPABASE_ANON_KEY: Boolean(
        sanitizeEnvValue(process.env.VITE_SUPABASE_ANON_KEY)
      ),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(
        sanitizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
      ),
      resolved: Boolean(getSupabaseAnonKey()),
    },
    serviceRole: {
      SUPABASE_SERVICE_ROLE_KEY: Boolean(
        sanitizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
      ),
      resolved: Boolean(getSupabaseServiceRoleKey()),
    },
  };
}

export function getR2Status(): EnvStatus {
  const missing: string[] = [];
  if (!readTrimmed('R2_ACCOUNT_ID')) missing.push('R2_ACCOUNT_ID');
  if (!readTrimmed('R2_ACCESS_KEY_ID')) missing.push('R2_ACCESS_KEY_ID');
  if (!readTrimmed('R2_SECRET_ACCESS_KEY')) missing.push('R2_SECRET_ACCESS_KEY');
  if (!readTrimmed('R2_BUCKET_NAME')) missing.push('R2_BUCKET_NAME');
  return { ok: missing.length === 0, missing };
}

export function getGeminiStatus(): EnvStatus {
  const missing: string[] = [];
  if (!getGeminiApiKey()) missing.push('GEMINI_API_KEY');
  return { ok: missing.length === 0, missing };
}

export function getBackupStatus(): EnvStatus {
  const missing: string[] = [];
  if (!getBackupEncryptionKey()) missing.push('BACKUP_ENCRYPTION_KEY');
  return { ok: missing.length === 0, missing };
}

export function getTurnstileStatus(): EnvStatus {
  const missing: string[] = [];
  if (!getTurnstileSecret()) missing.push('TURNSTILE_SECRET_KEY');
  return { ok: missing.length === 0, missing };
}

let envReported = false;

export function logEnvReportOnce(): void {
  if (envReported) return;
  envReported = true;

  const fmt = (status: EnvStatus) =>
    status.ok ? 'ok' : `missing[${status.missing.join(', ')}]`;

  console.log(
    `[env] supabase=${fmt(getSupabaseStatus())}, gemini=${fmt(getGeminiStatus())}, r2=${fmt(getR2Status())}, turnstile=${fmt(getTurnstileStatus())}, backup=${fmt(getBackupStatus())}`
  );
}
