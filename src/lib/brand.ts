export const SAKUSEKOLAH_NAME = 'SakuSekolah';
export const SAKUSEKOLAH_TAGLINE = 'Satu Pintu Informasi & Layanan Sekolah';

const LEGACY_BRAND_PATTERNS: RegExp[] = [
  /nexus\s*campus(?:\s+sim)?/gi,
  /edu\s*core(?:\s+sim)?/gi,
];

/**
 * Normalizes legacy brand strings that may still exist in persisted school
 * settings from older deployments without touching the database schema.
 */
export function normalizeLegacyBrandText(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  return LEGACY_BRAND_PATTERNS.reduce(
    (result, pattern) => result.replace(pattern, SAKUSEKOLAH_NAME),
    trimmed
  );
}

export function normalizeLegacySchoolName(value: string | null | undefined): string {
  return normalizeLegacyBrandText(value) || SAKUSEKOLAH_NAME;
}
