# PRD — EduCore SIM: Sistem Informasi Manajemen Sekolah Terpadu

**Versi:** 1.0  
**Stack:** Next.js (App Router) + TypeScript + Tailwind CSS + Lucide Icons | Supabase (PostgreSQL + Auth + RLS) | Cloudflare R2 | Gemini API (`gemini-2.5-flash`) | Vercel | Cloudflare DNS/Turnstile/Tunnel  
**Domain:** `<nama-sekolah>.domain.my.id`  
**Prinsip:** Lengkap namun zero-bloatware; lima role tanpa kebingungan; AI sebagai asisten dengan human-in-the-loop.

---

## 1. Latar Belakang

Sekolah menengah umumnya mengoperasikan sistem terpisah untuk presensi, keuangan, ujian, dan layanan siswa. Data tersebar, rekonsiliasi manual, dan Kepala Sekolah tidak memiliki satu pandangan operasional. Proyek ini membangun **satu sistem terpadu** yang dapat dijalankan dengan **biaya infrastruktur Rp 0** (di luar domain), menggunakan layanan gratis Supabase, Cloudflare R2, Gemini API, dan Vercel. Fokusnya adalah **modul inti yang benar-benar dipakai harian**, bukan cakupan kurikulum penuh yang sudah ditangani Dapodik/EMIS.

---

## 2. Tujuan

| Tujuan | Ukuran Keberhasilan |
|---|---|
| Menyatukan operasi akademik, keuangan, CBT, dan layanan dalam satu aplikasi | Semua role login ke satu domain; tidak ada ekspor-impor manual antar modul |
| Memberi TU alat operasional yang cepat | Presensi 1-klik per kelas; tagihan massal per periode; validasi bukti bayar dalam < 3 langkah |
| Memberi Guru dan Guru BK alur kerja tanpa friksi | CBT dengan timer server-side dan auto-grading; tiket BK dengan triase AI dan privasi ketat |
| Memberi Wali Murid akses tanpa hambatan | Login NISN + PIN tanpa email/password; kuitansi QR dapat diverifikasi publik |
| Memberi Kepala Sekolah ringkasan actionable | Satu halaman KPI + AI Weekly Briefing satu paragraf |

---

## 3. Matriks Pembagian 5 Role

| Role | Deskripsi | Modul yang Diakses | Batasan Utama |
|---|---|---|---|
| **Super Admin / TU** | Operator harian | Master Data, Keuangan (tagihan + validasi), Tiket Sarpras, Aset Sarpras | Tidak dapat melihat catatan internal konseling BK |
| **Guru** | Mapel / Wali Kelas / Guru BK | Presensi, CBT (bank soal & paket ujian), Tiket BK (khusus Guru BK) | Guru non-BK tidak dapat membuka tiket konseling; Guru BK tidak dapat mengubah tagihan SPP |
| **Siswa** | Peserta didik aktif | Presensi (baca miliknya), CBT (kerjakan), Tiket Sarpras, Tiket BK (anonim tersedia) | Tidak dapat melihat nilai mentah komponen; hanya rekap CBT miliknya |
| **Orang Tua / Wali Murid** | Pendamping siswa | Presensi anak, Kuitansi SPP ber-QR | Login NISN + PIN; tidak dapat mengubah data apa pun |
| **Kepala Sekolah** | Executive, read-only | Dashboard KPI, AI Weekly Briefing, rekap agregat | Read-only di semua tabel; tidak dapat mengedit master data atau memverifikasi pembayaran |

---

## 4. Spesifikasi Fungsional per Modul

### 4.1 Akademik & Presensi

- **TU** mengelola `classes`, `students`, dan relasi `guardian` (wali) ke siswa.
- **Guru / Wali Kelas** membuka halaman presensi satu kelas per tanggal; setiap siswa memiliki status `hadir`, `sakit`, `izin`, atau `alpha`; penyimpanan massal dalam satu transaksi.
- **Siswa** melihat riwayat presensi miliknya; **Wali Murid** melihat riwayat presensi anak yang terhubung melalui `students.guardian_id`.
- Rekap presensi mingguan menjadi salah satu input AI Weekly Briefing.

### 4.2 Keuangan SPP & Kuitansi QR

- TU men-generate tagihan per siswa per bulan (`invoices`) dengan nominal tetap; status awal `unpaid`.
- Wali Murid mengunggah bukti transfer melalui presigned URL R2; status berubah menjadi `pending_verification`.
- TU memverifikasi; jika disetujui, status menjadi `paid`, `receipt_code` di-generate **server-side**, dan kuitansi digital ber-QR dapat diunduh.
- Halaman publik `/verify/[receipt_code]` menampilkan **hanya** nama siswa ter-mask, periode, nominal, dan status — tanpa NISN penuh, tanpa alamat, tanpa data lain.
- Penolakan bukti bayar wajib menyertakan `rejection_reason` pada `invoices`.

### 4.3 CBT Ringan (Computer-Based Test)

