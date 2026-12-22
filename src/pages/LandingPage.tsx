import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { LocaleToggle, ThemeToggle } from '../components/ui';
import { ConnectionStatusBadge } from '../components/ConnectionStatusBadge';
import { useEduCore } from '../context/EduCoreContext';

const ROLE_HIGHLIGHTS = [
  {
    role: 'Tata Usaha & Admin',
    summary: 'Master data kelas, siswa, inventaris aset, tagihan SPP massal, dan arsip laporan sekolah.',
  },
  {
    role: 'Guru & Wali Kelas',
    summary: 'Presensi harian cepat, materi & tugas kelas, penilaian bobot otomatis, serta bank soal CBT.',
  },
  {
    role: 'Guru BK',
    summary: 'Triase tiket konseling anonim dengan bantuan ringkasan Gemini AI dan catatan internal privat.',
  },
  {
    role: 'Siswa & Wali Murid',
    summary: 'Pantau jadwal, kehadiran, rapor sementara siap cetak, perpustakaan, ekskul, dan kuitansi QR.',
  },
  {
    role: 'Kepala Sekolah',
    summary: 'Dasbor KPI agregat lintas unit, pengumuman resmi, dan AI Weekly Briefing mingguan.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const { locale } = useEduCore();
  const isEn = locale === 'en';
  const [receiptCode, setReceiptCode] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = receiptCode.trim().toUpperCase();
    if (!clean) return;
    navigate(`/verify/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface-card/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-8 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </span>
            <span className="flex flex-col leading-tight">
              <span>SakuSekolah</span>
              <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Satu Pintu Informasi &amp; Layanan Sekolah
              </span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-600 dark:text-neutral-300">
            <a
              href="#fitur"
              className="hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Modul Utama
            </a>
            <a
              href="#peran"
              className="hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Akses 6 Peran
            </a>
            <a
              href="#verifikasi"
              className="hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Verifikasi Kuitansi
            </a>
            <Link
              to="/status"
              className="hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Status Sistem
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-xs sm:text-sm font-medium hover:bg-primary-700 transition-colors whitespace-nowrap shrink-0 shadow-soft"
            >
              <span>Masuk Portal</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="flex items-center gap-2 text-xs font-medium text-primary-600 dark:text-primary-400">
              <span>
                {isEn ? 'School Operations & Academic Portal' : 'Portal Operasional & Akademik Sekolah'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isEn ? '6 Integrated Roles' : '6 Peran Terintegrasi'}</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-neutral-900 dark:text-white leading-[1.12] text-balance">
              {isEn
                ? 'Modern school governance in one unified platform.'
                : 'Tata kelola sekolah modern dalam satu sistem terpadu.'}
            </h1>

            <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-xl">
              {isEn
                ? 'Manage daily attendance, class schedules, learning materials, anti-cheat CBT exams, QR tuition payments, library loans, and executive reporting with instant Demo Mode.'
                : 'Kelola presensi harian, jadwal pelajaran, materi & tugas, ujian CBT anti-cheat, pembayaran SPP ber-QR, perpustakaan, hingga laporan eksekutif dengan dukungan Mode Demo instan.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-all shadow-card whitespace-nowrap"
              >
                <span>{isEn ? 'Open School Portal' : 'Buka Portal Sekolah'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#verifikasi"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-border-subtle bg-surface-card text-neutral-800 dark:text-neutral-100 text-sm font-medium hover:bg-surface-muted transition-colors whitespace-nowrap"
              >
                <QrCode className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                <span>{isEn ? 'Verify Tuition Receipt' : 'Cek Kuitansi SPP'}</span>
              </a>
              <LocaleToggle compact />
              <ThemeToggle compact />
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success-600 dark:text-success-400" />
                Mode Demo 1-Klik tanpa registrasi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                Isolasi data RLS per peran
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full rounded-2xl overflow-hidden border border-border-subtle shadow-card bg-neutral-900 min-h-[280px] lg:min-h-[400px]">
              {!heroImgError ? (
                <img
                  src="/src/assets/images/sakusekolah_campus_hero_1796744251858.jpg"
                  alt="Lingkungan sekolah modern SakuSekolah dengan ruang perpustakaan kaca"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] lg:min-h-[400px] bg-gradient-to-br from-primary-800 via-primary-900 to-neutral-950 flex items-center justify-center">
                  <GraduationCap className="h-20 w-20 text-primary-300/40" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/85 via-neutral-950/25 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-white space-y-1">
                <p className="text-xs text-neutral-300">
                  Operasional Harian Sekolah · Tahun Ajaran Aktif
                </p>
                <p className="text-base sm:text-lg font-semibold leading-snug">
                  Presensi, CBT, Keuangan SPP QR, Perpustakaan, dan Ringkasan Eksekutif
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Core Modules */}
        <section
          id="fitur"
          className="border-t border-border-subtle bg-surface-card py-14 px-4 sm:px-8"
        >
          <div className="max-w-7xl mx-auto space-y-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 dark:text-white text-balance">
                Ekosistem modul akademik dan administrasi yang saling terhubung.
              </h2>
              <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
                Dirancang untuk alur kerja sekolah menengah nyata dengan validasi sisi server dan
                audit trail terstruktur.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="md:col-span-2 rounded-2xl border border-border-subtle bg-surface-bg p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center">
                    <ClipboardCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                      01. Akademik, Jadwal & Penilaian Terbobot
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Presensi cepat · Jadwal anti-bentrok · Rapor sementara print-ready
                    </p>
                  </div>
                </div>
                <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Wali kelas mencatat kehadiran harian dan catatan siswa dalam satu layar, guru
                  mengunggah materi PDF beserta tugas berbatas waktu, dan nilai akhir dihitung
                  otomatis di server berdasarkan bobot Tugas, UTS, dan UAS.
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface-bg p-6 space-y-3">
                <div className="h-10 w-10 rounded-xl bg-accent-50 dark:bg-accent-700/20 text-accent-600 flex items-center justify-center">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  02. CBT Anti-Cheat & AI
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Timer server, batas perpindahan tab, generator draf soal Gemini AI, serta analisis
                  5 butir soal tersulit.
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface-bg p-6 space-y-3">
                <div className="h-10 w-10 rounded-xl bg-success-50 dark:bg-success-700/20 text-success-600 dark:text-success-400 flex items-center justify-center">
                  <Wallet className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  03. Keuangan SPP & Kuitansi QR
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Penagihan massal per kelas, verifikasi bukti transfer via signed URL, dan kuitansi
                  digital yang dapat diverifikasi publik.
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface-bg p-6 space-y-3">
                <div className="h-10 w-10 rounded-xl bg-warning-50 dark:bg-warning-700/20 text-warning-600 dark:text-warning-400 flex items-center justify-center">
                  <BookOpen className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  04. Perpustakaan, Ekskul & Aset
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Katalog peminjaman buku, pendaftaran & presensi ekstrakurikuler, inventaris
                  sarpras, serta catatan prestasi dan poin disiplin.
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface-bg p-6 space-y-3">
                <div className="h-10 w-10 rounded-xl bg-info-50 dark:bg-info-700/20 text-info-600 dark:text-info-400 flex items-center justify-center">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  05. Layanan BK & Ringkasan Kepsek
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Konseling anonim dengan isolasi privasi ketat, kalender akademik bersama, dan
                  AI Weekly Briefing tanpa mengekspos data pribadi siswa.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6 Roles & Receipt Verify */}
        <section id="peran" className="max-w-7xl mx-auto px-4 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <h2 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
              Akses terisolasi sesuai tanggung jawab
            </h2>
            <div className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-surface-card overflow-hidden">
              {ROLE_HIGHLIGHTS.map((item) => (
                <div key={item.role} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white shrink-0">
                    {item.role}
                  </span>
                  <span className="text-xs text-neutral-600 dark:text-neutral-400 sm:text-right max-w-md">
                    {item.summary}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            id="verifikasi"
            className="lg:col-span-5 rounded-2xl border border-border-subtle bg-surface-card p-6 shadow-card space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center">
                <QrCode className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  Verifikasi Kuitansi SPP Publik
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Cek keabsahan kode pembayaran resmi tanpa perlu login
                </p>
              </div>
            </div>

            <form onSubmit={handleVerifySubmit} className="space-y-3">
              <div className="relative">
                <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={receiptCode}
                  onChange={(e) => setReceiptCode(e.target.value)}
                  placeholder="Masukkan kode kuitansi (contoh: EC26NOV88X1Q)"
                  className="w-full rounded-lg border border-border-subtle bg-surface-bg pl-9 pr-3 py-2.5 text-sm font-mono uppercase text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-ring-focus"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-colors"
                >
                  <span>Periksa Keabsahan</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <Link
                  to="/verify/EC26NOV88X1Q"
                  className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline px-2 py-1"
                >
                  Lihat contoh kuitansi
                </Link>
              </div>
            </form>

            <div className="pt-3 border-t border-border-subtle flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                Data pribadi siswa tetap terlindungi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Real-time
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border-subtle bg-surface-card py-6 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-500 dark:text-neutral-400">
          <span>SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah</span>
          <div className="flex flex-wrap items-center gap-4">
            <ConnectionStatusBadge />
            <Link to="/privasi" className="hover:text-neutral-900 dark:hover:text-white transition-colors">
              {isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
            </Link>
            <Link to="/syarat" className="hover:text-neutral-900 dark:hover:text-white transition-colors">
              {isEn ? 'Terms of Service' : 'Syarat & Ketentuan'}
            </Link>
            <Link to="/developers" className="hover:text-neutral-900 dark:hover:text-white transition-colors">
              Developer API
            </Link>
            <Link to="/login" className="font-medium text-primary-600 dark:text-primary-400 hover:underline">
              {isEn ? 'Sign In' : 'Masuk Portal'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
