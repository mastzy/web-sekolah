import { Link } from 'react-router-dom';
import { useEduCore } from '../context/EduCoreContext';
import { env, getSupabaseConfigDiagnostics } from '../lib/env';

interface ConnectionStatusBadgeProps {
  forceShow?: boolean;
}

export function ConnectionStatusBadge({ forceShow = false }: ConnectionStatusBadgeProps) {
  const { session } = useEduCore();

  if (!forceShow && !env.showStatusBadge) {
    return null;
  }

  const diag = getSupabaseConfigDiagnostics();
  const isDemoActive = Boolean(session?.isDemo);

  let dotClass = 'bg-warning-500';
  let borderClass =
    'border-warning-100 dark:border-warning-700/50 bg-warning-50 dark:bg-warning-700/15 text-warning-700 dark:text-warning-100 hover:bg-warning-100/80';
  let label = 'Supabase: Belum dikonfigurasi';
  let tooltip = `${diag.issueSummary} Klik untuk membuka halaman diagnostik /status.`;

  if (isDemoActive) {
    dotClass = 'bg-primary-600 dark:bg-primary-400';
    borderClass =
      'border-primary-200 dark:border-primary-800/70 bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 hover:bg-primary-100/80';
    label = 'Mode Demo';
    tooltip = `Sesi demo berjalan di memori browser. Status Supabase live: ${
      diag.configured ? 'Terhubung' : diag.issueSummary
    }`;
  } else if (session && diag.configured) {
    dotClass = 'bg-success-500';
    borderClass =
      'border-success-100 dark:border-success-700/50 bg-success-50 dark:bg-success-700/15 text-success-700 dark:text-success-100 hover:bg-success-100/80';
    label = 'Live Supabase';
    tooltip = `Sesi login live aktif untuk ${session.role}. VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY valid. Klik untuk detail /status.`;
  } else if (diag.configured) {
    dotClass = 'bg-success-500';
    borderClass =
      'border-success-100 dark:border-success-700/50 bg-success-50 dark:bg-success-700/15 text-success-700 dark:text-success-100 hover:bg-success-100/80';
    label = 'Supabase: Terhubung';
    tooltip = 'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY valid. Klik untuk detail /status.';
  }

  return (
    <Link
      to="/status"
      title={tooltip}
      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${borderClass}`}
    >
      <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}
