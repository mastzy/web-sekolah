import {
  resolveSupabaseUrl,
  sanitizeEnvValue,
  validateSupabaseUrl,
  type SupabaseUrlResolution,
} from './supabase/url';

export type BuildEnvironment = 'development' | 'preview' | 'production';

const rawShowStatusBadge = (import.meta.env.VITE_SHOW_STATUS_BADGE ?? '').trim().toLowerCase();

export function getBuildEnvironment(): BuildEnvironment {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return import.meta.env.DEV ? 'development' : 'preview';
    }
    if (host.endsWith('.run.app') || host.endsWith('.vercel.app') || import.meta.env.DEV) {
      return 'preview';
    }
  }
  return import.meta.env.MODE === 'development' ? 'development' : 'production';
}

const supabaseUrlResolution: SupabaseUrlResolution = resolveSupabaseUrl([
  { name: 'SUPABASE_URL', raw: import.meta.env.SUPABASE_URL },
  { name: 'VITE_SUPABASE_URL', raw: import.meta.env.VITE_SUPABASE_URL },
  {
    name: 'NEXT_PUBLIC_SUPABASE_URL',
    raw: import.meta.env.NEXT_PUBLIC_SUPABASE_URL,
  },
]);

const supabaseUrl = supabaseUrlResolution.url ?? '';
const supabaseAnonKey = sanitizeEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY);

function resolveFirstNonEmptyUrl(candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const value = sanitizeEnvValue(candidate).replace(/\/+$/, '');
    if (value) return value;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://sekolah.toikzakiyudin.my.id';
}

const resolvedAppUrl = resolveFirstNonEmptyUrl([
  import.meta.env.VITE_APP_URL,
  import.meta.env.VITE_PUBLIC_APP_URL,
]);

const resolvedPublicAppUrl = resolveFirstNonEmptyUrl([
  import.meta.env.VITE_PUBLIC_APP_URL,
  import.meta.env.VITE_APP_URL,
]);

export const env = {
  supabaseUrl,
  supabaseAnonKey,
  appUrl: resolvedAppUrl,
  publicAppUrl: resolvedPublicAppUrl,
  turnstileSiteKey: (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim(),
  showStatusBadge:
    rawShowStatusBadge === 'true'
      ? true
      : rawShowStatusBadge === 'false'
        ? false
        : getBuildEnvironment() !== 'production',
} as const;

function isNonPlaceholder(value: string): boolean {
  if (!value) return false;
  if (/^MY_/i.test(value)) return false;
  if (value.includes('placeholder')) return false;
  if (value.includes('xxxxx.supabase.co')) return false;
  return true;
}

export function isSupabaseUrlValid(url: string = env.supabaseUrl): boolean {
  return validateSupabaseUrl(url).url !== null;
}

export function isSupabaseAnonKeyValid(key: string = env.supabaseAnonKey): boolean {
  if (!isNonPlaceholder(key)) return false;
  if (key.startsWith('eyJ')) return key.length > 50;
  if (key.startsWith('sb_publishable_')) return key.length > 20;
  return false;
}

export const isSupabaseConfigured = (): boolean =>
  supabaseUrlResolution.url !== null && isSupabaseAnonKeyValid(env.supabaseAnonKey);

export type EnvFieldStatus = 'ok' | 'empty' | 'invalid';

export interface SupabaseEnvDiagnostics {
  configured: boolean;
  urlStatus: EnvFieldStatus;
  urlSource: string | null;
  urlReason: string | null;
  urlCandidates: SupabaseUrlResolution['candidates'];
  anonKeyStatus: EnvFieldStatus;
  anonKeyLength: number;
  anonKeyStartsWithEyJ: boolean;
  appUrlConfigured: boolean;
  appUrlResolved: string;
  turnstileConfigured: boolean;
  buildEnvironment: BuildEnvironment;
  mode: string;
  hostname: string;
  issueSummary: string;
}

export function getSupabaseConfigDiagnostics(): SupabaseEnvDiagnostics {
  const rawUrlPresent = sanitizeEnvValue(
    import.meta.env.VITE_SUPABASE_URL ??
      import.meta.env.SUPABASE_URL ??
      import.meta.env.NEXT_PUBLIC_SUPABASE_URL
  ).length > 0;
  const keyEmpty = env.supabaseAnonKey.length === 0;

  const urlStatus: EnvFieldStatus = supabaseUrlResolution.url
    ? 'ok'
    : rawUrlPresent
      ? 'invalid'
      : 'empty';

  const anonKeyStatus: EnvFieldStatus = keyEmpty
    ? 'empty'
    : isSupabaseAnonKeyValid(env.supabaseAnonKey)
      ? 'ok'
      : 'invalid';

  const urlReason = supabaseUrlResolution.reason;

  let issueSummary = 'Semua variabel Supabase terisi dengan format valid.';
  if (urlStatus === 'empty' && anonKeyStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY keduanya kosong.';
  } else if (urlStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_URL kosong.';
  } else if (anonKeyStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_ANON_KEY kosong.';
  } else if (urlStatus === 'invalid' && anonKeyStatus === 'invalid') {
    issueSummary = `Format VITE_SUPABASE_URL tidak valid (${urlReason ?? 'invalid'}) dan VITE_SUPABASE_ANON_KEY tidak valid.`;
  } else if (urlStatus === 'invalid') {
    issueSummary = `Format URL Supabase tidak valid (${urlReason ?? 'invalid'}). Pastikan berupa URL https:// yang benar.`;
  } else if (anonKeyStatus === 'invalid') {
    issueSummary =
      'Format VITE_SUPABASE_ANON_KEY tidak valid (harus berupa JWT eyJ... atau publishable key dan bukan placeholder).';
  }

  return {
    configured: isSupabaseConfigured(),
    urlStatus,
    urlSource: supabaseUrlResolution.source,
    urlReason,
    urlCandidates: supabaseUrlResolution.candidates,
    anonKeyStatus,
    anonKeyLength: env.supabaseAnonKey.length,
    anonKeyStartsWithEyJ: env.supabaseAnonKey.startsWith('eyJ'),
    appUrlConfigured: Boolean(
      sanitizeEnvValue(import.meta.env.VITE_APP_URL).trim() ||
        sanitizeEnvValue(import.meta.env.VITE_PUBLIC_APP_URL).trim()
    ),
    appUrlResolved: env.appUrl,
    turnstileConfigured: env.turnstileSiteKey.length > 0,
    buildEnvironment: getBuildEnvironment(),
    mode: import.meta.env.MODE,
    hostname: typeof window !== 'undefined' ? window.location.hostname : 'unknown',
    issueSummary,
  };
}
