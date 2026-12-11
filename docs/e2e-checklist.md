# NexusCampus SIM — Manual E2E Verification Checklist (`manual`)

> **Status Otomasi (Modul 6A):** `manual` (Sesuai keputusan arsitektur, `@playwright/test` tidak diinstal di container; seluruh pengujian E2E terdokumentasi di checklist ini hingga Production Freeze).

Checklist ini memverifikasi seluruh alur kritis end-to-end baik pada **Mode Demo 1-Klik** maupun **Live Supabase**.

---

## 1. Autentikasi 6 Role & RBAC Isolation
- [ ] **Login Mode Demo (Tata Usaha / Super Admin)**: Masuk via kartu **Tata Usaha (TU)** di `/login` -> redirect ke `/dashboard/admin`, banner *"Mode Demo — perubahan tidak disimpan"* tampil.
- [ ] **Login Mode Demo (Wali Murid via Tab Wali)**: Tab *Wali Murid*, NISN `0094812301`, PIN `123456` -> redirect ke `/dashboard/wali`.
- [ ] **Guard Role**: Saat login sebagai `siswa`, akses manual ke `/dashboard/admin`, `/dashboard/admin/webhooks`, `/dashboard/admin/backup`, `/dashboard/admin/health` otomatis diarahkan ke `/dashboard/siswa`.
- [ ] **Endpoint Admin Guard**: Request tanpa token atau token non-`super_admin` ke `/api/admin/webhooks`, `/api/admin/backups`, `/api/admin/observability` mengembalikan `HTTP 403`.

## 2. Alur Akademik (Presensi, Jadwal, Nilai & Rapor)
- [ ] **Presensi Guru**: Login sebagai `guru` -> `/dashboard/guru/presensi` -> tandai `hadir` / `izin` + catatan -> simpan -> ekspor CSV terunduh.
- [ ] **Penilaian Batch & Rapor Print**: `/dashboard/guru/nilai` -> ubah skor Tugas/UTS/UAS -> simpan (`POST /api/grades/upsert`) -> buka `/dashboard/siswa/rapor/print` sebagai `siswa` -> nilai akhir `0.3*Tugas + 0.3*UTS + 0.4*UAS` dan tanda tangan tampil rapi.

## 3. Alur CBT Online & Anti-Cheat
- [ ] **Kelola Ujian Guru**: `/dashboard/guru/cbt` -> pastikan ujian punya >= 1 soal -> publish ujian (`PATCH /api/cbt/exams/:id` memicu event webhook `result.published`).
- [ ] **Pengerjaan Siswa**: Login sebagai `siswa` -> `/dashboard/siswa/cbt` -> mulai ujian -> simulasi `visibilitychange` (pindah tab) menambah counter pelanggaran -> kumpulkan jawaban -> skor terhitung di server dan muncul di `/dashboard/guru/cbt/:examId/hasil`.

## 4. Alur Keuangan SPP & Kuitansi QR
- [ ] **Unggah Bukti Wali Murid**: Login sebagai `wali_murid` -> `/dashboard/wali/tagihan` -> unggah bukti transfer JPG/PNG (`<= 2 MB`) -> status berubah ke `pending_verification`.
- [ ] **Verifikasi TU**: Login sebagai `super_admin` -> `/dashboard/admin/keuangan` -> Setujui tagihan (`POST /api/invoices/:id/verify` dengan `decision: "approve"`) -> `receipt_code` diterbitkan & event webhook `invoice.paid` dipicu.
- [ ] **Verifikasi Kuitansi Publik Zero-PII**: Buka `/verify/:receipt_code` di jendela anonim/logout -> status `PAID` & nama siswa tersamarkan (tanpa kebocoran NIK/NISN/kontak).

## 5. Tiket Layanan & Isolasi Tiket Konseling Anonim (Privasi Kritis)
- [ ] **Pengiriman Tiket Anonim**: Login sebagai `siswa` -> `/dashboard/siswa/tiket` -> aktifkan mode **Konseling Anonim** -> isi judul/deskripsi -> kirim (`POST /api/tickets/anonymous`).
- [ ] **Isolasi Role**:
  - [ ] Login sebagai `guru_bk` -> `/dashboard/bk/tiket` -> tiket konseling anonim **terlihat** untuk ditangani, kolom pengirim tetap `Anonim`.
  - [ ] Login sebagai `super_admin` -> `/dashboard/admin/tiket-sarpras` -> tiket konseling **TIDAK terlihat** (hanya tiket sarpras/peminjaman).
  - [ ] Panggil `GET /api/v1/tickets` dengan API key valid (`read:tickets`) -> tiket `konseling` dan `is_anonymous = true` **TIDAK pernah dikembalikan**.
  - [ ] Periksa payload `webhook_deliveries` untuk event `ticket.created` pada tiket anonim -> hanya memuat `ticket_id`, `ticket_type`, `urgency`, `is_anonymous: true` (tanpa judul/isi curhat).

