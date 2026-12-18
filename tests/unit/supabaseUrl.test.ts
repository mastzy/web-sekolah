import { describe, expect, it } from 'vitest';
import {
  resolveSupabaseUrl,
  sanitizeSupabaseUrl,
  validateSupabaseUrl,
} from '../../src/lib/supabase/url';

describe('supabase URL resolver', () => {
  it('sanitizes wrapping quotes, whitespace and trailing slashes', () => {
    expect(sanitizeSupabaseUrl('  "https://abc.supabase.co/"  ')).toBe(
      'https://abc.supabase.co'
    );
    expect(sanitizeSupabaseUrl("'https://abc.supabase.co///'")).toBe(
      'https://abc.supabase.co'
    );
    expect(validateSupabaseUrl('"https://abc.supabase.co/"').url).toBe(
      'https://abc.supabase.co'
    );
  });

  it('accepts custom domains and defaults missing protocol to https', () => {
    expect(validateSupabaseUrl('https://db.sekolah.sch.id/').url).toBe(
      'https://db.sekolah.sch.id'
    );
    expect(validateSupabaseUrl('abc.supabase.co').url).toBe(
      'https://abc.supabase.co'
    );
  });

  it('falls through an invalid earlier candidate to a valid fallback', () => {
    const result = resolveSupabaseUrl([
      { name: 'SUPABASE_URL', raw: '"https://xxxxx.supabase.co"' },
      { name: 'VITE_SUPABASE_URL', raw: '"https://demo-ref.supabase.co/"' },
      { name: 'NEXT_PUBLIC_SUPABASE_URL', raw: 'https://other.supabase.co' },
    ]);

    expect(result.url).toBe('https://demo-ref.supabase.co');
    expect(result.source).toBe('VITE_SUPABASE_URL');
    expect(result.candidates[0].reason).toBe('placeholder');
  });

  it('reports rejection reasons without exposing the raw value', () => {
    const result = resolveSupabaseUrl([
      { name: 'SUPABASE_URL', raw: 'not a url' },
      { name: 'VITE_SUPABASE_URL', raw: '' },
    ]);

    expect(result.url).toBeNull();
    expect(result.reason).toBe('no-valid-candidate');
    expect(result.candidates[0].reason).toBe('invalid-format');
    expect(JSON.stringify(result)).not.toContain('not a url');
  });
});
