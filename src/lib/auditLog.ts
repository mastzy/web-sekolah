/**
 * SakuSekolah — Audit Log Helper
 * 
 * Fitur:
 - Selalu "safe": gagal pun tidak mempengaruhi aksi utama (try/catch di dalam).
 - Mode Demo: menulis ke console.log saja, tidak ke database.
 - Live Supabase: insert ke tabel audit_logs dengan policies yang sudah dibuat.
 - Type-safe dengan enum Aksi & Entitas.
 */

import { supabase } from './supabase';

// ----------------------------------------------------
// Type lokal untuk Profile (supaya tidak bergantung EduCoreContext)
// ----------------------------------------------------
export interface AuditProfile {
  id: string;
  role: string;
  // tambahkan field lain yang dibutuhkan
}

// ----------------------------------------------------
// Enum Aksi (tidak diexport secara nilai, hanya sebagai type)
// ----------------------------------------------------
enum AuditActionConst {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  APPROVE = 'approve',
  REJECT = 'reject',
  LOGIN = 'login',
  LOGOUT = 'logout',
  EXPORT = 'export',
  IMPORT = 'import',
  KENAIKAN_KELAS = 'kenaikan_kelas',
  SURAT_BARU = 'surat_baru',
  IZIN_DISETOUI = 'izin_disetujui',
  IZIN_DITOLAK = 'izin_ditolak',
  SPP_DIBAYAR = 'spp_dibayar',
  SPP_DIBCATAL = 'spp_dibatal',
}

// type alias yang bisa diexport
export type AuditAction = typeof AuditActionConst[keyof typeof AuditActionConst];

// ----------------------------------------------------
// Enum Entitas (sekitar saja)
// ----------------------------------------------------
enum AuditEntityConst {
  SISWA = 'siswa',
  GURU = 'guru',
  SPP = 'spp',
  IZIN = 'izin',
  JURNAL = 'jurnal',
  SURAT = 'surat',
  KELAS = 'kelas',
  KEUANGAN = 'keuangan',
  USER = 'user',
}

// type alias yang bisa diexport
export type AuditEntity = typeof AuditEntityConst[keyof typeof AuditEntityConst];

// ----------------------------------------------------
// Helper: logActivity
// - Parameternya opsional semua agar bisa dipakai di Mode Demo
// - Selalu return { success: true } (tidak pernah lempar error)
// - Jika Supabase tidak tersedia (demo/offline) → console.log saja
// ----------------------------------------------------
export async function logActivity(
  actor: AuditProfile | string | null,
  action: AuditAction,
  entity: AuditEntity,
  entityId?: string,
  details: Record<string, unknown> = {}
): Promise<{ success: boolean; error?: string | null }> {
  // Normalisasi actor
  let actorId: string;
  let actorRole: string;

  if (typeof actor === 'object' && actor !== null && 'id' in actor && 'role' in actor) {
    // actor adalah AuditProfile
    actorId = (actor as AuditProfile).id;
    actorRole = (actor as AuditProfile).role;
  } else if (typeof actor === 'string') {
    // actor adalah string ID/role
    actorId = actor;
    actorRole = 'unknown';
  } else {
    actorId = 'unknown';
    actorRole = 'unknown';
  }

  const payload = {
    actor_id: actorId,
    actor_role: actorRole,
    action,
    entity,
    entity_id: entityId,
    details,
    ip_address: (globalThis as Record<string, unknown>)['__IP_ADDRESS__'],
  };

  // Mode Demo / Tanpa Supabase → catat ke console saja
  if ((globalThis as Record<string, unknown>)['__DEMO_MODE__'] || !supabase) {
    console.log('[Audit Demo]', payload);
    return { success: true };
  }

  try {
    const { error } = await supabase.from('audit_logs').insert([payload]);

    if (error) {
      // Jika PGRST205 / schema cache, tetap success (empty state di UI)
      if (
        error.message?.includes('PGRST205') ||
        error.message?.includes('schema cache')
      ) {
        console.warn('[Audit] Schema cache error, tapi tetap ok:', error.message);
        return { success: true, error: null };
      }
      console.error('[Audit] Gagal insert:', error);
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch (err: any) {
    // Jika total gagal (tidak ada tabel tapi aksi utama tetap jalan)
    console.warn('[Audit] Exception (tampung):', err.message);
    return { success: true, error: null };
  }
}