## 6. Global Search 2.0, Semantic Search (`pgvector`), API Ecosystem, Webhooks, Backup & Observability
- [ ] **Search 2.0 & Semantic Search (`pgvector`)**: Tekan `Ctrl+K` / `⌘K` -> ketik nama siswa/tagihan/aset -> hasil terkelompok muncul -> aktifkan toggle **Pencarian cerdas** -> cek `/search?q=...&semantic=1`.
  - [ ] Login sebagai `super_admin` -> klik **Indeks Ulang Semantik** (`POST /api/search/reindex`) -> mengindeks pengumuman, materi, buku, aset, dan tiket non-konseling.
  - [ ] Verifikasi tiket `konseling` dan `is_anonymous = true` tidak pernah masuk tabel `public.embeddings` dan tidak muncul pada hasil semantik role non-`guru_bk`.
- [ ] **Developer API**: `/dashboard/admin/api-keys` -> buat key (`ec_...`) -> panggil `GET /api/v1/students` dengan `Authorization: Bearer ec_...` -> `HTTP 200` dengan header `X-RateLimit-*` dan tercatat di log.
- [ ] **Webhooks + Proteksi SSRF (Vercel Serverless Retry)**: `/dashboard/admin/webhooks`:
  - [ ] Percobaan mendaftarkan `http://localhost:3000/hook` atau `http://169.254.169.254/latest/meta-data` ditolak `HTTP 400`.
  - [ ] Webhook URL publik tersimpan, secret ditampilkan satu kali, klik **Test** menghasilkan baris di `Riwayat Pengiriman` beserta signature `X-EduCore-Signature: sha256=...` (retry backoff in-process tanpa BullMQ/Redis agar kompatibel dengan Vercel serverless).
- [ ] **Backup `.zip` Bundling & Disaster Recovery**: `/dashboard/admin/backup` -> klik **Buat Backup Sekarang** -> snapshot baru dengan 16 file CSV + 1 arsip `.zip` & checksum SHA-256 muncul:
  - [ ] Klik **Unduh Semua (.zip)** (`GET /api/admin/backup/:id/download-url`) mengunduh file arsip valid berisi 16 `.csv` + `manifest.json` (atau `.zip.enc` bila `BACKUP_ENCRYPTION_KEY` aktif).
  - [ ] Klik **Unduh** pada salah satu tabel tetap mengunduh CSV tabel spesifik.
- [ ] **Observability Dashboard**: `/dashboard/admin/health` -> menampilkan status `/api/health`, uptime server, grafik batang trafik endpoint 24 jam, grafik garis error rate 7 hari, ukuran database/R2, dan kuota Gemini harian (termasuk `semantic_search`).

---

## 7. Production Freeze Verification Sign-Off
- [x] Seluruh migrasi additive (`20261208` s.d. `20261215_phase10_budget_collab.sql`) tervalidasi tanpa `DROP`, `RENAME`, atau perubahan skema 12 tabel inti.
- [x] Build production (`npm run build`), type-check (`tsc --noEmit`), dan lint lulus tanpa error.
- [x] Rahasia server (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_SECRET_ACCESS_KEY`, `TURNSTILE_SECRET_KEY`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_CRON_SECRET`) tidak memiliki prefix `VITE_`.
- [x] Mode Demo 1-Klik & Live Supabase berjalan mulus untuk semua 6 role tanpa ketergantungan pada worker eksternal (Redis/BullMQ) atau Playwright runtime.

