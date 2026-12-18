export type SupabaseUrlRejectionReason =
  | 'empty'
  | 'placeholder'
  | 'invalid-format'
  | 'unsupported-protocol'
  | 'missing-host';

export type SupabaseUrlResolutionReason =
  | SupabaseUrlRejectionReason
  | 'no-valid-candidate';

export interface SupabaseUrlValidation {
  url: string | null;
  reason: SupabaseUrlRejectionReason | null;
}

export interface SupabaseUrlCandidate {
  name: string;
  raw: string | null | undefined;
}

export interface SupabaseUrlCandidateDiagnostic {
  name: string;
  present: boolean;
  valid: boolean;
  reason: SupabaseUrlRejectionReason | null;
}

export interface SupabaseUrlResolution {
  url: string | null;
  source: string | null;
  reason: SupabaseUrlResolutionReason | null;
  candidates: SupabaseUrlCandidateDiagnostic[];
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;
const PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const PLACEHOLDER_RE = /(placeholder|xxxxx\.supabase\.co|your-project|<)/i;

/**
 * Normalizes an environment value without touching the value itself:
 * strips BOM/zero-width chars, trims whitespace and removes matching
 * wrapping quotes that often get pasted into dashboards (e.g. `"https://…"`).
 */
export function sanitizeEnvValue(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  let value = String(raw)
    .replace(/^\uFEFF/, '')
    .replace(ZERO_WIDTH_RE, '')
    .trim();

  for (let i = 0; i < 2; i += 1) {
    if (value.length < 2) break;
    const first = value[0];
    const last = value[value.length - 1];
    const wrapped =
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === '`' && last === '`');
    if (!wrapped) break;
    value = value.slice(1, -1).trim();
  }

  return value;
}

/**
 * Sanitizes a Supabase URL: trims, removes wrapping quotes, strips internal
 * whitespace/newlines and trailing slashes, and defaults to https:// when the
 * protocol is omitted. Returns '' when the value is empty.
 */
export function sanitizeSupabaseUrl(raw: string | null | undefined): string {
  let value = sanitizeEnvValue(raw);
  if (!value) return '';

  value = value.replace(/\/+$/, '');

  if (!PROTOCOL_RE.test(value)) {
    value = `https://${value.replace(/^\/+/, '')}`;
  }

  return value;
}

/**
 * Validates a Supabase URL without ever returning the raw value.
 * Accepts http/https and any valid host (custom domains and self-hosted
 * Supabase are valid), while rejecting placeholders and malformed values.
 * Normalizes the result to the URL origin.
 */
export function validateSupabaseUrl(
  raw: string | null | undefined
): SupabaseUrlValidation {
  const value = sanitizeSupabaseUrl(raw);
  if (!value) return { url: null, reason: 'empty' };
  if (PLACEHOLDER_RE.test(value)) return { url: null, reason: 'placeholder' };

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { url: null, reason: 'invalid-format' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { url: null, reason: 'unsupported-protocol' };
  }
  if (!parsed.hostname) {
    return { url: null, reason: 'missing-host' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocalHost && !host.includes('.')) {
    return { url: null, reason: 'invalid-format' };
  }

  return { url: parsed.origin, reason: null };
}

/**
 * Resolves the first valid Supabase URL from an ordered candidate list.
 * Unlike `a ?? b ?? c`, this keeps scanning when an earlier variable is
 * present but malformed, so a bad SUPABASE_URL cannot shadow a valid
 * VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL.
 */
export function resolveSupabaseUrl(
  candidates: SupabaseUrlCandidate[]
): SupabaseUrlResolution {
  const diagnostics: SupabaseUrlCandidateDiagnostic[] = [];

  for (const candidate of candidates) {
    const present = sanitizeEnvValue(candidate.raw).length > 0;
    const { url, reason } = validateSupabaseUrl(candidate.raw);

    diagnostics.push({
      name: candidate.name,
      present,
      valid: Boolean(url),
      reason: url ? null : present ? reason : 'empty',
    });

    if (url) {
      return { url, source: candidate.name, reason: null, candidates: diagnostics };
    }
  }

  return {
    url: null,
    source: null,
    reason: diagnostics.some((d) => d.present) ? 'no-valid-candidate' : 'empty',
    candidates: diagnostics,
  };
}
