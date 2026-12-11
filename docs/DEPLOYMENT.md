# Panduan Deployment Produksi — NexusCampus SIM (Vercel + Supabase)

## 1. Matriks Environment Variable

| Variable | Dipakai di | Scope Vercel | Wajib? | Catatan |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Client (build-time) + Server (fallback) | Production + Preview + Development | Ya | Di-inline saat `vite build` |
| `VITE_SUPABASE_ANON_KEY` | Client (build-time) | Production + Preview + Development | Ya | Di-inline saat `vite build` |
| `SUPABASE_URL` | Server (canonical) | Production + Preview + Development | Opsional | Fallback ke `VITE_SUPABASE_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server (runtime) | Production + Preview + Development | Ya | Jangan pernah pakai prefix `VITE_` |
| `GEMINI_API_KEY` | Server (runtime) | Production + Preview + Development | Ya (AI) | Jangan pernah pakai prefix `VITE_` |
| `R2_ACCOUNT_ID` | Server (runtime) | Production + Preview + Development | Opsional (upload) | |
| `R2_ACCESS_KEY_ID` | Server (runtime) | Production + Preview + Development | Opsional (upload) | |
| `R2_SECRET_ACCESS_KEY` | Server (runtime) | Production + Preview + Development | Opsional (upload) | |
| `R2_BUCKET_NAME` | Server (runtime) | Production + Preview + Development | Opsional (upload) | Default: `educore-uploads` |
| `TURNSTILE_SECRET_KEY` | Server (runtime) | Production + Preview + Development | Opsional | |
| `VITE_TURNSTILE_SITE_KEY` | Client (build-time) | Production + Preview + Development | Opsional | |
| `BACKUP_ENCRYPTION_KEY` | Server (runtime) | Production + Preview + Development | Opsional | 64 hex chars (AES-256) |
| `BACKUP_CRON_SECRET` | Server (runtime) | Production + Preview + Development | Opsional | |
| `API_WEBHOOK_SECRET` | Server (runtime) | Production + Preview + Development | Opsional | |

## 2. Langkah Konfigurasi di Vercel

1. Buka **Vercel Dashboard → Project → Settings → Environment Variables**.
2. Tambahkan semua variabel yang dibutuhkan untuk scope **Production**, **Preview**, dan **Development**.
3. **Redeploy wajib**: Perubahan environment variable di Vercel tidak otomatis memicu build ulang. Buka **Deployments → klik deployment terbaru → Redeploy**.

## 3. Verifikasi Pasca-Deploy

```bash
curl -sI https://sekolah.toikzakiyudin.my.id/api/health
curl -s https://sekolah.toikzakiyudin.my.id/api/health | jq .env
```

Jika `supabaseConfigured` masih `false`, buka **Vercel → Logs → Functions** dan cari baris `[env]` dari `logEnvReportOnce()` untuk melihat variabel mana yang masih `missing`.
