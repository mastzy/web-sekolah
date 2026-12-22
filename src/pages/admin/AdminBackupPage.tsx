import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Download,
  FileArchive,
  HardDriveDownload,
  Lock,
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
  EmptyState,
  Input,
  PageBody,
  Switch,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { formatDateTimeWIB, formatDateWIB, getErrorMessage } from '../../lib/datetime';
import type { BackupRecord, BackupScheduleRecord } from '../../types/educore';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminBackupPage() {
  const { session, getAuthHeaders, notify } = useEduCore();

  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [schedule, setSchedule] = useState<BackupScheduleRecord>({
    id: 1,
    is_enabled: false,
    cron_expression: '0 2 * * *',
    retention_days: 30,
    last_run_at: null,
    updated_at: new Date().toISOString(),
  });
  const [r2Configured, setR2Configured] = useState(false);
  const [encryptionEnabled, setEncryptionEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const [creating, setCreating] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [expandedBackupId, setExpandedBackupId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/backups', { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat daftar backup.');
      const nextBackups: BackupRecord[] = json.data?.backups || [];
      setBackups(nextBackups);
      if (json.data?.schedule) setSchedule(json.data.schedule);
      setR2Configured(Boolean(json.data?.r2Configured));
      setEncryptionEnabled(Boolean(json.data?.encryptionEnabled));
      if (nextBackups.length > 0 && !expandedBackupId) {
        setExpandedBackupId(nextBackups[0].id);
      }
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat data backup.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, getAuthHeaders, notify, expandedBackupId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      const res = await fetch('/api/admin/backup/create', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat backup.');
      const created: BackupRecord = json.data;
      setBackups((prev) => [created, ...prev]);
      setExpandedBackupId(created.id);
      notify(
        `Backup selesai (${created.tables?.length || 16} file CSV + 1 arsip .zip, total ${formatBytes(created.size_bytes)}).`,
        'success'
      );
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal membuat backup.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await fetch('/api/admin/backup/cleanup', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menjalankan pembersihan retensi.');
      notify(
        `Pembersihan selesai: ${json.data?.deleted_backups || 0} snapshot kedaluwarsa dihapus.`,
        'success'
      );
      await fetchData();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal membersihkan backup kedaluwarsa.'), 'error');
    } finally {
      setCleaning(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchedule(true);
    try {
      const res = await fetch('/api/admin/backup/schedule', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          is_enabled: schedule.is_enabled,
          cron_expression: schedule.cron_expression,
          retention_days: Math.max(1, Math.min(365, Number(schedule.retention_days) || 30)),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan jadwal backup.');
      setSchedule(json.data);
      notify('Konfigurasi jadwal & retensi backup disimpan.', 'success');
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan jadwal backup.'), 'error');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDownloadTableCsv = async (backupId: string, table: string) => {
    const key = `${backupId}:${table}`;
    setDownloadingKey(key);
    try {
      const res = await fetch(
        `/api/admin/backup/${encodeURIComponent(backupId)}/files/${encodeURIComponent(table)}/download-url`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat tautan unduhan.');
      const downloadUrl = json.data?.downloadUrl as string;
      const filename = (json.data?.filename as string) || `${table}.csv`;
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notify(`Mengunduh ${filename}...`, 'success');
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal mengunduh file backup.'), 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadBundleZip = async (backupId: string) => {
    const key = `${backupId}:__zip__`;
    setDownloadingKey(key);
    try {
      const res = await fetch(
        `/api/admin/backup/${encodeURIComponent(backupId)}/download-url`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal membuat tautan unduhan arsip .zip.');
      const downloadUrl = json.data?.downloadUrl as string;
      const filename = (json.data?.filename as string) || 'sakusekolah-backup.zip';
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notify(`Mengunduh arsip ${filename}...`, 'success');
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal mengunduh arsip .zip backup.'), 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <DashboardLayout
      title="Backup & Disaster Recovery"
      subtitle="Ekspor snapshot seluruh tabel inti ke arsip .zip gabungan dan CSV per tabel, enkripsi AES-256-GCM opsional, retensi 30 hari, dan jadwal otomatis."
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
            variant="outline"
            size="sm"
            loading={cleaning}
            onClick={() => void handleCleanup()}
            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
          >
            Cleanup Retensi
          </Button>
          <Button
            size="sm"
            loading={creating}
            onClick={() => void handleCreateBackup()}
            iconLeft={<HardDriveDownload className="h-4 w-4" />}
          >
            Buat Backup Sekarang
          </Button>
        </div>
      }
    >
      <PageBody>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardBody className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Tujuan Penyimpanan</span>
                <Badge variant={r2Configured ? 'success' : 'warning'}>
                  {r2Configured ? 'Cloudflare R2' : 'Local Preview Buffer'}
                </Badge>
              </div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                backups/YYYY-MM-DD/
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {r2Configured
                  ? 'R2 aktif: artefak CSV diunggah otomatis dan diunduh via Signed URL.'
                  : 'Mode lokal/preview: file CSV disimpan di memori server dan siap diunduh satu per satu.'}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Enkripsi AES-256-GCM</span>
                <Badge variant={encryptionEnabled ? 'success' : 'neutral'}>
                  {encryptionEnabled ? 'Aktif (ECBK1)' : 'Nonaktif (Plain CSV)'}
                </Badge>
              </div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                <span>BACKUP_ENCRYPTION_KEY</span>
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {encryptionEnabled
                  ? 'Semua berkas dienkripsi di server memakai crypto Node AES-256-GCM sebelum diunggah.'
                  : 'Setel env BACKUP_ENCRYPTION_KEY di server untuk mengaktifkan enkripsi AES-256-GCM otomatis.'}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Format &amp; Retensi</span>
                <Badge variant="primary">{schedule.retention_days} Hari</Badge>
              </div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                <FileArchive className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                <span>Bundle .zip + 16 CSV</span>
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Menghasilkan 1 file arsip .zip (16 CSV + manifest.json) sekaligus unduhan terpisah per tabel.
              </p>
            </CardBody>
          </Card>
        </div>

        <Alert variant="info" title="Panduan Pemulihan & Cron Eksternal">
          Untuk menjadwalkan backup otomatis harian dari Vercel Cron atau crontab server, panggil{' '}
          <code className="font-mono text-[11px]">POST /api/admin/backup/create</code> dengan header{' '}
          <code className="font-mono text-[11px]">x-cron-secret: BACKUP_CRON_SECRET</code>. Langkah restore CSV/pg_dump lengkap tersedia di <code className="font-mono text-[11px]">README.md</code>.
        </Alert>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-8">
            <CardHeader
              title="Riwayat Snapshot Backup"
              description="Klik salah satu snapshot untuk mengunduh bundle .zip lengkap, file CSV per tabel, atau memeriksa checksum SHA-256."
            />
            <CardBody className="space-y-3">
              {loading && backups.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Memuat daftar snapshot backup...
                </div>
              ) : backups.length === 0 ? (
                <EmptyState
                  icon={HardDriveDownload}
                  title="Belum Ada Snapshot Backup"
                  description="Tekan 'Buat Backup Sekarang' untuk mengekspor 16 tabel sistem menjadi file CSV."
                  ctaLabel="Buat Backup Sekarang"
                  onCta={() => void handleCreateBackup()}
                />
              ) : (
                backups.map((b) => {
                  const isExpanded = expandedBackupId === b.id;
                  return (
                    <div
                      key={b.id}
                      className="rounded-xl border border-border-subtle bg-surface-subtle overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedBackupId(isExpanded ? null : b.id)}
                        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-surface-muted/60 transition-colors"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 font-mono">
                              {formatDateTimeWIB(b.created_at)}
                            </span>
                            <Badge variant={b.encrypted ? 'success' : 'neutral'}>
                              {b.encrypted ? 'AES-256-GCM' : 'CSV Plain'}
                            </Badge>
                            <Badge variant={b.storage_mode === 'r2' ? 'primary' : 'warning'}>
                              {b.storage_mode === 'r2' ? 'R2' : 'Local Preview'}
                            </Badge>
                          </div>
                          <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate max-w-xl">
                            {b.filename}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          <span>{formatBytes(b.size_bytes)}</span>
                          <span className="text-[11px] text-neutral-400">
                            Exp: {formatDateWIB(b.expires_at)}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-border-subtle bg-surface-card p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-mono break-all">
                                SHA-256: <strong className="text-neutral-800 dark:text-neutral-200">{b.checksum}</strong>
                              </p>
                              <p>{b.tables.length} tabel terekam</p>
                            </div>
                            <Button
                              size="sm"
                              loading={downloadingKey === `${b.id}:__zip__`}
                              onClick={() => void handleDownloadBundleZip(b.id)}
                              iconLeft={<FileArchive className="h-3.5 w-3.5" />}
                            >
                              {b.encrypted ? 'Unduh Bundle (.zip.enc)' : 'Unduh Semua (.zip)'}
                            </Button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {b.tables.map((t) => {
                              const dlKey = `${b.id}:${t.table}`;
                              return (
                                <div
                                  key={t.table}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-subtle px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-mono font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                      {t.filename}
                                    </p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                                      {t.row_count} baris · {formatBytes(t.size_bytes)}
                                    </p>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    loading={downloadingKey === dlKey}
                                    onClick={() => void handleDownloadTableCsv(b.id, t.table)}
                                    iconLeft={<Download className="h-3.5 w-3.5" />}
                                  >
                                    Unduh
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>

          <Card className="lg:col-span-4 h-fit">
            <CardHeader
              title="Jadwal & Kebijakan Retensi"
              description="Atur metadata cron backup otomatis dan masa simpan snapshot."
            />
            <CardBody>
              <form onSubmit={handleSaveSchedule} className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-subtle px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                    <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
                      Status Jadwal Otomatis
                    </span>
                  </div>
                  <Switch
                    checked={schedule.is_enabled}
                    onChange={(next) => setSchedule((s) => ({ ...s, is_enabled: next }))}
                    label={schedule.is_enabled ? 'Aktif' : 'Nonaktif'}
                  />
                </div>

                <Input
                  label="Ekspresi Cron (WIB / UTC)"
                  value={schedule.cron_expression}
                  onChange={(e) =>
                    setSchedule((s) => ({ ...s, cron_expression: e.target.value }))
                  }
                  placeholder="0 2 * * *"
                  required
                />

                <Input
                  label="Retensi Snapshot (Hari)"
                  type="number"
                  min={1}
                  max={365}
                  value={String(schedule.retention_days)}
                  onChange={(e) =>
                    setSchedule((s) => ({
                      ...s,
                      retention_days: Number(e.target.value) || 30,
                    }))
                  }
                  required
                />

                <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3 text-xs space-y-1 text-neutral-600 dark:text-neutral-400">
                  <div className="flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                    <ShieldCheck className="h-3.5 w-3.5 text-success-600 dark:text-success-400" />
                    <span>Backup Terakhir</span>
                  </div>
                  <p className="font-mono text-[11px]">
                    {schedule.last_run_at ? formatDateTimeWIB(schedule.last_run_at) : 'Belum pernah dijalankan'}
                  </p>
                </div>

                <Button type="submit" size="sm" loading={savingSchedule} className="w-full">
                  Simpan Kebijakan Backup
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </PageBody>
    </DashboardLayout>
  );
}
