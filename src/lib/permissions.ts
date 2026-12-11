import type { UserRole } from '../types/educore';
import { isRouteAllowedForRole, ROLE_DASHBOARD_HOME } from './rbac';

export { isRouteAllowedForRole, ROLE_DASHBOARD_HOME };

export const STAFF_ROLES: UserRole[] = [
  'super_admin',
  'guru',
  'guru_bk',
  'kepala_sekolah',
];

export function isStaffRole(role: UserRole): boolean {
  return STAFF_ROLES.includes(role);
}

export function canAccessScope(
  grantedScopes: string[],
  requiredScope: string
): boolean {
  if (grantedScopes.includes('*')) return true;
  return grantedScopes.includes(requiredScope);
}

export function canManageAnnouncementsOrMaterials(role: UserRole): boolean {
  return role === 'super_admin' || role === 'kepala_sekolah' || role === 'guru';
}
