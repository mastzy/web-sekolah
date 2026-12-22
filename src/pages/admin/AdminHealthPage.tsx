import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { SvgBarChart, SvgLineChart } from '../../components/charts/SvgCharts';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageBody,
  Table,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { formatDateTimeWIB, getErrorMessage } from '../../lib/datetime';

interface ObservabilityPayload {
  health: {
    status: string;
    dateWib: string;
    supabaseConfigured: boolean;
    geminiConfigured: boolean;
    r2Configured: boolean;
    backupEncryptionConfigured: boolean;
  };
  uptime: {
    uptimeSeconds: number;
    processStartedAt: string;
    dbStartedAt: string | null;
  };
  requestsByEndpoint: Array<{
    endpoint: string;
    count: number;
    errorCount: number;
    avgLatencyMs: number;
  }>;
  errorRateSeries: Array<{
    date: string;
    label: string;
    serverErrors: number;
    clientErrors: number;
  }>;
  storage: {
    supabaseDatabaseBytes: number | null;
    r2: {
      configured: boolean;
      totalObjects: number;
      totalBytes: number;
      backupObjects: number;
      backupBytes: number;
      localPreviewBackupBytes: number;
      localPreviewBackupObjects: number;
    };
  };
  geminiQuota: {
    dateWib: string;
    perTeacherDailyLimit: number;
    activeTeacherQuestionRequestsToday: number;
    totalRequestsToday: number;
    totalFallbacksToday: number;
    byFeature: Array<{
      usage_date: string;
      feature: string;
      request_count: number;
      fallback_count: number;
    }>;
  };
  circuitBreakers?: Record<
    string,
    {
      state: 'closed' | 'open' | 'half-open' | string;
      consecutiveFailures: number;
      openedAt: string | null;
      nextRetryAt?: string | null;
      lastError?: string | null;
    }
  >;
  migrationsCount?: number;
}

function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) return `${days}h ${hours}j ${mins}m`;
  if (hours > 0) return `${hours}j ${mins}m ${secs}d`;
  if (mins > 0) return `${mins}m ${secs}d`;
  return `${secs} detik`;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return 'N/A';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const FEATURE_LABELS: Record<string, string> = {
  generate_questions: 'Generator Soal CBT AI',
  ticket_triage: 'Triase Urgensi Tiket & Konseling',
  weekly_briefing: 'AI Executive Weekly Briefing',
  semantic_search: 'Semantic Search Embedding (Gemini)',
  wellbeing_insight: 'Insight Wellbeing Konseling (Agregat)',
  content_translation: 'Draft Terjemahan Konten Multi-Bahasa',
};

