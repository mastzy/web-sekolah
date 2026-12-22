import type { UserRole } from '../types/educore';

export type NavIconName =
  | 'Home'
  | 'Database'
  | 'Wallet'
  | 'Wrench'
  | 'Package'
  | 'ClipboardCheck'
  | 'FileCheck2'
  | 'Ticket'
  | 'ShieldAlert'
  | 'BarChart3'
  | 'Sparkles'
  | 'Award'
  | 'Calendar'
  | 'BookOpen'
  | 'Megaphone'
  | 'Library'
  | 'Trophy'
  | 'CalendarDays'
  | 'Settings'
  | 'UserCheck'
  | 'FileSpreadsheet'
  | 'Flag'
  | 'KeyRound'
  | 'Webhook'
  | 'HardDriveDownload'
  | 'Activity'
  | 'Medal'
  | 'HeartPulse'
  | 'Banknote'
  | 'FileEdit'
  | 'Siren'
  | 'Scale'
  | 'GraduationCap';

export interface RoleNavItem {
  label: string;
  path: string;
  iconName: NavIconName;
  group?: string;
}

export const ROLE_DASHBOARD_HOME: Record<UserRole, string> = {
  super_admin: '/dashboard/admin',
  guru: '/dashboard/guru',
  guru_bk: '/dashboard/bk',
  siswa: '/dashboard/siswa',
  wali_murid: '/dashboard/wali',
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
    { label: 'Ringkasan', path: '/dashboard/admin', iconName: 'Home', group: 'Utama' },
    { label: 'Master Data', path: '/dashboard/admin/master', iconName: 'Database', group: 'Utama' },
    { label: 'Jadwal Pelajaran', path: '/dashboard/admin/jadwal', iconName: 'Calendar', group: 'Akademik' },
    { label: 'Kalender Akademik', path: '/dashboard/admin/kalender', iconName: 'CalendarDays', group: 'Akademik' },
    { label: 'Perpustakaan', path: '/dashboard/admin/perpustakaan', iconName: 'Library', group: 'Akademik' },
    { label: 'Ekstrakurikuler', path: '/dashboard/admin/ekstrakurikuler', iconName: 'Trophy', group: 'Kesiswaan' },
    { label: 'Disiplin & Prestasi', path: '/dashboard/admin/disiplin', iconName: 'Flag', group: 'Kesiswaan' },
    { label: 'Gamifikasi', path: '/dashboard/admin/gamifikasi', iconName: 'Medal', group: 'Kesiswaan' },
    { label: 'Ringkasan Risiko Siswa', path: '/dashboard/admin/risk', iconName: 'Siren', group: 'Kesiswaan' },
    { label: 'Keuangan SPP', path: '/dashboard/admin/keuangan', iconName: 'Wallet', group: 'Operasional' },
    { label: 'Anggaran & Belanja', path: '/dashboard/admin/anggaran', iconName: 'Banknote', group: 'Operasional' },
    { label: 'Kehadiran Guru', path: '/dashboard/admin/kehadiran-guru', iconName: 'UserCheck', group: 'Operasional' },
    { label: 'Sertifikasi Guru', path: '/dashboard/admin/certifications', iconName: 'GraduationCap', group: 'Operasional' },
    { label: 'Tiket Sarpras & Peminjaman', path: '/dashboard/admin/tiket-sarpras', iconName: 'Wrench', group: 'Operasional' },
    { label: 'Aset Sarpras', path: '/dashboard/admin/aset', iconName: 'Package', group: 'Operasional' },
    { label: 'Laporan Terpadu', path: '/dashboard/admin/laporan', iconName: 'FileSpreadsheet', group: 'Operasional' },
    { label: 'Pengumuman', path: '/dashboard/admin/pengumuman', iconName: 'Megaphone', group: 'Sistem' },
    { label: 'Dokumen Kolaboratif', path: '/dashboard/admin/dokumen', iconName: 'FileEdit', group: 'Sistem' },
    { label: 'Compliance & Data', path: '/dashboard/admin/compliance', iconName: 'Scale', group: 'Sistem' },
    { label: 'API Keys & Developer', path: '/dashboard/admin/api-keys', iconName: 'KeyRound', group: 'Sistem' },
    { label: 'Webhooks', path: '/dashboard/admin/webhooks', iconName: 'Webhook', group: 'Sistem' },
    { label: 'Backup & Recovery', path: '/dashboard/admin/backup', iconName: 'HardDriveDownload', group: 'Sistem' },
    { label: 'Kesehatan Sistem', path: '/dashboard/admin/health', iconName: 'Activity', group: 'Sistem' },
    { label: 'Pengaturan Profil Sekolah', path: '/dashboard/admin/pengaturan', iconName: 'Settings', group: 'Sistem' },
  ],
  guru: [
    { label: 'Ringkasan', path: '/dashboard/guru', iconName: 'Home', group: 'Utama' },
    { label: 'Check-In Harian', path: '/dashboard/guru/kehadiran', iconName: 'UserCheck', group: 'Utama' },
    { label: 'Jadwal Mengajar', path: '/dashboard/guru/jadwal', iconName: 'Calendar', group: 'Utama' },
    { label: 'Presensi Kelas', path: '/dashboard/guru/presensi', iconName: 'ClipboardCheck', group: 'Pembelajaran' },
    { label: 'Materi & Tugas', path: '/dashboard/guru/materi', iconName: 'BookOpen', group: 'Pembelajaran' },
    { label: 'Buku Nilai & Rapor', path: '/dashboard/guru/nilai', iconName: 'Award', group: 'Pembelajaran' },
    { label: 'CBT Online', path: '/dashboard/guru/cbt', iconName: 'FileCheck2', group: 'Pembelajaran' },
    { label: 'Ekstrakurikuler', path: '/dashboard/guru/ekstrakurikuler', iconName: 'Trophy', group: 'Pembinaan' },
    { label: 'Sertifikasi & PD', path: '/dashboard/guru/pd', iconName: 'GraduationCap', group: 'Pembinaan' },
    { label: 'Perpustakaan', path: '/dashboard/guru/perpustakaan', iconName: 'Library', group: 'Layanan' },
    { label: 'Kalender Akademik', path: '/dashboard/guru/kalender', iconName: 'CalendarDays', group: 'Layanan' },
    { label: 'Dokumen Kolaboratif', path: '/dashboard/guru/dokumen', iconName: 'FileEdit', group: 'Layanan' },
    { label: 'Tiket Layanan', path: '/dashboard/guru/tiket', iconName: 'Ticket', group: 'Layanan' },
  ],
  guru_bk: [
    { label: 'Ringkasan', path: '/dashboard/bk', iconName: 'Home', group: 'Utama' },
    { label: 'Tiket Konseling', path: '/dashboard/bk/tiket', iconName: 'ShieldAlert', group: 'Konseling' },
    { label: 'Predictive Risk Alerts', path: '/dashboard/bk/risk', iconName: 'Siren', group: 'Konseling' },
    { label: 'Wellbeing Siswa', path: '/dashboard/bk/wellbeing', iconName: 'HeartPulse', group: 'Konseling' },
    { label: 'Disiplin & Prestasi', path: '/dashboard/bk/disiplin', iconName: 'Flag', group: 'Pembinaan' },
    { label: 'Sertifikasi & PD', path: '/dashboard/bk/pd', iconName: 'GraduationCap', group: 'Pembinaan' },
    { label: 'Kalender Akademik', path: '/dashboard/bk/kalender', iconName: 'CalendarDays', group: 'Informasi' },
    { label: 'Pengumuman', path: '/pengumuman', iconName: 'Megaphone', group: 'Informasi' },
    { label: 'Dokumen Kolaboratif', path: '/dashboard/bk/dokumen', iconName: 'FileEdit', group: 'Informasi' },
  ],
  siswa: [
    { label: 'Kartu Pelajar', path: '/dashboard/siswa/kartu-pelajar', iconName: 'UserCheck', group: 'Profil' },
    { label: 'Ringkasan', path: '/dashboard/siswa', iconName: 'Home', group: 'Utama' },
    { label: 'Jadwal Kelas', path: '/dashboard/siswa/jadwal', iconName: 'Calendar', group: 'Utama' },
    { label: 'Presensi & Statistik', path: '/dashboard/siswa/presensi', iconName: 'ClipboardCheck', group: 'Akademik' },
    { label: 'Materi & Tugas', path: '/dashboard/siswa/materi', iconName: 'BookOpen', group: 'Akademik' },
    { label: 'Nilai & Rapor Sementara', path: '/dashboard/siswa/rapor', iconName: 'Award', group: 'Akademik' },
    { label: 'CBT Online', path: '/dashboard/siswa/cbt', iconName: 'FileCheck2', group: 'Akademik' },
    { label: 'Perpustakaan', path: '/dashboard/siswa/perpustakaan', iconName: 'Library', group: 'Kesiswaan' },
    { label: 'Ekstrakurikuler', path: '/dashboard/siswa/ekstrakurikuler', iconName: 'Trophy', group: 'Kesiswaan' },
    { label: 'Catatan & Prestasi', path: '/dashboard/siswa/disiplin', iconName: 'Flag', group: 'Kesiswaan' },
    { label: 'Gamifikasi & Badge', path: '/dashboard/siswa/gamifikasi', iconName: 'Medal', group: 'Kesiswaan' },
    { label: 'Kalender Akademik', path: '/dashboard/siswa/kalender', iconName: 'CalendarDays', group: 'Layanan' },
    { label: 'Wellbeing Tracker', path: '/dashboard/siswa/wellbeing', iconName: 'HeartPulse', group: 'Layanan' },
    { label: 'Tiket Layanan & Konseling', path: '/dashboard/siswa/tiket', iconName: 'Ticket', group: 'Layanan' },
  ],
  wali_murid: [
    { label: 'Ringkasan Anak', path: '/dashboard/wali', iconName: 'Home', group: 'Utama' },
    { label: 'Jadwal Anak', path: '/dashboard/wali/jadwal', iconName: 'Calendar', group: 'Pemantauan' },
    { label: 'Presensi Anak', path: '/dashboard/wali/presensi', iconName: 'ClipboardCheck', group: 'Pemantauan' },
    { label: 'Materi & Tugas', path: '/dashboard/wali/materi', iconName: 'BookOpen', group: 'Pemantauan' },
    { label: 'Nilai & Rapor Sementara', path: '/dashboard/wali/rapor', iconName: 'Award', group: 'Pemantauan' },
    { label: 'Disiplin & Prestasi', path: '/dashboard/wali/disiplin', iconName: 'Flag', group: 'Pemantauan' },
    { label: 'Perhatian Khusus Anak', path: '/dashboard/wali/risk', iconName: 'Siren', group: 'Pemantauan' },
    { label: 'Poin & Badge Anak', path: '/dashboard/wali/gamifikasi', iconName: 'Medal', group: 'Pemantauan' },
    { label: 'Keuangan SPP', path: '/dashboard/wali/tagihan', iconName: 'Wallet', group: 'Keuangan & Info' },
    { label: 'Tiket Layanan', path: '/dashboard/wali/tiket', iconName: 'Ticket', group: 'Keuangan & Info' },
    { label: 'Perpustakaan', path: '/dashboard/wali/perpustakaan', iconName: 'Library', group: 'Keuangan & Info' },
    { label: 'Kalender Akademik', path: '/dashboard/wali/kalender', iconName: 'CalendarDays', group: 'Keuangan & Info' },
  ],
  kepala_sekolah: [
    { label: 'Ringkasan Eksekutif', path: '/dashboard/kepsek', iconName: 'BarChart3', group: 'Eksekutif' },
    { label: 'AI Weekly Briefing', path: '/dashboard/kepsek/briefing', iconName: 'Sparkles', group: 'Eksekutif' },
    { label: 'Persetujuan Anggaran', path: '/dashboard/kepsek/anggaran', iconName: 'Banknote', group: 'Eksekutif' },
    { label: 'Laporan Terpadu', path: '/dashboard/kepsek/laporan', iconName: 'FileSpreadsheet', group: 'Eksekutif' },
    { label: 'Siswa Berisiko', path: '/dashboard/kepsek/risk', iconName: 'Siren', group: 'Monitoring' },
    { label: 'Kehadiran Guru', path: '/dashboard/kepsek/kehadiran-guru', iconName: 'UserCheck', group: 'Monitoring' },
    { label: 'Sertifikasi & PD Guru', path: '/dashboard/kepsek/teacher-development', iconName: 'GraduationCap', group: 'Monitoring' },
    { label: 'Disiplin & Prestasi', path: '/dashboard/kepsek/disiplin', iconName: 'Flag', group: 'Monitoring' },
    { label: 'Wellbeing Sekolah', path: '/dashboard/kepsek/wellbeing', iconName: 'HeartPulse', group: 'Monitoring' },
    { label: 'Kalender Akademik', path: '/dashboard/kepsek/kalender', iconName: 'CalendarDays', group: 'Informasi' },
    { label: 'Pengumuman Resmi', path: '/dashboard/kepsek/pengumuman', iconName: 'Megaphone', group: 'Informasi' },
    { label: 'Dokumen Kolaboratif', path: '/dashboard/kepsek/dokumen', iconName: 'FileEdit', group: 'Informasi' },
  ],
};

export function isRouteAllowedForRole(pathname: string, role: UserRole): boolean {
  if (pathname === '/pengumuman' || pathname === '/search') return true;
  const prefixes = ROLE_ALLOWED_PREFIXES[role] || [];
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
