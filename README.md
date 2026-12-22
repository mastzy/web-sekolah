# SakuSekolah

> **Satu Pintu Informasi & Layanan Sekolah**

Sistem Informasi Manajemen Sekolah terpadu berbasis **React + Vite + TypeScript + Tailwind CSS + Express + Supabase PostgreSQL** dengan dukungan 6 role (`super_admin`, `guru`, `guru_bk`, `siswa`, `wali_murid`, `kepala_sekolah`), verifikasi kuitansi SPP publik ber-QR (`/verify/:receipt_code`), ujian CBT anti-cheat ber-timer server + **AI Question Generator**, penilaian rapor bobot server + cetak PDF, tiket layanan & konseling anonim dengan triase **Gemini AI** & thread balasan, penyimpanan bukti terproteksi **Cloudflare R2**, proteksi bot **Cloudflare Turnstile**, serta **Mode Demo 1-Klik** untuk pengujian instan.

---

## 1. Tech Stack & Struktur Proyek

- **Frontend**: React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router v7, Lucide Icons, PapaParse (CSV)
- **Backend API**: Express 4 (`src/server/app.ts`) dijalankan via `server.ts` (lokal/dev) dan `api/index.js` (Vercel Serverless Function, di-bundle oleh `scripts/build-api.mjs` dari `src/server/vercel.ts`)
- **Database & Auth**: Supabase PostgreSQL (12 tabel inti + 2 migrasi additive) & Supabase Auth
- **Object Storage**: Cloudflare R2 (`@aws-sdk/client-s3` + presigned URLs untuk bukti SPP, gambar CBT, lampiran tiket, dan berkas e-materi PDF/gambar)
- **AI & Anti-Bot**: Google Gemini (`@google/genai`, default `gemini-2.5-flash`) & Cloudflare Turnstile

---

## 2. Fitur Utama (Modul 1–6)

- **Modul 1 — Master Data, Presensi, Jadwal, Penilaian & Rapor Print-Ready**:
  - CRUD & Impor CSV Master Data Kelas, Siswa, Guru, Guru BK, dan Wali Murid (PIN `scrypt` otomatis) di `/dashboard/admin/master`.
  - **Jadwal Pelajaran Mingguan** (`/dashboard/admin/jadwal`, `/dashboard/guru/jadwal`, `/dashboard/siswa/jadwal`, `/dashboard/wali/jadwal`): grid Senin–Sabtu dengan validasi bentrok kelas & guru di server (`HTTP 409`).
  - **E-Materi & Tugas Kelas** (`/dashboard/guru/materi`, `/dashboard/guru/materi/:materialId/tugas`, `/dashboard/siswa/materi`, `/dashboard/wali/materi`): upload berkas PDF/gambar `≤ 2 MB` ke Cloudflare R2 (`material_file`), batas waktu tugas, lencana `Terlambat`, dan konfirmasi pengumpulan siswa (*Tandai Selesai*).
  - Presensi harian per kelas dengan catatan (`attendances.note`) & ekspor CSV (`/dashboard/guru/presensi`).
  - Penilaian batch inline Tugas (30%), UTS (30%), UAS (40%) dengan formula terpadu (`src/lib/grading.ts`), perhitungan nilai akhir sisi server (`GET /api/grades/summary`), serta cetak rapor sementara tanpa sidebar lengkap dengan blok tanda tangan **Wali Kelas** & **Kepala Sekolah** (`/dashboard/siswa/rapor/print` & `/dashboard/wali/rapor/print`).
- **Modul 2 — CBT Online, AI Question Generator & Analisis Butir Soal**:
  - Bank soal CRUD, reorder soal, upload gambar soal ke R2, validasi publish minimal 1 soal, dan monitor hasil real-time `/dashboard/guru/cbt/:examId/hasil`.
  - **Analisis 5 Butir Soal Tersulit** (`GET /api/cbt/:examId/analytics`) serta **Reset Attempt Non-Destruktif** (menghapus `cbt_answers` dan me-reset skor/tab-switch di baris `cbt_attempts` tanpa menghapus riwayat ID).
  - **AI Question Generator** berbasis Gemini 2.5 Flash (`POST /api/ai/generate-questions`, 3–10 soal) dengan pratinjau/edit soal sebelum disimpan (*human-in-the-loop*), fallback draf di Mode Demo, serta **rate limit server 3 request/guru/hari**.
- **Modul 3 — Keuangan SPP, Ekspor CSV & Kuitansi QR**:
  - Ringkasan pemasukan/tunggakan (`GET /api/invoices/summary`), filter kelas/periode/status, pencarian, paginasi, tombol **Ekspor CSV** (`papaparse`), serta modal **Pratinjau → Konfirmasi** tagihan massal (`POST /api/invoices/bulk-generate`).
  - Pratinjau gambar & validasi format/ukuran (`≤ 2 MB`) di browser sebelum upload ke R2 (`/dashboard/wali/tagihan`), penolakan dengan alasan wajib, dan cetak kuitansi QR dinamis (`VITE_PUBLIC_APP_URL || window.location.origin` + `/verify/:receipt_code`).
