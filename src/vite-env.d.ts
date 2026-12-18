/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly VITE_APP_URL?: string;
  readonly VITE_PUBLIC_APP_URL?: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  readonly VITE_SHOW_STATUS_BADGE?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  readonly VITE_DEFAULT_LOCALE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