export function AdminHealthPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [data, setData] = useState<ObservabilityPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchObservability = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/observability', { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat metrik kesehatan sistem.');
      setData(json.data);
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat dashboard observability.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, getAuthHeaders, notify]);

  useEffect(() => {
    void fetchObservability();
  }, [fetchObservability]);

  const endpointBars = (data?.requestsByEndpoint || []).map((ep) => ({
    label: ep.endpoint.replace('/api/', ''),
    value: ep.count,
    hint: `avg ${ep.avgLatencyMs}ms · err ${ep.errorCount}`,
  }));

  const errorLinePoints = (data?.errorRateSeries || []).map((pt) => ({
    label: pt.label,
    value: pt.serverErrors,
    secondaryValue: pt.clientErrors,
  }));

  const totalErrors7d = (data?.errorRateSeries || []).reduce(
    (sum, pt) => sum + pt.serverErrors + pt.clientErrors,
    0
  );

  return (
    <DashboardLayout
      title="Observability & Kesehatan Sistem"
      subtitle="Pemantauan real-time status layanan, uptime proses, trafik API 24 jam, error rate 7 hari, kapasitas penyimpanan, dan kuota Gemini AI."
      actions={
        <Button
          variant="outline"
          size="sm"
          loading={loading}
          onClick={() => void fetchObservability()}
          iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Segarkan Metrik
        </Button>
      }
    >
      <PageBody>
        {!data && loading ? (
          <Card>
            <CardBody className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Mengumpulkan metrik kesehatan server...
            </CardBody>
          </Card>
        ) : data ? (
          <>
            {/* Top Status & Resource KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardBody className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Server className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                      <span>Uptime Layanan</span>
                    </span>
                    <Badge variant="success">Sehat (OK)</Badge>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                    {formatDuration(data.uptime.uptimeSeconds)}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                    Mulai: {formatDateTimeWIB(data.uptime.processStartedAt)}
                  </p>
                </CardBody>
              </Card>

              <Card>
                <CardBody className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Database className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                      <span>Database Supabase</span>
                    </span>
                    <Badge variant={data.health.supabaseConfigured ? 'success' : 'warning'}>
                      {data.health.supabaseConfigured ? 'Live' : 'Demo'}
                    </Badge>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                    {formatBytes(data.storage.supabaseDatabaseBytes)}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {data.health.supabaseConfigured
                      ? 'Ukuran aktual pg_database_size'
                      : 'Estimasi dataset Mode Demo'}
                  </p>
                </CardBody>
              </Card>

              <Card>
                <CardBody className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <HardDrive className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                      <span>Penyimpanan Objek / R2</span>
                    </span>
                    <Badge variant={data.storage.r2.configured ? 'success' : 'neutral'}>
                      {data.storage.r2.configured ? 'R2 Aktif' : 'Lokal Preview'}
                    </Badge>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                    {data.storage.r2.configured
                      ? formatBytes(data.storage.r2.totalBytes)
                      : formatBytes(data.storage.r2.localPreviewBackupBytes)}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                    {data.storage.r2.configured
                      ? `${data.storage.r2.totalObjects} objek · ${data.storage.r2.backupObjects} file backup`
                      : `${data.storage.r2.localPreviewBackupObjects} file backup di buffer lokal`}
                  </p>
                </CardBody>
              </Card>

              <Card>
                <CardBody className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                      <span>Kuota Gemini AI Hari Ini</span>
                    </span>
                    <Badge variant={data.health.geminiConfigured ? 'success' : 'warning'}>
                      {data.health.geminiConfigured ? 'Aktif' : 'Fallback'}
                    </Badge>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                    {data.geminiQuota.totalRequestsToday} req
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                    Soal Guru: {data.geminiQuota.activeTeacherQuestionRequestsToday} · Fallback:{' '}
                    {data.geminiQuota.totalFallbacksToday}
                  </p>
                </CardBody>
              </Card>
            </div>

            {/* Subsystem Readiness Badges */}
            <Card>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  <ShieldCheck className="h-4 w-4 text-success-600 dark:text-success-400" />
                  <span>Status Integrasi Subsistem ({data.health.dateWib} WIB)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={data.health.supabaseConfigured ? 'success' : 'warning'}>
                    Supabase: {data.health.supabaseConfigured ? 'Terkonfigurasi' : 'Mode Demo'}
                  </Badge>
                  <Badge variant={data.health.geminiConfigured ? 'success' : 'warning'}>
                    Gemini API: {data.health.geminiConfigured ? 'Terkonfigurasi' : 'Rule-based Fallback'}
                  </Badge>
                  <Badge variant={data.health.r2Configured ? 'success' : 'neutral'}>
                    Cloudflare R2: {data.health.r2Configured ? 'Aktif' : 'Preview Lokal'}
                  </Badge>
                  <Badge variant={data.health.backupEncryptionConfigured ? 'success' : 'neutral'}>
                    Enkripsi Backup AES-256-GCM: {data.health.backupEncryptionConfigured ? 'Aktif' : 'Opsional'}
                  </Badge>
                  <Badge variant="info">
                    Skema Migrasi: {data.migrationsCount ?? 10} berkas SQL
                  </Badge>
                </div>
              </CardBody>
            </Card>

            {/* Circuit Breakers Status Card */}
            {data.circuitBreakers && Object.keys(data.circuitBreakers).length > 0 && (
              <Card>
                <CardHeader
                  title="Circuit Breakers Layanan Eksternal"
                  description="Proteksi kegagalan beruntun otomatis (threshold 5 error -> cooldown 60 detik -> half-open probe)."
                />
                <CardBody>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {Object.entries(data.circuitBreakers).map(([name, cb]) => {
                      const stateLower = String(cb.state || 'closed').toLowerCase();
                      return (
                        <div
                          key={name}
                          className="rounded-xl border border-border-subtle bg-surface-subtle px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-900 dark:text-neutral-100">
                              {name}
                            </p>
                            <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                              Failures: {cb.consecutiveFailures}
                              {cb.nextRetryAt ? ` · Probe: ${cb.nextRetryAt.slice(11, 19)}` : ''}
                            </p>
                          </div>
                          <Badge
                            variant={
                              stateLower === 'closed'
                                ? 'success'
                                : stateLower === 'half-open'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {stateLower.toUpperCase()}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                </CardBody>
              </Card>
            )}

            {/* Charts: Endpoint Traffic & Error Rate */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader
                  title="Trafik Request per Endpoint (24 Jam)"
                  description="10 endpoint API dengan frekuensi pemanggilan tertinggi pada jendela 24 jam terakhir."
                />
                <CardBody>
                  <SvgBarChart data={endpointBars} unit=" req" height={220} />
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Error Rate 7 Hari Terakhir"
                  description={`Total insiden tercatat: ${totalErrors7d} (Error Server 5xx vs Error Klien).`}
                />
                <CardBody>
                  <SvgLineChart
                    data={errorLinePoints}
                    primaryLabel="Error Server (5xx)"
                    secondaryLabel="Error Klien"
                    primaryColor="var(--color-danger-600, #dc2626)"
                    secondaryColor="var(--color-warning-500, #f59e0b)"
                    height={220}
                  />
                </CardBody>
              </Card>
            </div>

            {/* Detailed Endpoint & Gemini Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-7">
                <CardHeader
                  title="Rincian Performa Endpoint (24 Jam)"
                  description="Rata-rata latensi dan jumlah error HTTP 5xx per endpoint."
                />
                <CardBody className="p-0">
                  <Table
                    rowKey={(r) => r.endpoint}
                    rows={data.requestsByEndpoint}
                    emptyTitle="Belum ada trafik API tercatat"
                    emptyDescription="Pemanggilan endpoint /api/* akan otomatis direkam di sini."
                    columns={[
                      {
                        key: 'endpoint',
                        header: 'Endpoint',
                        render: (r) => (
                          <span className="text-xs font-mono text-neutral-900 dark:text-neutral-100">
                            {r.endpoint}
                          </span>
                        ),
                      },
                      {
                        key: 'count',
                        header: 'Requests',
                        align: 'right',
                        render: (r) => (
                          <span className="text-xs font-mono tabular-nums">{r.count}</span>
                        ),
                      },
                      {
                        key: 'latency',
                        header: 'Avg Latensi',
                        align: 'right',
                        render: (r) => (
                          <span className="text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                            {r.avgLatencyMs} ms
                          </span>
                        ),
                      },
                      {
                        key: 'err',
                        header: '5xx Errors',
                        align: 'right',
                        render: (r) => (
                          <Badge variant={r.errorCount > 0 ? 'danger' : 'success'}>
                            {r.errorCount}
                          </Badge>
                        ),
                      },
                    ]}
                  />
                </CardBody>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader
                  title="Pemakaian Kuota Gemini AI Hari Ini"
                  description={`Batas generate soal CBT: ${data.geminiQuota.perTeacherDailyLimit} permintaan/guru/hari.`}
                />
                <CardBody className="space-y-3">
                  {data.geminiQuota.byFeature.length === 0 ? (
                    <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400 flex flex-col items-center gap-2">
                      <Cpu className="h-6 w-6 text-neutral-400" />
                      <span>Belum ada pemanggilan Gemini AI hari ini ({data.geminiQuota.dateWib}).</span>
                    </div>
                  ) : (
                    data.geminiQuota.byFeature.map((row) => (
                      <div
                        key={row.feature}
                        className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-subtle px-3.5 py-2.5"
                      >
                        <div>
                          <p className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                            {FEATURE_LABELS[row.feature] || row.feature}
                          </p>
                          <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                            Fallback dipakai: {row.fallback_count}x
                          </p>
                        </div>
                        <Badge variant="primary">
                          <Activity className="h-3 w-3 mr-1 inline" />
                          {row.request_count} req
                        </Badge>
                      </div>
                    ))
                  )}
                </CardBody>
              </Card>
            </div>
          </>
        ) : null}
      </PageBody>
    </DashboardLayout>
  );
}
