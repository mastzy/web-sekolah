import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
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
import { formatDateTimeWIB, getErrorMessage } from '../../lib/datetime';
import {
  WEBHOOK_EVENTS,
  type WebhookDeliveryRecord,
  type WebhookEventType,
  type WebhookRecord,
} from '../../types/educore';

const EVENT_DESCRIPTIONS: Record<WebhookEventType, string> = {
  'invoice.paid': 'Tagihan SPP diverifikasi lunas oleh TU/Bendahara',
  'student.created': 'Siswa baru didaftarkan atau diimpor via CSV',
  'ticket.created': 'Tiket layanan/konseling masuk (metadata tanpa PII untuk anonim)',
  'ppdb.accepted': 'Pendaftar PPDB dinyatakan diterima (siap integrasi modul PPDB)',
  'result.published': 'Ujian CBT dipublikasikan atau rekap nilai diperbarui',
};

export function AdminWebhooksPage() {
  const { session, getAuthHeaders, notify } = useEduCore();

  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingHook, setEditingHook] = useState<WebhookRecord | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [customSecret, setCustomSecret] = useState('');
  const [events, setEvents] = useState<WebhookEventType[]>(['invoice.paid', 'student.created']);
  const [saving, setSaving] = useState(false);

  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebhookRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedHookFilter, setSelectedHookFilter] = useState<string>('all');
  const [stats24h, setStats24h] = useState<{
    total: number;
    delivered: number;
    failed: number;
    successRatePct: number;
  } | null>(null);
  const [lowSuccessAlert, setLowSuccessAlert] = useState(false);

  const fetchData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/webhooks', { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat konfigurasi webhook.');
      setWebhooks(json.data?.webhooks || []);
      setDeliveries(json.data?.deliveries || []);
      setStats24h(json.data?.stats24h || null);
      setLowSuccessAlert(Boolean(json.data?.lowSuccessAlert));
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat webhook.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, getAuthHeaders, notify]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const openCreateModal = () => {
    setEditingHook(null);
    setName('');
    setUrl('');
    setCustomSecret('');
    setEvents(['invoice.paid', 'student.created']);
    setFormOpen(true);
  };

  const openEditModal = (hook: WebhookRecord) => {
    setEditingHook(hook);
    setName(hook.name);
    setUrl(hook.url);
    setCustomSecret('');
    setEvents(hook.events);
    setFormOpen(true);
  };

  const toggleEvent = (ev: WebhookEventType) => {
    setEvents((prev) => (prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim() || events.length === 0) {
      notify('Isi nama, URL tujuan publik (https/http), dan pilih minimal 1 event.', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editingHook) {
        const res = await fetch(`/api/admin/webhooks/${editingHook.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            name: name.trim(),
            url: url.trim(),
            events,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memperbarui webhook.');
        notify('Konfigurasi webhook diperbarui.', 'success');
      } else {
        const res = await fetch('/api/admin/webhooks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            name: name.trim(),
            url: url.trim(),
            secret: customSecret.trim() || undefined,
            events,
            is_active: true,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal membuat webhook.');
        if (json.data?.secret) {
          setCreatedSecret(json.data.secret);
          setCopiedSecret(false);
        }
        notify('Webhook berhasil ditambahkan.', 'success');
      }
      setFormOpen(false);
      await fetchData();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan webhook.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (hook: WebhookRecord) => {
    try {
      const res = await fetch(`/api/admin/webhooks/${hook.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ is_active: !hook.is_active }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status webhook.');
      setWebhooks((prev) => prev.map((w) => (w.id === hook.id ? json.data : w)));
      notify(
        `Webhook "${hook.name}" ${!hook.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
        'success'
      );
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memperbarui status webhook.'), 'error');
    }
  };

  const handleTestDelivery = async (hook: WebhookRecord) => {
    setTestingId(hook.id);
    try {
      const res = await fetch(`/api/admin/webhooks/${hook.id}/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ event: hook.events[0] || 'invoice.paid' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengirim test webhook.');
      const d = json.data;
      if (d?.delivery_status === 'delivered') {
        notify(`Test delivery berhasil (HTTP ${d.status_code}).`, 'success');
      } else {
        notify(
          `Percobaan 1 gagal (${d?.response_body || 'timeout'}). Retry backoff dijadwalkan (maks 3x).`,
          'warning'
        );
      }
      await fetchData();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menguji pengiriman webhook.'), 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/webhooks/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus webhook.');
      setWebhooks((prev) => prev.filter((w) => w.id !== deleteTarget.id));
      setDeliveries((prev) => prev.filter((d) => d.webhook_id !== deleteTarget.id));
      notify(`Webhook "${deleteTarget.name}" telah dihapus.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menghapus webhook.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const copySecret = async () => {
    if (!createdSecret) return;
    try {
      await navigator.clipboard.writeText(createdSecret);
      setCopiedSecret(true);
      notify('Webhook secret disalin ke clipboard.', 'success');
    } catch {
      notify('Salin secret secara manual dari kotak di atas.', 'warning');
    }
  };

  const filteredDeliveries =
    selectedHookFilter === 'all'
      ? deliveries
      : deliveries.filter((d) => d.webhook_id === selectedHookFilter);

  const hookNameMap = new Map(webhooks.map((w) => [w.id, w.name]));

  return (
    <DashboardLayout
      title="Webhooks & Event Delivery"
      subtitle="Kirim notifikasi real-time bertanda tangan HMAC SHA-256 ke layanan eksternal saat aksi kritis terjadi."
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
            onClick={openCreateModal}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Tambah Webhook
          </Button>
        </div>
      }
    >
      <PageBody>
        {lowSuccessAlert && stats24h && (
          <Alert
            variant="danger"
            title={`Peringatan: Success Rate Webhook 24 Jam di Bawah 80% (${stats24h.successRatePct}%)`}
          >
            Sebanyak {stats24h.failed} dari {stats24h.total} pengiriman webhook dalam 24 jam terakhir gagal. Periksa endpoint penerima atau log pengiriman di bawah.
          </Alert>
        )}

        {stats24h && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface-card px-4 py-2.5 text-xs">
            <span className="font-semibold text-neutral-700 dark:text-neutral-200">
              Statistik 24 Jam:
            </span>
            <Badge variant="neutral">Total: {stats24h.total}</Badge>
            <Badge variant="success">Terkirim: {stats24h.delivered}</Badge>
            <Badge variant={stats24h.failed > 0 ? 'danger' : 'neutral'}>
              Gagal: {stats24h.failed}
            </Badge>
            <Badge variant={lowSuccessAlert ? 'danger' : 'primary'}>
              Success Rate: {stats24h.successRatePct}%
            </Badge>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Alert variant="info" title="Worker Retry In-Process (setTimeout, Maks 3x)">
            Pengiriman webhook berjalan asinkron di dalam proses Express dengan exponential backoff (percobaan ke-2 +1 detik, percobaan ke-3 +4 detik). Batasan: antrean retry di memori akan hilang apabila server restart sebelum percobaan ulang selesai.
          </Alert>
          <Alert variant="success" title="Proteksi SSRF & Verifikasi X-SakuSekolah-Signature">
            Setiap URL divalidasi terhadap SSRF (menolak localhost, IP privat RFC1918, dan link-local metadata 169.254.169.254). Payload ditandatangani dengan header{' '}
            <code className="font-mono text-[11px]">X-SakuSekolah-Signature: sha256=HMAC(body, secret)</code>.
          </Alert>
        </div>

        <Card>
          <CardHeader
            title="Daftar Webhook Endpoints"
            description="Kelola target endpoint, event langganan, status aktif, dan uji pengiriman langsung."
          />
          <CardBody className="p-0">
            {loading && webhooks.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">Memuat daftar webhook...</div>
            ) : webhooks.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Webhook}
                  title="Belum Ada Webhook"
                  description="Tambahkan endpoint webhook untuk menerima notifikasi otomatis saat tagihan lunas, siswa dibuat, atau nilai dipublikasikan."
                  ctaLabel="Tambah Webhook"
                  onCta={openCreateModal}
                />
              </div>
            ) : (
              <Table
                rowKey={(w) => w.id}
                rows={webhooks}
                columns={[
                  {
                    key: 'name',
                    header: 'Endpoint',
                    render: (w) => (
                      <div className="space-y-0.5 max-w-xs">
                        <p className="font-semibold text-xs text-neutral-900 dark:text-neutral-100">
                          {w.name}
                        </p>
                        <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">{w.url}</p>
                        <p className="text-[11px] font-mono text-neutral-400">
                          Secret: {w.secret_masked}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'events',
                    header: 'Event Langganan',
                    render: (w) => (
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {w.events.map((ev) => (
                          <Badge key={ev} variant="primary">
                            {ev}
                          </Badge>
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (w) => (
                      <Switch
                        checked={w.is_active}
                        onChange={() => void handleToggleActive(w)}
                        label={w.is_active ? 'Aktif' : 'Nonaktif'}
                      />
                    ),
                  },
                  {
                    key: 'actions',
                    header: 'Aksi',
                    align: 'right',
                    render: (w) => (
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          loading={testingId === w.id}
                          onClick={() => void handleTestDelivery(w)}
                          iconLeft={<Send className="h-3.5 w-3.5" />}
                        >
                          Test
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(w)}
                          iconLeft={<Edit3 className="h-3.5 w-3.5" />}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteTarget(w)}
                          iconLeft={<Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />}
                        >
                          Hapus
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </CardBody>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-4">
            <CardHeader
              title="Verifikasi HMAC Signature"
              description="Contoh verifikasi di server penerima (Node.js)"
            />
            <CardBody className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-success-700 dark:text-success-400">
                <ShieldCheck className="h-4 w-4" />
                <span>Gunakan timingSafeEqual saat memeriksa header</span>
              </div>
              <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-4 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`const sig = req.headers['x-sakusekolah-signature'];
const expected = 'sha256=' + crypto
  .createHmac('sha256', WEBHOOK_SECRET)
  .update(rawBody)
  .digest('hex');
const valid = crypto.timingSafeEqual(
  Buffer.from(sig),
  Buffer.from(expected)
);`}
              </pre>
            </CardBody>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader
              title="Riwayat Pengiriman (Deliveries)"
              description="100 catatan pengiriman terbaru beserta kode HTTP, jumlah percobaan, dan respons server tujuan."
              action={
                webhooks.length > 0 ? (
                  <select
                    aria-label="Filter webhook"
                    value={selectedHookFilter}
                    onChange={(e) => setSelectedHookFilter(e.target.value)}
                    className="rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs text-neutral-700 dark:text-neutral-200"
                  >
                    <option value="all">Semua Webhook</option>
                    {webhooks.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                ) : null
              }
            />
            <CardBody className="p-0">
              <Table
                rowKey={(d) => String(d.id)}
                rows={filteredDeliveries.slice(0, 30)}
                emptyTitle="Belum ada pengiriman webhook"
                emptyDescription="Klik tombol Test pada salah satu webhook atau jalankan aksi kritis untuk melihat riwayat pengiriman."
                columns={[
                  {
                    key: 'time',
                    header: 'Waktu (WIB)',
                    render: (d) => (
                      <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                        {formatDateTimeWIB(d.created_at)}
                      </span>
                    ),
                  },
                  {
                    key: 'hook',
                    header: 'Webhook & Event',
                    render: (d) => (
                      <div>
                        <p className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                          {hookNameMap.get(d.webhook_id) || d.webhook_id.slice(0, 8)}
                        </p>
                        <p className="text-[11px] font-mono text-primary-600 dark:text-primary-400">
                          {d.event}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (d) => (
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            d.delivery_status === 'delivered'
                              ? 'success'
                              : d.delivery_status === 'pending'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {d.delivery_status === 'delivered'
                            ? `Terkirim (${d.status_code ?? 200})`
                            : d.delivery_status === 'pending'
                              ? 'Pending / Retry'
                              : `Gagal (${d.status_code ?? 'ERR'})`}
                        </Badge>
                        <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                          {d.attempts}x
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'response',
                    header: 'Respons',
                    render: (d) => (
                      <span className="text-[11px] font-mono text-neutral-600 dark:text-neutral-400 line-clamp-2 max-w-xs">
                        {d.response_body || '-'}
                      </span>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </PageBody>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingHook ? 'Edit Webhook' : 'Tambah Webhook Baru'}
        description="Endpoint harus dapat dijangkau secara publik melalui HTTPS/HTTP."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Nama Integrasi"
            placeholder="Contoh: Sinkronisasi Keuangan Yayasan"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Target URL"
            type="url"
            placeholder="https://hooks.domainanda.id/sakusekolah"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          {!editingHook && (
            <Input
              label="Signing Secret (Opsional — otomatis dibuat jika dikosongkan)"
              placeholder="whsec_..."
              value={customSecret}
              onChange={(e) => setCustomSecret(e.target.value)}
            />
          )}

          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Event yang Memicu Webhook
            </p>
            <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-subtle p-3">
              {WEBHOOK_EVENTS.map((ev) => (
                <div key={ev} className="flex flex-col gap-0.5">
                  <Checkbox
                    checked={events.includes(ev)}
                    onChange={() => toggleEvent(ev)}
                    label={ev}
                  />
                  <span className="pl-6 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {EVENT_DESCRIPTIONS[ev]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              {editingHook ? 'Simpan Perubahan' : 'Simpan Webhook'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(createdSecret)}
        onClose={() => setCreatedSecret(null)}
        title="Simpan Signing Secret Webhook"
        description="Secret lengkap hanya ditampilkan satu kali untuk verifikasi tanda tangan HMAC."
      >
        <div className="space-y-4">
          <Alert variant="warning" title="Tampilan Satu Kali">
            Salin secret ini ke konfigurasi server penerima webhook Anda.
          </Alert>
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface-muted p-3">
            <code className="flex-1 text-xs font-mono break-all text-neutral-900 dark:text-neutral-100">
              {createdSecret}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void copySecret()}
              iconLeft={copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            >
              {copiedSecret ? 'Disalin' : 'Salin'}
            </Button>
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setCreatedSecret(null)}>
              Selesai
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        loading={deleting}
        title="Hapus Webhook"
        confirmText="Ya, Hapus Webhook"
        message={
          <span>
            Webhook <strong>{deleteTarget?.name}</strong> beserta seluruh riwayat pengirimannya akan dihapus permanen. Lanjutkan?
          </span>
        }
      />
    </DashboardLayout>
  );
}
