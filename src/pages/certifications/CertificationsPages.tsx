import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { SvgBarChart } from '../../components/charts/SvgCharts';
import { EmptyState, ErrorBanner, InlineSpinner } from '../../components/UiStates';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  FileUpload,
  Input,
  KpiCard,
  Modal,
  Select,
  Tabs,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import type {
  CertificationRecord,
  CertificationStatus,
  ProfessionalDevelopmentRecord,
  TeacherApprovalStatus,
  UserRole,
} from '../../types/educore';

interface EnrichedCertification extends CertificationRecord {
  effective_status: CertificationStatus;
  days_until_expiry: number | null;
  is_expiring_soon: boolean;
  teacher_name: string;
  teacher_role: UserRole;
  approval_status: TeacherApprovalStatus;
}

interface EnrichedPdRecord extends ProfessionalDevelopmentRecord {
  teacher_name: string;
  teacher_role: UserRole;
  approval_status: TeacherApprovalStatus;
}

interface TeacherSummaryRow {
  teacher_id: string;
  teacher_name: string;
  teacher_role: UserRole;
  totalCerts: number;
  activeCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  totalPdHoursThisYear: number;
  totalPdHoursAllTime: number;
  pendingSubmissionsCount: number;
}

interface CertificationsOverviewData {
  certifications: EnrichedCertification[];
  professionalDevelopment: EnrichedPdRecord[];
  teacherSummary: TeacherSummaryRow[];
  teachers: Array<{ id: string; full_name: string; role: UserRole }>;
  stats: {
    totalCerts: number;
    activeCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    pendingApprovalsCount: number;
    totalPdHoursThisYear: number;
  };
  canManageAll: boolean;
  isReadOnly: boolean;
}

function renderCertStatusBadges(cert: EnrichedCertification): React.ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {cert.effective_status === 'expired' ? (
        <Badge variant="danger">Kedaluwarsa</Badge>
      ) : cert.effective_status === 'revoked' ? (
        <Badge variant="neutral">Dicabut</Badge>
      ) : cert.is_expiring_soon ? (
        <Badge variant="warning">
          Berakhir {cert.days_until_expiry ?? 0}h lagi
        </Badge>
      ) : (
        <Badge variant="success">Aktif</Badge>
      )}

      {cert.approval_status === 'pending' && (
        <Badge variant="warning">Menunggu Persetujuan</Badge>
      )}
      {cert.approval_status === 'rejected' && <Badge variant="danger">Ditolak</Badge>}
    </div>
  );
}

function renderApprovalBadge(status: TeacherApprovalStatus): React.ReactNode {
  switch (status) {
    case 'approved':
      return <Badge variant="success">Disetujui</Badge>;
    case 'pending':
      return <Badge variant="warning">Menunggu Verifikasi</Badge>;
    case 'rejected':
      return <Badge variant="danger">Ditolak</Badge>;
  }
}

function DocumentPreviewButton({
  objectKey,
  label = 'Lihat Dokumen',
  getAuthHeaders,
  notify,
}: {
  objectKey: string;
  label?: string;
  getAuthHeaders: () => Record<string, string>;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    setOpening(true);
    try {
      const resp = await fetch(
        `/api/upload/signed-get?key=${encodeURIComponent(objectKey)}`,
        { headers: getAuthHeaders() }
      );
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal membuka dokumen.', 'error');
        return;
      }
      if (json.isDemoAsset) {
        notify(`Pratinjau dokumen contoh Mode Demo: ${objectKey}`, 'info');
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
      notify('Koneksi terputus saat membuka berkas.', 'error');
    } finally {
      setOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleOpen()}
      disabled={opening}
      className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted disabled:opacity-50"
    >
      {opening ? (
        <InlineSpinner className="h-3 w-3" />
      ) : (
        <ExternalLink className="h-3 w-3 text-primary-600 dark:text-primary-400" />
      )}
      <span>{label}</span>
    </button>
  );
}

async function uploadCertificationOrPdFile(params: {
  purpose: 'certification_doc' | 'pd_doc';
  entityId: string;
  file: File;
  getAuthHeaders: () => Record<string, string>;
}): Promise<string | null> {
  const reqResp = await fetch('/api/upload', {
    method: 'POST',
    headers: { ...params.getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      purpose: params.purpose,
      entity_id: params.entityId,
      content_type: params.file.type || 'application/pdf',
      file_size_bytes: params.file.size,
    }),
  });
  const reqJson = await reqResp.json();
  if (!reqResp.ok) {
    throw new Error(reqJson.error || 'Gagal meminta URL unggahan dokumen.');
  }
  const putResp = await fetch(reqJson.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': params.file.type || 'application/pdf' },
    body: params.file,
  });
  if (!putResp.ok) {
    throw new Error('Gagal mengunggah berkas ke penyimpanan.');
  }
  const linkResp = await fetch('/api/upload/link', {
    method: 'POST',
    headers: { ...params.getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      purpose: params.purpose,
      entity_id: params.entityId,
      object_key: reqJson.objectKey,
    }),
  });
  if (!linkResp.ok) {
    const lJson = await linkResp.json();
    throw new Error(lJson.error || 'Gagal menautkan dokumen ke catatan.');
  }
  return reqJson.objectKey as string;
}

