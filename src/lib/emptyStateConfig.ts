import {
  AlertTriangle,
  BookOpen,
  ClipboardList,
  GraduationCap,
  Image,
  Inbox,
  MessageSquare,
  Newspaper,
  Receipt,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type EmptyContext =
  | 'invoices'
  | 'tickets'
  | 'cbt'
  | 'students'
  | 'materials'
  | 'news'
  | 'gallery'
  | 'courses'
  | 'risk'
  | 'generic';

export function getEmptyStateConfig(ctx: EmptyContext): {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
} {
  switch (ctx) {
    case 'invoices':
      return {
        icon: Receipt,
        title: 'Belum ada tagihan',
        description: 'Generate tagihan massal untuk memulai',
        actionLabel: 'Generate Tagihan',
        actionHref: '/dashboard/admin/keuangan',
      };
    case 'tickets':
      return {
        icon: MessageSquare,
        title: 'Belum ada tiket',
        description: 'Tiket dari siswa akan muncul di sini',
      };
    case 'cbt':
      return {
        icon: ClipboardList,
        title: 'Belum ada ujian',
        description: 'Buat paket ujian pertama Anda',
        actionLabel: 'Buat Ujian',
        actionHref: '/dashboard/guru/cbt',
      };
    case 'students':
      return {
        icon: Users,
        title: 'Belum ada siswa',
        description: 'Impor CSV atau tambah siswa satu per satu',
        actionLabel: 'Tambah Siswa',
        actionHref: '/dashboard/admin/master',
      };
    case 'materials':
      return {
        icon: BookOpen,
        title: 'Belum ada materi',
        description: 'Unggah materi pertama untuk kelas',
        actionLabel: 'Unggah Materi',
        actionHref: '/dashboard/guru/materi',
      };
    case 'news':
      return {
        icon: Newspaper,
        title: 'Belum ada berita',
        description: 'Publikasikan berita kegiatan sekolah',
        actionLabel: 'Tulis Berita',
        actionHref: '/dashboard/admin/berita',
      };
    case 'gallery':
      return {
        icon: Image,
        title: 'Belum ada album',
        description: 'Buat album foto kegiatan sekolah',
        actionLabel: 'Buat Album',
        actionHref: '/dashboard/admin/galeri',
      };
    case 'courses':
      return {
        icon: GraduationCap,
        title: 'Belum ada kursus',
        description: 'Susun modul pembelajaran pertama',
        actionLabel: 'Buat Kursus',
        actionHref: '/dashboard/guru/courses',
      };
    case 'risk':
      return {
        icon: AlertTriangle,
        title: 'Tidak ada peringatan',
        description: 'Sistem tidak mendeteksi siswa berisiko saat ini',
      };
    case 'generic':
    default:
      return {
        icon: Inbox,
        title: 'Belum ada data',
        description: 'Data akan muncul setelah ditambahkan',
      };
  }
}
