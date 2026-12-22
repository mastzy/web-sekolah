import { useEffect } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, Terminal, X } from 'lucide-react';

interface EnvSetupModalProps {
  open: boolean;
  onClose: () => void;
}

export function EnvSetupModal({ open, onClose }: EnvSetupModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="env-setup-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl border border-border-subtle bg-surface-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border-subtle bg-surface-card px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="env-setup-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Cara Mengatur Environment Supabase
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Panduan konfigurasi untuk AI Studio Preview, Vercel Production, dan Lokal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-surface-muted hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Tutup panduan"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6 text-sm text-slate-700 dark:text-slate-200">
          <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-semibold">Mengapa perlu restart / hard reload?</p>
                <p>
                  Vite menanamkan variabel <code className="font-mono">import.meta.env.VITE_*</code>{' '}
                  saat proses build/bundling, bukan saat runtime. Setelah menambahkan atau
                  mengubah environment variable, preview atau deployment <strong>wajib</strong>{' '}
                  di-rebuild / restart dan di-hard reload (<code className="font-mono">Ctrl+Shift+R</code>).
                </p>
              </div>
            </div>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              A. Google AI Studio Build Mode (Preview)
            </h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Buka panel pengaturan environment pada workspace AI Studio
                (<strong>Settings → Environment Variables</strong>, <strong>Secrets panel</strong>,
                atau <strong>App Settings → Env</strong>).
              </li>
              <li>
                Tambahkan variabel <strong>PUBLIC</strong> untuk browser (preview):
                <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  <li>VITE_SUPABASE_URL=https://xxxxx.supabase.co</li>
                  <li>VITE_SUPABASE_ANON_KEY=eyJhbGciOi...</li>
                  <li>VITE_APP_URL=https://... (opsional: URL preview AI Studio / http://localhost:3000)</li>
                  <li>VITE_TURNSTILE_SITE_KEY=0x4AAA... (opsional untuk preview)</li>
                </ul>
              </li>
              <li>
                Jika menguji fitur AI, R2, atau login wali live, tambahkan juga variabel{' '}
                <strong>SERVER-ONLY</strong>: <code className="font-mono">GEMINI_API_KEY</code>,{' '}
                <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>,{' '}
                <code className="font-mono">R2_*</code>, dan{' '}
                <code className="font-mono">TURNSTILE_SECRET_KEY</code>.
              </li>
              <li>
                Simpan perubahan, lalu lakukan <strong>Restart Preview</strong> dan tekan{' '}
                <code className="font-mono">Ctrl+Shift+R</code> (hard reload) agar{' '}
                <code className="font-mono">import.meta.env</code> ter-rebuild.
              </li>
            </ol>
          </section>

          <section className="space-y-2 border-t border-border-subtle pt-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              B. Vercel (Production & Preview)
            </h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Masuk ke dashboard Vercel proyek Anda → <strong>Settings → Environment Variables</strong>.
              </li>
              <li>
                Tambahkan variabel public untuk scope <strong>Production</strong> dan{' '}
                <strong>Preview</strong>:
                <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  <li>VITE_SUPABASE_URL=https://xxxxx.supabase.co</li>
                  <li>VITE_SUPABASE_ANON_KEY=eyJhbGciOi...</li>
                  <li>VITE_APP_URL=https://sekolah.toikzakiyudin.my.id</li>
                  <li>VITE_PUBLIC_APP_URL=https://sekolah.toikzakiyudin.my.id</li>
                  <li>VITE_TURNSTILE_SITE_KEY=0x4AAA...</li>
                </ul>
              </li>
              <li>
                Pastikan variabel server-only (<code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>,{' '}
                <code className="font-mono">GEMINI_API_KEY</code>, <code className="font-mono">R2_*</code>,{' '}
                <code className="font-mono">TURNSTILE_SECRET_KEY</code>) tetap terpasang tanpa prefix{' '}
                <code className="font-mono">VITE_</code>.
              </li>
              <li>
                Klik menu <strong>Deployments → Redeploy</strong> secara manual dari dashboard
                Vercel (dan bila perlu nonaktifkan build cache) agar nilai env baru ikut terbaca saat build.
              </li>
            </ol>
          </section>

          <section className="space-y-2 border-t border-border-subtle pt-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Terminal className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <span>C. Pengembangan Lokal</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Salin template ke <code className="font-mono">.env.local</code>, isi nilai Supabase
              Anda tanpa tanda kutip/spasi berlebih, lalu jalankan server development:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-slate-100">
              {`cp .env.example .env.local\nnpm run dev`}
            </pre>
          </section>

          <section className="rounded-lg border border-border-subtle bg-surface-muted p-3.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100">Aturan Keamanan Penting</p>
                <p>
                  Vite hanya mengekspos variabel berprefix <code className="font-mono">VITE_</code>{' '}
                  ke browser. <strong>Jangan pernah</strong> memakai prefix{' '}
                  <code className="font-mono">VITE_</code> untuk rahasia server (
                  <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>,{' '}
                  <code className="font-mono">GEMINI_API_KEY</code>,{' '}
                  <code className="font-mono">R2_SECRET_ACCESS_KEY</code>,{' '}
                  <code className="font-mono">TURNSTILE_SECRET_KEY</code>) dan jangan commit{' '}
                  <code className="font-mono">.env</code> atau{' '}
                  <code className="font-mono">.env.local</code> ke Git.
                </p>
              </div>
            </div>
          </section>
        </div>

        <div className="flex justify-end border-t border-border-subtle bg-surface-muted px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