function useCertificationsOverview(teacherFilter = 'all', statusFilter = 'all') {
  const { getAuthHeaders, notify } = useEduCore();
  const [data, setData] = useState<CertificationsOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (teacherFilter !== 'all') params.set('teacher_id', teacherFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const resp = await fetch(`/api/certifications/overview?${params.toString()}`, {
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memuat data sertifikasi & PD guru.');
      }
      setData(json.data as CertificationsOverviewData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat data sertifikasi.';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [teacherFilter, statusFilter, getAuthHeaders, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, reload: load };
}

// ============================================================================
// 1. SUPER ADMIN — Teacher Certification & PD Matrix (/dashboard/admin/certifications)
// ============================================================================
export function AdminCertificationsPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const [activeTab, setActiveTab] = useState<'certs' | 'matrix' | 'pd'>('certs');
  const [teacherFilter, setTeacherFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data, loading, error, reload } = useCertificationsOverview(teacherFilter, statusFilter);

  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certTeacherId, setCertTeacherId] = useState('');
  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certIssuedDate, setCertIssuedDate] = useState('');
  const [certExpiresAt, setCertExpiresAt] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);
  const [savingCert, setSavingCert] = useState(false);

  const [pdModalOpen, setPdModalOpen] = useState(false);
  const [pdTeacherId, setPdTeacherId] = useState('');
  const [pdTitle, setPdTitle] = useState('');
  const [pdProvider, setPdProvider] = useState('');
  const [pdHours, setPdHours] = useState('16');
  const [pdCompletedAt, setPdCompletedAt] = useState('');
  const [pdNotes, setPdNotes] = useState('');
  const [pdFile, setPdFile] = useState<File | null>(null);
  const [savingPd, setSavingPd] = useState(false);

  useEffect(() => {
    const firstTeacher = data?.teachers?.[0]?.id;
    if (firstTeacher) {
      if (!certTeacherId) setCertTeacherId(firstTeacher);
      if (!pdTeacherId) setPdTeacherId(firstTeacher);
    }
  }, [data?.teachers, certTeacherId, pdTeacherId]);

  const handleCreateCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certTeacherId || !certName.trim() || !certIssuer.trim() || !certIssuedDate) {
      notify('Lengkapi guru, nama sertifikasi, penerbit, dan tanggal terbit.', 'error');
      return;
    }
    setSavingCert(true);
    try {
      const resp = await fetch('/api/certifications', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacher_id: certTeacherId,
          name: certName.trim(),
          issuer: certIssuer.trim(),
          issued_date: certIssuedDate,
          expires_at: certExpiresAt || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menambahkan sertifikasi.', 'error');
        return;
      }
      if (certFile && json.data?.id) {
        await uploadCertificationOrPdFile({
          purpose: 'certification_doc',
          entityId: json.data.id,
          file: certFile,
          getAuthHeaders,
        });
      }
      notify('Sertifikasi guru berhasil disimpan.', 'success');
      setCertModalOpen(false);
      setCertName('');
      setCertIssuer('');
      setCertIssuedDate('');
      setCertExpiresAt('');
      setCertFile(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan sertifikasi.', 'error');
    } finally {
      setSavingCert(false);
    }
  };

  const handleCreatePd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdTeacherId || !pdTitle.trim()) {
      notify('Lengkapi guru dan judul kegiatan pengembangan profesi.', 'error');
      return;
    }
    setSavingPd(true);
    try {
      const resp = await fetch('/api/pd', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacher_id: pdTeacherId,
          title: pdTitle.trim(),
          provider: pdProvider.trim() || null,
          hours: pdHours ? Number(pdHours) : null,
          completed_at: pdCompletedAt || null,
          notes: pdNotes.trim() || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal menyimpan catatan PD.', 'error');
        return;
      }
      if (pdFile && json.data?.id) {
        await uploadCertificationOrPdFile({
          purpose: 'pd_doc',
          entityId: json.data.id,
          file: pdFile,
          getAuthHeaders,
        });
      }
      notify('Catatan Pengembangan Profesi (PD) berhasil disimpan.', 'success');
      setPdModalOpen(false);
      setPdTitle('');
      setPdProvider('');
      setPdHours('16');
      setPdCompletedAt('');
      setPdNotes('');
      setPdFile(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan catatan PD.', 'error');
    } finally {
      setSavingPd(false);
    }
  };

  const handleCertPatch = async (
    certId: string,
    patch: { status?: CertificationStatus; approval_status?: TeacherApprovalStatus },
    msg: string
  ) => {
    try {
      const resp = await fetch(`/api/certifications/${certId}`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal memperbarui sertifikasi.', 'error');
        return;
      }
      notify(msg, 'success');
      await reload();
    } catch {
      notify('Koneksi terputus saat memperbarui sertifikasi.', 'error');
    }
  };

  const handleDeleteCert = async (certId: string) => {
    try {
      const resp = await fetch(`/api/certifications/${certId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!resp.ok) {
        const json = await resp.json();
        notify(json.error || 'Gagal menghapus sertifikasi.', 'error');
        return;
      }
      notify('Data sertifikasi dihapus.', 'success');
      await reload();
    } catch {
      notify('Gagal menghapus sertifikasi.', 'error');
    }
  };

  const handlePdPatch = async (
    pdId: string,
    patch: { approval_status: TeacherApprovalStatus },
    msg: string
  ) => {
    try {
      const resp = await fetch(`/api/pd/${pdId}`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal memverifikasi catatan PD.', 'error');
        return;
      }
      notify(msg, 'success');
      await reload();
    } catch {
      notify('Koneksi gagal saat memverifikasi PD.', 'error');
    }
  };

  const stats = data?.stats;
  const certs = data?.certifications || [];
  const pdList = data?.professionalDevelopment || [];
  const summaryRows = data?.teacherSummary || [];

  return (
    <DashboardLayout
      title="Sertifikasi & Pengembangan Profesi Guru"
      subtitle="Matriks sertifikasi pendidik, pengingat masa berlaku 30 hari, persetujuan pengajuan guru, dan jam pelatihan tahunan."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPdModalOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Catat Jam PD
          </Button>
          <Button
            size="sm"
            onClick={() => setCertModalOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Tambah Sertifikasi
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Sertifikasi Aktif"
            value={stats?.activeCount || 0}
            icon={ShieldCheck}
            tone="success"
            subtext={`Dari ${stats?.totalCerts || 0} total sertifikat`}
          />
          <KpiCard
            label="Berakhir <= 30 Hari"
            value={stats?.expiringSoonCount || 0}
            icon={Clock}
            tone={(stats?.expiringSoonCount || 0) > 0 ? 'warning' : 'neutral'}
            subtext="Perlu perpanjangan segera"
          />
          <KpiCard
            label="Kedaluwarsa"
            value={stats?.expiredCount || 0}
            icon={AlertTriangle}
            tone={(stats?.expiredCount || 0) > 0 ? 'danger' : 'neutral'}
            subtext="Harus segera diperbarui"
          />
          <KpiCard
            label="Menunggu Verifikasi"
            value={stats?.pendingApprovalsCount || 0}
            icon={GraduationCap}
            tone={(stats?.pendingApprovalsCount || 0) > 0 ? 'warning' : 'primary'}
            subtext="Pengajuan baru dari guru"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-surface-card p-4">
          <Select
            label="Filter Guru / Konselor"
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
          >
            <option value="all">Semua Guru & Konselor</option>
            {(data?.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </Select>
          <Select
            label="Filter Status Masa Berlaku"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="expiring_soon">Segera Kedaluwarsa (&lt;= 30 hari)</option>
            <option value="expired">Sudah Kedaluwarsa</option>
            <option value="pending">Menunggu Persetujuan</option>
            <option value="revoked">Dicabut</option>
          </Select>
        </div>

        <Tabs
          active={activeTab}
          onChange={setActiveTab}
          items={[
            { value: 'certs', label: 'Daftar Sertifikasi', count: certs.length },
            { value: 'matrix', label: 'Matriks per Guru', count: summaryRows.length },
            { value: 'pd', label: 'Pengembangan Profesi (PD)', count: pdList.length },
          ]}
        />

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat matriks sertifikasi guru...</span>
          </Card>
        ) : null}

        {/* TAB 1: CERTIFICATIONS TABLE */}
        {activeTab === 'certs' && (
          certs.length === 0 ? (
            <EmptyState title="Belum ada data sertifikasi yang cocok" icon={Award} />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted/70">
                    <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-4">Guru & Sertifikasi</th>
                      <th className="py-3 px-4">Penerbit</th>
                      <th className="py-3 px-4">Terbit / Berakhir</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Bukti</th>
                      <th className="py-3 px-4 text-right">Kelola</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs">
                    {certs.map((c) => (
                      <tr key={c.id} className="hover:bg-surface-muted/40 align-top">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">{c.teacher_name}</div>
                        </td>
                        <td className="py-3.5 px-4 text-neutral-700 dark:text-neutral-300">
                          {c.issuer}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-300">
                          <div>Terbit: {c.issued_date}</div>
                          <div>Exp: {c.expires_at || 'Seumur Hidup'}</div>
                        </td>
                        <td className="py-3.5 px-4">{renderCertStatusBadges(c)}</td>
                        <td className="py-3.5 px-4">
                          {c.document_key ? (
                            <DocumentPreviewButton
                              objectKey={c.document_key}
                              getAuthHeaders={getAuthHeaders}
                              notify={notify}
                            />
                          ) : (
                            <span className="text-neutral-400">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {c.approval_status === 'pending' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  iconLeft={<CheckCircle2 className="h-3.5 w-3.5" />}
                                  onClick={() =>
                                    void handleCertPatch(
                                      c.id,
                                      { approval_status: 'approved' },
                                      'Pengajuan sertifikasi guru disetujui.'
                                    )
                                  }
                                >
                                  Setujui
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  iconLeft={<XCircle className="h-3.5 w-3.5" />}
                                  onClick={() =>
                                    void handleCertPatch(
                                      c.id,
                                      { approval_status: 'rejected' },
                                      'Pengajuan sertifikasi guru ditolak.'
                                    )
                                  }
                                >
                                  Tolak
                                </Button>
                              </>
                            )}
                            {c.effective_status !== 'revoked' && c.approval_status === 'approved' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  void handleCertPatch(
                                    c.id,
                                    { status: 'revoked' },
                                    'Status sertifikasi dicabut.'
                                  )
                                }
                              >
                                Cabut
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              iconLeft={<Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />}
                              onClick={() => void handleDeleteCert(c.id)}
                            >
                              Hapus
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )
        )}

        {/* TAB 2: TEACHER MATRIX */}
        {activeTab === 'matrix' && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-muted/70">
                  <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Nama Pendidik</th>
                    <th className="py-3 px-4 text-right">Aktif</th>
                    <th className="py-3 px-4 text-right">Berakhir &lt;= 30h</th>
                    <th className="py-3 px-4 text-right">Kedaluwarsa</th>
                    <th className="py-3 px-4 text-right">Jam PD Tahun Ini</th>
                    <th className="py-3 px-4 text-right">Pending Verifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {summaryRows.map((row) => (
                    <tr key={row.teacher_id} className="hover:bg-surface-muted/40">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {row.teacher_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{row.teacher_role}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <Badge variant="success">{row.activeCount}</Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <Badge variant={row.expiringSoonCount > 0 ? 'warning' : 'neutral'}>
                          {row.expiringSoonCount}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <Badge variant={row.expiredCount > 0 ? 'danger' : 'neutral'}>
                          {row.expiredCount}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {row.totalPdHoursThisYear} JP
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {row.pendingSubmissionsCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* TAB 3: PD LIST */}
        {activeTab === 'pd' && (
          pdList.length === 0 ? (
            <EmptyState title="Belum ada catatan pengembangan profesi" icon={GraduationCap} />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted/70">
                    <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-4">Kegiatan & Guru</th>
                      <th className="py-3 px-4">Penyelenggara</th>
                      <th className="py-3 px-4 text-right">Jam (JP)</th>
                      <th className="py-3 px-4">Tanggal Selesai</th>
                      <th className="py-3 px-4">Verifikasi</th>
                      <th className="py-3 px-4">Sertifikat</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs">
                    {pdList.map((pd) => (
                      <tr key={pd.id} className="hover:bg-surface-muted/40 align-top">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {pd.title}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {pd.teacher_name}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-neutral-700 dark:text-neutral-300">
                          {pd.provider || '-'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {pd.hours ?? 0} JP
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          {pd.completed_at || '-'}
                        </td>
                        <td className="py-3.5 px-4">{renderApprovalBadge(pd.approval_status)}</td>
                        <td className="py-3.5 px-4">
                          {pd.document_key ? (
                            <DocumentPreviewButton
                              objectKey={pd.document_key}
                              getAuthHeaders={getAuthHeaders}
                              notify={notify}
                            />
                          ) : (
                            <span className="text-neutral-400">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {pd.approval_status === 'pending' && (
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  void handlePdPatch(
                                    pd.id,
                                    { approval_status: 'approved' },
                                    'Catatan PD disetujui dan jam pelatihan dihitung.'
                                  )
                                }
                              >
                                Setujui
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  void handlePdPatch(
                                    pd.id,
                                    { approval_status: 'rejected' },
                                    'Catatan PD ditolak.'
                                  )
                                }
                              >
                                Tolak
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )
        )}
      </div>

      {/* Modal: Add Certification */}
      <Modal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        title="Tambah Sertifikasi Pendidik"
      >
        <form onSubmit={handleCreateCert} className="space-y-4">
          <Select
            label="Nama Guru / Konselor"
            value={certTeacherId}
            onChange={(e) => setCertTeacherId(e.target.value)}
          >
            {(data?.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </Select>
          <Input
            label="Nama Sertifikasi"
            required
            value={certName}
            onChange={(e) => setCertName(e.target.value)}
            placeholder="Misal: Sertifikat Pendidik Profesional (Serdik)"
          />
          <Input
            label="Lembaga Penerbit"
            required
            value={certIssuer}
            onChange={(e) => setCertIssuer(e.target.value)}
            placeholder="Misal: Kemendikbudristek / Microsoft Education"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="date"
              label="Tanggal Terbit"
              required
              value={certIssuedDate}
              onChange={(e) => setCertIssuedDate(e.target.value)}
            />
            <Input
              type="date"
              label="Berlaku Sampai (Opsional)"
              value={certExpiresAt}
              onChange={(e) => setCertExpiresAt(e.target.value)}
            />
          </div>
          <FileUpload
            accept="application/pdf,image/jpeg,image/png,image/webp"
            label="Unggah Scan Sertifikat (PDF/JPG/PNG, maks 2 MB)"
            file={certFile}
            onFileSelect={setCertFile}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCertModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={savingCert}>
              Simpan Sertifikasi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add PD */}
      <Modal
        open={pdModalOpen}
        onClose={() => setPdModalOpen(false)}
        title="Tambah Catatan Pengembangan Profesi (PD)"
      >
        <form onSubmit={handleCreatePd} className="space-y-4">
          <Select
            label="Nama Guru / Konselor"
            value={pdTeacherId}
            onChange={(e) => setPdTeacherId(e.target.value)}
          >
            {(data?.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </Select>
          <Input
            label="Judul Workshop / Pelatihan"
            required
            value={pdTitle}
            onChange={(e) => setPdTitle(e.target.value)}
            placeholder="Misal: Pelatihan Pembelajaran Diferensiasi"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Penyelenggara"
              value={pdProvider}
              onChange={(e) => setPdProvider(e.target.value)}
              placeholder="BBGP / PMM"
            />
            <Input
              type="number"
              min={1}
              max={1000}
              label="Durasi (Jam / JP)"
              value={pdHours}
              onChange={(e) => setPdHours(e.target.value)}
            />
            <Input
              type="date"
              label="Tanggal Selesai"
              value={pdCompletedAt}
              onChange={(e) => setPdCompletedAt(e.target.value)}
            />
          </div>
          <Textarea
            label="Catatan / Kompetensi yang Diperoleh"
            rows={2}
            value={pdNotes}
            onChange={(e) => setPdNotes(e.target.value)}
          />
          <FileUpload
            accept="application/pdf,image/jpeg,image/png,image/webp"
            label="Unggah Sertifikat Pelatihan (PDF/JPG/PNG, maks 2 MB)"
            file={pdFile}
            onFileSelect={setPdFile}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPdModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={savingPd}>
              Simpan PD
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}

// ============================================================================
// 2. GURU — Own Certifications & PD Submission (/dashboard/guru/pd)
// ============================================================================
export function GuruPdPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const { data, loading, error, reload } = useCertificationsOverview('all', 'all');

  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certIssuedDate, setCertIssuedDate] = useState('');
  const [certExpiresAt, setCertExpiresAt] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);
  const [savingCert, setSavingCert] = useState(false);

  const [pdModalOpen, setPdModalOpen] = useState(false);
  const [pdTitle, setPdTitle] = useState('');
  const [pdProvider, setPdProvider] = useState('');
  const [pdHours, setPdHours] = useState('12');
  const [pdCompletedAt, setPdCompletedAt] = useState('');
  const [pdNotes, setPdNotes] = useState('');
  const [pdFile, setPdFile] = useState<File | null>(null);
  const [savingPd, setSavingPd] = useState(false);

  const handleSubmitCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certName.trim() || !certIssuer.trim() || !certIssuedDate) {
      notify('Lengkapi nama sertifikasi, penerbit, dan tanggal terbit.', 'error');
      return;
    }
    setSavingCert(true);
    try {
      const resp = await fetch('/api/certifications', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: certName.trim(),
          issuer: certIssuer.trim(),
          issued_date: certIssuedDate,
          expires_at: certExpiresAt || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal mengajukan sertifikasi.', 'error');
        return;
      }
      if (certFile && json.data?.id) {
        await uploadCertificationOrPdFile({
          purpose: 'certification_doc',
          entityId: json.data.id,
          file: certFile,
          getAuthHeaders,
        });
      }
      notify('Pengajuan sertifikasi berhasil dikirim untuk verifikasi Admin TU.', 'success');
      setCertModalOpen(false);
      setCertName('');
      setCertIssuer('');
      setCertIssuedDate('');
      setCertExpiresAt('');
      setCertFile(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim pengajuan.', 'error');
    } finally {
      setSavingCert(false);
    }
  };

  const handleSubmitPd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdTitle.trim()) {
      notify('Judul pelatihan wajib diisi.', 'error');
      return;
    }
    setSavingPd(true);
    try {
      const resp = await fetch('/api/pd', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: pdTitle.trim(),
          provider: pdProvider.trim() || null,
          hours: pdHours ? Number(pdHours) : null,
          completed_at: pdCompletedAt || null,
          notes: pdNotes.trim() || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        notify(json.error || 'Gagal mengajukan catatan PD.', 'error');
        return;
      }
      if (pdFile && json.data?.id) {
        await uploadCertificationOrPdFile({
          purpose: 'pd_doc',
          entityId: json.data.id,
          file: pdFile,
          getAuthHeaders,
        });
      }
      notify('Catatan PD dikirim dan menunggu verifikasi Admin TU.', 'success');
      setPdModalOpen(false);
      setPdTitle('');
      setPdProvider('');
      setPdHours('12');
      setPdCompletedAt('');
      setPdNotes('');
      setPdFile(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim catatan PD.', 'error');
    } finally {
      setSavingPd(false);
    }
  };

  const handleWithdrawPending = async (kind: 'cert' | 'pd', id: string) => {
    try {
      const endpoint = kind === 'cert' ? `/api/certifications/${id}` : `/api/pd/${id}`;
      const resp = await fetch(endpoint, { method: 'DELETE', headers: getAuthHeaders() });
      if (!resp.ok) {
        const json = await resp.json();
        notify(json.error || 'Gagal membatalkan pengajuan.', 'error');
        return;
      }
      notify('Pengajuan pending dibatalkan.', 'success');
      await reload();
    } catch {
      notify('Gagal membatalkan pengajuan.', 'error');
    }
  };

  const stats = data?.stats;
  const certs = data?.certifications || [];
  const pdList = data?.professionalDevelopment || [];

  return (
    <DashboardLayout
      title="Sertifikasi & Pengembangan Profesi (PD)"
      subtitle="Pantau masa berlaku sertifikat pendidik Anda, akumulasi jam pelatihan tahunan, serta ajukan dokumen pembaruan."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPdModalOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Ajukan Jam PD
          </Button>
          <Button
            size="sm"
            onClick={() => setCertModalOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Ajukan Sertifikasi
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Jam PD Tahun Ini"
            value={stats?.totalPdHoursThisYear || 0}
            suffix=" JP"
            icon={GraduationCap}
            tone="primary"
            subtext="Terverifikasi disetujui"
          />
          <KpiCard
            label="Sertifikat Aktif"
            value={stats?.activeCount || 0}
            icon={ShieldCheck}
            tone="success"
          />
          <KpiCard
            label="Berakhir <= 30 Hari"
            value={stats?.expiringSoonCount || 0}
            icon={Clock}
            tone={(stats?.expiringSoonCount || 0) > 0 ? 'warning' : 'neutral'}
            subtext={(stats?.expiredCount || 0) > 0 ? `${stats?.expiredCount} sudah kedaluwarsa` : undefined}
          />
          <KpiCard
            label="Menunggu Persetujuan"
            value={stats?.pendingApprovalsCount || 0}
            icon={Award}
            tone={(stats?.pendingApprovalsCount || 0) > 0 ? 'warning' : 'neutral'}
          />
        </div>

        {(stats?.expiringSoonCount || 0) + (stats?.expiredCount || 0) > 0 && (
          <Alert variant="warning" title="Pengingat Pembaruan Sertifikasi">
            Anda memiliki {stats?.expiredCount || 0} sertifikat kedaluwarsa dan{' '}
            {stats?.expiringSoonCount || 0} sertifikat yang akan berakhir dalam 30 hari ke depan. Silakan unggah sertifikat perpanjangan untuk verifikasi Admin TU.
          </Alert>
        )}

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat riwayat sertifikasi & PD Anda...</span>
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <CardHeader title="Sertifikasi Pendidik Saya" />
              {certs.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Belum ada data sertifikasi tercatat.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-muted/70">
                      <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        <th className="py-3 px-4">Nama Sertifikasi</th>
                        <th className="py-3 px-4">Penerbit</th>
                        <th className="py-3 px-4">Masa Berlaku</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Berkas & Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle text-xs">
                      {certs.map((c) => (
                        <tr key={c.id} className="hover:bg-surface-muted/40">
                          <td className="py-3.5 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                            {c.name}
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                            {c.issuer}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-300">
                            {c.issued_date} → {c.expires_at || 'Seumur Hidup'}
                          </td>
                          <td className="py-3.5 px-4">{renderCertStatusBadges(c)}</td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {c.document_key && (
                                <DocumentPreviewButton
                                  objectKey={c.document_key}
                                  getAuthHeaders={getAuthHeaders}
                                  notify={notify}
                                />
                              )}
                              {c.approval_status === 'pending' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void handleWithdrawPending('cert', c.id)}
                                >
                                  Batalkan
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="overflow-hidden">
              <CardHeader title="Riwayat Pengembangan Profesi (PD)" />
              {pdList.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Belum ada catatan pelatihan atau workshop.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-muted/70">
                      <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        <th className="py-3 px-4">Judul Kegiatan</th>
                        <th className="py-3 px-4">Penyelenggara</th>
                        <th className="py-3 px-4 text-right">Jam (JP)</th>
                        <th className="py-3 px-4">Tanggal</th>
                        <th className="py-3 px-4">Verifikasi</th>
                        <th className="py-3 px-4 text-right">Berkas & Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle text-xs">
                      {pdList.map((pd) => (
                        <tr key={pd.id} className="hover:bg-surface-muted/40">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {pd.title}
                            </div>
                            {pd.notes && (
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">{pd.notes}</div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                            {pd.provider || '-'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {pd.hours ?? 0} JP
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                            {pd.completed_at || '-'}
                          </td>
                          <td className="py-3.5 px-4">{renderApprovalBadge(pd.approval_status)}</td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {pd.document_key && (
                                <DocumentPreviewButton
                                  objectKey={pd.document_key}
                                  getAuthHeaders={getAuthHeaders}
                                  notify={notify}
                                />
                              )}
                              {pd.approval_status === 'pending' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void handleWithdrawPending('pd', pd.id)}
                                >
                                  Batalkan
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>
        )}
      </div>

      <Modal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        title="Ajukan Sertifikasi Baru"
        description="Pengajuan akan berstatus menunggu persetujuan hingga diverifikasi oleh Admin TU."
      >
        <form onSubmit={handleSubmitCert} className="space-y-4">
          <Input
            label="Nama Sertifikasi"
            required
            value={certName}
            onChange={(e) => setCertName(e.target.value)}
            placeholder="Misal: Sertifikasi Guru Penggerak"
          />
          <Input
            label="Lembaga Penerbit"
            required
            value={certIssuer}
            onChange={(e) => setCertIssuer(e.target.value)}
            placeholder="Kemendikbudristek RI"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="date"
              label="Tanggal Terbit"
              required
              value={certIssuedDate}
              onChange={(e) => setCertIssuedDate(e.target.value)}
            />
            <Input
              type="date"
              label="Berlaku Sampai (Opsional)"
              value={certExpiresAt}
              onChange={(e) => setCertExpiresAt(e.target.value)}
            />
          </div>
          <FileUpload
            accept="application/pdf,image/jpeg,image/png,image/webp"
            label="Unggah Bukti Sertifikat (PDF/JPG/PNG, maks 2 MB)"
            file={certFile}
            onFileSelect={setCertFile}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCertModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={savingCert}>
              Kirim Pengajuan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={pdModalOpen}
        onClose={() => setPdModalOpen(false)}
        title="Ajukan Catatan Pengembangan Profesi (PD)"
        description="Jam pelatihan akan ditambahkan ke total tahunan setelah disetujui Admin TU."
      >
        <form onSubmit={handleSubmitPd} className="space-y-4">
          <Input
            label="Judul Pelatihan / Workshop / Seminar"
            required
            value={pdTitle}
            onChange={(e) => setPdTitle(e.target.value)}
            placeholder="Misal: Workshop Kurikulum Diferensiasi"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Penyelenggara"
              value={pdProvider}
              onChange={(e) => setPdProvider(e.target.value)}
              placeholder="BBGP / PMM"
            />
            <Input
              type="number"
              min={1}
              max={1000}
              label="Durasi (Jam / JP)"
              value={pdHours}
              onChange={(e) => setPdHours(e.target.value)}
            />
            <Input
              type="date"
              label="Tanggal Selesai"
              value={pdCompletedAt}
              onChange={(e) => setPdCompletedAt(e.target.value)}
            />
          </div>
          <Textarea
            label="Ringkasan Materi / Dampak Pembelajaran"
            rows={2}
            value={pdNotes}
            onChange={(e) => setPdNotes(e.target.value)}
          />
          <FileUpload
            accept="application/pdf,image/jpeg,image/png,image/webp"
            label="Unggah Sertifikat Pelatihan (PDF/JPG/PNG, maks 2 MB)"
            file={pdFile}
            onFileSelect={setPdFile}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPdModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={savingPd}>
              Kirim Catatan PD
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}

// ============================================================================
// 3. KEPALA SEKOLAH — Executive Teacher Development Summary
// ============================================================================
export function KepsekTeacherDevPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const { data, loading, error, reload } = useCertificationsOverview('all', 'all');

  const stats = data?.stats;
  const summaryRows = data?.teacherSummary || [];
  const attentionCerts = useMemo(
    () =>
      (data?.certifications || []).filter(
        (c) => c.effective_status === 'expired' || c.is_expiring_soon
      ),
    [data?.certifications]
  );

  const pdChartData = useMemo(
    () =>
      summaryRows.map((row) => ({
        label: row.teacher_name.split(' ')[0] || row.teacher_name,
        value: row.totalPdHoursThisYear,
        hint: `${row.teacher_name} · ${row.totalPdHoursThisYear} JP`,
      })),
    [summaryRows]
  );

  return (
    <DashboardLayout
      title="Ringkasan Sertifikasi & PD Guru"
      subtitle="Pemantauan eksekutif kepatuhan sertifikasi tenaga pendidik dan akumulasi jam pengembangan profesi tahun berjalan."
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Jam PD Tahun Ini"
            value={stats?.totalPdHoursThisYear || 0}
            suffix=" JP"
            icon={GraduationCap}
            tone="primary"
            subtext="Seluruh pendidik terverifikasi"
          />
          <KpiCard
            label="Total Pendidik Terpantau"
            value={summaryRows.length}
            icon={Users}
            tone="info"
          />
          <KpiCard
            label="Berakhir <= 30 Hari"
            value={stats?.expiringSoonCount || 0}
            icon={Clock}
            tone={(stats?.expiringSoonCount || 0) > 0 ? 'warning' : 'neutral'}
          />
          <KpiCard
            label="Sertifikat Kedaluwarsa"
            value={stats?.expiredCount || 0}
            icon={AlertTriangle}
            tone={(stats?.expiredCount || 0) > 0 ? 'danger' : 'success'}
          />
        </div>

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat ringkasan pengembangan pendidik...</span>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="overflow-hidden">
                <CardHeader
                  title="Jam Pelatihan (PD) Tahun Ini per Guru"
                  description="Hanya menghitung pelatihan terverifikasi"
                />
                <CardBody>
                  <SvgBarChart data={pdChartData} unit=" JP" height={210} />
                </CardBody>
              </Card>

              <Card className="overflow-hidden">
                <CardHeader title="Sertifikasi Perlu Perhatian Segera" />
                {attentionCerts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Seluruh sertifikat pendidik masih aktif dan aman dari masa kedaluwarsa 30 hari.
                  </div>
                ) : (
                  <div className="divide-y divide-border-subtle">
                    {attentionCerts.map((c) => (
                      <div key={c.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {c.teacher_name}
                          </div>
                          <div className="text-neutral-600 dark:text-neutral-300 mt-0.5">
                            {c.name} · {c.issuer}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-neutral-400 mt-1">
                            Berakhir: {c.expires_at || '-'}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          {renderCertStatusBadges(c)}
                          {c.document_key && (
                            <DocumentPreviewButton
                              objectKey={c.document_key}
                              label="Berkas"
                              getAuthHeaders={getAuthHeaders}
                              notify={notify}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <Card className="overflow-hidden">
              <CardHeader title="Rekapitulasi Sertifikasi & Jam PD per Guru" />
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted/70">
                    <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-4">Nama Pendidik</th>
                      <th className="py-3 px-4 text-right">Sertifikasi Aktif</th>
                      <th className="py-3 px-4 text-right">Segera Berakhir</th>
                      <th className="py-3 px-4 text-right">Kedaluwarsa</th>
                      <th className="py-3 px-4 text-right">Jam PD Tahun Ini</th>
                      <th className="py-3 px-4 text-right">Total Jam PD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs">
                    {summaryRows.map((row) => (
                      <tr key={row.teacher_id} className="hover:bg-surface-muted/40">
                        <td className="py-3.5 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                          {row.teacher_name}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <Badge variant="success">{row.activeCount}</Badge>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <Badge variant={row.expiringSoonCount > 0 ? 'warning' : 'neutral'}>
                            {row.expiringSoonCount}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <Badge variant={row.expiredCount > 0 ? 'danger' : 'neutral'}>
                            {row.expiredCount}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {row.totalPdHoursThisYear} JP
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {row.totalPdHoursAllTime} JP
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
