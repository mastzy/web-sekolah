import { useLocation } from 'react-router-dom';
import { useEduCore } from '../context/EduCoreContext';

const ROLE_TO_PATH: Record<string, string> = {
  super_admin: '/dashboard/admin',
  guru: '/dashboard/guru',
  guru_bk: '/dashboard/bk',
  siswa: '/dashboard/siswa',
  wali_murid: '/dashboard/wali',
  kepala_sekolah: '/dashboard/kepsek',
};

const URL_ROLE_RE = /^\/dashboard\/(admin|guru|bk|siswa|wali|kepsek)/;

export function useRoleDashboardPath(): string {
  const { pathname } = useLocation();
  let role: string | null = null;
  try {
    const auth = useEduCore();
    role = auth?.session?.role ?? null;
  } catch {
    // Context not available in tree — fallback to URL
  }

  const m = pathname.match(URL_ROLE_RE);
  if (m) return `/dashboard/${m[1]}`;

  if (role && ROLE_TO_PATH[role]) return ROLE_TO_PATH[role];
  return '/';
}
