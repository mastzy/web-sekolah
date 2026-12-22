import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  HeartHandshake,
  RefreshCw,
  ShieldCheck,
  Siren,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { SvgBarChart, SvgLineChart } from '../../components/charts/SvgCharts';
import { EmptyState, ErrorBanner, InlineSpinner } from '../../components/UiStates';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  KpiCard,
  Modal,
  Select,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { apiFetch, ApiError } from '../../lib/apiFetch';
import type {
  RiskAlertRecord,
  RiskAlertStatus,
  RiskSeverity,
  RiskType,
  UserRole,
} from '../../types/educore';

interface EnrichedRiskAlert extends RiskAlertRecord {
  student_name: string;
  student_nisn?: string;
  class_name: string;
  assigned_to_name?: string | null;
  resolved_by_name?: string | null;
  guidance_message?: string;
}

interface TopRiskStudentRow {
  student_id: string;
  student_name: string;
  class_name: string;
  risk_score: number;
  high_count: number;
  active_alerts: number;
  risk_types: RiskType[];
}

interface RiskAlertsResponse {
  items: EnrichedRiskAlert[];
  summary?: {
    totalActive: number;
    openCount: number;
    highOpenCount: number;
    acknowledgedCount: number;
    resolvedCount: number;
    byType: Record<RiskType, number>;
  };
  top10Students?: TopRiskStudentRow[];
  trend30d?: Array<{ date: string; total: number; high: number }>;
  staffAssignees?: Array<{ id: string; full_name: string; role: UserRole }>;
  canReview: boolean;
  isSanitizedView: boolean;
}

const RISK_TYPE_LABELS: Record<RiskType, string> = {
  attendance: 'Kehadiran',
  academic: 'Akademik',
  financial: 'Keuangan SPP',
  wellbeing: 'Wellbeing',
  discipline: 'Kedisiplinan',
};

function renderSeverityBadge(severity: RiskSeverity): React.ReactNode {
  switch (severity) {
    case 'high':
      return <Badge variant="danger">Tinggi</Badge>;
    case 'medium':
      return <Badge variant="warning">Sedang</Badge>;
    case 'low':
      return <Badge variant="info">Rendah</Badge>;
  }
}

function renderStatusBadge(status: RiskAlertStatus): React.ReactNode {
  switch (status) {
    case 'open':
      return <Badge variant="danger">Terbuka</Badge>;
    case 'acknowledged':
      return <Badge variant="warning">Ditindaklanjuti</Badge>;
    case 'resolved':
      return <Badge variant="success">Terselesaikan</Badge>;
    case 'dismissed':
      return <Badge variant="neutral">Ditutup</Badge>;
  }
}

function formatIndicators(indicators: Record<string, unknown> | undefined): string {
  if (!indicators) return '-';
  const entries = Object.entries(indicators);
  if (entries.length === 0) return '-';
  return entries
    .map(([k, v]) => {
      const val = Array.isArray(v) ? v.join(' → ') : String(v);
      return `${k}: ${val}`;
    })
    .join(' · ');
}

