# Changelog — NexusCampus SIM

## [Chunk Load Error Fix] — 2026-12-18
- `lazyWithRetry`: retry + auto-reload sekali saat chunk load error (anti-loop via sessionStorage).
- `ErrorBoundary`: deteksi `ChunkLoadError` + UI "Muat Ulang Halaman".
- `vercel.json`: exclude `/assets/*` dari SPA fallback + `Cache-Control` headers (assets immutable, HTML must-revalidate).
- `src/lib/supabase/url.ts`: resolver URL Supabase tersanitasi + fallback berurutan + diagnostik alasan penolakan.

## [Production Freeze — 2026-12-10] (Tahap 9 & Tahap 10 Lengkap)
- **Modul 15 — Reliability, Security & Compliance Upgrade**:
  - Header `Content-Security-Policy` aktif pada server Express tanpa `'unsafe-eval'`.
  - Graceful shutdown (`SIGTERM` / `SIGINT`) di `server.ts` dengan `flushWebhookQueue(5000)`.
  - Rate limiter geser ketat pada endpoint berat (`/api/embeddings/generate`, `/api/admin/backup/*`, `/api/gamification/evaluate`, `/api/risk-alerts/evaluate`, `/api/admin/compliance/retention/run`, `/api/translations/ai-draft`).
  - Pemantauan `circuitBreakers` dan `migrationsCount` di `/api/health` + `/dashboard/admin/health`.
  - Monitoring success rate webhook 24 jam + alert `< 80%` di `/dashboard/admin/webhooks` dan `NotificationBell`.
  - Halaman legal publik (`/privasi`, `/syarat`) serta persetujuan eksplisit `wellbeing_tracker` (`POST /api/consents`) sebelum check-in siswa.
  - Pencatatan audit `DOWNLOAD_COMPLIANCE_EXPORT` untuk unduhan portabilitas data.
- **Modul 14 — Multi-Language Content (`ID` / `EN`)**:
  - Migrasi `20261217_phase10_translations_consents.sql` (`content_translations`, `user_consents`).
  - Toggle locale `ID / EN` di header dashboard dan Landing Page, tab editor terjemahan + tombol *"Terjemahkan dengan AI"* (draft -> review & terbitkan) pada Pengumuman & E-Materi.
- **Modul 16 & 17 — Testing Suite, Load Baseline & Dokumentasi Production Freeze**:
  - 19 pengujian otomatis `Vitest` (`tests/unit/domain.test.ts` + `tests/integration/api.test.ts`).
  - Checklist pengujian & E2E manual (`docs/testing-checklist.md`, `docs/e2e-checklist.md`), serta dokumentasi arsitektur, keamanan, Developer API, kepatuhan, dan runbook.

## [Tahap 10 Bagian 1–3] — 2026-12-09
- **Modul 7–13**: Gamification 2.0, Student Wellbeing Tracker (privat default + agregat non-PII), Budget & Expense Management (pemisahan TU vs Kepala Sekolah), Real-Time Collaborative Documents (LWW + ekspor terpadu), Predictive Risk Alerts (rule-based non-AI), Compliance & Data Governance, serta Teacher Certification & PD.

## [Tahap 9] — 2026-12-08
- **Modul 1–6**: Search 2.0 + Semantic Search (`pgvector` + Gemini embedding), Developer API v1 (`/api/v1/*`), Webhooks HMAC + proteksi SSRF, Backup `.zip` + AES-256-GCM, dan Dashboard Observability.
