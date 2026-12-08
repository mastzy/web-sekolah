import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';

interface ServerKpiPayload {
  attendance_rate_pct: number;
  total_attendance_records: number;
  invoices_paid: number;
  invoices_pending: number;
  invoices_unpaid: number;
  tickets_darurat: number;
  tickets_penting: number;
  tickets_normal: number;
}

export function KepsekDashboardPage() {
  const {
    session,
    attendances,
    invoices,
    tickets,
    briefings,
    getAuthHeaders,
    generateWeeklyBriefing,
    notify,
  } = useEduCore();

  const [weekStart, setWeekStart] = useState('2026-12-01');
  const [weekEnd, setWeekEnd] = useState('2026-12-07');
  const [generating, setGenerating] = useState(false);

  const [serverKpi, setServerKpi] = useState<ServerKpiPayload | null>(null);
  const [kpiLoading, setKpiLoading] = useState(false);
  const [kpiError, setKpiError] = useState<string | null>(null);

  const fetchServerKpi = async () => {
    setKpiLoading(true);
    setKpiError(null);
    try {
      const resp = await fetch('/api/kepsek/kpi', {
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memuat agregat KPI sekolah.');
      }
      if (json.data) {
        setServerKpi(json.data as ServerKpiPayload);
      }
    } catch (err) {
      setKpiError(
        err instanceof Error ? err.message : 'Gagal memuat KPI dari server.'
      );
    } finally {
      setKpiLoading(false);
    }
  };

  useEffect(() => {
    void fetchServerKpi();
  }, [session?.id]);

  const localKpis = useMemo(() => {
    const totalAtt = attendances.length;
    const hadir = attendances.filter((a) => a.status === 'hadir').length;
    const attendancePct = totalAtt > 0 ? Math.round((hadir / totalAtt) * 100) : 0;

    const paidCount = invoices.filter((i) => i.status === 'paid').length;
    const pendingCount = invoices.filter(
      (i) => i.status === 'pending_verification'
    ).length;
    const unpaidCount = invoices.filter(
      (i) => i.status === 'unpaid' || i.status === 'rejected'
    ).length;

    const openTickets = tickets.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    );
    const darurat = openTickets.filter((t) => t.urgency === 'darurat').length;
    const penting = openTickets.filter((t) => t.urgency === 'penting').length;
    const normal = openTickets.filter((t) => t.urgency === 'normal').length;

    return {
      attendance_rate_pct: attendancePct,
      total_attendance_records: totalAtt,
      invoices_paid: paidCount,
      invoices_pending: pendingCount,
      invoices_unpaid: unpaidCount,
      tickets_darurat: darurat,
      tickets_penting: penting,
      tickets_normal: normal,
    };
  }, [attendances, invoices, tickets]);

  const kpis = serverKpi ?? localKpis;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await generateWeeklyBriefing(weekStart, weekEnd);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Gagal membuat AI Weekly Briefing.',
        'error'
      );
    } finally {
      setGenerating(false);
    }
  };

  const latestBriefing = briefings[0] || null;

  return (
    <DashboardLayout
      title="Executive KPI & AI Weekly Briefing"
      subtitle="Ringkasan operasional sekolah berbasis data agregat anonim tanpa mengekspos data pribadi siswa."
    >
      {kpiError && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-4">
          <span>
            Menampilkan kalkulasi lokal sementara ({kpiError})
          </span>
          <button
            type="button"
            onClick={() => fetchServerKpi()}
            className="inline-flex items-center gap-1 font-medium underline"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Coba Ulang</span>
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Kehadiran Minggu Ini
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-emerald-700">
            {kpiLoading && !serverKpi ? '...' : `${kpis.attendance_rate_pct}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Dari {kpis.total_attendance_records} catatan presensi
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Tagihan SPP Lunas</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {kpiLoading && !serverKpi ? '...' : kpis.invoices_paid}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.invoices_pending} menunggu · {kpis.invoices_unpaid} belum lunas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Tiket Darurat Aktif</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-red-700">
            {kpiLoading && !serverKpi ? '...' : kpis.tickets_darurat}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Prioritas penanganan segera
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Tiket Penting & Normal
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-indigo-700">
            {kpiLoading && !serverKpi
              ? '...'
              : kpis.tickets_penting + kpis.tickets_normal}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.tickets_penting} penting · {kpis.tickets_normal} normal
          </p>
        </div>
      </div>

      {/* Generator Control */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Awal Minggu
              </label>
              <input
                type="date"
                value={weekStart}
                onChange={(e) => setWeekStart(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Akhir Minggu
              </label>
              <input
                type="date"
                value={weekEnd}
                onChange={(e) => setWeekEnd(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {generating ? 'Menyusun Briefing...' : 'Generate AI Weekly Briefing'}
            </span>
          </button>
        </div>

        {latestBriefing && (
          <div className="mt-6 pt-6 border-t border-slate-200">
            <div className="flex items-center justify-between gap-4 mb-2">
              <h2 className="text-base font-semibold text-slate-900">
                Briefing Eksekutif Terbaru
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {latestBriefing.week_start} s.d. {latestBriefing.week_end}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">
              {latestBriefing.content}
            </p>
          </div>
        )}
      </div>

      {/* History */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Riwayat AI Weekly Briefing ({briefings.length})
        </h2>
        <div className="divide-y divide-slate-200">
          {briefings.map((b) => (
            <div key={b.id} className="py-4 first:pt-0 last:pb-0">
              <p className="text-xs font-mono tabular-nums text-slate-500 mb-1.5">
                Periode {b.week_start} – {b.week_end} · Dibuat{' '}
                {new Date(b.created_at).toLocaleString('id-ID')}
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">
                {b.content}
              </p>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
