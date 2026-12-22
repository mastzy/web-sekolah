import React, { useCallback, useEffect, useState } from 'react';
import Papa from 'papaparse';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Play,
  Plus,
  Scale,
  Settings2,
  ShieldCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState, ErrorBanner, InlineSpinner } from '../../components/UiStates';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  KpiCard,
  Modal,
  Select,
  Switch,
  Tabs,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import type {
  AuditLog,
  DataRequestRecord,
  DataRequestStatus,
  DataRequestType,
  DataSubjectType,
  RetentionPolicyRecord,
  UserRole,
} from '../../types/educore';

interface EnrichedAuditLog extends AuditLog {
  actor_name: string;
  actor_role: string;
}

interface EnrichedDataRequest extends DataRequestRecord {
  subject_name: string;
  requester_name: string;
  handler_name: string | null;
}

interface ProcessingSummaryRow {
  month: string;
  role: string;
  entity: string;
  count: number;
  latest_at: string;
}

interface ComplianceOverviewData {
  auditLogs: EnrichedAuditLog[];
  retentionPolicies: RetentionPolicyRecord[];
  dataRequests: EnrichedDataRequest[];
  dataProcessingSummary: ProcessingSummaryRow[];
  actorOptions: Array<{ id: string; full_name: string; role: UserRole }>;
  entityOptions: string[];
  subjectOptions: Array<{ id: string; full_name: string; role: UserRole }>;
  canManage: boolean;
}

interface RetentionRunResultRow {
  id: string;
  table_name: string;
  action: 'delete' | 'anonymize';
  retention_days: number;
  affected_rows: number;
  status: 'executed' | 'skipped';
  note?: string;
}

type ComplianceTab = 'audit' | 'retention' | 'requests' | 'processing';

const REQUEST_TYPE_LABELS: Record<DataRequestType, string> = {
  access: 'Akses Salinan Data (Access)',
  portability: 'Portabilitas JSON (Portability)',
  rectify: 'Perbaikan Data (Rectify)',
  delete: 'Penghapusan / Anonimisasi (Delete)',
};

const SUBJECT_TYPE_LABELS: Record<DataSubjectType, string> = {
  siswa: 'Siswa',
  wali_murid: 'Wali Murid',
  guru: 'Guru',
  guru_bk: 'Guru BK',
  staff: 'Staf / Admin',
};

function renderRequestStatusBadge(status: DataRequestStatus): React.ReactNode {
  switch (status) {
    case 'pending':
      return <Badge variant="warning">Menunggu</Badge>;
    case 'processing':
      return <Badge variant="info">Diproses</Badge>;
    case 'fulfilled':
      return <Badge variant="success">Selesai Dipenuhi</Badge>;
    case 'rejected':
      return <Badge variant="danger">Ditolak</Badge>;
  }
}

