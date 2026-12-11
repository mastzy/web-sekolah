# EduCore SIM — Audit, Bug-Fix & Production Hardening Plan (Fase 0–5)

This plan covers a complete technical audit, runtime hardening, and Vercel production-readiness upgrade for the existing **EduCore SIM** application without breaking any working Mode Demo or business module flows. Every database table, enum, and role stays 100% aligned with your 12-table PostgreSQL schema and 6-role RBAC architecture.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Confirmed decisions from clarification are locked in below. Review the Fase 0 audit findings and hardening approach before clicking **Proceed**.

- **Confirmed Decision 1 (`VITE_*` Environment Standardization)**: Standardize all browser-exposed public environment variables exclusively to `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_TURNSTILE_SITE_KEY` across the Vite config, client modules, and `.env.example` (removing `NEXT_PUBLIC_*` exposure from client bundles). Private secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_*`, `TURNSTILE_SECRET_KEY`) remain strictly server-only.
- **Confirmed Decision 2 (Live Supabase Parent Session via Admin `generateLink` + `scrypt` PIN)**: Upgrade `POST /api/auth/parent` to verify hashed guardian PINs using `crypto.scryptSync` + timing-safe comparison, generate a real Supabase Auth session via `adminClient.auth.admin.generateLink` + `verifyOtp`, and persist that live JWT session in the browser Supabase client so RLS policies enforce `wali_murid` ownership cleanly.
- **Confirmed Decision 3 (Single Express Serverless Function for Vercel)**: Factor the Express API into a reusable app factory exposed via a single Vercel serverless entrypoint and routed through `vercel.json` (`/api/(.*)` rewrite + SPA fallback), while keeping local development on port 3000 unchanged.

---

## 1. Overview & Fase 0 Audit Findings

### Architecture Areas Audited
- **Supabase Client & Auth Layer**: Browser singleton configuration, environment variable guard, Email/Password login with `profiles.role` lookup, and Parent NISN+PIN login flow.
- **Client Routing & Role Guards**: Unauthenticated redirects, cross-role route isolation, and public `/verify/:receipt_code` access.
- **Express Backend & Integrations**: CORS policy, global error handling, Gemini AI triage & weekly briefing endpoints, Cloudflare R2 presigned upload validation, and Cloudflare Turnstile Siteverify checks.
- **6-Role Business Modules**: Master Data CRUD, Presensi, SPP Finance & QR Receipts, CBT Engine, Service/Counseling Ticketing, and Kepala Sekolah KPIs.

### Critical Issues Identified in Fase 0 Scan
1. **Browser Environment Prefix Mismatch**: Client modules and Vite config currently allow `NEXT_PUBLIC_*` prefixes alongside `VITE_*`, whereas production hardening requires strictly `VITE_*` on the browser and clear separation in `.env.example`.
2. **Parent Login Missing Live Supabase Auth Session & PIN Hashing**: `POST /api/auth/parent` currently compares PINs without `scrypt` hashing and returns a profile object without issuing a real Supabase Auth `access_token` + `refresh_token` for live RLS enforcement.
3. **Missing Runtime Resilience Boundaries**: The React tree lacks a global `ErrorBoundary`, Express lacks a centralized error-handling middleware and strict `localhost` + `*.my.id` CORS origin allowlist, and several async `fetch`/Supabase effects lack visible loading/error states or explicit `.catch()` guards.
4. **Incomplete Live Admin CRUD & Server KPI Endpoint**: Live Supabase student/teacher creation requires a privileged server route (`SUPABASE_SERVICE_ROLE_KEY` creating Auth users + `profiles` + `students`), class edit/delete actions are missing, and Kepala Sekolah KPIs should be computed and served directly from a dedicated Express endpoint (`GET /api/kepsek/kpi`).
5. **Missing Vercel Production Artifacts**: The workspace currently lacks `vercel.json`, a serverless Express handler entrypoint (`app` exported without unconditionally binding a port), and a complete `README.md` deployment guide.

---

## 2. User Experience & Visual Design

- **Key User Flows Preserved & Hardened**:
  1. **Unified Login & Mode Demo (`/login`)**: Retains 1-click **Masuk Mode Demo** cards for all 6 roles (`super_admin`, `guru`, `guru_bk`, `siswa`, `wali_murid`, `kepala_sekolah`) with the persistent `"Mode Demo — perubahan tidak disimpan"` banner, alongside live Email/Password login and Turnstile-protected NISN + PIN Guardian login. The `"Environment Supabase belum diisi"` notice renders strictly when `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is empty and disappears automatically when configured.
  2. **Role-Isolated Dashboards (`/dashboard/*`)**: Enforces unauthenticated redirect to `/login` and role-based route protection while showing visible loading skeletons, inline error alerts, and empty states across every module.
  3. **Public Zero-PII Receipt Verification (`/verify/:receipt_code`)**: Accessible without login; displays strictly masked student name, period, amount, and status, returning a clean 404 screen when not found.
- **Visual Identity & Theme**: Preserves the **Modern Academic Clean** design (`#F8FAFC` / `#FFFFFF` neutral canvas, `#4F46E5` academic indigo actions, `#059669` emerald verification accents, `Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono` tabular numerals, flat `1px` bordered surfaces, and zero-pill unboxed metadata).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Incremental Singleton & Re-Export Compatibility**
  - *Chosen Approach*: Consolidate the browser Supabase client into a single `createClient` singleton inside the primary Supabase module and keep existing client helper imports wired to that same singleton.
  - *Why*: Eliminates duplicate GoTrueClient instances and browser console warnings while preserving all working component imports.
