# AGENTS.md — NexusCampus SIM (SIMSEK)

## Project Snapshot
- Stack: Vite + React 19 + TypeScript + Tailwind CSS v4, Express API (`src/server/`), Supabase.
- Build: `npm run build` (API bundle + Vite client + `verify-bundle.mjs`).
- Typecheck/Lint: `npx tsc --noEmit` (alias `npm run lint`).
- Tests: `npm run test` (Vitest).
- Do not commit `.env*`, `dist/`, `api/index.js`, `node_modules/`, `*.bak`.
- Keep `supabase/migrations/`, env names, route paths, `api/`, and `src/server/` stable unless explicitly requested.

## Verification-Driven Sweep
- Grep first to confirm whether a fix already exists; only touch real gaps.
- After editing a file, run `npx tsc --noEmit` (0 errors required).
- Do not re-touch code that is already correct.

## Changelog Ringkas
- [Phase 13] Layout: max-w + px/py + space-y-6 + BackButton spacing across shared pages.
- [Phase 13] Overflow-x cleanup: no w-screen, no min-w without wrapper, grid responsive.
- [Phase 13] Verify: lazyWithRetry + ErrorBoundary chunk UI + apiFetch + supabaseGuard + no react #31.
- [Phase 13] Verify: env fallback order server/client + no secret leak.
- [Phase 13] Smoke: 6 roles + preview demo + SMOKE-CHECKLIST.md.