const DEMO_RISK_ALERTS_RESPONSE: RiskAlertsResponse = {
  items: [
    {
      id: 'demo-risk-1',
      student_id: 'demo-s1',
      student_name: 'Ahmad Fauzi',
      student_nisn: '0081234501',
      class_name: 'XI IPA 1',
      risk_type: 'attendance',
      severity: 'high',
      reason: 'Alpha 3x dalam 7 hari terakhir',
      indicators: { alpha_7d: 3, kehadiran_pct: '72%' },
      status: 'open',
      assigned_to: null,
      resolved_by: null,
      resolved_at: null,
      resolution_notes: null,
      guidance_message: 'Perlu pemanggilan wali murid & konseling kehadiran.',
      created_at: new Date().toISOString(),
    },
    {
      id: 'demo-risk-2',
      student_id: 'demo-s2',
      student_name: 'Siti Nurhaliza',
      student_nisn: '0081234502',
      class_name: 'XI IPS 2',
      risk_type: 'academic',
      severity: 'medium',
      reason: 'Rata-rata nilai turun 15% bulan ini',
      indicators: { penurunan_nilai: '-15%', mapel_kritis: 'Matematika' },
      status: 'open',
      assigned_to: null,
      resolved_by: null,
      resolved_at: null,
      resolution_notes: null,
      guidance_message: 'Jadwalkan bimbingan belajar tambahan bersama guru mapel.',
      created_at: new Date().toISOString(),
    },
    {
      id: 'demo-risk-3',
      student_id: 'demo-s3',
      student_name: 'Budi Santoso',
      student_nisn: '0081234503',
      class_name: 'X IPA 1',
      risk_type: 'financial',
      severity: 'medium',
      reason: 'Tunggakan SPP 2 bulan',
      indicators: { tunggakan_bulan: 2 },
      status: 'open',
      assigned_to: null,
      resolved_by: null,
      resolved_at: null,
      resolution_notes: null,
      guidance_message: 'Koordinasikan skema cicilan SPP dengan wali murid.',
      created_at: new Date().toISOString(),
    },
    {
      id: 'demo-risk-4',
      student_id: 'demo-s4',
      student_name: 'Dewi Lestari',
      student_nisn: '0081234504',
      class_name: 'XII IPA 1',
      risk_type: 'discipline',
      severity: 'low',
      reason: 'Poin pelanggaran mencapai 25',
      indicators: { poin_pelanggaran: 25 },
      status: 'acknowledged',
      assigned_to: null,
      resolved_by: null,
      resolved_at: null,
      resolution_notes: null,
      guidance_message: 'Sudah dalam pemantauan wali kelas.',
      created_at: new Date().toISOString(),
    },
  ],
  summary: {
    totalActive: 4,
    openCount: 3,
    highOpenCount: 1,
    acknowledgedCount: 1,
    resolvedCount: 0,
    byType: {
      attendance: 1,
      academic: 1,
      financial: 1,
      wellbeing: 0,
      discipline: 1,
    },
  },
  top10Students: [
    {
      student_id: 'demo-s1',
      student_name: 'Ahmad Fauzi',
      class_name: 'XI IPA 1',
      risk_score: 85,
      high_count: 1,
      active_alerts: 1,
      risk_types: ['attendance'],
    },
    {
      student_id: 'demo-s2',
      student_name: 'Siti Nurhaliza',
      class_name: 'XI IPS 2',
      risk_score: 65,
      high_count: 0,
      active_alerts: 1,
      risk_types: ['academic'],
    },
    {
      student_id: 'demo-s3',
      student_name: 'Budi Santoso',
      class_name: 'X IPA 1',
      risk_score: 60,
      high_count: 0,
      active_alerts: 1,
      risk_types: ['financial'],
    },
  ],
  trend30d: [
    { date: 'H-6', total: 2, high: 0 },
    { date: 'H-4', total: 3, high: 1 },
    { date: 'H-2', total: 3, high: 1 },
    { date: 'Hari ini', total: 4, high: 1 },
  ],
  staffAssignees: [],
  canReview: true,
  isSanitizedView: false,
};

function useRiskAlertsData(filters: {
  severity: string;
  riskType: string;
  status: string;
}) {
  const { getAuthHeaders } = useEduCore();
  const [data, setData] = useState<RiskAlertsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filters.severity && filters.severity !== 'all') params.set('severity', filters.severity);
      if (filters.riskType && filters.riskType !== 'all') params.set('risk_type', filters.riskType);
      if (filters.status && filters.status !== 'all') params.set('status', filters.status);

      const json = await apiFetch<{ data: RiskAlertsResponse }>(
        `/api/risk-alerts?${params.toString()}`,
        {
          headers: getAuthHeaders(),
          demoFallback: () => ({ data: DEMO_RISK_ALERTS_RESPONSE }),
        }
      );
      setData(json.data);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat data risiko.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [filters.severity, filters.riskType, filters.status, getAuthHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, reload: load };
}

