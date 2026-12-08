# RBAC, Arsitektur API & Environment Variables — EduCore SIM

## 1. Matriks Hak Akses CRUD per Role

**Keterangan:** C = Create, R = Read, U = Update, D = Delete, `—` = tidak ada akses, `R*` = read terbatas (miliknya / anaknya / kelasnya), `R**` = read publik terbatas (halaman verifikasi).

| Tabel / Modul | Super Admin / TU | Guru | Guru BK | Siswa | Wali Murid | Kepala Sekolah |
|---|---|---|---|---|---|---|
| `profiles` | R (semua) | R (diri) | R (diri) | R (diri) | R (diri) | R (diri) |
| `classes` | C R U D | R | R | — | R* (kelas anak) | R |
| `students` | C R U D | R* (kelasnya) | R* (kelas BK) | R* (diri) | R* (anak) | R |
| `attendances` | C R U D | C R U* (wali kelas) | R* (kelas BK) | R* (diri) | R* (anak) | R (agregat) |
| `invoices` | C R U D | — | — | R* (diri) | R* + U* (unggah bukti) | R (agregat) |
| `cbt_exams` | R | C R U D (miliknya) | R | R* (published, kelasnya) | — | R |
| `cbt_questions` | R | C R U D (ujiannya) | — | R* (saat attempt) | — | — |
| `cbt_attempts` | R | R (ujiannya) | — | C R U* (miliknya) | — | R (agregat) |
| `cbt_answers` | — | R (ujiannya) | — | C R U* (miliknya) | — | — |
| `service_tickets` (sarpras/peminjaman) | C R U D | C R* (diri) | — | C R* (diri) | — | R (agregat) |
| `service_tickets` (konseling) | — | — | C R U D (semua) | C R* (diri/anonim) | — | — |
| `ai_briefings` | R | — | — | — | — | C R |
| `audit_logs` | R | — | — | — | — | — |

**Prinsip RBAC:** RLS adalah penegak utama di database; middleware Next.js (`middleware.ts`) melakukan pemeriksaan role di edge untuk **routing** (mengarahkan user ke dashboard role yang tepat), tetapi keputusan otorisasi data tetap di RLS. Dengan begitu, bahkan jika ada bug di UI, query langsung ke Supabase tetap gagal jika melanggar policy.

---

## 2. Spesifikasi Endpoint API Next.js

Semua endpoint adalah **Route Handlers** (`app/api/.../route.ts`). Setiap handler privileged memverifikasi sesi dengan `supabase.auth.getUser()` dan role dari `profiles` sebelum eksekusi. Panggilan Gemini **hanya** terjadi di server; `GEMINI_API_KEY` tidak pernah mencapai client[reference:2].

### 2.1 `POST /api/auth/parent` — Login Wali Murid (NISN + PIN)

**Akses:** publik (dilindungi Turnstile).  
**Alur:** Terima `nisn` + `pin` → verifikasi Turnstile via Siteverify API **server-side**[reference:3] → cari siswa berdasarkan `nisn` → bandingkan `pin_hash` (disimpan di tabel privat `parent_credentials` atau di `profiles.phone` sebagai faktor tambahan; untuk kesederhanaan, PIN disimpan sebagai hash di kolom `pin_hash` pada tabel privat `parent_access`) → buat sesi Supabase Auth untuk profile wali terkait (atau kembalikan custom token) → response berisi `access_token` dan `role`.

**Request:**
```json
{ "nisn": "1234567890", "pin": "123456", "turnstile_token": "..." }