## 8. Load Testing (6B), Gamification 2.0 (Modul 7) & Wellbeing Tracker (Modul 8)
- [ ] **Load Test Baseline (`scripts/load-test.mjs`)**: Jalankan `node scripts/load-test.mjs --auto-demo-key` -> menghasilkan tabel `p50 / p95 / p99 / Max / Err%` untuk `/api/health`, `/`, dan `/api/v1/students` dengan `0%` error rate.
- [ ] **Gamification 2.0**:
  - [ ] Login `super_admin` -> `/dashboard/admin/gamifikasi` -> tambah badge/quest -> klik **Evaluasi Aturan Sekarang** (`POST /api/gamification/evaluate`) -> badge & poin bertambah tanpa duplikasi bila dijalankan ulang.
  - [ ] Login `siswa` -> `/dashboard/siswa/gamifikasi` -> modal selebrasi muncul sekali per badge baru (`localStorage`), notifikasi terdeduplikasi muncul di lonceng, leaderboard & riwayat poin akurat.
  - [ ] Login `wali_murid` -> `/dashboard/wali/gamifikasi` -> hanya menampilkan badge, quest & poin anak tertaut.
- [ ] **Wellbeing Tracker (Privasi & Deteksi Dini)**:
  - [ ] Login `siswa` -> `/dashboard/siswa/wellbeing` -> simpan check-in default -> pastikan `is_private = true` (tidak auto-share). Toggle share untuk menguji `is_private = false`.
  - [ ] Login `guru_bk` -> `/dashboard/bk/wellbeing` -> lihat agregat per kelas, alert anomali proaktif rule-based, dan pastikan HANYA check-in `is_private = false` yang muncul di tabel catatan. Uji tombol **Generate Insight Wellbeing**.
  - [ ] Login `kepala_sekolah` -> `/dashboard/kepsek/wellbeing` (dan ringkasan di `/dashboard/kepsek`) -> hanya menampilkan agregat & jumlah anomali tanpa PII/catatan pribadi. Request langsung ke `/api/wellbeing/bk` oleh non-`guru_bk` ditolak `HTTP 403`.

## 9. Budget & Expense Management (Modul 9) & Collaborative Documents (Modul 10)
- [ ] **Budget & Expense Management (`super_admin` & `kepala_sekolah`)**:
  - [ ] Login `super_admin` -> `/dashboard/admin/anggaran` -> buat sub-kategori & atur pagu tahunan -> catat pengeluaran + lampirkan nota -> pastikan status awal **`pending`**.
  - [ ] Uji pengajuan dari item **Pengadaan Diterima** -> pastikan status awal tetap **`pending`** (tidak otomatis disetujui).
  - [ ] Verifikasi `super_admin` ditolak `HTTP 403` bila memanggil `POST /api/budget/expenses/:id/review`.
  - [ ] Login `kepala_sekolah` -> `/dashboard/kepsek/anggaran` -> tolak satu pengajuan (wajib isi alasan) dan setujui pengajuan lain (`approved`).
  - [ ] Login `super_admin` -> tandai pengeluaran `approved` menjadi **`paid`** (`Tandai Dibayar`) + lampirkan bukti transfer -> grafik & sisa anggaran terbarui otomatis.
- [ ] **Real-Time Collaborative Documents (`super_admin`, `guru`, `guru_bk`, `kepala_sekolah`)**:
  - [ ] Login `siswa` atau `wali_murid` -> pastikan menu tidak muncul, URL `/dashboard/admin/dokumen` ter-redirect, dan API `/api/collab/documents` mengembalikan `HTTP 403`.
  - [ ] Login `guru` -> `/dashboard/guru/dokumen` -> buat dokumen baru, bagikan ke `guru_bk`, uji toggle **hanya-baca** (`is_readonly = true` menolak edit kolaborator dengan `HTTP 403`).
  - [ ] Buka dokumen yang sama di 2 sesi staf -> presence aktif terdeteksi (via Realtime / polling 2s), dan edit bersamaan menampilkan banner peringatan LWW.
  - [ ] Uji **Ekspor ke Materi**, **Ekspor ke Surat**, dan **Ekspor ke Notulen**.

## 10. Predictive Risk Alerts (Modul 11), Compliance (Modul 12) & Certifications/PD (Modul 13)
- [ ] **Predictive Risk Alerts**:
  - [ ] Login `guru_bk` -> `/dashboard/bk/risk` -> klik **Evaluasi Sekarang** -> peringatan baru/terbarui muncul tanpa duplikasi pada pasangan `(student_id, risk_type)`.
  - [ ] Uji aksi **Assign ke saya**, **Acknowledge**, **Resolve** (dengan catatan), dan **Dismiss** pada peringatan siswa.
  - [ ] Login `super_admin` -> `/dashboard/admin/risk` -> verifikasi tampilan **read-only** tanpa tombol aksi dan `PATCH /api/risk-alerts/:id` mengembalikan `HTTP 403`.
  - [ ] Login `kepala_sekolah` -> `/dashboard/kepsek/risk` -> cek **Top 10 Siswa Berisiko** dan grafik tren 30 hari.
  - [ ] Login `wali_murid` -> `/dashboard/wali/risk` -> pastikan hanya menampilkan panduan suportif anak tanpa indikator internal atau catatan wellbeing pribadi.