function RiskFilterBar({
  severity,
  onSeverityChange,
  riskType,
  onRiskTypeChange,
  status,
  onStatusChange,
}: {
  severity: string;
  onSeverityChange: (v: string) => void;
  riskType: string;
  onRiskTypeChange: (v: string) => void;
  status: string;
  onStatusChange: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-border-subtle bg-surface-card p-4">
      <Select
        label="Tingkat Keparahan"
        value={severity}
        onChange={(e) => onSeverityChange(e.target.value)}
      >
        <option value="all">Semua Keparahan</option>
        <option value="high">Tinggi</option>
        <option value="medium">Sedang</option>
        <option value="low">Rendah</option>
      </Select>
      <Select
        label="Kategori Risiko"
        value={riskType}
        onChange={(e) => onRiskTypeChange(e.target.value)}
      >
        <option value="all">Semua Kategori</option>
        <option value="attendance">Kehadiran</option>
        <option value="academic">Akademik</option>
        <option value="financial">Keuangan SPP</option>
        <option value="wellbeing">Wellbeing</option>
        <option value="discipline">Kedisiplinan</option>
      </Select>
      <Select label="Status" value={status} onChange={(e) => onStatusChange(e.target.value)}>
        <option value="all">Semua Status</option>
        <option value="open">Terbuka</option>
        <option value="acknowledged">Ditindaklanjuti</option>
        <option value="resolved">Terselesaikan</option>
        <option value="dismissed">Ditutup</option>
      </Select>
    </div>
  );
}

