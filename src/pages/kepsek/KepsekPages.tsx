import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  FileCheck2,
  GraduationCap,
  Printer,
  RefreshCw,
  Sparkles,
  Ticket,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { SvgBarChart, SvgDonutChart, SvgLineChart } from '../../components/charts/SvgCharts';
import { EmptyState } from '../../components/UiStates';
import { Card, CardBody, CardHeader, KpiCard } from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { KepsekWellbeingSummaryCard } from '../wellbeing/WellbeingPages';

interface ServerKpiPayload {
  attendance_rate_pct: number;
  total_attendance_records: number;
  invoices_paid: number;
  invoices_pending: number;
  invoices_unpaid: number;
  tickets_darurat: number;
  tickets_penting: number;
  tickets_normal: number;
  cbt_attempts_completed_week?: number;
  cbt_avg_score_week?: number | null;
}

export function KepsekDashboardPage() {
  const {
    session,
    attendances,
    invoices,
    tickets,
    cbtAttempts,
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
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const localKpis = useMemo<ServerKpiPayload>(() => {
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

    const completedCbt = cbtAttempts.filter((a) => a.submitted_at);
    const scores = completedCbt
      .map((a) => a.score)
      .filter((s): s is number => typeof s === 'number');
    const avgScore =
      scores.length > 0
        ? Number((scores.reduce((acc, s) => acc + s, 0) / scores.length).toFixed(1))
        : null;

    return {
      attendance_rate_pct: attendancePct,
      total_attendance_records: totalAtt,
      invoices_paid: paidCount,
      invoices_pending: pendingCount,
      invoices_unpaid: unpaidCount,
      tickets_darurat: darurat,
      tickets_penting: penting,
      tickets_normal: normal,
      cbt_attempts_completed_week: completedCbt.length,
      cbt_avg_score_week: avgScore,
    };
  }, [attendances, invoices, tickets, cbtAttempts]);

  const kpis = session?.isDemo ? localKpis : serverKpi ?? localKpis;

  // Weekly Attendance Trend (up to 7 latest distinct dates)
  const attendanceTrend = useMemo(() => {
    const byDate = new Map<string, { total: number; hadir: number }>();
    for (const att of attendances) {
      const curr = byDate.get(att.date) || { total: 0, hadir: 0 };
      curr.total += 1;
      if (att.status === 'hadir') curr.hadir += 1;
      byDate.set(att.date, curr);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, val]) => ({
        date,
        shortLabel: date.slice(5),
        pct: val.total > 0 ? Math.round((val.hadir / val.total) * 100) : 0,
        hadir: val.hadir,
        total: val.total,
      }));
  }, [attendances]);

  // SPP Payment Ratio
  const invoiceRatio = useMemo(() => {
    const total = kpis.invoices_paid + kpis.invoices_pending + kpis.invoices_unpaid;
    const paidPct = total > 0 ? Math.round((kpis.invoices_paid / total) * 100) : 0;
    const pendingPct = total > 0 ? Math.round((kpis.invoices_pending / total) * 100) : 0;
    const unpaidPct = total > 0 ? Math.max(0, 100 - paidPct - pendingPct) : 0;
    return { total, paidPct, pendingPct, unpaidPct };
  }, [kpis]);

  // Ticket Category & Urgency Distribution
  const ticketDistribution = useMemo(() => {
    const sarpras = tickets.filter((t) => t.ticket_type === 'sarpras').length;
    const peminjaman = tickets.filter((t) => t.ticket_type === 'peminjaman').length;
    const konseling = tickets.filter((t) => t.ticket_type === 'konseling').length;
    const total = Math.max(1, sarpras + peminjaman + konseling);
    return {
      totalAll: tickets.length,
      categories: [
        { label: 'Sarpras', count: sarpras, pct: Math.round((sarpras / total) * 100), color: 'bg-indigo-600' },
        { label: 'Peminjaman', count: peminjaman, pct: Math.round((peminjaman / total) * 100), color: 'bg-emerald-600' },
        { label: 'Konseling BK', count: konseling, pct: Math.round((konseling / total) * 100), color: 'bg-amber-500' },
      ],
    };
  }, [tickets]);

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

  const handleCopyBriefing = async (
    id: string,
    weekStartStr: string,
    weekEndStr: string,
    content: string
  ) => {
    const text = `Briefing Mingguan Sekolah (${weekStartStr} s.d. ${weekEndStr})\n\n${content}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify('Ringkasan briefing disalin ke clipboard.', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2500);
    } catch {
      notify('Gagal menyalin ke clipboard browser.', 'error');
    }
  };

  const latestBriefing = briefings[0] || null;

  return (
    <DashboardLayout
      title="Executive KPI & AI Weekly Briefing"
      subtitle="Ringkasan operasional sekolah berbasis data agregat anonim tanpa mengekspos data pribadi siswa."
    >
      {kpiError && (
        <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-4">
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
        <KpiCard
          label="Kehadiran Siswa"
          value={kpiLoading && !serverKpi ? '...' : `${kpis.attendance_rate_pct}%`}
          subtext={`Dari ${kpis.total_attendance_records} catatan presensi`}
          icon={Activity}
          tone="success"
        />
        <KpiCard
          label="Tagihan SPP Lunas"
          value={kpiLoading && !serverKpi ? '...' : kpis.invoices_paid}
          subtext={`${kpis.invoices_pending} menunggu · ${kpis.invoices_unpaid} belum lunas`}
          icon={Wallet}
          tone="primary"
        />
        <KpiCard
          label="Tiket Darurat Aktif"
          value={kpiLoading && !serverKpi ? '...' : kpis.tickets_darurat}
          subtext={`${kpis.tickets_penting + kpis.tickets_normal} tiket penting/normal`}
          icon={kpis.tickets_darurat > 0 ? AlertTriangle : Ticket}
          tone={kpis.tickets_darurat > 0 ? 'danger' : 'info'}
        />
        <KpiCard
          label="Ujian CBT Selesai"
          value={kpiLoading && !serverKpi ? '...' : (kpis.cbt_attempts_completed_week ?? 0)}
          subtext={`Rata-rata skor: ${kpis.cbt_avg_score_week ?? '-'}`}
          icon={FileCheck2}
          tone="warning"
        />
      </div>

      {/* Executive Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Tren Kehadiran Siswa (%)"
            description="Persentase kehadiran harian dari tanggal pencatatan terbaru"
          />
          <CardBody>
            <SvgLineChart
              data={attendanceTrend.map((d) => ({
                label: d.shortLabel,
                value: d.pct,
                hint: `${d.hadir}/${d.total} hadir`,
              }))}
              primaryLabel="Kehadiran (%)"
              unit="%"
              primaryColor="var(--color-success-600)"
            />
          </CardBody>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader
            title="Rasio Pembayaran SPP"
            description={`Total ${invoiceRatio.total} tagihan terdaftar`}
          />
          <CardBody>
            <SvgDonutChart
              centerLabel="Tagihan"
              centerValue={invoiceRatio.total}
              segments={[
                { label: 'Lunas', value: kpis.invoices_paid, color: 'var(--color-success-600)' },
                {
                  label: 'Verifikasi TU',
                  value: kpis.invoices_pending,
                  color: 'var(--color-warning-500)',
                },
                {
                  label: 'Belum Lunas',
                  value: kpis.invoices_unpaid,
                  color: 'var(--color-neutral-400)',
                },
              ]}
            />
          </CardBody>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            title="Kategori Tiket Layanan"
            description={`Total ${ticketDistribution.totalAll} laporan masuk`}
          />
          <CardBody>
            <SvgBarChart
              data={ticketDistribution.categories.map((c, idx) => ({
                label: c.label.split(' ')[0],
                value: c.count,
                color:
                  idx === 0
                    ? 'var(--color-primary-600)'
                    : idx === 1
                      ? 'var(--color-success-600)'
                      : 'var(--color-warning-500)',
              }))}
            />
          </CardBody>
        </Card>
      </div>

      <KepsekWellbeingSummaryCard />

      {/* Generator Control */}
      <div className="bg-surface-card border border-border-subtle rounded-2xl p-6 mb-6 shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Awal Minggu
              </label>
              <input
                type="date"
                value={weekStart}
                onChange={(e) => setWeekStart(e.target.value)}
                className="rounded-xl border border-border-subtle bg-surface-card text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-ring-focus"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Akhir Minggu
              </label>
              <input
                type="date"
                value={weekEnd}
                onChange={(e) => setWeekEnd(e.target.value)}
                className="rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
          <div className="mt-6 pt-6 border-t border-border-subtle">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Briefing Eksekutif Terbaru
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {latestBriefing.week_start} s.d. {latestBriefing.week_end}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyBriefing(
                      latestBriefing.id,
                      latestBriefing.week_start,
                      latestBriefing.week_end,
                      latestBriefing.content
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
                >
                  {copiedId === latestBriefing.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin Laporan</span>
                    </>
                  )}
                </button>
                <Link
                  to={`/dashboard/kepsek/briefing/${latestBriefing.id}/print`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak PDF</span>
                </Link>
              </div>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
              {latestBriefing.content}
            </p>
          </div>
        )}
      </div>

      {/* History */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Riwayat AI Weekly Briefing ({briefings.length})
        </h2>
        {briefings.length === 0 ? (
          <EmptyState
            title="Belum ada briefing mingguan"
            description="Klik Generate AI Weekly Briefing untuk menyusun ringkasan eksekutif dari metrik agregat sekolah."
          />
        ) : (
          <div className="divide-y divide-border-subtle">
            {briefings.map((b) => (
              <div key={b.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Periode {b.week_start} – {b.week_end} · Dibuat{' '}
                    {new Date(b.created_at).toLocaleString('id-ID')}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyBriefing(b.id, b.week_start, b.week_end, b.content)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-surface-muted"
                    >
                      {copiedId === b.id ? (
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === b.id ? 'Tersalin' : 'Salin Laporan'}</span>
                    </button>
                    <Link
                      to={`/dashboard/kepsek/briefing/${b.id}/print`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    >
                      <Printer className="h-3 w-3" />
                      <span>Cetak PDF</span>
                    </Link>
                  </div>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                  {b.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function KepsekBriefingPrintPage() {
  const { briefingId } = useParams<{ briefingId: string }>();
  const { briefings, session, schoolSettings } = useEduCore();

  const briefing = briefings.find((b) => b.id === briefingId) || briefings[0] || null;

  return (
    <div className="min-h-screen bg-surface-muted py-8 px-4 print:bg-white print:p-0">
      <div className="no-print max-w-3xl mx-auto mb-4 flex items-center justify-between gap-4">
        <Link
          to="/dashboard/kepsek"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Dashboard Kepsek</span>
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak / Simpan PDF</span>
        </button>
      </div>

      {!briefing ? (
        <div className="max-w-3xl mx-auto bg-surface-card border border-border-subtle rounded-xl p-10 text-center text-sm text-slate-600 dark:text-slate-300">
          Dokumen briefing mingguan tidak ditemukan.
        </div>
      ) : (
        <article className="print-sheet max-w-3xl mx-auto bg-surface-card border border-border-subtle rounded-xl p-8 sm:p-10 print:border-none print:rounded-none print:p-0">
          <header className="flex items-start justify-between gap-4 pb-6 border-b-2 border-slate-900 dark:border-slate-200">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-indigo-600 text-white print:bg-slate-900">
                <GraduationCap className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 print:text-slate-700">
                  SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
                </p>
                <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {schoolSettings.school_name || 'SakuSekolah'} · Ringkasan Eksekutif Mingguan
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {schoolSettings.school_address || 'Laporan Agregat Operasional Sekolah (Tanpa Data Pribadi Siswa)'}
                </p>
              </div>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <p>Periode: {briefing.week_start} – {briefing.week_end}</p>
              <p className="mt-0.5">
                TA {schoolSettings.active_academic_year || '2026/2027'} · {new Date(briefing.created_at).toLocaleDateString('id-ID')}
              </p>
            </div>
          </header>

          <section className="py-6">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 uppercase tracking-wide">
              Analisis & Rekomendasi Tindak Lanjut
            </h2>
            <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
              {briefing.content}
            </p>
          </section>

          <footer className="mt-10 pt-6 border-t border-border-subtle flex justify-end">
            <div className="text-center text-xs text-slate-700 dark:text-slate-200 w-56">
              <p>Mengetahui,</p>
              <p className="font-medium">Kepala Sekolah</p>
              <div className="h-16" />
              <p className="font-semibold text-slate-900 dark:text-slate-100 border-t border-border-strong pt-1">
                {schoolSettings.headmaster_name || session?.full_name || 'Kepala Sekolah'}
              </p>
            </div>
          </footer>
        </article>
      )}
    </div>
  );
}
