import React, { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import { isSupabaseConfigured } from '../lib/env';
import { ROLE_DASHBOARD_HOME } from '../lib/rbac';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { ConnectionStatusBadge } from '../components/ConnectionStatusBadge';
import { EnvSetupModal } from '../components/EnvSetupModal';
import { ThemeToggle } from '../components/ui';
import type { UserRole } from '../types/educore';

const DEMO_CARDS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
}> = [
  {
    role: 'super_admin',
    title: 'Tata Usaha (TU)',
    subtitle: 'Master data, tagihan SPP, perpustakaan, aset & laporan',
  },
  {
    role: 'guru',
    title: 'Guru / Wali Kelas',
    subtitle: 'Presensi kelas, absen guru, materi, penilaian & CBT',
  },
  {
    role: 'guru_bk',
    title: 'Guru BK',
    subtitle: 'Triase tiket konseling anonim, disiplin & catatan privat',
  },
  {
    role: 'siswa',
    title: 'Siswa',
    subtitle: 'Jadwal, materi, CBT ber-timer, perpustakaan & ekskul',
  },
  {
    role: 'wali_murid',
    title: 'Wali Murid',
    subtitle: 'Pantau presensi, rapor, disiplin anak & kuitansi QR',
  },
  {
    role: 'kepala_sekolah',
    title: 'Kepala Sekolah',
    subtitle: 'KPI agregat, pengumuman, laporan & AI Weekly Briefing',
  },
];