// ============================================================================
// 1. GURU BK — Actionable Predictive Risk Alerts Page (/dashboard/bk/risk)
// ============================================================================
export function BkRiskAlertsPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [severity, setSeverity] = useState('all');
  const [riskType, setRiskType] = useState('all');
  const [status, setStatus] = useState('all');
  const [evaluating, setEvaluating] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<{
    alert: EnrichedRiskAlert;
    mode: 'resolve' | 'dismiss';
  } | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');

  const { data, loading, error, reload } = useRiskAlertsData({ severity, riskType, status });

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      const resp = await fetch('/api/risk-alerts/evaluate', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menjalankan evaluasi aturan risiko.', 'error');
        return;
      }
      const d = json.data;
      notify(
        `Evaluasi selesai (${d.evaluatedStudents} siswa): ${d.createdCount} baru, ${d.updatedCount} diperbarui.`,
        'success'
      );
      await reload();
    } catch {
      notify('Koneksi gagal saat mengevaluasi risiko siswa.', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const handleQuickPatch = async (
    alertId: string,
    payload: {
      action: 'acknowledge' | 'resolve' | 'dismiss' | 'assign';
      assigned_to?: string | null;
      resolution_notes?: string;
    },
    successMsg: string
  ) => {
    setMutatingId(alertId);
    try {
      const resp = await fetch(`/api/risk-alerts/${alertId}`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal memperbarui status peringatan.', 'error');
        return;
      }
      notify(successMsg, 'success');
      setResolveTarget(null);
      setResolutionNotes('');
      await reload();
    } catch {
      notify('Terjadi kesalahan jaringan saat memproses peringatan.', 'error');
    } finally {
      setMutatingId(null);
    }
  };

  const summary = data?.summary;
  const items = data?.items || [];
  const staffAssignees = data?.staffAssignees || [];

  return (
    <DashboardLayout
      title="Predictive Risk Alerts"
      subtitle="Deteksi dini siswa berisiko berbasis aturan transparan (kehadiran, akademik, keuangan, wellbeing, dan disiplin)."
      backTo={useRoleDashboardPath()}
      actions={
        <Button
          onClick={() => void handleEvaluate()}
          loading={evaluating}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Evaluasi Sekarang
        </Button>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Peringatan Aktif"
            value={summary?.totalActive || 0}
            icon={Siren}
            tone="primary"
            subtext="Terbuka + Ditindaklanjuti"
          />
          <KpiCard
            label="Prioritas Tinggi (Open)"
            value={summary?.highOpenCount || 0}
            icon={AlertTriangle}
            tone="danger"
            subtext="Butuh intervensi BK segera"
          />
          <KpiCard
            label="Sedang Ditindaklanjuti"
            value={summary?.acknowledgedCount || 0}
            icon={UserCheck}
            tone="warning"
            subtext="Sudah ditugaskan ke konselor"
          />
          <KpiCard
            label="Terselesaikan"
            value={summary?.resolvedCount || 0}
            icon={CheckCircle2}
            tone="success"
            subtext="Selesai pendampingan"
          />
        </div>

        <RiskFilterBar
          severity={severity}
          onSeverityChange={setSeverity}
          riskType={riskType}
          onRiskTypeChange={setRiskType}
          status={status}
          onStatusChange={setStatus}
        />

        {loading ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat daftar peringatan risiko siswa...</span>
          </Card>
        ) : items.length === 0 ? (
          <EmptyState
            title="Tidak ada peringatan yang cocok"
            description="Coba ubah filter atau klik Evaluasi Sekarang untuk memindai ulang indikator siswa terbaru."
            icon={ShieldCheck}
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-muted/70">
                  <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Siswa</th>
                    <th className="py-3 px-4">Kategori & Keparahan</th>
                    <th className="py-3 px-4">Indikator Aturan</th>
                    <th className="py-3 px-4">Penanggung Jawab</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {items.map((item) => {
                    const isBusy = mutatingId === item.id;
                    const isClosed = item.status === 'resolved' || item.status === 'dismissed';
                    return (
                      <tr key={item.id} className="hover:bg-surface-muted/40 align-top">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {item.student_name}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums mt-0.5">
                            {item.class_name} · {item.student_nisn || '-'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {renderSeverityBadge(item.severity)}
                            <Badge variant="neutral">{RISK_TYPE_LABELS[item.risk_type]}</Badge>
                          </div>
                          <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed max-w-xs">
                            {item.reason}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-400">
                            {formatIndicators(item.indicators)}
                          </div>
                          <div className="text-[11px] text-neutral-400 font-mono tabular-nums mt-1">
                            {item.created_at.slice(0, 10)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1.5 min-w-[160px]">
                            <select
                              aria-label={`Tugaskan peringatan ${item.student_name}`}
                              value={item.assigned_to || ''}
                              disabled={isBusy || isClosed}
                              onChange={(e) =>
                                void handleQuickPatch(
                                  item.id,
                                  {
                                    action: 'assign',
                                    assigned_to: e.target.value || null,
                                  },
                                  'Penanggung jawab peringatan diperbarui.'
                                )
                              }
                              className="w-full rounded-lg border border-border-subtle bg-surface-card px-2 py-1.5 text-xs text-neutral-800 dark:text-neutral-200 disabled:opacity-50"
                            >
                              <option value="">Belum ditugaskan</option>
                              {staffAssignees.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.full_name}
                                </option>
                              ))}
                            </select>
                            {!isClosed && session && item.assigned_to !== session.id && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleQuickPatch(
                                    item.id,
                                    { action: 'assign', assigned_to: session.id },
                                    'Peringatan ditugaskan kepada Anda.'
                                  )
                                }
                                className="text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50"
                              >
                                Assign ke saya
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <div>{renderStatusBadge(item.status)}</div>
                          {item.resolution_notes && (
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 max-w-[180px] line-clamp-2">
                              {item.resolution_notes}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isClosed ? (
                            <span className="text-[11px] text-neutral-400 font-mono tabular-nums">
                              {item.resolved_at ? item.resolved_at.slice(0, 10) : 'Selesai'}
                            </span>
                          ) : (
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {item.status === 'open' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickPatch(
                                      item.id,
                                      { action: 'acknowledge' },
                                      'Peringatan ditandai sedang ditindaklanjuti.'
                                    )
                                  }
                                >
                                  Acknowledge
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={isBusy}
                                onClick={() => {
                                  setResolutionNotes('');
                                  setResolveTarget({ alert: item, mode: 'resolve' });
                                }}
                              >
                                Resolve
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => {
                                  setResolutionNotes('');
                                  setResolveTarget({ alert: item, mode: 'dismiss' });
                                }}
                                iconLeft={<XCircle className="h-3.5 w-3.5" />}
                              >
                                Dismiss
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={
          resolveTarget?.mode === 'resolve'
            ? 'Selesaikan Peringatan Risiko'
            : 'Tutup (Dismiss) Peringatan Risiko'
        }
        description={
          resolveTarget
            ? `${resolveTarget.alert.student_name} · ${RISK_TYPE_LABELS[resolveTarget.alert.risk_type]}`
            : undefined
        }
      >
        <div className="space-y-4">
          <Textarea
            label="Catatan Penanganan / Verifikasi (Opsional)"
            rows={3}
            value={resolutionNotes}
            onChange={(e) => setResolutionNotes(e.target.value)}
            placeholder={
              resolveTarget?.mode === 'resolve'
                ? 'Catat hasil konseling, panggilan wali murid, atau rencana pendampingan...'
                : 'Jelaskan alasan penutupan (misal: salah deteksi atau sudah teratasi sebelumnya)...'
            }
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setResolveTarget(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              variant={resolveTarget?.mode === 'dismiss' ? 'danger' : 'primary'}
              loading={Boolean(resolveTarget && mutatingId === resolveTarget.alert.id)}
              onClick={() => {
                if (!resolveTarget) return;
                void handleQuickPatch(
                  resolveTarget.alert.id,
                  {
                    action: resolveTarget.mode,
                    resolution_notes: resolutionNotes.trim() || undefined,
                  },
                  resolveTarget.mode === 'resolve'
                    ? 'Peringatan risiko ditandai terselesaikan.'
                    : 'Peringatan risiko ditutup.'
                );
              }}
            >
              {resolveTarget?.mode === 'resolve' ? 'Tandai Terselesaikan' : 'Tutup Peringatan'}
            </Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

// ============================================================================
// 2. SUPER ADMIN — Strictly Read-Only Summary View (/dashboard/admin/risk)
// ============================================================================
export function AdminRiskAlertsPage() {
  const [severity, setSeverity] = useState('all');
  const [riskType, setRiskType] = useState('all');
  const [status, setStatus] = useState('all');
  const { data, loading, error, reload } = useRiskAlertsData({ severity, riskType, status });

  const summary = data?.summary;
  const items = data?.items || [];

  const categoryChartData = useMemo(() => {
    if (!summary) return [];
    return (Object.keys(RISK_TYPE_LABELS) as RiskType[]).map((rt) => ({
      label: RISK_TYPE_LABELS[rt],
      value: summary.byType[rt] || 0,
    }));
  }, [summary]);

  return (
    <DashboardLayout
      title="Ringkasan Risiko Siswa (Read-Only)"
      subtitle="Pemantauan ringkas peringatan risiko siswa lintas kategori. Tindak lanjut dan konseling ditangani khusus oleh Guru BK & Kepala Sekolah."
      backTo={useRoleDashboardPath()}
    >
      <div className="space-y-6">
        <Alert variant="info" title="Akses Baca Tata Kelola">
          Halaman ini bersifat read-only bagi Super Admin / TU untuk menjaga kerahasiaan proses pendampingan konseling siswa.
        </Alert>

        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Peringatan Aktif"
            value={summary?.totalActive || 0}
            icon={Eye}
            tone="primary"
          />
          <KpiCard
            label="Prioritas Tinggi (Open)"
            value={summary?.highOpenCount || 0}
            icon={AlertTriangle}
            tone="danger"
          />
          <KpiCard
            label="Sedang Ditindaklanjuti"
            value={summary?.acknowledgedCount || 0}
            icon={UserCheck}
            tone="warning"
          />
          <KpiCard
            label="Terselesaikan"
            value={summary?.resolvedCount || 0}
            icon={CheckCircle2}
            tone="success"
          />
        </div>

        <Card className="overflow-hidden">
          <CardHeader
            title="Distribusi Peringatan Aktif per Kategori"
            description="Jumlah kasus terbuka & ditindaklanjuti"
          />
          <CardBody>
            <SvgBarChart data={categoryChartData} height={190} />
          </CardBody>
        </Card>

        <RiskFilterBar
          severity={severity}
          onSeverityChange={setSeverity}
          riskType={riskType}
          onRiskTypeChange={setRiskType}
          status={status}
          onStatusChange={setStatus}
        />

        {loading ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat ringkasan risiko...</span>
          </Card>
        ) : items.length === 0 ? (
          <EmptyState title="Belum ada peringatan yang sesuai filter" icon={ShieldCheck} />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-muted/70">
                  <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Siswa</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Keparahan</th>
                    <th className="py-3 px-4">Ringkasan Aturan</th>
                    <th className="py-3 px-4">Penanggung Jawab</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-muted/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.student_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                          {item.class_name}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral">{RISK_TYPE_LABELS[item.risk_type]}</Badge>
                      </td>
                      <td className="py-3 px-4">{renderSeverityBadge(item.severity)}</td>
                      <td className="py-3 px-4 text-neutral-700 dark:text-neutral-300 max-w-md">
                        {item.reason}
                      </td>
                      <td className="py-3 px-4 text-neutral-600 dark:text-neutral-300">
                        {item.assigned_to_name || 'Belum ditugaskan'}
                      </td>
                      <td className="py-3 px-4">{renderStatusBadge(item.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 3. KEPALA SEKOLAH — Executive Dashboard (/dashboard/kepsek/risk)
// ============================================================================
export function KepsekRiskAlertsPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const [severity, setSeverity] = useState('all');
  const [riskType, setRiskType] = useState('all');
  const [status, setStatus] = useState('all');
  const [evaluating, setEvaluating] = useState(false);

  const { data, loading, error, reload } = useRiskAlertsData({ severity, riskType, status });

  const summary = data?.summary;
  const top10 = data?.top10Students || [];
  const items = data?.items || [];

  const trendSeries = useMemo(() => {
    const raw = data?.trend30d || [];
    return raw.map((pt, idx) => ({
      label: idx % 5 === 0 || idx === raw.length - 1 ? pt.date.slice(5) : '',
      value: pt.total,
      secondaryValue: pt.high,
    }));
  }, [data?.trend30d]);

  const categoryChartData = useMemo(() => {
    if (!summary) return [];
    return (Object.keys(RISK_TYPE_LABELS) as RiskType[]).map((rt) => ({
      label: RISK_TYPE_LABELS[rt],
      value: summary.byType[rt] || 0,
    }));
  }, [summary]);

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      const resp = await fetch('/api/risk-alerts/evaluate', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menjalankan evaluasi.', 'error');
        return;
      }
      notify(
        `Evaluasi selesai: ${json.data.createdCount} baru, ${json.data.updatedCount} diperbarui.`,
        'success'
      );
      await reload();
    } catch {
      notify('Koneksi terputus saat mengevaluasi risiko.', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <DashboardLayout
      title="Dasbor Eksekutif Siswa Berisiko"
      subtitle="Top 10 siswa dengan prioritas pemantauan tertinggi dan tren peringatan risiko 30 hari terakhir."
      backTo={useRoleDashboardPath()}
      actions={
        <Button
          variant="outline"
          onClick={() => void handleEvaluate()}
          loading={evaluating}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Perbarui Evaluasi
        </Button>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Kasus Aktif"
            value={summary?.totalActive || 0}
            icon={Siren}
            tone="primary"
          />
          <KpiCard
            label="Siswa Prioritas Top 10"
            value={top10.length}
            icon={Users}
            tone="warning"
          />
          <KpiCard
            label="Prioritas Tinggi (Open)"
            value={summary?.highOpenCount || 0}
            icon={AlertTriangle}
            tone="danger"
          />
          <KpiCard
            label="Kasus Terselesaikan"
            value={summary?.resolvedCount || 0}
            icon={CheckCircle2}
            tone="success"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="overflow-hidden">
            <CardHeader
              title="Tren Peringatan 30 Hari"
              description="Total peringatan vs prioritas tinggi"
            />
            <CardBody>
              <SvgLineChart
                data={trendSeries}
                primaryLabel="Total Peringatan"
                secondaryLabel="Keparahan Tinggi"
                height={210}
              />
            </CardBody>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader
              title="Komposisi Kategori Aktif"
              description="Berdasarkan 5 aturan risiko sekolah"
            />
            <CardBody>
              <SvgBarChart data={categoryChartData} height={210} />
            </CardBody>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader
            title="Top 10 Siswa Berisiko"
            description="Diurutkan berdasarkan skor akumulasi keparahan aktif"
          />
          {top10.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Belum ada siswa dengan peringatan aktif.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-muted/70">
                  <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Kategori Terdeteksi</th>
                    <th className="py-3 px-4 text-right">Peringatan Aktif</th>
                    <th className="py-3 px-4 text-right">Skor Risiko</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {top10.map((row, idx) => (
                    <tr key={row.student_id} className="hover:bg-surface-muted/40">
                      <td className="py-3 px-4 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                        {row.student_name}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                        {row.class_name}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {row.risk_types.map((rt) => (
                            <Badge key={rt} variant="neutral">
                              {RISK_TYPE_LABELS[rt]}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {row.active_alerts}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Badge variant={row.high_count > 0 ? 'danger' : 'warning'}>
                          <span className="font-mono tabular-nums">{row.risk_score}</span>
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <RiskFilterBar
          severity={severity}
          onSeverityChange={setSeverity}
          riskType={riskType}
          onRiskTypeChange={setRiskType}
          status={status}
          onStatusChange={setStatus}
        />

        {loading ? (
          <Card className="p-6 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat rincian peringatan...</span>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <CardHeader title="Daftar Lengkap Peringatan" />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-muted/70">
                  <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Siswa</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Keparahan</th>
                    <th className="py-3 px-4">Alasan</th>
                    <th className="py-3 px-4">PIC</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-muted/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.student_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                          {item.class_name}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral">{RISK_TYPE_LABELS[item.risk_type]}</Badge>
                      </td>
                      <td className="py-3 px-4">{renderSeverityBadge(item.severity)}</td>
                      <td className="py-3 px-4 text-neutral-700 dark:text-neutral-300 max-w-md">
                        {item.reason}
                      </td>
                      <td className="py-3 px-4 text-neutral-600 dark:text-neutral-300">
                        {item.assigned_to_name || '-'}
                      </td>
                      <td className="py-3 px-4">{renderStatusBadge(item.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 4. WALI MURID — Sanitized Child Guidance View (/dashboard/wali/risk)
// ============================================================================
export function WaliRiskAlertsPage() {
  const { data, loading, error, reload } = useRiskAlertsData({
    severity: 'all',
    riskType: 'all',
    status: 'all',
  });
  const items = data?.items || [];

  return (
    <DashboardLayout
      title="Perhatian Khusus Anak"
      subtitle="Informasi pendampingan dini yang relevan untuk mendukung perkembangan belajar dan kesejahteraan ananda bersama pihak sekolah."
      backTo={useRoleDashboardPath()}
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        {loading ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat informasi pendampingan anak...</span>
          </Card>
        ) : items.length === 0 ? (
          <EmptyState
            title="Tidak ada catatan perhatian khusus"
            description="Saat ini seluruh indikator kehadiran, capaian belajar, dan kedisiplinan ananda berada dalam kondisi baik."
            icon={HeartHandshake}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((item) => (
              <Card key={item.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {item.student_name}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums mt-0.5">
                      {item.class_name} · {item.created_at.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral">{RISK_TYPE_LABELS[item.risk_type]}</Badge>
                    {renderSeverityBadge(item.severity)}
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {item.guidance_message}
                </p>
                <div className="mt-4 pt-3 border-t border-border-subtle flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>Status Pendampingan</span>
                  {renderStatusBadge(item.status)}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
