# Runbook Operasional & Pemulihan Bencana — NexusCampus SIM

Panduan singkat tim DevOps / Tata Usaha untuk operasional harian, pemantauan, rotasi secret, dan pemulihan insiden.

---

## 1. Pemeriksaan Kesehatan Harian (`/dashboard/admin/health` & `/api/health`)
- Pastikan `/api/health` mengembalikan `HTTP 200`, `status: "ok"`, `migrations_count: 10`, serta seluruh `circuit_breakers` berstatus `closed`.
- Jika `circuit_breakers.webhooks.state === 'open'` atau alert **Success Rate Webhook < 80%** muncul di `/dashboard/admin/webhooks` dan `NotificationBell`:
  1. Periksa tab **Riwayat Pengiriman** untuk kode HTTP 4xx/5xx dari endpoint mitra.
  2. Nonaktifkan sementara endpoint yang sedang mati melalui switch status agar tidak memicu retry berulang.

## 2. Otomasi Cron (Backup & Retensi Compliance)
Jalankan dari Vercel Cron atau GitHub Actions menggunakan header `x-cron-secret`:
```bash
# Backup harian (.zip + 16 CSV)
curl -fsS -X POST "https://sekolah.toikzakiyudin.my.id/api/admin/backup/create" \
  -H "x-cron-secret: $BACKUP_CRON_SECRET"

# Pembersihan snapshot kadaluwarsa (> 30 hari)
curl -fsS -X POST "https://sekolah.toikzakiyudin.my.id/api/admin/backup/cleanup" \
  -H "x-cron-secret: $BACKUP_CRON_SECRET"

# Evaluasi Risk Alerts & Retensi Data
curl -fsS -X POST "https://sekolah.toikzakiyudin.my.id/api/risk-alerts/evaluate" \
  -H "x-cron-secret: $BACKUP_CRON_SECRET"
curl -fsS -X POST "https://sekolah.toikzakiyudin.my.id/api/admin/compliance/retention/run" \
  -H "x-cron-secret: $BACKUP_CRON_SECRET"
```

## 3. Rotasi Secret Darurat
1. **API Key Bocor**: Buka `/dashboard/admin/api-keys` → nonaktifkan atau hapus key terdampak → terbitkan key baru.
2. **Webhook Secret Bocor**: Buat ulang webhook baru di `/dashboard/admin/webhooks`, perbarui penerima eksternal, lalu hapus webhook lama.
3. **Kunci Server (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BACKUP_CRON_SECRET`)**: Perbarui di Vercel Environment Variables → lakukan **Redeploy** (variabel server tidak memerlukan rebuild klien `VITE_*`, namun redeploy me-restart serverless function).

## 4. Graceful Shutdown (Server Node / Container)
- Proses `server.ts` menangani sinyal `SIGTERM` dan `SIGINT`, menghentikan koneksi HTTP baru (`server.close`), menunggu pengosongan antrean webhook in-process (`flushWebhookQueue(5000)`), serta menutup Vite middleware sebelum keluar.
