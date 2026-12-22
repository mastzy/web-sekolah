import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import packageJson from '../../package.json';
import { useEduCore } from '../context/EduCoreContext';
import { env, getSupabaseConfigDiagnostics } from '../lib/env';
import { ROLE_LABELS } from '../lib/rbac';
import { ConnectionStatusBadge } from '../components/ConnectionStatusBadge';
import { EnvSetupModal } from '../components/EnvSetupModal';

interface ServerHealthState {
  loading: boolean;
  reachable: boolean;
  supabaseConfigured: boolean | null;
  geminiConfigured: boolean | null;
}

function StatusRow({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border-subtle last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 font-mono">{label}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <XCircle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
        )}
        <span
          className={`text-xs font-medium ${
            ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-200'
          }`}
        >
          {detail}
        </span>
      </div>
    </div>
  );
}

export function StatusPage() {
  const { session, logout } = useEduCore();
  const navigate = useNavigate();
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [health, setHealth] = useState<ServerHealthState>({
    loading: true,
    reachable: false,
    supabaseConfigured: null,
    geminiConfigured: null,
  });

  const diag = getSupabaseConfigDiagnostics();

  const fetchServerHealth = async () => {
    setHealth((prev) => ({ ...prev, loading: true }));
    try {
      const resp = await fetch('/api/health');
      if (!resp.ok) {
        setHealth({
          loading: false,
          reachable: false,
          supabaseConfigured: null,
          geminiConfigured: null,
        });
        return;
      }
      const json = await resp.json();
      setHealth({
        loading: false,
        reachable: true,
        supabaseConfigured: Boolean(
          json?.supabaseConfigured ?? json?.data?.supabaseConfigured
        ),
        geminiConfigured: Boolean(json?.geminiConfigured ?? json?.data?.geminiConfigured),
      });
    } catch {
      setHealth({
        loading: false,
        reachable: false,
        supabaseConfigured: null,
        geminiConfigured: null,
      });
    }
  };

  useEffect(() => {
    fetchServerHealth();
  }, []);

  const urlDetail =
    diag.urlStatus === 'ok'
      ? `OK${diag.urlSource ? ` (${diag.urlSource})` : ''}`
      : diag.urlStatus === 'empty'
        ? 'Kosong'
        : `Format tidak valid${diag.urlReason ? ` (${diag.urlReason})` : ''}`;

  const keyDetail =
    diag.anonKeyStatus === 'ok'
      ? `OK (${diag.anonKeyStartsWithEyJ ? 'prefiks eyJ, ' : ''}${diag.anonKeyLength} karakter)`
      : diag.anonKeyStatus === 'empty'
        ? 'Kosong'
        : `Format tidak valid (${diag.anonKeyLength} karakter)`;

  const sessionModeLabel = !session
    ? 'Tidak Ada Sesi Aktif'
    : session.isDemo
      ? `Mode Demo (${ROLE_LABELS[session.role]})`
      : `Live Supabase (${ROLE_LABELS[session.role]})`;

  const handleExitDemo = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-surface-muted flex flex-col">
      <header className="bg-surface-card border-b border-border-subtle px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                SakuSekolah · Diagnostik Environment
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {session?.isDemo && (
              <button
                type="button"
                onClick={() => void handleExitDemo()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warning-300 dark:border-warning-700/60 bg-warning-50 dark:bg-warning-500/10 px-3 py-1.5 text-xs font-semibold text-warning-800 dark:text-warning-200 hover:bg-warning-100 dark:hover:bg-warning-500/20 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar dari Mode Demo &amp; Login Live</span>
              </button>
            )}
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Login</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-surface-card p-5">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Status Koneksi & Konfigurasi Build
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Menampilkan status keterisian variabel client & build environment tanpa mengekspos nilai rahasia.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <ConnectionStatusBadge forceShow />
            <button
              type="button"
              onClick={() => setSetupModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Cara mengatur</span>
            </button>
          </div>
        </div>

        {/* Client Env Status */}
        <section className="rounded-xl border border-border-subtle bg-surface-card p-6">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Environment Client (Vite Build-Time)
            </h2>
          </div>

          <div>
            <StatusRow
              label="VITE_SUPABASE_URL"
              ok={diag.urlStatus === 'ok'}
              detail={urlDetail}
            />
            <StatusRow
              label="VITE_SUPABASE_ANON_KEY"
              ok={diag.anonKeyStatus === 'ok'}
              detail={keyDetail}
            />
            <StatusRow
              label="VITE_APP_URL / VITE_PUBLIC_APP_URL"
              ok={diag.appUrlConfigured}
              detail={diag.appUrlConfigured ? 'OK (terisi)' : 'Fallback window.location.origin'}
            />
            <StatusRow
              label="VITE_TURNSTILE_SITE_KEY"
              ok={diag.turnstileConfigured}
              detail={diag.turnstileConfigured ? 'OK (terisi)' : 'Kosong (mode verifikasi pratinjau)'}
            />
            <StatusRow
              label="VITE_SHOW_STATUS_BADGE"
              ok={env.showStatusBadge}
              detail={env.showStatusBadge ? 'Aktif (ditampilkan di login)' : 'Disembunyikan'}
            />
          </div>

          {!diag.configured && (
            <div className="mt-4 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-100">
              <strong>Ringkasan:</strong> {diag.issueSummary}
            </div>
          )}
        </section>

        {/* Runtime & Build Metadata */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-border-subtle bg-surface-card p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Informasi Build & Sesi
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Versi Aplikasi</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  v{packageJson.version}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Environment Build</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {diag.buildEnvironment} (mode: {diag.mode})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Hostname</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                  {diag.hostname}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Status Sesi Aktif</dt>
                <dd
                  className={`font-medium ${
                    session
                      ? session.isDemo
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {sessionModeLabel}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-border-subtle bg-surface-card p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Status Server API (/api/health)
                </h2>
              </div>
              <button
                type="button"
                onClick={fetchServerHealth}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${health.loading ? 'animate-spin' : ''}`} />
                <span>Segarkan</span>
              </button>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">API Express</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {health.loading
                    ? 'Memeriksa...'
                    : health.reachable
                      ? 'Terjangkau (200 OK)'
                      : 'Tidak terjangkau'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Supabase Server Env</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {health.supabaseConfigured === null
                    ? '-'
                    : health.supabaseConfigured
                      ? 'OK'
                      : 'Belum dikonfigurasi'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Gemini API Key (Server)</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {health.geminiConfigured === null
                    ? '-'
                    : health.geminiConfigured
                      ? 'OK'
                      : 'Belum dikonfigurasi'}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </main>

      <EnvSetupModal open={setupModalOpen} onClose={() => setSetupModalOpen(false)} />
    </div>
  );
}
