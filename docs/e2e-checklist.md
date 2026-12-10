# EduCore SIM — Manual E2E Verification Checklist (`manual`)

> **Status Otomasi (Modul 6A):** `manual` (Menunggu konfirmasi penambahan `@playwright/test` ke `devDependencies` untuk otomatisasi `tests/e2e/*.spec.ts`).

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

## 6. Global Search 2.0, API Ecosystem, Webhooks, Backup & Observability
- [ ] **Search 2.0**: Tekan `Ctrl+K` / `⌘K` -> ketik nama siswa/tagihan/aset -> hasil terkelompok muncul -> klik "Lihat semua hasil" menuju `/search?q=...`.
- [ ] **Developer API**: `/dashboard/admin/api-keys` -> buat key (`ec_...`) -> panggil `GET /api/v1/students` dengan `Authorization: Bearer ec_...` -> `HTTP 200` dengan header `X-RateLimit-*` dan tercatat di log.
- [ ] **Webhooks + Proteksi SSRF**: `/dashboard/admin/webhooks`:
  - [ ] Percobaan mendaftarkan `http://localhost:3000/hook` atau `http://169.254.169.254/latest/meta-data` ditolak `HTTP 400`.
  - [ ] Webhook URL publik tersimpan, secret ditampilkan satu kali, klik **Test** menghasilkan baris di `Riwayat Pengiriman` beserta signature `X-EduCore-Signature: sha256=...`.
- [ ] **Backup & Disaster Recovery**: `/dashboard/admin/backup` -> klik **Buat Backup Sekarang** -> snapshot baru dengan 16 file CSV & checksum SHA-256 muncul -> klik **Unduh** pada salah satu tabel berhasil mengunduh file.
- [ ] **Observability Dashboard**: `/dashboard/admin/health` -> menampilkan status `/api/health`, uptime server, grafik batang trafik endpoint 24 jam, grafik garis error rate 7 hari, ukuran database/R2, dan kuota Gemini harian.

---

## Catatan Cakupan Modul
Alur opsional PPDB online dan kantin/dompet digital (`wallet`) merupakan modul ekspansi Tahap 7–8 yang belum termasuk pada basis kode rilis saat ini; event webhook `ppdb.accepted` telah disiapkan pada skema & UI agar siap dipakai saat modul PPDB diaktifkan.
