# EduCore SIM

Sistem Informasi Manajemen Sekolah terpadu berbasis **React + Vite + TypeScript + Tailwind CSS + Express + Supabase PostgreSQL** dengan dukungan 6 role (`super_admin`, `guru`, `guru_bk`, `siswa`, `wali_murid`, `kepala_sekolah`), verifikasi kuitansi SPP publik ber-QR (`/verify/:receipt_code`), ujian CBT anti-cheat ber-timer server, tiket layanan & konseling anonim dengan triase **Gemini AI**, penyimpanan bukti terproteksi **Cloudflare R2**, proteksi bot **Cloudflare Turnstile**, serta **Mode Demo 1-Klik** untuk pengujian instan.

---

## 1. Tech Stack & Struktur Proyek

- **Frontend**: React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router v7, Lucide Icons
- **Backend API**: Express 4 (`src/server/app.ts`) dijalankan via `server.ts` (lokal/dev) dan `api/index.ts` (Vercel Serverless Function)
- **Database & Auth**: Supabase PostgreSQL (12 tabel + RLS) & Supabase Auth
- **Object Storage**: Cloudflare R2 (`@aws-sdk/client-s3` + presigned URLs)
- **AI & Anti-Bot**: Google Gemini (`@google/genai`, default `gemini-2.5-flash`) & Cloudflare Turnstile

---

## 2. Pengaturan Supabase (Database, RLS & Akun Awal)

1. Buat project baru di [Supabase Dashboard](https://supabase.com).
2. Jalankan skema SQL 12 tabel utama (`profiles`, `classes`, `students`, `attendances`, `invoices`, `cbt_exams`, `cbt_questions`, `cbt_attempts`, `cbt_answers`, `service_tickets`, `ai_briefings`, `audit_logs`) beserta enum dan kebijakan **Row Level Security (RLS)** melalui **SQL Editor**.
3. Tambahkan tabel pendamping untuk penyimpanan hash PIN Wali Murid (`scrypt`) agar login `NISN + PIN` berjalan aman di mode live:

```sql
create table if not exists public.parent_access (
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  pin_hash    text not null,
  updated_at  timestamptz not null default now()
);

alter table public.parent_access enable row level security;
-- Akses hanya melalui Service Role Key di backend Express (/api/auth/parent & /api/admin/users)
```

4. **Membuat Super Admin / TU Pertama**:
   - Buka **Authentication → Users → Add User** di Supabase Dashboard, buat akun (mis. `tu@sekolah.my.id`) dan centang *Auto Confirm User*.
   - Salin `User UID`, lalu jalankan di **SQL Editor**:

```sql
insert into public.profiles (id, role, full_name, nip)
values ('<USER_UID_DARI_AUTH>', 'super_admin', 'Kepala Tata Usaha', '198501012010011001');
```

5. Setelah login sebagai `super_admin`, Anda dapat menambahkan akun **Guru**, **Guru BK**, **Siswa**, dan **Wali Murid** (beserta PIN `scrypt` otomatis) langsung dari menu **Master Data Sekolah** di aplikasi.

---

## 3. Mode Demo 1-Klik

Jika variabel `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` belum diisi, atau saat Anda ingin menguji fitur tanpa menulis ke database produksi:
- Klik salah satu dari 6 kartu **Masuk Mode Demo** di halaman `/login`:
  - `Tata Usaha (TU)` (`super_admin`)
  - `Guru / Wali Kelas` (`guru`)
  - `Guru BK` (`guru_bk`)
  - `Siswa` (`siswa`)
  - `Wali Murid` (`wali_murid`) — juga dapat diuji pada tab *Wali Murid* dengan NISN `0094812301` & PIN `123456`
  - `Kepala Sekolah` (`kepala_sekolah`)
- Banner *"Mode Demo — perubahan tidak disimpan"* tampil di atas aplikasi. Seluruh perubahan tetap berada di memori client dan tidak menyentuh Supabase live.

---

## 4. Menjalankan Secara Lokal

```bash
cp .env.example .env
npm install
npm run dev
```

Aplikasi berjalan di `http://localhost:3000`.

---

## 5. Deploy ke Vercel & Environment Variables

Proyek ini sudah dikonfigurasi dengan `vercel.json` dan serverless entrypoint `api/index.ts`.

1. Hubungkan repositori ke **Vercel** (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. Tambahkan seluruh **Environment Variables** berikut di **Vercel Project Settings → Environment Variables**:

| Variabel | Scope | Keterangan |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Public (Client & Server) | Project URL Supabase (`https://xxxx.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Public (Client & Server) | Anon/Publishable key Supabase |
| `VITE_TURNSTILE_SITE_KEY` | Public (Client) | Site key publik Cloudflare Turnstile |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only** | Service role key Supabase (JANGAN pakai prefix `VITE_`) |
| `GEMINI_API_KEY` | **Server-Only** | API key Google Gemini untuk triase tiket & briefing |
| `GEMINI_MODEL` | **Server-Only** | Default: `gemini-2.5-flash` |
| `R2_ACCOUNT_ID` | **Server-Only** | Account ID Cloudflare R2 |
| `R2_ACCESS_KEY_ID` | **Server-Only** | Access Key ID token S3 Cloudflare R2 |
| `R2_SECRET_ACCESS_KEY` | **Server-Only** | Secret Access Key Cloudflare R2 |
| `R2_BUCKET_NAME` | **Server-Only** | Nama bucket R2 (default: `educore-uploads`) |
| `TURNSTILE_SECRET_KEY` | **Server-Only** | Secret key Cloudflare Turnstile untuk verifikasi server |
| `APP_URL` | **Server-Only** | Domain produksi (mis. `https://sim.sekolahanda.my.id`) |

---

## 6. Konfigurasi Cloudflare R2, Turnstile & Domain `.my.id`

### A. Cloudflare R2 (Upload Bukti SPP, Soal CBT & Lampiran Tiket)
1. Buat bucket bernama `educore-uploads` di **Cloudflare Dashboard → R2**.
2. Pada tab **Settings → CORS Policy** bucket tersebut, izinkan `PUT` dan `GET` dari domain aplikasi Anda:
```json
[
  {
    "AllowedOrigins": ["https://sim.sekolahanda.my.id", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```
3. Buat **API Token** dengan izin *Object Read & Write* khusus bucket `educore-uploads`, lalu salin ke `R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY`.

### B. Cloudflare Turnstile
1. Buka **Cloudflare Dashboard → Turnstile → Add Site**.
2. Daftarkan hostname domain `.my.id` Anda (dan `localhost` untuk pengujian lokal).
3. Salin **Site Key** ke `VITE_TURNSTILE_SITE_KEY` dan **Secret Key** ke `TURNSTILE_SECRET_KEY`.

### C. Pengaturan Domain `.my.id` (Cloudflare DNS & Tunnel Opsional)
- **Deploy di Vercel**: Arahkan record DNS di Cloudflare (mis. `CNAME` `sim` → `cname.vercel-dns.com` dengan mode *DNS only* atau *Proxied SSL Full Strict*), lalu tambahkan domain tersebut di **Vercel → Settings → Domains**.
- **Self-Hosting Lokal via Cloudflare Tunnel (Opsional)**:
  ```bash
  cloudflared tunnel create educore-sim
  cloudflared tunnel route dns educore-sim sim.sekolahanda.my.id
  cloudflared tunnel run --url http://localhost:3000 educore-sim
  ```
- Pastikan `APP_URL` diisi dengan URL lengkap `https://sim.sekolahanda.my.id` agar CORS dan QR Code verifikasi kuitansi menggunakan domain resmi sekolah.
