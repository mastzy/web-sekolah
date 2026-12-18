import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'simsek:chunk-reload-attempted';

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message || '';
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Loading chunk \d+ failed/i.test(msg) ||
    /ChunkLoadError/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  );
}

/**
 * Wrapper React.lazy dengan retry + auto-reload sekali saat chunk load error.
 *
 * 1. Coba import pertama.
 * 2. Gagal karena ChunkLoadError → coba import sekali lagi (network glitch).
 * 3. Masih gagal:
 *    - flag sessionStorage belum ada → set + hard reload sekali
 *    - flag sudah ada → throw ke ErrorBoundary (anti-loop)
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  chunkName: string = 'lazy-chunk'
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }

      try {
        return await factory();
      } catch (secondError) {
        let alreadyAttempted = false;
        try {
          alreadyAttempted = sessionStorage.getItem(RELOAD_KEY) === '1';
        } catch {
          // sessionStorage disabled (private mode) — anggap belum attempted
        }

        if (!alreadyAttempted) {
          try {
            sessionStorage.setItem(RELOAD_KEY, '1');
          } catch {
            // ignore
          }
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }

        console.error(
          `[lazyWithRetry] Chunk "${chunkName}" gagal dimuat setelah reload.`,
          secondError
        );
        throw new Error(
          `ChunkLoadError: Gagal memuat modul "${chunkName}". ` +
            `Ada versi aplikasi baru — silakan klik "Muat Ulang Halaman".`
        );
      }
    }
  });
}
