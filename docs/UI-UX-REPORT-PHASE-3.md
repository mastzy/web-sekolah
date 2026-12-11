# Laporan Fase 3 — Env Diagnostics, Bundle Splitting & UI Polish (NexusCampus SIM)

## 1. Env Resolver & Diagnostik
- **Server (`src/server/env.ts`)**:
  - `getSupabaseUrl()` memeriksa `SUPABASE_URL` → `VITE_SUPABASE_URL` → `NEXT_PUBLIC_SUPABASE_URL`.
  - `getSupabaseAnonKey()` memeriksa `SUPABASE_ANON_KEY` → `VITE_SUPABASE_ANON_KEY` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - `getSupabaseEnvDiagnostics()` mengembalikan status boolean (tanpa nilai secret) di `/api/health` (`env.supabaseDiagnostics`).
- **Client (`vite.config.ts`)**:
  - `define` meneruskan `process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL` dan `process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY` ke `import.meta.env.VITE_*` saat build.

## 2. Pemecahan Bundle (`< 500 kB` Raw)
- **Sebelum**: `index-*.js` = **856.1 kB raw (175.8 kB gzip)** karena seluruh halaman di-import secara eager di `src/App.tsx`.
- **Sesudah**: seluruh halaman rute di `src/App.tsx` (selain `LandingPage`) menggunakan `React.lazy()` dengan `<Suspense>`.
- **Hasil**: `index-*.js` turun menjadi **171.9 kB raw (40.4 kB gzip)** — **0 chunk > 500 kB** dan **0 warning** dari Vite/verify-bundle.

## 3. Catatan Deployment Produksi (Vercel)
- Pastikan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` terisi di **Vercel → Settings → Environment Variables** (scope Production, Preview, Development), lalu klik **Redeploy**.
- Verifikasi pasca-deploy:
  ```bash
  curl -s https://sekolah.toikzakiyudin.my.id/api/health | jq .env.supabaseDiagnostics
  ```
