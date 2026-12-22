import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PageBody,
  Switch,
  Table,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { formatDateTimeWIB, formatDateWIB, getErrorMessage } from '../../lib/datetime';
import {
  API_SCOPES,
  type ApiKeyRecord,
  type ApiRequestLogRecord,
  type ApiScope,
} from '../../types/educore';

const SCOPE_LABELS: Record<ApiScope, string> = {
  'read:students': 'Direktori siswa aktif & kelas (tanpa kontak pribadi)',
  'read:classes': 'Daftar rombongan belajar & wali kelas',
  'read:invoices': 'Ringkasan & daftar tagihan SPP (tanpa bukti bayar)',
  'read:attendance': 'Rekap presensi harian siswa per kelas',
  'read:tickets': 'Tiket sarpras & peminjaman publik (konseling & anonim dikecualikan)',
};

export function AdminApiKeysPage() {
  const { session, getAuthHeaders, notify } = useEduCore();

  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [logs, setLogs] = useState<ApiRequestLogRecord[]>([]);
  const [docsPublished, setDocsPublished] = useState(false);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRateLimit, setNewRateLimit] = useState('100');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<ApiScope[]>([
    'read:students',
    'read:classes',
  ]);
  const [creating, setCreating] = useState(false);

  const [createdPlaintextKey, setCreatedPlaintextKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ApiKeyRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingPortal, setTogglingPortal] = useState(false);

  const fetchData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/api-keys', { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat daftar API key.');
      setKeys(json.data?.keys || []);
      setLogs(json.data?.logs || []);
      setDocsPublished(Boolean(json.data?.developers_portal_published));
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat data API keys.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, getAuthHeaders, notify]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const toggleScope = (scope: ApiScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || selectedScopes.length === 0) {
      notify('Isi nama aplikasi dan pilih minimal 1 scope.', 'warning');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/admin/api-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          name: newName.trim(),
          scopes: selectedScopes,
          rate_limit_per_hour: Math.max(10, Number(newRateLimit) || 100),
          expires_at: newExpiresAt ? new Date(`${newExpiresAt}T23:59:59+07:00`).toISOString() : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat API key.');

      setCreatedPlaintextKey(json.data.key);
      setCopiedKey(false);
      setCreateOpen(false);
      setNewName('');
      setNewRateLimit('100');
      setNewExpiresAt('');
      notify('API key berhasil dibuat. Segera salin kunci rahasia Anda.', 'success');
      await fetchData();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal membuat API key.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (row: ApiKeyRecord) => {
    try {
      const res = await fetch(`/api/admin/api-keys/${row.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ is_active: !row.is_active }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status API key.');
      setKeys((prev) => prev.map((k) => (k.id === row.id ? json.data : k)));
      notify(
        `API key "${row.name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
        'success'
      );
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memperbarui status API key.'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/api-keys/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus API key.');
      setKeys((prev) => prev.filter((k) => k.id !== deleteTarget.id));
      notify(`API key "${deleteTarget.name}" telah dicabut & dihapus.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menghapus API key.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleTogglePortal = async (next: boolean) => {
    setTogglingPortal(true);
    try {
      const res = await fetch('/api/admin/developers-portal', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ published: next }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status portal developer.');
      setDocsPublished(Boolean(json.data?.published));
      notify(
        next
          ? 'Dokumentasi Developer (/developers) sekarang dipublikasikan.'
          : 'Dokumentasi Developer (/developers) disembunyikan dari publik.',
        'success'
      );
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal mengubah publikasi portal developer.'), 'error');
    } finally {
      setTogglingPortal(false);
    }
  };

  const copyPlaintext = async () => {
    if (!createdPlaintextKey) return;
    try {
      await navigator.clipboard.writeText(createdPlaintextKey);
      setCopiedKey(true);
      notify('API key disalin ke clipboard.', 'success');
    } catch {
      notify('Salin teks kunci secara manual dari kotak di atas.', 'warning');
    }
  };

  const sampleOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://sekolah.toikzakiyudin.my.id';

  return (
    <DashboardLayout
      title="API Keys & Ekosistem Developer"
      subtitle="Kelola kunci akses read-only (/api/v1/*) dengan scope terisolasi, rate limit per jam, dan log audit pemanggilan."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchData()}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Muat Ulang
          </Button>
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Buat API Key
          </Button>
        </div>
      }
    >
      <PageBody>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2">
            <CardBody className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Portal Dokumentasi Developer Publik (/developers)
                  </h3>
                  <Badge variant={docsPublished ? 'success' : 'neutral'}>
                    {docsPublished ? 'Dipublikasikan' : 'Privat'}
                  </Badge>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Aktifkan agar mitra integrasi atau tim IT sekolah dapat membaca spesifikasi endpoint read-only dan contoh cURL di halaman /developers.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Switch
                  checked={docsPublished}
                  disabled={togglingPortal}
                  onChange={(next) => void handleTogglePortal(next)}
                  label={docsPublished ? 'Aktif' : 'Nonaktif'}
                />
                <Link
                  to="/developers"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-subtle text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted"
                >
                  <span>Buka /developers</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-success-700 dark:text-success-400">
                <ShieldCheck className="h-4 w-4" />
                <span>Isolasi Privasi &amp; Hashing SHA-256</span>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Kunci API disimpan sebagai hash SHA-256. Endpoint publik tidak pernah mengekspos tiket konseling, laporan anonim, atau kontak pribadi wali murid.
              </p>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Daftar API Keys"
            description="Setiap key dibatasi oleh scopes, status aktif, tanggal kedaluwarsa, dan rate limit per jam."
          />
          <CardBody className="p-0">
            {loading && keys.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">Memuat API keys...</div>
            ) : keys.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={KeyRound}
                  title="Belum Ada API Key"
                  description="Buat API key pertama untuk menghubungkan sistem eksternal ke endpoint read-only /api/v1/*."
                  ctaLabel="Buat API Key"
                  onCta={() => setCreateOpen(true)}
                />
              </div>
            ) : (
              <Table
                rowKey={(r) => r.id}
                rows={keys}
                columns={[
                  {
                    key: 'name',
                    header: 'Nama Integrasi',
                    render: (r) => (
                      <div>
                        <p className="font-semibold text-xs text-neutral-900 dark:text-neutral-100">
                          {r.name}
                        </p>
                        <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                          {r.key_prefix}••••••••
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'scopes',
                    header: 'Scopes',
                    render: (r) => (
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {r.scopes.map((sc) => (
                          <Badge key={sc} variant="primary">
                            {sc}
                          </Badge>
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'rate_limit',
                    header: 'Limit / Jam',
                    render: (r) => (
                      <span className="font-mono text-xs tabular-nums">
                        {r.rate_limit_per_hour} req/jam
                      </span>
                    ),
                  },
                  {
                    key: 'last_used',
                    header: 'Terakhir Dipakai',
                    render: (r) => (
                      <div className="text-xs text-neutral-600 dark:text-neutral-400">
                        <p>{r.last_used_at ? formatDateTimeWIB(r.last_used_at) : 'Belum pernah'}</p>
                        {r.expires_at && (
                          <p className="text-[11px] text-neutral-400">
                            Exp: {formatDateWIB(r.expires_at)}
                          </p>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (r) => (
                      <Switch
                        checked={r.is_active}
                        onChange={() => void handleToggleActive(r)}
                        label={r.is_active ? 'Aktif' : 'Nonaktif'}
                      />
                    ),
                  },
                  {
                    key: 'actions',
                    header: 'Aksi',
                    align: 'right',
                    render: (r) => (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeleteTarget(r)}
                        iconLeft={<Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />}
                      >
                        Cabut
                      </Button>
                    ),
                  },
                ]}
              />
            )}
          </CardBody>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5">
            <CardHeader
              title="Contoh Pemanggilan cURL"
              description="Sertakan header Authorization: Bearer ec_..."
            />
            <CardBody className="space-y-3">
              <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-4 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`curl -X GET "${sampleOrigin}/api/v1/students?limit=20" \\
  -H "Authorization: Bearer ec_KUNCI_RAHASIA_ANDA"`}
              </pre>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
                <p>Endpoint tersedia:</p>
                <ul className="list-disc pl-4 font-mono text-[11px] space-y-0.5">
                  <li>GET /api/v1/students</li>
                  <li>GET /api/v1/classes</li>
                  <li>GET /api/v1/invoices</li>
                  <li>GET /api/v1/attendance</li>
                  <li>GET /api/v1/tickets</li>
                </ul>
              </div>
            </CardBody>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader
              title="Log Permintaan API Terbaru"
              description="100 aktivitas terakhir pada endpoint publik /api/v1/*"
            />
            <CardBody className="p-0">
              <Table
                rowKey={(l) => String(l.id)}
                rows={logs.slice(0, 20)}
                emptyTitle="Belum ada permintaan API v1"
                emptyDescription="Panggilan endpoint /api/v1/* akan tercatat di sini beserta status dan durasi eksekusinya."
                columns={[
                  {
                    key: 'time',
                    header: 'Waktu (WIB)',
                    render: (l) => (
                      <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                        {formatDateTimeWIB(l.created_at)}
                      </span>
                    ),
                  },
                  {
                    key: 'endpoint',
                    header: 'Endpoint',
                    render: (l) => (
                      <span className="text-xs font-mono">
                        {l.method} {l.endpoint}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (l) => (
                      <Badge
                        variant={
                          l.status_code >= 200 && l.status_code < 300
                            ? 'success'
                            : l.status_code === 429
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {l.status_code}
                      </Badge>
                    ),
                  },
                  {
                    key: 'duration',
                    header: 'Durasi',
                    align: 'right',
                    render: (l) => (
                      <span className="text-xs font-mono tabular-nums">{l.duration_ms} ms</span>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </PageBody>

      {/* Modal Buat API Key */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat API Key Baru"
        description="Plaintext key hanya ditampilkan satu kali setelah pembuatan."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Nama Aplikasi / Integrasi"
            placeholder="Contoh: Dashboard Dinas Pendidikan"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Rate Limit (Permintaan / Jam)"
              type="number"
              min={10}
              max={100000}
              value={newRateLimit}
              onChange={(e) => setNewRateLimit(e.target.value)}
              required
            />
            <Input
              label="Tanggal Kedaluwarsa (Opsional)"
              type="date"
              value={newExpiresAt}
              onChange={(e) => setNewExpiresAt(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Izin Akses Read-Only (Scopes)
            </p>
            <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-subtle p-3">
              {API_SCOPES.map((scope) => (
                <div key={scope} className="flex flex-col gap-0.5">
                  <Checkbox
                    checked={selectedScopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                    label={scope}
                  />
                  <span className="pl-6 text-[11px] text-neutral-500 dark:text-neutral-400">{SCOPE_LABELS[scope]}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={creating}>
              Generate API Key
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tampilkan Plaintext Key Satu Kali */}
      <Modal
        open={Boolean(createdPlaintextKey)}
        onClose={() => setCreatedPlaintextKey(null)}
        title="Simpan API Key Anda Sekarang"
        description="Demi keamanan, kunci lengkap ini tidak disimpan dalam bentuk teks biasa dan tidak dapat dilihat kembali."
      >
        <div className="space-y-4">
          <Alert variant="warning" title="Tampilan Satu Kali">
            Salin dan simpan kunci ini di pengelola rahasia server integrasi Anda sebelum menutup dialog ini.
          </Alert>
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface-muted p-3">
            <code className="flex-1 text-xs font-mono break-all text-neutral-900 dark:text-neutral-100">
              {createdPlaintextKey}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void copyPlaintext()}
              iconLeft={copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            >
              {copiedKey ? 'Disalin' : 'Salin'}
            </Button>
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setCreatedPlaintextKey(null)}>
              Saya Sudah Menyimpan Kunci Ini
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        loading={deleting}
        title="Cabut & Hapus API Key"
        confirmText="Ya, Cabut API Key"
        message={
          <span>
            Sistem eksternal yang menggunakan kunci <strong>{deleteTarget?.name}</strong> ({deleteTarget?.key_prefix}•••) akan langsung ditolak dengan status 401. Lanjutkan?
          </span>
        }
      />
    </DashboardLayout>
  );
}
