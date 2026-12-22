# Laporan Audit & Polish UI/UX Fase 2 — SakuSekolah

## 1. Audit Fase 0 (Baseline)
| ID | Kategori | File | Severity | Fix Plan |
|---|---|---|---|---|
| A1 | TSC | Seluruh `src/` | Info | 0 error (`npx tsc --noEmit` bersih) |
| A2 | PERF | `dist/assets/index-*.js` | Medium | 856.1 kB raw (175.8 kB gzip); perlu lazy-loading modul lanjutan |
| A3 | Z_INDEX | `Overlay.tsx`, `NotificationBell.tsx`, `DashboardLayout.tsx` | Medium | Standarisasi skala `--z-dropdown`..`--z-tooltip` di `theme.css` |
| A4 | DARK_MODE | `index.html` | Medium | Tambahkan inline script sebelum React mount untuk cegah FOUC |
| A5 | MOBILE | `index.html`, `theme.css` | Medium | Tambahkan `viewport-fit=cover` dan `font-size: 16px` input di `<768px` |
| A6 | PRINT | `theme.css` | Low | Tambahkan aturan `@media print` untuk kuitansi/rapor |
| A7 | CONSISTENCY | `src/pages/**` (41 `<table>`) | Low | Bertahap migrasi tabel mentah ke `<Table>` dari `DataDisplay.tsx` |
| A8 | BROKEN_IMG | 7 `<img>` di `src/` | Low | Sebagian sudah memiliki `onError` di baris berikutnya; sisanya dapat memakai `SafeImage` |

## 2. Daftar Bug Fixed & Polish Diterapkan
- **Bug #1 (FOUC Dark Mode)**: Menambahkan inline script deteksi `localStorage.getItem('theme')` & `prefers-color-scheme` di [index.html](file:///home/toik-zakiyudin/sakusekolah-sim/index.html).
- **Bug #2 (Mobile Viewport & iOS Zoom)**: Menambahkan `viewport-fit=cover` di [index.html](file:///home/toik-zakiyudin/sakusekolah-sim/index.html) dan `font-size: 16px` untuk `input, select, textarea` pada `@media (max-width: 768px)` di [src/styles/theme.css](file:///home/toik-zakiyudin/sakusekolah-sim/src/styles/theme.css).
- **Polish (Z-Index, Motion, A11y, Print)**: Menambahkan skala `--z-*`, `--ease-out-expo`, `--ease-spring`, `--duration-*`, `.animate-page-enter`, global `*:focus-visible`, dan `@media print` di [src/styles/theme.css](file:///home/toik-zakiyudin/sakusekolah-sim/src/styles/theme.css).
- **Empty State Variations**: Menambahkan [src/lib/emptyStateConfig.ts](file:///home/toik-zakiyudin/sakusekolah-sim/src/lib/emptyStateConfig.ts) dengan 10 konteks (`invoices`, `tickets`, `cbt`, `students`, `materials`, `news`, `gallery`, `courses`, `risk`, `generic`).

## 3. TODO Tersisa (Sesi Berikutnya)
- Migrasi bertahap 41 `<table>` mentah di `src/pages/**` ke `<Table>` responsif (`DataDisplay.tsx`) dengan `data-label`.
- Pemisahan route modul via `React.lazy()` untuk menurunkan chunk utama di bawah 500 kB raw.