export function LoginPage() {
  const { loginDemo, loginWithEmail, loginAsParent } = useEduCore();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'staff' | 'parent'>('staff');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [nisn, setNisn] = useState('');
  const [pin, setPin] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const supabaseReady = isSupabaseConfigured();

  const handleTurnstileVerify = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!isSupabaseConfigured()) {
      setErrorMsg(
        'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di environment, lalu reload. Gunakan Mode Demo 1-Klik di bawah untuk mencoba seluruh fitur.'
      );
      return;
    }
    setLoading(true);
    try {
      const user = await loginWithEmail(email, password);
      navigate(ROLE_DASHBOARD_HOME[user.role]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const handleParentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!turnstileToken) {
      setErrorMsg('Selesaikan verifikasi Cloudflare Turnstile terlebih dahulu.');
      return;
    }
    setLoading(true);
    try {
      const user = await loginAsParent({
        nisn,
        pin,
        turnstile_token: turnstileToken,
      });
      navigate(ROLE_DASHBOARD_HOME[user.role]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal login wali murid.');
      setTurnstileReset((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoClick = (role: UserRole) => {
    const user = loginDemo(role);
    navigate(ROLE_DASHBOARD_HOME[user.role]);
  };

  return (
    <div className="min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100 flex flex-col">
      {/* Compact Header */}
      <header className="bg-surface-card border-b border-border-subtle px-4 sm:px-8">
        <div className="max-w-7xl mx-auto h-16 flex items-center justify-between gap-4">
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

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/verify/EC26NOV88X1Q"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Verifikasi Kuitansi</span>
            </Link>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      {/* Split 2-Column Main */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Brand Visual + Highlights */}
        <section className="lg:col-span-6 flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface-card overflow-hidden shadow-card">
          <div className="relative h-56 sm:h-64 lg:h-72 overflow-hidden bg-neutral-900">
            {!heroImgError ? (
              <img
                src="/src/assets/images/sakusekolah_campus_hero_1796744251858.jpg"
                alt="Gedung sekolah modern SakuSekolah"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-primary-800 via-primary-900 to-neutral-950 flex items-center justify-center">
                <GraduationCap className="h-16 w-16 text-primary-300/40" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/90 via-neutral-950/35 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 text-white">
              <p className="text-xs text-neutral-300">
                SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance">
                Satu portal terpadu untuk seluruh warga sekolah.
              </h1>
            </div>
          </div>

          <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                Cakupan Operasional Terintegrasi
              </h2>
              <ul className="space-y-2.5 text-xs text-neutral-600 dark:text-neutral-300">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                  <span>
                    Presensi harian, jadwal anti-bentrok, materi & tugas, serta rapor cetak berbobot
                    server.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="h-4 w-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                  <span>
                    Ujian CBT anti-cheat dengan generator soal Gemini AI & analisis 5 butir soal
                    tersulit.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                  <span>
                    Keuangan SPP ber-QR, perpustakaan, ekskul, sarpras, disiplin siswa, dan layanan
                    konseling BK.
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
              <ConnectionStatusBadge forceShow />
              <div className="flex items-center gap-3 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <Link to="/privasi" className="hover:text-neutral-900 dark:hover:text-white">
                  Privasi
                </Link>
                <Link to="/syarat" className="hover:text-neutral-900 dark:hover:text-white">
                  Syarat
                </Link>
                <Link
                  to="/status"
                  className="hover:text-neutral-900 dark:hover:text-white"
                >
                  Diagnostik →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Auth Form + Prominent Mode Demo */}
        <section className="lg:col-span-6 flex flex-col gap-6">
          <div className="rounded-2xl border border-border-subtle bg-surface-card p-6 shadow-card">
            <div className="mb-5">
              <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                Masuk ke Akun Anda
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Pilih metode masuk untuk Staf/Guru/Siswa atau Wali Murid.
              </p>
            </div>

            <div className="flex p-1 bg-surface-muted rounded-xl mb-5 border border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('staff');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  activeTab === 'staff'
                    ? 'bg-surface-card text-neutral-900 dark:text-white shadow-soft'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                Staf, Guru & Siswa
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('parent');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  activeTab === 'parent'
                    ? 'bg-surface-card text-neutral-900 dark:text-white shadow-soft'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                Wali Murid (NISN + PIN)
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-xl border border-danger-100 dark:border-danger-700/50 bg-danger-50 dark:bg-danger-700/15 px-4 py-3 text-xs text-danger-700 dark:text-danger-100">
                {errorMsg}
              </div>
            )}

            {activeTab === 'staff' ? (
              <form onSubmit={handleStaffLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Alamat Email Sekolah
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@sekolah.my.id"
                      className="w-full rounded-lg border border-border-subtle bg-surface-bg pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-ring-focus"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full rounded-lg border border-border-subtle bg-surface-bg pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-ring-focus"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-60 transition-colors shadow-soft"
                >
                  {loading ? 'Memverifikasi sesi...' : 'Masuk dengan Supabase Auth'}
                </button>

                {!supabaseReady && (
                  <div className="rounded-xl border border-warning-100 dark:border-warning-700/50 bg-warning-50 dark:bg-warning-700/15 px-3.5 py-2.5 text-xs text-warning-700 dark:text-warning-100 space-y-1.5">
                    <p className="leading-relaxed">
                      Supabase belum dikonfigurasi. Atur{' '}
                      <code className="font-mono">VITE_SUPABASE_URL</code> dan{' '}
                      <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> di environment,
                      atau gunakan <strong>Mode Demo 1-Klik</strong> di bawah.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSetupModalOpen(true)}
                      className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400 underline underline-offset-2"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      <span>Cara mengatur</span>
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <form onSubmit={handleParentLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    NISN Siswa
                  </label>
                  <div className="relative">
                    <UserCheck className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={nisn}
                      onChange={(e) => setNisn(e.target.value)}
                      placeholder="Contoh: 0094812301"
                      className="w-full rounded-lg border border-border-subtle bg-surface-bg pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-ring-focus"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    PIN Akses Wali
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="6 digit PIN (demo: 123456)"
                      className="w-full rounded-lg border border-border-subtle bg-surface-bg pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-ring-focus"
                    />
                  </div>
                </div>

                <TurnstileWidget
                  onVerify={handleTurnstileVerify}
                  resetSignal={turnstileReset}
                />

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-60 transition-colors shadow-soft"
                >
                  {loading ? 'Memverifikasi NISN & Turnstile...' : 'Masuk Sebagai Wali Murid'}
                </button>
              </form>
            )}
          </div>

          {/* Prominent Mode Demo 1-Klik */}
          <div className="rounded-2xl border border-primary-200 dark:border-primary-800/60 bg-surface-card p-6 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                  Masuk Mode Demo 1-Klik
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Uji seluruh fitur 6 role sekolah di memori browser tanpa menulis ke database live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDemoClick('super_admin')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-colors whitespace-nowrap"
              >
                <span>Masuk Mode Demo</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_CARDS.map((card) => (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => handleDemoClick(card.role)}
                  className="group text-left rounded-xl border border-border-subtle bg-surface-bg p-3.5 hover:border-primary-400 dark:hover:border-primary-600 hover:bg-primary-50/50 dark:hover:bg-primary-950/30 transition-all duration-150"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-neutral-900 dark:text-white group-hover:text-primary-700 dark:group-hover:text-primary-300">
                      {card.title}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-neutral-400 group-hover:text-primary-600 dark:group-hover:text-primary-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2">
                    {card.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>

      <EnvSetupModal open={setupModalOpen} onClose={() => setSetupModalOpen(false)} />
    </div>
  );
}