- **Modul 4 — Layanan Terpadu, Konseling BK, Pengumuman Sekolah & Kepsek AI Suite**:
  - Filter status & pencarian tiket, timeline status, serta thread balasan (`service_ticket_replies`) yang memisahkan balasan publik dan catatan internal privat petugas.
  - **Pengumuman Sekolah** (`/dashboard/kepsek/pengumuman`, `/dashboard/admin/pengumuman`, banner otomatis per role di dashboard, serta arsip lengkap `/pengumuman`).
  - KPI Kepala Sekolah mencakup statistik ujian CBT mingguan, tombol salin ke clipboard, dan cetak briefing (`/dashboard/kepsek/briefing/:briefingId/print`).
- **Modul 5 — Notifikasi Pintar & UX Polish**:
  - Notifikasi lonceng per-role di header (termasuk tugas belum dikumpulkan untuk Siswa, peringatan anak `alpha` 7 hari terakhir untuk Wali Murid, dan pengingat AI Weekly Briefing mingguan untuk Kepala Sekolah), sidebar desktop *collapsible*, mobile drawer `< 768px`, dan state loading/kosong/error yang konsisten.
  - Konfigurasi TypeScript `vite/client` terstandar (`src/vite-env.d.ts` + `tsconfig.json`) tanpa galat `TS2688`.
- **Modul 6 — Full Enterprise Upgrade & Modern UI/UX Redesign (Phase 3)**:
  - **Design System & Theme Tokens** (`src/styles/theme.css`): Light/Dark mode dengan deteksi preferensi sistem (`educore-theme`), `@custom-variant dark`, animasi halus, dan UI kit terpadu (`KpiCard` animated count-up, inline SVG charts `SvgLineChart`, `SvgBarChart`, `SvgDonutChart`).
  - **Global Command Palette (`⌘K` / `Ctrl+K`)**: pencarian kilat ter-debounce 300ms untuk navigasi halaman, data siswa, tagihan SPP, tiket layanan, dan buku perpustakaan.
  - **Perpustakaan Digital** (`library_books`, `library_loans`): katalog buku, pencarian & filter kategori, sirkulasi peminjaman dengan perhitungan denda otomatis Rp1.000/hari saat melewati tanggal jatuh tempo.
  - **Ekstrakurikuler** (`extracurriculars`, `extracurricular_members`, `extracurricular_attendance`): pendaftaran siswa mandiri dengan validasi kuota kapasitas, monitoring pembina, serta presensi kehadiran anggota per tanggal kegiatan.
  - **Manajemen Aset & Sarpras** (`assets`): inventarisasi sarana/prasarana sekolah, 4 kartu ringkasan kondisi (Baik, Rusak Ringan, Rusak Berat), filter multi-kategori, ekspor CSV, dan unggah foto dokumentasi ke R2.
  - **Disiplin & Prestasi Siswa** (`student_records`): akumulasi poin pelanggaran dengan klasifikasi tingkat pembinaan (0–25 Aman, 26–50 Peringatan BK, >50 Panggilan Orang Tua) serta cetak surat keterangan disiplin print-ready.
  - **Kalender Akademik** (`academic_events`): kalender interaktif bulanan 7-kolom dengan penanda agenda kegiatan, ujian evaluasi, dan hari libur nasional.
  - **Pengaturan Profil Sekolah** (`school_settings`): manajemen kop surat dinamis (nama sekolah, alamat, telepon, nama kepala sekolah, tahun ajaran aktif, dan logo) yang terhubung ke seluruh dokumen print (Rapor, Kuitansi SPP, Laporan, Surat Disiplin, dan AI Briefing).
  - **Kehadiran Guru** (`teacher_attendances`): Check-In & Check-Out harian sekali per hari oleh guru, monitoring kepala sekolah, serta rekapitulasi dan override manual oleh Tata Usaha.
  - **Laporan Terpadu** (`GET /api/reports/summary`): laporan eksekutif komprehensif dengan pilihan rentang tanggal, filter jenis data, ekspor CSV, dan pratinjau cetak resmi.

---

## 3. Pengaturan Supabase (Database, RLS & Akun Awal)

