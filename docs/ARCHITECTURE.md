# Arsitektur Sistem — NexusCampus SIM

Dokumen ini menjelaskan arsitektur aplikasi, lapisan data, isolasi keamanan, dan batasan teknis **NexusCampus SIM** pada status **Production Freeze (2026-12-10)**.

---

## 1. Gambaran Umum Stack
- **Frontend SPA**: React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + React Router v7 + `lucide-react` + `papaparse` + `qrcode`.
- **Backend API**: Express 4 (`src/server/app.ts`) dijalankan via:
  - `server.ts` pada pengembangan lokal / container (dilengkapi `SIGTERM` / `SIGINT` graceful shutdown yang memanggil `flushWebhookQueue(5000)`).
  - `api/index.js` (ESM bundle dari `src/server/vercel.ts` via `scripts/build-api.mjs`) pada deployment **Vercel Serverless Functions**.
- **Database & Auth**: Supabase PostgreSQL (12 tabel inti + 10 berkas migrasi SQL additive berturut-turut dari `20261208` hingga `20261217`) + `pg_trgm` + `pgvector` (768-dimensi).
- **Penyimpanan Objek**: Cloudflare R2 via `@aws-sdk/client-s3` + presigned URLs untuk bukti SPP, berkas e-materi, sertifikat PD, nota pengeluaran, lampiran tiket, dan arsip backup `.zip` / `.zip.enc`.
- **AI Engine**: `@google/genai` (`gemini-2.5-flash` / fallback terstruktur rule-based, dan `gemini-embedding-2` untuk pencarian semantik) selalu dijalankan di server dengan redaksi PII (`maskPii`).

## 2. Alur Autentikasi, RBAC & Mode Demo
1. **Live Supabase**: browser login via Supabase Auth (`supabase.auth.signInWithPassword`) atau login Wali Murid (`POST /api/auth/parent` memakai NISN + PIN hash `scrypt` + verifikasi Cloudflare Turnstile). Server memvalidasi Bearer JWT via `resolveRequestIdentity` dan menjalankan query menggunakan `createServerUserClient` (menghormati PostgreSQL RLS) atau `createServerAdminClient` untuk tugas terverifikasi khusus.
2. **Mode Demo 1-Klik**: apabila env Supabase belum terisi atau pengguna memilih kartu demo di `/login`, sesi `demo:<role>` disimpan di memori dan dilayani oleh store in-memory deterministik pada `src/server/app.ts` tanpa menyentuh database live.
3. **6 Role Terisolasi**: `super_admin`, `guru`, `guru_bk`, `siswa`, `wali_murid`, `kepala_sekolah` (guard rute UI di `src/lib/rbac.ts` + guard endpoint server).

## 3. Ketahanan & Batasan Serverless
- **Circuit Breakers (`src/lib/resilience.ts`)**: Melindungi pemanggilan eksternal (`gemini`, `r2`, `webhooks`) dengan threshold 5 kegagalan beruntun, membuka sirkuit selama 10 menit, dan memulihkan via `half-open`.
- **Webhook Delivery**: Menggunakan worker in-process `setTimeout` (retry backoff +1 detik, +4 detik, maks 3 percobaan) tanpa Redis/BullMQ agar kompatibel penuh dengan Vercel Serverless.
- **Dokumen Kolaboratif**: Sinkronisasi via Supabase Realtime broadcast/presence + fallback polling 2 detik dengan strategi **Last-Write-Wins (LWW)** berbasis `updated_at` (bukan CRDT/OT penuh).
