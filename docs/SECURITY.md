# Keamanan Sistem — NexusCampus SIM

Dokumen ini merangkum kontrol keamanan berlapis (*defense-in-depth*) pada **NexusCampus SIM**.

---

## 1. Security Headers & CSP
Semua respons API dan server Express menerapkan header berikut:
- `Content-Security-Policy`: membatasi `default-src 'self'`, menolak `'unsafe-eval'` dan inline script bebas, serta mengizinkan domain terpercaya (`*.supabase.co`, `*.r2.cloudflarestorage.com`, `challenges.cloudflare.com`, Google Fonts).
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Strict-Transport-Security` pada koneksi HTTPS/produksi.

## 2. Kriptografi, API Keys & Webhook HMAC
- **API Keys (`/api/v1/*`)**: Key berformat `ec_...` tidak pernah disimpan plaintext; hanya hash SHA-256 yang disimpan dan diverifikasi dengan perbandingan constant-time (`verifySha256ConstantTime` via `crypto.timingSafeEqual`).
- **Webhooks**: Payload ditandatangani HMAC SHA-256 (`X-EduCore-Signature: sha256=...`) dan seluruh target URL divalidasi anti-SSRF (menolak `localhost`, loopback, IP privat RFC1918, IPv6 lokal, serta link-local metadata `169.254.169.254` termasuk hasil resolusi DNS).
- **Backup Terenkripsi**: Jika `BACKUP_ENCRYPTION_KEY` diisi, seluruh CSV dan arsip `.zip` dienkripsi `AES-256-GCM` (format header `ECBK1` + IV 12 byte + AuthTag 16 byte + ciphertext) sebelum dikirim ke R2.
- **PIN Wali Murid**: Di-hash menggunakan `crypto.scrypt` dengan salt acak per pengguna.

## 3. Privasi Data Sensitif & AI PII Redaction
- **AI Redaction (`maskPii`)**: Sebelum prompt dikirim ke Gemini API, email, nomor ponsel (`+62`/`08`), NIK 16-digit, dan NISN disensor menjadi token placeholder (`[EMAIL_DISENSOR]`, `[NO_HP_DISENSOR]`, `[NIK_DISENSOR]`, `[NISN_DISENSOR]`).
- **Isolasi Konseling Anonim & Wellbeing**:
  - Tiket `konseling` dan `is_anonymous = true` dikecualikan dari Search Semantic (`pgvector`), Developer API (`/api/v1/tickets`), dan isi payload eksternal webhook.
  - Check-in `wellbeing_checkins` selalu `is_private = true` secara default; `super_admin` dan `kepala_sekolah` hanya dapat membaca agregat anonim (`get_wellbeing_aggregates`).
- **Perlindungan Rahasia Build**: Rahasia server (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `R2_SECRET_ACCESS_KEY`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_CRON_SECRET`, `TURNSTILE_SECRET_KEY`, `API_WEBHOOK_SECRET`) **dilarang** berprefix `VITE_` dan diverifikasi tidak bocor ke `dist/assets/*.js`.