1. Buat project baru di [Supabase Dashboard](https://supabase.com).
2. Jalankan skema SQL 12 tabel utama (`profiles`, `classes`, `students`, `attendances`, `invoices`, `cbt_exams`, `cbt_questions`, `cbt_attempts`, `cbt_answers`, `service_tickets`, `ai_briefings`, `audit_logs`) beserta enum dan kebijakan **Row Level Security (RLS)** melalui **SQL Editor**.
3. Jalankan ke-10 migrasi SQL *additive* (seluruhnya **idempotent**, aman dijalankan ulang) di **Supabase SQL Editor** secara berurutan:
   1. `supabase/migrations/20261208_feature_upgrade.sql` — catatan presensi, `grade_entries`, `parent_access`, `service_ticket_replies` + RLS.
   2. `supabase/migrations/20261209_enterprise_upgrade.sql` — `schedules`, `materials`, `assignments`, `assignment_submissions`, `announcements`.
   3. `supabase/migrations/20261210_phase3_upgrade.sql` — perpustakaan, ekskul, aset, `student_records`, kalender akademik, `school_settings`, absensi guru.
   4. `supabase/migrations/20261211_phase9_search_and_api_keys.sql` — indeks trigram `pg_trgm`, RPC `search_students`, `api_keys`, `api_requests_log`.
   5. `supabase/migrations/20261212_phase9_webhooks_backup_observability.sql` — `webhooks`, `webhook_deliveries`, `backups`, `backup_schedules`, `ai_usage_log`, `app_runtime_meta`, RPC `get_database_size_bytes()`.
   6. `supabase/migrations/20261213_phase9_pgvector_semantic.sql` — ekstensi `vector` (`pgvector`), `embeddings` (768-dim + `ivfflat`), RPC `match_embeddings`, `backups.zip_object_key`.
   7. `supabase/migrations/20261214_phase10_gamification_wellbeing.sql` — `badges`, `student_badges`, `quests`, `student_quests`, `point_transactions`, `wellbeing_checkins`, RPC `get_wellbeing_aggregates`.
   8. `supabase/migrations/20261215_phase10_budget_collab.sql` — `budget_categories`, `budgets`, `expenses`, `collab_documents`, `collab_presence`.
   9. `supabase/migrations/20261216_phase10_risk_compliance_certifications.sql` — `risk_alerts`, `data_requests`, `retention_policies`, `certifications`, `professional_development`.
   10. `supabase/migrations/20261217_phase10_translations_consents.sql` — `content_translations` (`id`/`en`) dan `user_consents` (`wellbeing_tracker`, `privacy_terms`).
4. **Membuat Super Admin / TU Pertama**:
   - Buka **Authentication → Users → Add User** di Supabase Dashboard, buat akun (mis. `tu@sekolah.my.id`) dan centang *Auto Confirm User*.
   - Salin `User UID`, lalu jalankan di **SQL Editor**:

```sql
insert into public.profiles (id, role, full_name, nip)
values ('<USER_UID_DARI_AUTH>', 'super_admin', 'Kepala Tata Usaha', '198501012010011001');
```

5. Setelah login sebagai `super_admin`, Anda dapat menambahkan/mengedit **Kelas**, **Siswa** (termasuk impor massal CSV & penautan profil), **Guru**, **Guru BK**, dan **Wali Murid** langsung dari menu **Master Data Sekolah** (`/dashboard/admin/master`).

---

## 4. Mode Demo 1-Klik

Jika variabel `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` belum diisi, atau saat Anda ingin menguji fitur tanpa menulis ke database produksi:
- Klik salah satu dari 6 kartu **Masuk Mode Demo** di halaman `/login`:
  - `Tata Usaha (TU)` (`super_admin`)
  - `Guru / Wali Kelas` (`guru`)
  - `Guru BK` (`guru_bk`)
  - `Siswa` (`siswa`)
  - `Wali Murid` (`wali_murid`) — juga dapat diuji pada tab *Wali Murid* dengan NISN `0094812301` & PIN `123456`
  - `Kepala Sekolah` (`kepala_sekolah`)
- Banner *"Mode Demo — perubahan tidak disimpan"* tampil di atas aplikasi. Seluruh perubahan berada di memori client dan di-reset bersih saat keluar (*logout*).

---

## 5. Konfigurasi Environment (AI Studio Preview, Vercel, dan Lokal)

Vite menanamkan variabel berprefix `VITE_*` **saat proses build/bundling**, bukan saat runtime. Setiap kali menambah atau mengubah variabel `VITE_*`, preview atau deployment wajib di-rebuild/restart.

### A. Google AI Studio Build Mode (Preview)
1. Buka panel pengaturan environment pada AI Studio (**Settings → Environment Variables**, **Secrets panel**, atau **App Settings → Env**).
2. Tambahkan variabel **PUBLIC** untuk preview:
   - `VITE_SUPABASE_URL` (contoh: `https://xxxxx.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` (public anon key, mulai dengan `eyJ...`)
   - `VITE_APP_URL` (opsional; URL preview AI Studio atau `http://localhost:3000`)
   - `VITE_TURNSTILE_SITE_KEY` (opsional untuk preview)
3. Tambahkan variabel **SERVER-ONLY** (jika menguji Gemini / R2 / login wali live):
   - `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `TURNSTILE_SECRET_KEY`.
4. Simpan lalu lakukan **Restart Preview** dan hard reload browser (`Ctrl+Shift+R`) agar `import.meta.env` ter-rebuild. Anda juga dapat memeriksa status di rute `/status`.

### B. Pengembangan Lokal
```bash
cp .env.example .env.local
# Isi seluruh nilai pada .env.local (tanpa tanda kutip atau spasi berlebih)
npm install
npm run dev
```
Aplikasi berjalan di `http://localhost:3000`.

### C. Catatan Keamanan
- Vite **hanya** mengekspos variabel dengan prefix `VITE_` ke browser.
- **Jangan pernah** menambahkan prefix `VITE_` untuk rahasia server (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `TURNSTILE_SECRET_KEY`).
- Jangan commit `.env` atau `.env.local` ke Git (sudah di-ignore di `.gitignore`, hanya `.env.example` yang disimpan di repo).

---

## 6. Deploy ke Vercel & Environment Variables

Proyek ini sudah dikonfigurasi dengan `vercel.json` dan serverless entrypoint ter-bundle `api/index.js` (dibangun otomatis dari `src/server/vercel.ts` lewat `npm run build`).

1. Hubungkan repositori ke **Vercel** (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. Tambahkan seluruh **Environment Variables** berikut di **Vercel Project Settings → Environment Variables** untuk scope **Production** dan **Preview**:

| Variabel | Scope | Keterangan |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Public (Client & Server) | Project URL Supabase (`https://xxxx.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Public (Client & Server) | Anon/Publishable key Supabase (`eyJ...`) |
| `VITE_APP_URL` | Public (Client) | URL domain aplikasi (`https://sekolah.toikzakiyudin.my.id`) |
| `VITE_PUBLIC_APP_URL` | Public (Client) | URL domain produksi untuk target QR kuitansi (`https://sekolah.toikzakiyudin.my.id`) |
| `VITE_TURNSTILE_SITE_KEY` | Public (Client) | Site key publik Cloudflare Turnstile |
| `VITE_SHOW_STATUS_BADGE` | Public (Client, Opsional) | Default `true` di preview, `false` di production |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only** | Service role key Supabase (JANGAN pakai prefix `VITE_`) |
| `GEMINI_API_KEY` | **Server-Only** | API key Google Gemini untuk triase tiket, generator soal CBT, & briefing |
| `GEMINI_MODEL` | **Server-Only** | Default: `gemini-2.5-flash` |
| `R2_ACCOUNT_ID` | **Server-Only** | Account ID Cloudflare R2 |
| `R2_ACCESS_KEY_ID` | **Server-Only** | Access Key ID token S3 Cloudflare R2 |
| `R2_SECRET_ACCESS_KEY` | **Server-Only** | Secret Access Key Cloudflare R2 |
| `R2_BUCKET_NAME` | **Server-Only** | Nama bucket R2 (contoh: `sakusekolah-uploads`) |
| `TURNSTILE_SECRET_KEY` | **Server-Only** | Secret key Cloudflare Turnstile untuk verifikasi server |
| `APP_URL` | **Server-Only** | Domain produksi untuk CORS & tautan server (`https://sekolah.toikzakiyudin.my.id`) |
| `BACKUP_ENCRYPTION_KEY` | **Server-Only (Disarankan)** | Kunci enkripsi AES-256-GCM untuk file backup `.zip`/CSV sebelum upload R2 |
| `BACKUP_CRON_SECRET` | **Server-Only (Disarankan)** | Rahasia header `x-cron-secret` untuk otomatisasi backup, retensi compliance & risk alerts |
| `API_WEBHOOK_SECRET` | **Server-Only (Disarankan)** | Rahasia default penandatanganan HMAC SHA-256 webhook server |
| `PLAYWRIGHT_BASE_URL` | **CI / Pengujian E2E (Opsional)** | URL target pengujian E2E eksternal (mis. `https://sekolah.toikzakiyudin.my.id`) |

3. Setelah menambahkan atau memperbarui env, lakukan **Redeploy** manual dari dashboard Vercel (**Deployments → Redeploy**) agar nilai `VITE_*` yang baru ikut ter-bundle.
4. **Verifikasi Pasca-Deploy**:
   - Buka `https://<domain>/api/health` → pastikan `status: "ok"`, `migrations_count: 10`, dan header `Content-Security-Policy` hadir.
   - Buka `/status`, `/privasi`, `/syarat`, dan `/login` → pastikan seluruh badge siap dan halaman hero tampil bersih.
   - Jalankan `BASE_URL=https://<domain> node scripts/load-test.mjs` untuk memverifikasi baseline latensi produksi.

---

## 7. Konfigurasi Cloudflare R2, Turnstile & Domain `.my.id`

### A. Cloudflare R2 (Upload Bukti SPP, Soal CBT & Lampiran Tiket)
1. Buat bucket bernama `sakusekolah-uploads` di **Cloudflare Dashboard → R2**.
2. Pada tab **Settings → CORS Policy** bucket tersebut, izinkan `PUT` dan `GET` dari domain aplikasi Anda:
```json
[
  {
    "AllowedOrigins": ["https://sekolah.toikzakiyudin.my.id", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```
3. Buat **API Token** dengan izin *Object Read & Write* khusus bucket `sakusekolah-uploads`, lalu salin ke `R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY`.

### B. Cloudflare Turnstile
1. Buka **Cloudflare Dashboard → Turnstile → Add Site**.
2. Daftarkan hostname domain `.my.id` Anda (dan `localhost` untuk pengujian lokal).
3. Salin **Site Key** ke `VITE_TURNSTILE_SITE_KEY` dan **Secret Key** ke `TURNSTILE_SECRET_KEY`.

### C. Pengaturan Domain `.my.id` (Cloudflare DNS & Tunnel Opsional)
- **Deploy di Vercel**: Arahkan record DNS di Cloudflare (mis. `CNAME` `sekolah` → `cname.vercel-dns.com` dengan mode *DNS only* atau *Proxied SSL Full Strict*), lalu tambahkan domain tersebut di **Vercel → Settings → Domains**.
- **Self-Hosting Lokal via Cloudflare Tunnel (Opsional)**:
  ```bash
  cloudflared tunnel create sakusekolah-sim
  cloudflared tunnel route dns sakusekolah-sim sekolah.toikzakiyudin.my.id
  cloudflared tunnel run --url http://localhost:3000 sakusekolah-sim
  ```
- Pastikan `APP_URL` dan `VITE_PUBLIC_APP_URL` diisi dengan URL lengkap `https://sekolah.toikzakiyudin.my.id` agar CORS dan QR Code verifikasi kuitansi menggunakan domain resmi sekolah.

---

## 8. Ekosistem Tahap 9 — Production Freeze (Search 2.0 + Semantic `pgvector`, Developer API, Webhooks, Backup `.zip` & Observability)

Jalankan tiga migrasi additive tambahan berikut di **Supabase SQL Editor** secara berurutan setelah migrasi Tahap 1–3:
- `supabase/migrations/20261211_phase9_search_apikeys.sql` (index trigram `pg_trgm`, RPC `search_students(q)`, tabel `api_keys`, `api_requests_log`, kolom `school_settings.developers_portal_published`)
- `supabase/migrations/20261212_phase9_webhooks_backup_observability.sql` (tabel `webhooks`, `webhook_deliveries`, `backups`, `backup_schedules`, `ai_usage_log`, `app_runtime_meta`, fungsi `get_database_size_bytes()`)
- `supabase/migrations/20261213_phase9_pgvector_semantic.sql` (ekstensi `vector` (`pgvector`), tabel `embeddings` 768-dim + `ivfflat`, RPC `match_embeddings(...)`, dan kolom `backups.zip_object_key`)

### A. Search 2.0 & Semantic Search (`pgvector` + Gemini Embedding)
- **Search 2.0**: Tekan `⌘K` / `Ctrl+K` atau buka `/search?q=...` untuk pencarian lintas entitas (`siswa`, `guru`, `berita`, `materi`, `buku`, `aset`, `tiket`, `tagihan`) terproteksi RBAC per role.
- **Semantic Search (`/api/search/semantic` & `POST /api/search/reindex`)**: Menggunakan model `@google/genai` `gemini-embedding-2` (768 dimensi) dan `pgvector` cosine similarity (`match_embeddings`), digabungkan dengan peringkat full-text Search 2.0 serta pembaruan otomatis saat pengumuman/materi/buku/aset/tiket dibuat atau diubah. Jika `GEMINI_API_KEY` atau `pgvector` belum aktif, pencarian otomatis fallback ke Search 2.0 tanpa error. **Privasi ketat**: tiket `konseling` dan laporan `is_anonymous = true` tidak pernah diindeks ke `public.embeddings`.
- **API Keys (`/dashboard/admin/api-keys`)**: Buat API key berformat `ec_...` (disimpan sebagai hash SHA-256), atur scope (`read:students`, `read:classes`, `read:invoices`, `read:attendance`, `read:tickets`) dan rate limit per jam, serta publikasikan portal dokumentasi `/developers`. Endpoint `/api/v1/tickets` mengecualikan seluruh tiket `konseling` dan laporan anonim.

### B. Webhooks & Batasan Serverless (`/dashboard/admin/webhooks`)
- Event didukung: `invoice.paid`, `student.created`, `ticket.created`, `ppdb.accepted`, dan `result.published`.
- Setiap URL divalidasi terhadap serangan **SSRF** (menolak `localhost`, IP loopback, RFC1918, dan link-local metadata `169.254.169.254` termasuk hasil resolusi DNS) serta ditandatangani dengan header `X-SakuSekolah-Signature: sha256=HMAC(body, secret)`.
- **Tanpa BullMQ/Redis (Kompatibel Vercel Serverless)**: Sesuai arsitektur deployment Vercel serverless, pengiriman & retry webhook (exponential backoff 1 detik → 4 detik, maksimal 3 percobaan) tetap dijalankan in-process menggunakan `setTimeout` tanpa membutuhkan broker antrean Redis eksternal. *Catatan operasional*: antrean retry yang masih tertunda akan hilang apabila serverless instance/server restart.

### C. Backup `.zip` Bundling & Disaster Recovery (`/dashboard/admin/backup`)
- Klik **Buat Backup Sekarang** (`POST /api/admin/backup/create`) untuk mengekspor 16 tabel inti ke 16 file CSV sekaligus membundel seluruh CSV + `manifest.json` ke **1 arsip `.zip`** (`sakusekolah-backup-YYYY-MM-DD.zip`, atau `.zip.enc` jika `BACKUP_ENCRYPTION_KEY` diisi) di Cloudflare R2 atau buffer preview lokal.
- Pengunduhan mendukung **1-Klik Unduh Semua (`.zip`)** melalui `GET /api/admin/backup/:id/download-url` maupun unduhan per tabel CSV (`GET /api/admin/backup/:id/files/:table/download-url`).
- **Jadwal Otomatis (Vercel Cron / GitHub Actions / Crontab)**:
  ```bash
  curl -X POST "https://sekolah.toikzakiyudin.my.id/api/admin/backup/create" \
    -H "x-cron-secret: $BACKUP_CRON_SECRET"
  # Bersihkan snapshot melewati retensi 30 hari:
  curl -X POST "https://sekolah.toikzakiyudin.my.id/api/admin/backup/cleanup" \
    -H "x-cron-secret: $BACKUP_CRON_SECRET"
  ```
- **Dekripsi Manual File `.zip.enc` atau `.csv.enc` (AES-256-GCM)**:
  Format biner file terenkripsi adalah `ECBK1` (5 byte) + `IV` (12 byte) + `AuthTag` (16 byte) + `Ciphertext`, menggunakan kunci SHA-256 dari `BACKUP_ENCRYPTION_KEY`:
  ```bash
  node -e '
    const fs = require("fs"), crypto = require("crypto");
    const buf = fs.readFileSync(process.argv[1]);
    const key = crypto.createHash("sha256").update(process.env.BACKUP_ENCRYPTION_KEY).digest();
    const iv = buf.subarray(5, 17), tag = buf.subarray(17, 33), enc = buf.subarray(33);
    const dec = crypto.createDecipheriv("aes-256-gcm", key, iv);
    dec.setAuthTag(tag);
    fs.writeFileSync(process.argv[1].replace(/\.enc$/, ""), Buffer.concat([dec.update(enc), dec.final()]));
  ' sakusekolah-backup-2026-12-10.zip.enc
  ```
- **Restore Penuh Database via `pg_dump` / `psql` (Disarankan untuk DR Skala Penuh)**:
  1. Unduh Connection String PostgreSQL dari **Supabase Dashboard → Project Settings → Database**.
  2. Buat snapshot penuh skema & data:
     ```bash
     pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-acl -f sakusekolah_full.dump
     ```
  3. Untuk pemulihan darurat ke instance baru:
     ```bash
     pg_restore --clean --if-exists --no-owner --no-acl -d "$NEW_SUPABASE_DB_URL" sakusekolah_full.dump
     ```
  4. Untuk pemulihan per tabel dari ekspor CSV SakuSekolah, ekstrak arsip `.zip` lalu gunakan fitur **Import CSV** di Supabase Table Editor atau `psql "\copy public.<table> from '<table>.csv' with (format csv, header true)"`.

### D. Observability & Checklist E2E Manual
- Buka `/dashboard/admin/health` (`super_admin`) untuk memantau status layanan `/api/health`, uptime proses, trafik endpoint 24 jam, tren error server/klien 7 hari, kapasitas PostgreSQL (`get_database_size_bytes()`), penggunaan R2, dan kuota Gemini AI harian (termasuk `semantic_search` & `wellbeing_insight`).
- Skenario pengujian E2E lengkap didokumentasikan pada [`docs/e2e-checklist.md`](docs/e2e-checklist.md) (status: `manual`, tanpa instalasi Playwright pada container).

---

## 9. Load Testing Baseline, Gamification 2.0 & Student Wellbeing Tracker

Jalankan migrasi additive berikut di **Supabase SQL Editor** setelah migrasi sebelumnya:
- `supabase/migrations/20261214_phase10_gamification_wellbeing.sql` (tabel `badges`, `student_badges`, `quests`, `student_quests`, `point_transactions`, `wellbeing_checkins`, RLS ketat, serta RPC `get_wellbeing_aggregates(p_days, p_class_id)`).

### A. Native Load Testing (`scripts/load-test.mjs` — Tanpa Dependency)
- Menjalankan 100 request paralel dalam 10 gelombang selama ~10 detik terhadap `/api/health`, `/`, dan `/api/v1/students` dengan pengukuran latensi `p50`, `p95`, `p99`, `Max`, serta persentase error:
  ```bash
  # Terhadap server lokal (otomatis membuat API key demo sementara):
  node scripts/load-test.mjs --auto-demo-key
  # Atau terhadap target & API key tertentu:
  TEST_API_KEY="ec_..." node scripts/load-test.mjs --url https://sekolah.toikzakiyudin.my.id
  ```
- **Batasan Penting**: Skrip ini hanya berfungsi sebagai *smoke baseline* latensi ringan menggunakan `fetch` native Node.js, **bukan pengganti** alat uji beban terdistribusi seperti `k6` atau `Artillery` (tidak mensimulasikan koneksi HTTP/2 ribuan user bersamaan, skenario think-time kompleks, ataupun pengujian saturasi CPU/DB jangka panjang).

### B. Advanced Gamification 2.0 (`/dashboard/siswa/gamifikasi`, `/dashboard/wali/gamifikasi`, `/dashboard/admin/gamifikasi`)
- **Rule-Based Engine (`POST /api/gamification/evaluate`)**: Mengevaluasi `attendance_pct`, `avg_grade`, `books_read`, `cbt_completed`, `submit_assignments`, dan `prestasi_count` secara deterministik tanpa double-award (deduplikasi unik `(student_id, badge_id)` serta progres `student_quests`).
- **Notifikasi & Selebrasi**: Badge yang baru diperoleh otomatis tampil di `NotificationBell` (terdeduplikasi) dan memicu modal selebrasi **sekali per badge** (`localStorage`).

### C. Student Wellbeing Tracker (`/dashboard/siswa/wellbeing`, `/dashboard/bk/wellbeing`, `/dashboard/kepsek/wellbeing`)
- **Privasi Ketat Default**: Check-in siswa selalu berstatus **pribadi** (`is_private = true`) dan tidak pernah dibagikan otomatis. Siswa dapat mengaktifkan/menonaktifkan opsi *"Bagikan ke Guru BK"* per check-in secara eksplisit.
- **Isolasi Data**: `super_admin` dan `kepala_sekolah` hanya dapat melihat agregat anonim (`get_wellbeing_aggregates` / `/api/wellbeing/executive`) tanpa pernah mengakses identitas atau catatan pribadi siswa. `guru_bk` menerima agregat per kelas, deteksi dini anomali proaktif rule-based, catatan siswa yang dibagikan sukarela (`is_private = false`), serta tombol opsional **Generate Insight Wellbeing** (Gemini rate-limited berbasis metrik agregat anonim saja).

---

## 10. Budget & Expense Management (Modul 9) dan Collaborative Documents (Modul 10)

Jalankan migrasi additive berikut di **Supabase SQL Editor** setelah migrasi sebelumnya:
- `supabase/migrations/20261215_phase10_budget_collab.sql` (tabel `budget_categories`, `budgets`, `expenses`, `collab_documents`, `collab_presence`, indeks, serta policy RLS ketat).

### A. Budget & Expense Management (`/dashboard/admin/anggaran` & `/dashboard/kepsek/anggaran`)
- **Pemisahan Wewenang**:
  - `super_admin`: CRUD kategori induk-anak (`budget_categories`), input pagu anggaran tahunan/bulanan (`budgets`), pencatatan pengajuan pengeluaran + unggah bukti nota ke Cloudflare R2 (`expense_receipt`), serta menandai pengeluaran `approved` menjadi `paid` dengan unggah bukti transfer (`expense_transfer_proof`).
  - `kepala_sekolah`: meninjau pengajuan `pending`, menyetujui (`approved`) atau menolak (`rejected` dengan alasan wajib), serta memantau realisasi vs pagu (`SvgBarChart` & sisa anggaran).
- **Integrasi Pengadaan**: Pengadaan berstatus `received` dapat diajukan menjadi entri pengeluaran oleh `super_admin` dengan memilih kategori anggaran; status awal selalu **`pending`** (tidak pernah otomatis disetujui).

### B. Real-Time Collaborative Documents (`/dashboard/{admin,guru,bk,kepsek}/dokumen`)
- **Akses Staf Eksklusif**: Khusus role `super_admin`, `guru`, `guru_bk`, dan `kepala_sekolah` (`siswa` dan `wali_murid` menerima `HTTP 403`).
- **Mekanisme Sinkronisasi & Batasan**:
  - Menggunakan **Supabase Realtime** (`collab:{doc_id}` broadcast + presence) pada mode Live dan **fallback polling 2 detik** (`/api/collab/documents/:id/presence` & refresh perubahan) yang berjalan di Mode Demo maupun saat koneksi WebSocket tidak tersedia.
  - Menggunakan strategi **Last-Write-Wins (LWW)** dengan deteksi konflik berbasis `updated_at` (menampilkan banner peringatan *"Dokumen diperbarui oleh [Nama]"*) — bukan engine CRDT/OT karakter-per-karakter penuh.
- **Ekspor Terintegrasi**: Mendukung ekspor langsung ke **Surat Resmi** (pratinjau cetak berkop sekolah), **E-Materi** (`materials` + prefill form materi guru), dan **Notulen Rapat**.

---

## 11. Predictive Risk Alerts (Modul 11), Compliance & Data Governance (Modul 12), dan Teacher Certification & PD (Modul 13)

Jalankan migrasi additive berikut di **Supabase SQL Editor** setelah migrasi sebelumnya:
- `supabase/migrations/20261216_phase10_risk_compliance_certifications.sql` (tabel `risk_alerts`, `data_requests`, `retention_policies` + seed default 5 kebijakan, `certifications`, `professional_development`, indeks, serta policy RLS ketat).

### A. Predictive Risk Alerts — Rule-Based, Non-AI (`/dashboard/bk/risk`, `/dashboard/kepsek/risk`, `/dashboard/admin/risk`, `/dashboard/wali/risk`)
- **Evaluasi Transparan (`POST /api/risk-alerts/evaluate`)**: Dapat dijalankan oleh `super_admin`, `guru_bk`, `kepala_sekolah`, atau cron terjadwal (`x-cron-secret`) untuk mengevaluasi 5 aturan deterministik (`attendance`, `academic`, `financial`, `wellbeing` tanpa membuka catatan pribadi, dan `discipline`).
- **Deduplikasi Otomatis**: Peringatan aktif (`open` / `acknowledged`) pada pasangan `(student_id, risk_type)` diperbarui secara in-place sehingga tidak menciptakan duplikasi.
- **Pemisahan Akses & Privasi**:
  - `guru_bk` & `kepala_sekolah`: tindak lanjut (**Acknowledge**, **Resolve** + catatan, **Dismiss**, **Assign**), serta dashboard eksekutif Top 10 siswa berisiko dan tren 30 hari di Kepala Sekolah.
  - `super_admin`: **strictly read-only** (`/dashboard/admin/risk`, mutasi via `PATCH` ditolak `HTTP 403`).
  - `wali_murid` & `siswa`: hanya menerima subset tersanitasi berupa panduan suportif orang tua tanpa indikator internal atau catatan konseling.

### B. Compliance & Data Governance (`/dashboard/admin/compliance` & [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md))
- **Audit Log Viewer & Export CSV**: Filter lintas aktor, entitas, dan rentang tanggal dengan ekspor CSV (`papaparse`).
- **Retention Manager**: Pengelolaan masa retensi tabel (`audit_logs`, `copilot_messages`, `notifications_read`, `live_quiz_answers`, `comments`) serta eksekusi manual/cron (`POST /api/admin/compliance/retention/run`).
- **Data Requests (GDPR-lite)**: Pengajuan dan pemrosesan permintaan `access`, `portability` (otomatis membuat bundel JSON di R2 / preview store dengan tautan unduhan bertanda tangan), `rectify`, serta `delete` (anonimisasi PII profil).

### C. Teacher Certification & Professional Development (`/dashboard/admin/certifications`, `/dashboard/guru/pd`, `/dashboard/kepsek/teacher-development`)
- **Matriks & Pengingat Kedaluwarsa 30 Hari**: Penandaan visual `Kedaluwarsa` (merah), `Berakhir <= 30 hari` (kuning), dan `Aktif` (hijau), disertai notifikasi otomatis pada `NotificationBell` bagi `guru`, `guru_bk`, dan `super_admin`.
- **Alur Verifikasi Guru → Admin TU**: Guru dapat mengajukan sertifikasi baru atau catatan PD + unggah berkas ke R2 (`certification_doc` / `pd_doc`) dengan status awal `pending`, lalu disetujui/ditolak oleh `super_admin`.
- **Ringkasan Eksekutif**: Kepala Sekolah memantau daftar sertifikasi kedaluwarsa/segera berakhir serta akumulasi **Total Jam PD Tahun Ini** per guru.



---

## 12. Multi-Language Content (Modul 14), Reliability & Compliance (Modul 15), dan Production Freeze (2026-12-10)

Jalankan migrasi additive ke-10 di **Supabase SQL Editor** setelah migrasi sebelumnya:
- `supabase/migrations/20261217_phase10_translations_consents.sql` (tabel `content_translations` untuk dukungan konten `id`/`en` dan `user_consents` untuk persetujuan eksplisit pengguna).

### A. Multi-Language Content (`ID` / `EN`)
- Toggle bahasa `ID` / `EN` di header dashboard & Landing Page menyimpan preferensi di `localStorage` (`educore-locale`).
- Pengelola **Pengumuman** (`/dashboard/admin/pengumuman`, `/dashboard/kepsek/pengumuman`) dan **E-Materi** (`/dashboard/guru/materi`) memiliki tab Bahasa Indonesia (default) dan English (`EN`) lengkap dengan tombol **Terjemahkan dengan AI** (`POST /api/translations/ai-draft`) yang menyimpan hasil sebagai `draft` untuk ditinjau sebelum diterbitkan (`status = 'published'`).

### B. Reliability, Security & Compliance Upgrade
- **Security Headers & Graceful Shutdown**: Server Express menerapkan header `Content-Security-Policy` ketat (tanpa `'unsafe-eval'`), serta `server.ts` menangani `SIGTERM`/`SIGINT` dengan menunggu `flushWebhookQueue(5000)` sebelum proses berhenti.
- **Circuit Breakers & Observability**: `/api/health` dan `/dashboard/admin/health` memantau status circuit breaker layanan eksternal (`gemini`, `r2`, `webhooks`), jumlah migrasi (`10`), serta statistik keberhasilan webhook 24 jam (dengan peringatan otomatis di `/dashboard/admin/webhooks` dan `NotificationBell` bila tingkat keberhasilan `< 80%`).
- **Halaman Hukum & Persetujuan Wellbeing**: Halaman publik `/privasi` dan `/syarat` tersedia dari Landing Page maupun Login Page. Siswa wajib memberikan persetujuan eksplisit (`wellbeing_tracker` di `POST /api/consents`) sebelum mengisi check-in harian.

### C. Pengujian & Dokumentasi Lengkap
- Jalankan seluruh 19 test otomatis unit & integrasi API via Vitest:
  ```bash
  npm run test
  ```
- Dokumentasi lengkap tersedia di:
  - [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
  - [`docs/SECURITY.md`](docs/SECURITY.md)
  - [`docs/DEVELOPER_API.md`](docs/DEVELOPER_API.md)
  - [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md)
  - [`docs/RUNBOOK.md`](docs/RUNBOOK.md)
  - [`docs/CHANGELOG.md`](docs/CHANGELOG.md)
  - [`docs/testing-checklist.md`](docs/testing-checklist.md)
  - [`docs/e2e-checklist.md`](docs/e2e-checklist.md)
