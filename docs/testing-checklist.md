# NexusCampus SIM — Automated & Manual Testing Checklist

Dokumen ini merangkum cakupan pengujian otomatis (`Vitest`) serta daftar periksa regresi sebelum **Production Freeze**.

---

## 1. Test Suite Otomatis (`npm run test`)

Jalankan seluruh unit test dan integration test API tanpa ketergantungan eksternal (berjalan deterministik terhadap `createApiApp()` di Mode Demo):

```bash
npm run test
```

### A. Unit Tests (`tests/unit/domain.test.ts`)
- **Datetime WIB (`src/lib/datetime.ts`)**: konversi `Asia/Jakarta`, aritmatika `addDaysWIBIso`, dan `daysDiffWIB` bebas drift timezone.
- **Keuangan & Mata Uang (`src/lib/currency.ts`)**: `formatRupiah`, `parseRupiah`, `calculateLateFee` (cap maksimum), dan `calculateInstallmentRemaining`.
- **Penilaian (`src/lib/grading.ts`)**: formula bobot `0.30 × Tugas + 0.30 × UTS + 0.40 × UAS` serta konversi predikat A/B/C/D.
- **Gamifikasi (`src/lib/gamification.ts`)**: evaluasi progres kriteria badge & perhitungan tier level siswa.
- **RBAC & Permissions (`src/lib/permissions.ts`)**: isolasi prefix route per role dan validasi API key scopes.
- **Validasi Skema (`src/lib/schemas.ts`)**: validasi input API key, webhook, expense, content translation, dan user consent.
- **Kriptografi & Keamanan (`src/lib/security.ts`)**: redaksi PII (`maskPii`), SHA-256 timing-safe (`verifySha256ConstantTime`), signature HMAC webhook (`verifyWebhookSignature`), dan enkripsi/dekripsi biner `ECBK1` AES-256-GCM.
- **Mesin Risiko Non-AI (`src/lib/riskRules.ts`)**: aturan `attendance`, `academic`, `financial`, `discipline`, serta isolasi ketat bahwa check-in `is_private = true` **tidak pernah** memicu peringatan risiko.
- **Kalender ICS (`src/lib/ics.ts`)**: escaping teks RFC 5545 dan durasi eksklusif `DTEND`.
- **Circuit Breaker (`src/lib/resilience.ts`)**: transisi `closed` → `open` setelah 5 kegagalan beruntun → penolakan `CircuitOpenError` selama cooldown → `half-open` → `closed` saat probe sukses.

### B. API Integration Tests (`tests/integration/api.test.ts`)
- `GET /api/health`: memverifikasi status `ok`, `migrations_count: 10`, metrik `api_keys`, `webhooks`, `circuit_breakers`, serta header `Content-Security-Policy` tanpa `'unsafe-eval'`.
- `GET /api/v1/students`: memverifikasi `401` tanpa token, `403` scope tidak sesuai, `200` dengan header `X-RateLimit-*`, `429` saat melampaui batas jam, serta penolakan setelah key dicabut (`is_active: false`).
- `POST /api/admin/webhooks`: penolakan SSRF (`169.254.169.254` → `400`), statistik 24 jam, dan verifikasi signature HMAC.
- `POST /api/admin/backup/create`: penolakan non-admin (`403`) dan pembuatan snapshot 16 tabel + `.zip` + checksum SHA-256 (`201`).
- `POST /api/risk-alerts/evaluate` & `POST /api/gamification/evaluate`: idempotensi eksekusi berulang (`0` duplikasi) dan status strictly read-only bagi `super_admin` pada mutasi `PATCH /api/risk-alerts/:id` (`403`).
- `POST /api/admin/compliance/retention/run`: proteksi admin & eksekusi retensi tabel.
- `POST /api/embeddings/generate`: batas rate limit 10 permintaan/jam (`429` pada ke-11).
- `PUT/GET /api/translations`, `POST /api/translations/ai-draft`, dan `GET/POST /api/consents`.

---

## 2. Regresi Kritis & Manual Sign-Off Checklist
- [x] **CBT Reset Non-Destruktif**: reset attempt menghapus `cbt_answers` dan mereset skor/pelanggaran di baris `cbt_attempts` tanpa menghapus ID attempt.
- [x] **Kuitansi Zero-PII**: `/verify/:receipt_code` tidak pernah menampilkan NIK, NISN, alamat, atau nomor telepon siswa.
- [x] **Tiket Konseling Anonim**: tiket `konseling` / `is_anonymous = true` tersembunyi dari TU, Developer API, Semantic Index, dan payload eksternal webhook.
- [x] **TypeScript & Build Gate**: `npm run lint` (`tsc --noEmit`) dan `npm run build` lulus tanpa error, serta `dist/assets/*.js` bebas rahasia server.
