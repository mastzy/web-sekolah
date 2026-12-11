# Developer API v1 & Webhooks — NexusCampus SIM

Dokumentasi integrasi eksternal resmi untuk **NexusCampus SIM** (juga dipublikasikan secara interaktif di rute `/developers` bila diaktifkan di Pengaturan Admin).

---

## 1. Autentikasi & Rate Limiting
- Buat API key pada menu **API Keys & Developer** (`/dashboard/admin/api-keys`, khusus `super_admin`).
- Sertakan header pada setiap request:
  ```http
  Authorization: Bearer ec_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
  ```
- Setiap respons menyertakan header kuota per jam:
  - `X-RateLimit-Limit`
  - `X-RateLimit-Remaining`
  - `X-RateLimit-Reset`
- Melebihi batas menghasilkan `HTTP 429 Too Many Requests`.

## 2. Daftar Endpoint v1 (`GET`)

| Endpoint | Scope Wajib | Catatan Keamanan & Data |
| --- | --- | --- |
| `GET /api/v1/students` | `read:students` | Daftar siswa aktif (`id`, `full_name`, `nisn`, `class_name`, `enrollment_year`, `is_active`). Parameter: `limit` (1–200). |
| `GET /api/v1/classes` | `read:classes` | Daftar kelas & wali kelas. |
| `GET /api/v1/invoices` | `read:invoices` | Tagihan SPP & status pembayaran (tanpa data rekening pribadi). |
| `GET /api/v1/attendance` | `read:attendance` | Rekap presensi harian siswa per tanggal/status. |
| `GET /api/v1/tickets` | `read:tickets` | Hanya tiket layanan non-sensitif (`sarpras`, `peminjaman`, dll.). Tiket `konseling` dan `is_anonymous = true` **tidak pernah diekspos**. |

## 3. Verifikasi Signature Webhook

Setiap pengiriman webhook mengirim header `X-EduCore-Signature` berformat `sha256=<hex_hmac>`.

```js
import crypto from 'node:crypto';

export function verifyEduCoreWebhook(rawBody, signatureHeader, secret) {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signatureHeader || '').trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

Event tersedia: `invoice.paid`, `student.created`, `ticket.created`, `ppdb.accepted`, `result.published`.