export function AdminCompliancePage() {
  const { getAuthHeaders, notify } = useEduCore();
  const [activeTab, setActiveTab] = useState<ComplianceTab>('audit');
  const [actorFilter, setActorFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [data, setData] = useState<ComplianceOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [runningRetention, setRunningRetention] = useState(false);
  const [retentionReport, setRetentionReport] = useState<{
    executedAt: string;
    results: RetentionRunResultRow[];
  } | null>(null);
  const [editPolicy, setEditPolicy] = useState<RetentionPolicyRecord | null>(null);
  const [editDays, setEditDays] = useState('365');
  const [editAction, setEditAction] = useState<'delete' | 'anonymize'>('delete');
  const [editActive, setEditActive] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [createReqOpen, setCreateReqOpen] = useState(false);
  const [reqType, setReqType] = useState<DataRequestType>('access');
  const [subjectType, setSubjectType] = useState<DataSubjectType>('siswa');
  const [subjectId, setSubjectId] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const [processModal, setProcessModal] = useState<{
    req: EnrichedDataRequest;
    action: 'processing' | 'fulfill' | 'reject';
  } | null>(null);
  const [processNotes, setProcessNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [processingReq, setProcessingReq] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (actorFilter) params.set('actor_id', actorFilter);
      if (entityFilter) params.set('entity', entityFilter);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);

      const resp = await fetch(`/api/admin/compliance/overview?${params.toString()}`, {
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memuat dasbor kepatuhan data.');
      }
      const payload = json.data as ComplianceOverviewData;
      setData(payload);
      if (!subjectId && payload.subjectOptions.length > 0) {
        setSubjectId(payload.subjectOptions[0].id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat dasbor kepatuhan.';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [actorFilter, entityFilter, dateFrom, dateTo, getAuthHeaders, notify, subjectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportAuditCsv = () => {
    const logs = data?.auditLogs || [];
    if (logs.length === 0) {
      notify('Tidak ada baris log audit untuk diekspor.', 'info');
      return;
    }
    const rows = logs.map((l) => ({
      id: l.id,
      waktu: l.created_at,
      aktor: l.actor_name,
      role: l.actor_role,
      aksi: l.action,
      entitas: l.entity,
      entity_id: l.entity_id || '',
      detail_payload: l.payload ? JSON.stringify(l.payload) : '',
    }));
    const csv = Papa.unparse(rows);
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakusekolah-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Berkas CSV Audit Log berhasil diunduh.', 'success');
  };

  const handleRunRetention = async () => {
    setRunningRetention(true);
    try {
      const resp = await fetch('/api/admin/compliance/retention/run', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menjalankan kebijakan retensi.', 'error');
        return;
      }
      setRetentionReport(json.data);
      notify('Eksekusi kebijakan retensi data selesai.', 'success');
      await load();
    } catch {
      notify('Koneksi gagal saat menjalankan retensi data.', 'error');
    } finally {
      setRunningRetention(false);
    }
  };

  const handleSavePolicy = async () => {
    if (!editPolicy) return;
    const daysNum = Number(editDays);
    if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 3650) {
      notify('Masa retensi harus bilangan bulat antara 1 hingga 3650 hari.', 'error');
      return;
    }
    setSavingPolicy(true);
    try {
      const resp = await fetch(`/api/admin/compliance/retention/${editPolicy.id}`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retention_days: daysNum,
          action: editAction,
          is_active: editActive,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menyimpan kebijakan retensi.', 'error');
        return;
      }
      notify(`Kebijakan retensi tabel ${editPolicy.table_name} diperbarui.`, 'success');
      setEditPolicy(null);
      await load();
    } catch {
      notify('Terjadi kesalahan jaringan saat menyimpan kebijakan.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateDataRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      notify('Pilih subjek data terlebih dahulu.', 'error');
      return;
    }
    setSubmittingReq(true);
    try {
      const resp = await fetch('/api/admin/compliance/data-requests', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_type: reqType,
          subject_type: subjectType,
          subject_id: subjectId,
          reason: reqReason.trim() || undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal membuat permintaan data.', 'error');
        return;
      }
      notify('Permintaan hak subjek data berhasil dicatat.', 'success');
      setCreateReqOpen(false);
      setReqReason('');
      await load();
    } catch {
      notify('Koneksi terputus saat mengajukan permintaan data.', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleProcessRequest = async () => {
    if (!processModal) return;
    if (processModal.action === 'reject' && rejectionReason.trim().length < 3) {
      notify('Alasan penolakan wajib diisi minimal 3 karakter.', 'error');
      return;
    }
    setProcessingReq(true);
    try {
      const resp = await fetch(
        `/api/admin/compliance/data-requests/${processModal.req.id}/process`,
        {
          method: 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: processModal.action,
            response_notes: processNotes.trim() || undefined,
            rejection_reason:
              processModal.action === 'reject' ? rejectionReason.trim() : undefined,
          }),
        }
      );
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal memproses permintaan data.', 'error');
        return;
      }
      notify('Status permintaan data berhasil diperbarui.', 'success');
      setProcessModal(null);
      setProcessNotes('');
      setRejectionReason('');
      await load();
    } catch {
      notify('Koneksi terputus saat memproses permintaan data.', 'error');
    } finally {
      setProcessingReq(false);
    }
  };

  const handleDownloadExport = async (objectKey: string) => {
    try {
      const resp = await fetch(
        `/api/upload/signed-get?key=${encodeURIComponent(objectKey)}`,
        { headers: getAuthHeaders() }
      );
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal membuka berkas ekspor JSON.', 'error');
        return;
      }
      if (json.isDemoAsset) {
        notify(`Berkas contoh Mode Demo: ${objectKey}`, 'info');
        return;
      }
      if (json.viewUrl) {
        const a = document.createElement('a');
        a.href = json.viewUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
    } catch {
      notify('Koneksi gagal saat mengunduh paket JSON.', 'error');
    }
  };

  const auditLogs = data?.auditLogs || [];
  const policies = data?.retentionPolicies || [];
  const requests = data?.dataRequests || [];
  const processingRows = data?.dataProcessingSummary || [];
  const pendingRequests = requests.filter(
    (r) => r.status === 'pending' || r.status === 'processing'
  ).length;
  const activePoliciesCount = policies.filter((p) => p.is_active).length;

  return (
    <DashboardLayout
      title="Compliance & Data Governance"
      subtitle="Pusat audit aktivitas sistem, kebijakan retensi data otomatis, dan pemenuhan hak privasi subjek data (UU PDP / GDPR-lite)."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportAuditCsv}
            iconLeft={<Download className="h-4 w-4" />}
          >
            Export Audit CSV
          </Button>
          {data?.canManage && (
            <Button
              size="sm"
              onClick={() => setCreateReqOpen(true)}
              iconLeft={<Plus className="h-4 w-4" />}
            >
              Permintaan Data Baru
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Entri Log Audit"
            value={auditLogs.length}
            icon={FileText}
            tone="primary"
            subtext="Sesuai filter aktif"
          />
          <KpiCard
            label="Kebijakan Retensi Aktif"
            value={activePoliciesCount}
            icon={Clock}
            tone="info"
            subtext={`Dari ${policies.length} tabel terdaftar`}
          />
          <KpiCard
            label="Permintaan Data Terbuka"
            value={pendingRequests}
            icon={Scale}
            tone={pendingRequests > 0 ? 'warning' : 'success'}
            subtext="Access / Delete / Rectify / Portability"
          />
          <KpiCard
            label="Permintaan Dipenuhi"
            value={requests.filter((r) => r.status === 'fulfilled').length}
            icon={ShieldCheck}
            tone="success"
            subtext="Terselesaikan terdokumentasi"
          />
        </div>

        <Tabs
          active={activeTab}
          onChange={setActiveTab}
          items={[
            { value: 'audit', label: 'Audit Log Viewer', count: auditLogs.length },
            { value: 'retention', label: 'Retention Manager', count: policies.length },
            { value: 'requests', label: 'Data Requests (GDPR-lite)', count: requests.length },
            { value: 'processing', label: 'Data Processing Log', count: processingRows.length },
          ]}
        />

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat data tata kelola & kepatuhan...</span>
          </Card>
        ) : null}

        {/* TAB 1: AUDIT LOG VIEWER */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-border-subtle bg-surface-card p-4">
              <Select
                label="Aktor"
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
              >
                <option value="">Semua Aktor</option>
                {(data?.actorOptions || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name} ({a.role})
                  </option>
                ))}
              </Select>
              <Select
                label="Entitas / Tabel"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
              >
                <option value="">Semua Entitas</option>
                {(data?.entityOptions || []).map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </Select>
              <Input
                type="date"
                label="Dari Tanggal"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <Input
                type="date"
                label="Sampai Tanggal"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>

            {auditLogs.length === 0 ? (
              <EmptyState title="Tidak ada catatan log audit pada filter ini" icon={FileText} />
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-muted/70">
                      <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        <th className="py-3 px-4">Waktu (UTC)</th>
                        <th className="py-3 px-4">Aktor</th>
                        <th className="py-3 px-4">Aksi</th>
                        <th className="py-3 px-4">Entitas</th>
                        <th className="py-3 px-4">Metadata Payload</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle text-xs">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-surface-muted/40 align-top">
                          <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                            {log.created_at.replace('T', ' ').slice(0, 19)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-neutral-900 dark:text-neutral-100">
                              {log.actor_name}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{log.actor_role}</div>
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant="neutral">{log.action}</Badge>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                            {log.entity}
                            {log.entity_id ? (
                              <div className="text-[11px] text-neutral-400 truncate max-w-[140px]">
                                {log.entity_id}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-neutral-600 dark:text-neutral-400 max-w-md break-all">
                            {log.payload ? JSON.stringify(log.payload) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* TAB 2: RETENTION MANAGER */}
        {activeTab === 'retention' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-card p-4">
              <div className="text-xs text-neutral-600 dark:text-neutral-300 max-w-2xl">
                Kebijakan retensi otomatis menghapus atau menganonimkan rekaman sistem yang melewati usia penyimpanan guna meminimalkan jejak data pribadi.
              </div>
              {data?.canManage && (
                <Button
                  size="sm"
                  loading={runningRetention}
                  onClick={() => void handleRunRetention()}
                  iconLeft={<Play className="h-3.5 w-3.5" />}
                >
                  Jalankan Retensi Sekarang
                </Button>
              )}
            </div>

            {retentionReport && (
              <Alert variant="success" title={`Hasil Eksekusi Retensi (${retentionReport.executedAt.slice(0, 19).replace('T', ' ')})`}>
                <div className="mt-1.5 flex flex-wrap gap-3 text-xs font-mono tabular-nums">
                  {retentionReport.results.map((r) => (
                    <span key={r.id}>
                      {r.table_name}: {r.affected_rows} baris ({r.status})
                    </span>
                  ))}
                </div>
              </Alert>
            )}

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted/70">
                    <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-4">Tabel Target</th>
                      <th className="py-3 px-4 text-right">Masa Retensi (Hari)</th>
                      <th className="py-3 px-4">Tindakan</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Eksekusi Terakhir</th>
                      <th className="py-3 px-4 text-right">Pengaturan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs">
                    {policies.map((pol) => (
                      <tr key={pol.id} className="hover:bg-surface-muted/40">
                        <td className="py-3.5 px-4 font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                          {pol.table_name}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {pol.retention_days} hari
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant={pol.action === 'delete' ? 'danger' : 'warning'}>
                            {pol.action === 'delete' ? 'Hapus Permanen' : 'Anonimisasi'}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant={pol.is_active ? 'success' : 'neutral'}>
                            {pol.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {pol.last_run_at ? pol.last_run_at.slice(0, 16).replace('T', ' ') : 'Belum pernah'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {data?.canManage && (
                            <Button
                              size="sm"
                              variant="outline"
                              iconLeft={<Settings2 className="h-3.5 w-3.5" />}
                              onClick={() => {
                                setEditPolicy(pol);
                                setEditDays(String(pol.retention_days));
                                setEditAction(pol.action);
                                setEditActive(pol.is_active);
                              }}
                            >
                              Ubah
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 3: DATA REQUESTS (GDPR-LITE) */}
        {activeTab === 'requests' && (
          <div className="space-y-4">
            {requests.length === 0 ? (
              <EmptyState
                title="Belum ada permintaan hak subjek data"
                description="Gunakan tombol Permintaan Data Baru untuk mencatat permohonan akses, portabilitas JSON, perbaikan, atau penghapusan data."
                icon={Scale}
              />
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-muted/70">
                      <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        <th className="py-3 px-4">Subjek & Tipe</th>
                        <th className="py-3 px-4">Pemohon & Alasan</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Hasil / Ekspor</th>
                        <th className="py-3 px-4 text-right">Aksi Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle text-xs">
                      {requests.map((dr) => (
                        <tr key={dr.id} className="hover:bg-surface-muted/40 align-top">
                          <td className="py-3.5 px-4 space-y-1">
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {dr.subject_name}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <Badge variant="info">{SUBJECT_TYPE_LABELS[dr.subject_type]}</Badge>
                              <Badge variant="neutral">{dr.request_type.toUpperCase()}</Badge>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 space-y-1 max-w-sm">
                            <div className="text-neutral-700 dark:text-neutral-200">
                              Pemohon: <span className="font-medium">{dr.requester_name}</span>
                            </div>
                            <p className="text-neutral-500 dark:text-neutral-400">{dr.reason || '-'}</p>
                            <div className="text-[11px] font-mono tabular-nums text-neutral-400">
                              {dr.created_at.slice(0, 10)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 space-y-1">
                            <div>{renderRequestStatusBadge(dr.status)}</div>
                            {dr.response_notes && (
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 max-w-[200px]">
                                {dr.response_notes}
                              </p>
                            )}
                            {dr.rejection_reason && (
                              <p className="text-[11px] text-danger-600 dark:text-danger-400 max-w-[200px]">
                                Ditolak: {dr.rejection_reason}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {dr.export_object_key ? (
                              <button
                                type="button"
                                onClick={() => void handleDownloadExport(dr.export_object_key!)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:bg-surface-muted"
                              >
                                <FileJson className="h-3.5 w-3.5" />
                                <span>Unduh JSON</span>
                                <ExternalLink className="h-3 w-3" />
                              </button>
                            ) : dr.request_type === 'delete' && dr.status === 'fulfilled' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-success-700 dark:text-success-500">
                                <UserX className="h-3.5 w-3.5" />
                                <span>PII Dianonimkan</span>
                              </span>
                            ) : (
                              <span className="text-neutral-400">-</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {data?.canManage &&
                            (dr.status === 'pending' || dr.status === 'processing') ? (
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                {dr.status === 'pending' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setProcessNotes('');
                                      setRejectionReason('');
                                      setProcessModal({ req: dr, action: 'processing' });
                                    }}
                                  >
                                    Proses
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="primary"
                                  iconLeft={<CheckCircle2 className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    setProcessNotes('');
                                    setRejectionReason('');
                                    setProcessModal({ req: dr, action: 'fulfill' });
                                  }}
                                >
                                  Penuhi
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  iconLeft={<XCircle className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    setProcessNotes('');
                                    setRejectionReason('');
                                    setProcessModal({ req: dr, action: 'reject' });
                                  }}
                                >
                                  Tolak
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-neutral-400 font-mono tabular-nums">
                                {dr.fulfilled_at ? dr.fulfilled_at.slice(0, 10) : '-'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* TAB 4: DATA PROCESSING LOG */}
        {activeTab === 'processing' && (
          <div className="space-y-4">
            <Alert variant="info" title="Ringkasan Pemrosesan Data Pribadi">
              Agregasi aktivitas pemrosesan data per bulan, peran pengguna, dan kategori entitas yang terekam secara otomatis dari Audit Log sekolah.
            </Alert>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted/70">
                    <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-4">Bulan</th>
                      <th className="py-3 px-4">Peran Aktor</th>
                      <th className="py-3 px-4">Entitas Data</th>
                      <th className="py-3 px-4 text-right">Jumlah Operasi</th>
                      <th className="py-3 px-4 text-right">Aktivitas Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs">
                    {processingRows.map((row) => (
                      <tr
                        key={`${row.month}-${row.role}-${row.entity}`}
                        className="hover:bg-surface-muted/40"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums font-medium">
                          {row.month}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant="neutral">{row.role}</Badge>
                        </td>
                        <td className="py-3 px-4 font-mono">{row.entity}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          {row.count}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {row.latest_at.slice(0, 10)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Modal: Edit Retention Policy */}
      <Modal
        open={Boolean(editPolicy)}
        onClose={() => setEditPolicy(null)}
        title={`Ubah Kebijakan Retensi: ${editPolicy?.table_name || ''}`}
      >
        <div className="space-y-4">
          <Input
            type="number"
            min={1}
            max={3650}
            label="Masa Simpan (Hari)"
            value={editDays}
            onChange={(e) => setEditDays(e.target.value)}
          />
          <Select
            label="Tindakan Saat Kedaluwarsa"
            value={editAction}
            onChange={(e) => setEditAction(e.target.value as 'delete' | 'anonymize')}
          >
            <option value="delete">Hapus Permanen (Delete)</option>
            <option value="anonymize">Anonimisasi Identitas (Anonymize)</option>
          </Select>
          <Switch
            checked={editActive}
            onChange={setEditActive}
            label="Aktifkan kebijakan retensi otomatis ini"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setEditPolicy(null)}>
              Batal
            </Button>
            <Button size="sm" loading={savingPolicy} onClick={() => void handleSavePolicy()}>
              Simpan Kebijakan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Create Data Request */}
      <Modal
        open={createReqOpen}
        onClose={() => setCreateReqOpen(false)}
        title="Ajukan Permintaan Hak Subjek Data"
        description="Catat permintaan resmi akses, portabilitas JSON, perbaikan, atau penghapusan/anonimisasi data."
      >
        <form onSubmit={handleCreateDataRequest} className="space-y-4">
          <Select
            label="Jenis Permintaan"
            value={reqType}
            onChange={(e) => setReqType(e.target.value as DataRequestType)}
          >
            {(Object.keys(REQUEST_TYPE_LABELS) as DataRequestType[]).map((rt) => (
              <option key={rt} value={rt}>
                {REQUEST_TYPE_LABELS[rt]}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Kategori Subjek"
              value={subjectType}
              onChange={(e) => setSubjectType(e.target.value as DataSubjectType)}
            >
              {(Object.keys(SUBJECT_TYPE_LABELS) as DataSubjectType[]).map((st) => (
                <option key={st} value={st}>
                  {SUBJECT_TYPE_LABELS[st]}
                </option>
              ))}
            </Select>
            <Select
              label="Nama Subjek Data"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              {(data?.subjectOptions || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.role})
                </option>
              ))}
            </Select>
          </div>
          <Textarea
            label="Alasan / Keterangan Permohonan"
            rows={3}
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Jelaskan ruang lingkup permintaan atau verifikasi identitas pemohon..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateReqOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={submittingReq}>
              Simpan Permintaan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Process / Fulfill / Reject Data Request */}
      <Modal
        open={Boolean(processModal)}
        onClose={() => setProcessModal(null)}
        title={
          processModal?.action === 'fulfill'
            ? 'Penuhi Permintaan Data'
            : processModal?.action === 'reject'
              ? 'Tolak Permintaan Data'
              : 'Tandai Sedang Diproses'
        }
        description={
          processModal
            ? `${processModal.req.subject_name} · Tipe ${processModal.req.request_type.toUpperCase()}`
            : undefined
        }
      >
        <div className="space-y-4">
          {processModal?.action === 'fulfill' &&
            (processModal.req.request_type === 'access' ||
              processModal.req.request_type === 'portability') && (
              <Alert variant="info">
                Sistem akan menyusun bundel JSON data subjek (profil, akademik, presensi, keuangan, dan log terkait) secara otomatis dan menyediakan tautan unduhan terenkripsi.
              </Alert>
            )}
          {processModal?.action === 'fulfill' && processModal.req.request_type === 'delete' && (
            <Alert variant="warning">
              Pemenuhan permintaan DELETE akan menganonimkan nama lengkap, email, dan nomor telepon subjek secara permanen untuk menjaga integritas relasi akademik.
            </Alert>
          )}
          {processModal?.action === 'reject' ? (
            <Textarea
              label="Alasan Penolakan (Wajib)"
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Misal: Identitas pemohon belum terverifikasi atau masih terikat kewajiban arsip wajib."
            />
          ) : (
            <Textarea
              label="Catatan Penyelesaian (Opsional)"
              rows={3}
              value={processNotes}
              onChange={(e) => setProcessNotes(e.target.value)}
              placeholder="Tambahkan ringkasan verifikasi atau keterangan tindak lanjut..."
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setProcessModal(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              variant={processModal?.action === 'reject' ? 'danger' : 'primary'}
              loading={processingReq}
              onClick={() => void handleProcessRequest()}
            >
              Konfirmasi
            </Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