- Guru membuat `cbt_exams` dengan durasi, jadwal, dan opsi acak soal.
- Soal disimpan di `cbt_questions` (pilihan ganda A–D, satu jawaban benar, gambar opsional via R2).
- Saat siswa memulai, `cbt_attempts` dibuat dengan `deadline_at` dihitung **server-side** (`started_at + duration_minutes`).
- Timer di klien hanya tampilan; submit setelah `deadline_at` ditolak server.
- Deteksi pindah tab: setiap event `visibilitychange` mengirim `POST` ke endpoint event; server menambah `tab_switch_count` secara atomik. Melebihi `max_tab_switches` → `is_terminated = true`, jawaban yang sudah tersimpan tetap dinilai.
- Auto-grading: setelah submit, server membandingkan `selected_option` dengan `correct_option` dan menyimpan `score` pada attempt.

### 4.4 Layanan Terpadu (Sarpras, Peminjaman, Konseling BK) + AI Triage

- Satu tabel `service_tickets` dengan `ticket_type`: `sarpras`, `peminjaman`, atau `konseling`.
- **Sarpras / Peminjaman**: siswa atau guru mengajukan tiket; TU menindaklanjuti; penolakan wajib `rejection_reason`.
- **Konseling BK**: siswa dapat mengirim **mode anonim** (`is_anonymous = true`, `submitted_by` null atau disamarkan dari Guru BK). Guru BK melihat tiket dengan privasi ketat: `internal_note` hanya untuk Guru BK, tidak pernah terekspos ke role lain.
- **AI Triage**: setiap tiket baru dikirim ke `/api/tickets/triage`; Gemini mengembalikan `urgency` (`normal`, `penting`, `darurat`) dan `ai_summary` objektif. Jika API gagal atau kuota habis, fallback rule-based berbasis kata kunci (`darurat`: "bunuh diri", "kekerasan", "darurat medis"; `penting`: "bullying", "trauma", "tidak bisa tidur"; default `normal`).
- Semua label AI bersifat **saran**; Guru BK/TU dapat mengubah urgensi secara manual.

### 4.5 Executive Dashboard & AI Weekly Briefing

- Halaman Kepala Sekolah menampilkan KPI agregat: persentase kehadiran minggu ini, jumlah tagihan `paid` vs `unpaid`, jumlah tiket `darurat` terbuka, dan tren singkat.
- Tombol **Generate AI Weekly Briefing** memanggil `/api/ai/briefing`; Gemini menerima ringkasan angka (bukan data mentah siswa) dan mengembalikan **satu paragraf** rekomendasi tindakan.
- Briefing disimpan di `ai_briefings` agar dapat dilihat kembali; tidak ada panggilan AI otomatis pada setiap page load.

### 4.6 Mode Demo 1-Klik (khusus Google AI Studio Preview)

- Di halaman login tersedia tombol **"Masuk Mode Demo"** yang mengisi mock session pada state client (tanpa memanggil Supabase Auth).
- Setiap role memiliki tombol demo terpisah (TU, Guru, Guru BK, Siswa, Wali, Kepsek) agar seluruh alur dapat diuji di preview AI Studio sebelum environment Supabase live tersedia.
- Mode Demo **tidak** menulis ke database live; semua mutasi dialihkan ke state in-memory atau di-skip dengan pesan "Mode Demo: perubahan tidak disimpan".

---

## 5. Out-of-Scope (Dibuang Total)

| Fitur | Alasan |
|---|---|
| Algoritma genetika / auto-scheduling penjadwalan | Kompleksitas tinggi, bukan inti operasional harian |
| Penggajian, PPh 21, slip gaji | Di luar domain manajemen sekolah; ditangani sistem keuangan terpisah |
| Forum diskusi terbuka antar siswa | Risiko moderasi dan privasi; tidak diminta |
| E-Rapor kurikulum penuh / deskripsi capaian pembelajaran | Sudah ditangani Dapodik/EMIS; menghindari duplikasi data |
| Payment gateway online (Midtrans/Xendit) | Biaya dan integrasi tidak perlu untuk validasi bukti transfer manual |
| Proctoring webcam / lock browser | CBT ringan; deteksi pindah tab sudah memadai |
| Multi-sekolah / multi-tenant yayasan | Satu instance = satu sekolah |
| Chat real-time / video konseling | Di luar cakupan; tiket asinkron sudah cukup |
| Prediksi dropout / machine learning lanjutan | AI hanya untuk triage dan briefing, bukan prediksi |

---

## 6. Alur Kunci

**Wali Murid — Verifikasi Kuitansi:**  
Login NISN + PIN → daftar tagihan → unggah bukti via presigned URL R2 → status `pending_verification` → TU verifikasi → `receipt_code` dibuat → wali mengunduh kuitansi QR → publik memindai QR ke `/verify/[receipt_code]`.

**Siswa — CBT:**  
Guru publish ujian → siswa buka tautan → `cbt_attempts` dibuat, `deadline_at` server-side → timer klien berjalan → jawaban disimpan periodik → event pindah tab dicatat → submit / deadline → auto-grading → skor tersimpan.

**Siswa — Tiket BK Anonim:**  
Form tanpa identitas → `service_tickets` (`is_anonymous = true`) → `/api/tickets/triage` → `urgency` + `ai_summary` → Guru BK melihat tiket terurut urgensi → tindak lanjut → `internal_note` (tidak terlihat pelapor) → status `closed` dengan `rejection_reason` jika ditolak.