- [ ] **Compliance & Data Governance**:
  - [ ] Login `super_admin` -> `/dashboard/admin/compliance` -> filter Audit Log dan klik **Export Audit CSV**.
  - [ ] Ubah konfigurasi di **Retention Manager** dan klik **Jalankan Retensi Sekarang**.
  - [ ] Ajukan permintaan **Portability/Access** dan klik **Penuhi** -> tombol **Unduh JSON** menghasilkan file `.json` valid; uji pula **Reject** (wajib alasan) dan **Delete** (anonimisasi PII).
- [ ] **Teacher Certification & Professional Development**:
  - [ ] Login `guru` -> `/dashboard/guru/pd` -> ajukan sertifikasi & jam PD baru (status awal `Menunggu Verifikasi`) dan cek pengingat sertifikat kedaluwarsa/30 hari di `NotificationBell`.
  - [ ] Login `super_admin` -> `/dashboard/admin/certifications` -> setujui pengajuan guru, cek badge merah (`Kedaluwarsa`) & kuning (`Berakhir <= 30h`), serta verifikasi `Total Jam PD Tahun Ini` bertambah di matriks.
  - [ ] Login `kepala_sekolah` -> `/dashboard/kepsek/teacher-development` -> tinjau ringkasan jam PD dan daftar sertifikasi yang membutuhkan perpanjangan.


## 11. Multi-Language Content (Modul 14) & Reliability / Compliance (Modul 15)
- [ ] **Multi-Language Content (ID/EN)**:
  - [ ] Klik toggle **ID / EN** pada header dashboard atau Landing Page (`/`) -> preferensi tersimpan di `localStorage` (`educore-locale`) dan teks antarmuka menyesuaikan.
  - [ ] Login `super_admin` / `kepala_sekolah` -> `/dashboard/admin/pengumuman` atau `/dashboard/guru/materi` -> buka tab **English (EN)** -> klik **Terjemahkan dengan AI** (`POST /api/translations/ai-draft`) -> simpan sebagai draft lalu klik **Review & Terbitkan EN** (`status = 'published'`).
  - [ ] Beralih ke akun `siswa` dengan locale `EN` -> judul & isi pengumuman/materi menampilkan versi EN yang sudah terbit; konten yang masih draft atau belum diterjemahkan fallback aman ke ID.
- [ ] **Circuit Breakers, Rate Limiting & Webhook Monitoring**:
  - [ ] Buka `/dashboard/admin/health` -> pastikan kartu **Circuit Breakers Layanan Eksternal** (`gemini`, `r2`, `webhooks`) dan badge **Skema Migrasi: 10 berkas SQL** tampil akurat.
  - [ ] Buka `/dashboard/admin/webhooks` -> pastikan bar **Statistik 24 Jam** (`Total`, `Terkirim`, `Gagal`, `Success Rate`) tampil; bila tingkat keberhasilan `< 80%` (min 5 pengiriman), alert peringatan muncul di halaman & di `NotificationBell` `super_admin`.
- [ ] **Legal Pages & Wellbeing Consent**:
  - [ ] Akses `/privasi` dan `/syarat` (baik saat logout dari Landing/Login maupun login) -> tampil lengkap tanpa error.
  - [ ] Login `siswa` -> `/dashboard/siswa/wellbeing` -> pastikan formulir check-in meminta konfirmasi **Persetujuan Privasi Wellbeing Tracker** (`POST /api/consents` dengan `consent_type = 'wellbeing_tracker'`) sebelum check-in dapat dikirim.
- [ ] **Security Headers & Graceful Shutdown**:
  - [ ] Periksa response header `GET /api/health` -> memiliki `Content-Security-Policy` (tanpa `'unsafe-eval'`), `X-Frame-Options: SAMEORIGIN`, dan `X-Content-Type-Options: nosniff`.
  - [ ] Verifikasi `SIGTERM` pada server lokal menunggu `flushWebhookQueue` selesai sebelum proses keluar.
