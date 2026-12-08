import React, { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  UserCheck,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import { ROLE_DASHBOARD_HOME } from '../lib/rbac';
import { TurnstileWidget } from '../components/TurnstileWidget';
import type { UserRole } from '../types/educore';

const DEMO_CARDS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
}> = [
  {
    role: 'super_admin',
    title: 'Tata Usaha (TU)',
    subtitle: 'Master data, tagihan SPP, verifikasi bukti & tiket sarpras',
  },
  {
    role: 'guru',
    title: 'Guru / Wali Kelas',
    subtitle: 'Presensi cepat, pembuatan soal CBT & tiket saya',
  },
  {
    role: 'guru_bk',
    title: 'Guru BK',
    subtitle: 'Triase tiket konseling anonim & catatan internal privat',
  },
  {
    role: 'siswa',
    title: 'Siswa',
    subtitle: 'Riwayat presensi, ujian CBT ber-timer & ajukan tiket',
  },
  {
    role: 'wali_murid',
    title: 'Wali Murid',
    subtitle: 'Presensi anak, unggah bukti SPP & kuitansi QR',
  },
  {
    role: 'kepala_sekolah',
    title: 'Kepala Sekolah',
    subtitle: 'KPI agregat sekolah & AI Weekly Briefing',
  },
];

export function LoginPage() {
  const { loginDemo, loginWithEmail, loginAsParent, supabaseAvailable } = useEduCore();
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

  const handleTurnstileVerify = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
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
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              EduCore SIM
            </span>
          </div>
          <Link
            to="/verify/EC26NOV88X1Q"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
          >
            <QrCode className="h-4 w-4" />
            <span>Verifikasi Kuitansi</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Login Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Masuk ke Portal Sekolah
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Satu akses terpadu untuk staf, guru, siswa, dan wali murid.
            </p>
          </div>

          <div className="flex p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab('staff');
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'staff'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staf & Siswa (Email)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('parent');
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'parent'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Wali Murid (NISN + PIN)
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          {activeTab === 'staff' ? (
            <form onSubmit={handleStaffLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Alamat Email Sekolah
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@sekolah.my.id"
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {loading ? 'Memverifikasi sesi...' : 'Masuk dengan Supabase Auth'}
              </button>

              {!supabaseAvailable && (
                <p className="text-xs text-slate-500">
                  Environment Supabase belum diisi; silakan gunakan tombol Mode Demo di samping untuk pratinjau penuh.
                </p>
              )}
            </form>
          ) : (
            <form onSubmit={handleParentLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  NISN Siswa
                </label>
                <div className="relative">
                  <UserCheck className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="Contoh: 0094812301"
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  PIN Akses Wali
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="6 digit PIN (demo: 123456)"
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {loading ? 'Memverifikasi NISN & Turnstile...' : 'Masuk Sebagai Wali Murid'}
              </button>
            </form>
          )}
        </section>

        {/* Right: 1-Click Mode Demo */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Masuk Mode Demo 1-Klik
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Uji seluruh alur kerja 6 role sekolah secara instan menggunakan data contoh terstruktur tanpa mengubah database live.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {DEMO_CARDS.map((card) => (
              <button
                key={card.role}
                type="button"
                onClick={() => handleDemoClick(card.role)}
                className="group text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-900 group-hover:text-indigo-700">
                    Masuk Mode Demo · {card.title}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {card.subtitle}
                </p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
