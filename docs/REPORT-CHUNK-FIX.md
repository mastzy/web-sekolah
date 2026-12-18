# Chunk Load Error Fix

## Akar Masalah
- Vite hash chunk berubah tiap deploy.
- Klien lama meminta chunk lama → 404.
- SPA fallback `/(.*) → /index.html` menangkap `/assets/*.js` → return HTML
  dengan Content-Type text/html → MIME mismatch → import() reject.
- React.lazy tidak retry, tidak auto-reload.

## Perubahan
- `src/lib/lazyWithRetry.ts` (baru): retry 1x + auto-reload 1x via sessionStorage flag
  `simsek:chunk-reload-attempted` (anti-loop, tidak di-clear).
- `src/App.tsx`: 69 call site `lazy()` → `lazyWithRetry()` dengan `chunkName`.
- `src/components/ErrorBoundary.tsx`: deteksi ChunkLoadError via `isChunkLoadError`
  → UI "Versi aplikasi sudah diperbarui" + tombol "Muat Ulang Halaman".
- `vercel.json`: rewrite exclude `/api/*`, `/assets/*`, favicon, manifest, robots
  dari SPA fallback; `Cache-Control` immutable untuk `/assets/*` dan
  `public, max-age=0, must-revalidate` untuk HTML/SPA route.
- Service Worker: tidak ditemukan (`public/sw.js` / `public/service-worker.js` tidak ada;
  tidak ada registrasi `serviceWorker` di src/ maupun index.html).

## Verifikasi
- `npx tsc --noEmit`: 0 error
- `npm run test`: 3 file, 23 test lulus
- `npm run build`: sukses, `verify-bundle` ✅ aman dari kebocoran secret
- `index-DNU0Dav0.js`: 181.24 kB raw (gzip 43.12 kB), target ≤ 200 kB raw
- Regex rewrite diverifikasi via Node:
  - `/dashboard/admin` → true (SPA fallback)
  - `/assets/*.js` → false (404, bukan HTML)
  - `/favicon.ico`, `/manifest.webmanifest`, `/robots.txt` → false
  - `/api/health` → false (ditangani rewrite `/api/*`)
  - `/index.html`, `/` → true
- Simulasi browser chunk error: belum dijalankan di sesi ini (butuh browser);
  logika retry/reload/ErrorBoundary diverifikasi lewat kode dan tsc/build.

## Catatan
- Klien yang sudah pegang HTML lama (deploy sebelumnya): setelah deploy ini
  pertama kali, mereka akan kena 404 sekali → lazyWithRetry reload → HTML baru
  → lanjut normal. Setelah itu, HTML revalidate mencegah kejadian berulang.
- Verifikasi production curl (`/assets/*`, `/index.html` Cache-Control) perlu
  dilakukan setelah deploy Vercel hijau.
