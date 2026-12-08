import type { UserRole } from '../types/educore';

export interface RoleNavItem {
  label: string;
  path: string;
  iconName:
    | 'Database'
    | 'Wallet'
    | 'Wrench'
    | 'Package'
    | 'ClipboardCheck'
    | 'FileCheck2'
    | 'Ticket'
    | 'ShieldAlert'
    | 'BarChart3'
    | 'Sparkles';
}

export const ROLE_DASHBOARD_HOME: Record<UserRole, string> = {
  super_admin: '/dashboard/admin',
  guru: '/dashboard/guru/presensi',
  guru_bk: '/dashboard/bk/tiket',
  siswa: '/dashboard/siswa/presensi',
  wali_murid: '/dashboard/wali/presensi',
  kepala_sekolah: '/dashboard/kepsek',
};

export const ROLE_ALLOWED_PREFIXES: Record<UserRole, string[]> = {
  super_admin: ['/dashboard/admin'],
  guru: ['/dashboard/guru'],
  guru_bk: ['/dashboard/bk'],
  siswa: ['/dashboard/siswa'],
  wali_murid: ['/dashboard/wali'],
  kepala_sekolah: ['/dashboard/kepsek'],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin / TU',
  guru: 'Guru / Wali Kelas',
  guru_bk: 'Guru BK',
  siswa: 'Siswa',
  wali_murid: 'Wali Murid',
  kepala_sekolah: 'Kepala Sekolah',
};

export const ROLE_MENUS: Record<UserRole, RoleNavItem[]> = {
  super_admin: [
    { label: 'Master Data', path: '/dashboard/admin', iconName: 'Database' },
    { label: 'Keuangan', path: '/dashboard/admin/keuangan', iconName: 'Wallet' },
    { label: 'Tiket Sarpras', path: '/dashboard/admin/tiket-sarpras', iconName: 'Wrench' },
    { label: 'Aset', path: '/dashboard/admin/aset', iconName: 'Package' },
  ],
  guru: [
    { label: 'Presensi', path: '/dashboard/guru/presensi', iconName: 'ClipboardCheck' },
    { label: 'CBT', path: '/dashboard/guru/cbt', iconName: 'FileCheck2' },
    { label: 'Tiket Saya', path: '/dashboard/guru/tiket', iconName: 'Ticket' },
  ],
  guru_bk: [
    { label: 'Tiket Konseling', path: '/dashboard/bk/tiket', iconName: 'ShieldAlert' },
  ],
  siswa: [
    { label: 'Presensi Saya', path: '/dashboard/siswa/presensi', iconName: 'ClipboardCheck' },
    { label: 'CBT', path: '/dashboard/siswa/cbt', iconName: 'FileCheck2' },
    { label: 'Ajukan Tiket', path: '/dashboard/siswa/tiket', iconName: 'Ticket' },
  ],
  wali_murid: [
    { label: 'Presensi Anak', path: '/dashboard/wali/presensi', iconName: 'ClipboardCheck' },
    { label: 'Tagihan SPP', path: '/dashboard/wali/tagihan', iconName: 'Wallet' },
  ],
  kepala_sekolah: [
    { label: 'KPI', path: '/dashboard/kepsek', iconName: 'BarChart3' },
    { label: 'AI Briefing', path: '/dashboard/kepsek/briefing', iconName: 'Sparkles' },
  ],
};

export function isRouteAllowedForRole(pathname: string, role: UserRole): boolean {
  const prefixes = ROLE_ALLOWED_PREFIXES[role] || [];
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
