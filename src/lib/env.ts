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

export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL ?? '').trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
  appUrl: (
    import.meta.env.VITE_APP_URL ??
    import.meta.env.VITE_PUBLIC_APP_URL ??
    (typeof window !== 'undefined' ? window.location.origin : '')
  )
    .trim()
    .replace(/\/+$/, ''),
  publicAppUrl: (
    import.meta.env.VITE_PUBLIC_APP_URL ??
    import.meta.env.VITE_APP_URL ??
    'https://sekolah.toikzakiyudin.my.id'
  )
    .trim()
    .replace(/\/+$/, ''),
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
  return (
    isNonPlaceholder(url) &&
    url.startsWith('https://') &&
    url.includes('.supabase.co')
  );
}

export function isSupabaseAnonKeyValid(key: string = env.supabaseAnonKey): boolean {
  return isNonPlaceholder(key) && key.length > 50;
}

export const isSupabaseConfigured = (): boolean =>
  isSupabaseUrlValid(env.supabaseUrl) && isSupabaseAnonKeyValid(env.supabaseAnonKey);

export type EnvFieldStatus = 'ok' | 'empty' | 'invalid';

export interface SupabaseEnvDiagnostics {
  configured: boolean;
  urlStatus: EnvFieldStatus;
  anonKeyStatus: EnvFieldStatus;
  anonKeyLength: number;
  anonKeyStartsWithEyJ: boolean;
  appUrlConfigured: boolean;
  turnstileConfigured: boolean;
  buildEnvironment: BuildEnvironment;
  mode: string;
  hostname: string;
  issueSummary: string;
}

export function getSupabaseConfigDiagnostics(): SupabaseEnvDiagnostics {
  const urlEmpty = env.supabaseUrl.length === 0;
  const keyEmpty = env.supabaseAnonKey.length === 0;

  const urlStatus: EnvFieldStatus = urlEmpty
    ? 'empty'
    : isSupabaseUrlValid(env.supabaseUrl)
      ? 'ok'
      : 'invalid';

  const anonKeyStatus: EnvFieldStatus = keyEmpty
    ? 'empty'
    : isSupabaseAnonKeyValid(env.supabaseAnonKey)
      ? 'ok'
      : 'invalid';

  let issueSummary = 'Semua variabel Supabase terisi dengan format valid.';
  if (urlStatus === 'empty' && anonKeyStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY keduanya kosong.';
  } else if (urlStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_URL kosong.';
  } else if (anonKeyStatus === 'empty') {
    issueSummary = 'VITE_SUPABASE_ANON_KEY kosong.';
  } else if (urlStatus === 'invalid' && anonKeyStatus === 'invalid') {
    issueSummary = 'Format VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY tidak valid.';
  } else if (urlStatus === 'invalid') {
    issueSummary =
      'Format VITE_SUPABASE_URL tidak valid (harus diawali https:// dan mengandung .supabase.co).';
  } else if (anonKeyStatus === 'invalid') {
    issueSummary =
      'Format VITE_SUPABASE_ANON_KEY tidak valid (panjang harus > 50 karakter dan bukan placeholder).';
  }

  return {
    configured: urlStatus === 'ok' && anonKeyStatus === 'ok',
    urlStatus,
    anonKeyStatus,
    anonKeyLength: env.supabaseAnonKey.length,
    anonKeyStartsWithEyJ: env.supabaseAnonKey.startsWith('eyJ'),
    appUrlConfigured: Boolean(
      (import.meta.env.VITE_APP_URL ?? import.meta.env.VITE_PUBLIC_APP_URL ?? '').trim()
    ),
    turnstileConfigured: env.turnstileSiteKey.length > 0,
    buildEnvironment: getBuildEnvironment(),
    mode: import.meta.env.MODE,
    hostname: typeof window !== 'undefined' ? window.location.hostname : 'unknown',
    issueSummary,
  };
}