- **Decision 2 — Privileged Server Endpoints for Admin Master Data & Parent Auth**
  - *Chosen Approach*: Handle `super_admin` user/student/teacher provisioning (`auth.admin.createUser` + `profiles` + `students`) and `wali_murid` NISN + `scrypt` PIN session minting inside Express routes guarded by `SUPABASE_SERVICE_ROLE_KEY`, role checks, and Zod validation.
  - *Why*: Keeps `SUPABASE_SERVICE_ROLE_KEY` strictly on the server and ensures live Supabase RLS rules work seamlessly for both newly created accounts and guardian logins.
- **Decision 3 — Dual-Safe Express App Export for Local Dev & Vercel**
  - *Chosen Approach*: Separate Express app construction (including strict CORS for `localhost` / `*.my.id` / `APP_URL`, consistent `{ data }` / `{ error }` payloads, and global error middleware) from the port-binding server runner so Vercel invokes the exported app as a single serverless function via `vercel.json`.
  - *Why*: Allows zero-friction `tsx` development in AI Studio preview and one-click serverless deployment to Vercel without duplicating route logic.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Hardening Diagram

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   Browser Client (React + Vite + ErrorBoundary)            │
│                                                                            │
│  ┌─────────────────────────┐    ┌───────────────────────────────────────┐  │
│  │ Auth & Route Guards     │    │ Singleton Supabase Client (VITE_*)    │  │
│  │ - Email/Pass + Role     │    │ - Live Auth JWT + RLS queries         │  │
│  │ - Guardian NISN+PIN     │    │ - Conditionally silent when env valid │  │
│  │ - 6x Mode Demo 1-Klik   │    │ - Periodic CBT auto-save + R2 PUT     │  │
│  └────────────┬────────────┘    └──────────────────┬────────────────────┘  │
└───────────────┼────────────────────────────────────┼───────────────────────┘
                │ HTTPS (CORS: localhost, *.my.id)   │
                ▼                                    ▼
┌────────────────────────────────────────────────────────────────────────────┐
│           Express API Core (Local Dev :3000 & Vercel /api/index.ts)        │
│                                                                            │
│  ┌─────────────────────┐  ┌──────────────────────┐  ┌───────────────────┐  │
│  │ Auth & Admin        │  │ Core Transactions    │  │ AI & Telemetry    │  │
│  │ - /api/auth/parent  │  │ - /api/upload (R2    │  │ - /api/tickets/   │  │
│  │   (scrypt + Admin   │  │   PutObject prefix,  │  │   triage (Zod +   │  │
│  │   generateLink OTP) │  │   MIME & <=2MB)      │  │   fallback)       │  │
│  │ - /api/admin/users  │  │ - /api/invoices/*    │  │ - /api/kepsek/kpi │  │
│  │ - /api/admin/classes│  │ - /api/cbt/* (server │  │ - /api/ai/briefing│  │
│  │ - Turnstile verify  │  │   deadline & grading)│  │ - Global Err Mid  │  │
│  └──────────┬──────────┘  └──────────┬───────────┘  └─────────┬─────────┘  │
└─────────────┼────────────────────────┼────────────────────────┼────────────┘
              │                        │                        │
              ▼                        ▼                        ▼
┌──────────────────────┐  ┌─────────────────────────┐  ┌──────────────────┐
│ Cloudflare Turnstile │  │ Supabase (Postgres+RLS) │  │ Gemini API       │
│ Siteverify API       │  │ & Cloudflare R2 Bucket  │  │ (@google/genai)  │
└──────────────────────┘  └─────────────────────────┘  └──────────────────┘
```

### Hardening & Verification Checklist Across Phases 1–5
- **Fase 1 (Supabase Live)**: `VITE_*` singleton client, conditional empty-env guard, Email/Password role routing from `profiles.role`, and `scrypt`-hashed Guardian NISN + PIN login issuing a real Supabase session.
- **Fase 2 (Runtime & Console Audit)**: React `ErrorBoundary`, explicit `try/catch` and `.catch()` on all async operations, loading/error states across all data views, Express global error middleware, strict CORS (`localhost`, `*.my.id`, `APP_URL`), consistent JSON API envelopes, and zero React key/controlled-input/`useEffect` warnings.
- **Fase 3 (6-Role Feature Completeness)**: Full TU CRUD (`classes`, `students`, guru `profiles`, bulk `invoices`, proof verification, QR receipt, `sarpras`/`peminjaman` tickets), Guru (`attendances` upsert, `cbt_exams`/`cbt_questions` + publish + results), Guru BK (`konseling` + private `internal_note` + mandatory rejection reason), Siswa (read-only attendance, CBT server `deadline_at`, 30s periodic `cbt_answers` auto-save, `TAB_SWITCH` termination, auto-grading, anonymous/non-anonymous tickets), Wali Murid (NISN+PIN login, child attendance, R2 proof upload `<= 2 MB`, QR receipt download), and Kepala Sekolah (server-computed `/api/kepsek/kpi` + `POST /api/ai/briefing`).
- **Fase 4 & 5 (Production & Verification)**: `vite build` + `tsc --noEmit` clean pass, `vercel.json` + serverless handler, complete `.env.example` (`VITE_*` vs server-only comments), complete `README.md` (Supabase setup, demo accounts, Vercel deploy, `.my.id` Cloudflare DNS/Tunnel, Turnstile), and final Fase 5 verification report.
