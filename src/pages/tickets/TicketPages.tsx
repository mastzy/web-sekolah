import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { TurnstileWidget } from '../../components/TurnstileWidget';
import { EmptyState } from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import type {
  ServiceTicket,
  ServiceTicketReply,
  TicketStatus,
  TicketType,
  TicketUrgency,
} from '../../types/educore';

function TicketAttachmentViewer({
  objectKey,
  getAuthHeaders,
}: {
  objectKey: string;
  getAuthHeaders: () => Record<string, string>;
}) {
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    let active = true;
    fetch(`/api/upload/signed-get?key=${encodeURIComponent(objectKey)}`, {
      headers: getAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.viewUrl) setViewUrl(data.viewUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [objectKey, getAuthHeaders]);

  if (!viewUrl) return null;
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-muted p-3">
      <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
        Lampiran Foto Laporan
      </p>
      {imgError ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Lampiran gambar gagal dimuat atau tautan bertanda tangan telah kedaluwarsa.
        </p>
      ) : (
        <img
          src={viewUrl}
          alt="Lampiran tiket"
          onError={() => setImgError(true)}
          className="max-h-60 rounded border border-border-subtle object-contain bg-surface-card"
        />
      )}
    </div>
  );
}

const URGENCY_RANK: Record<TicketUrgency, number> = {
  darurat: 0,
  penting: 1,
  normal: 2,
};

function getUrgencyBadge(urgency: TicketUrgency): { label: string; className: string } {
  switch (urgency) {
    case 'darurat':
      return {
        label: 'DARURAT',
        className: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60 font-semibold',
      };
    case 'penting':
      return {
        label: 'PENTING',
        className: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 font-semibold',
      };
    default:
      return {
        label: 'NORMAL',
        className: 'bg-surface-muted text-slate-700 dark:text-slate-200 border-border-subtle font-medium',
      };
  }
}

function TicketStatusTimeline({
  status,
  createdAt,
  updatedAt,
}: {
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}) {
  const steps: Array<{ key: TicketStatus; label: string }> = [
    { key: 'open', label: 'Masuk (Open)' },
    { key: 'in_progress', label: 'Diproses' },
    {
      key: status === 'rejected' ? 'rejected' : status === 'closed' ? 'closed' : 'resolved',
      label:
        status === 'rejected'
          ? 'Ditolak'
          : status === 'closed'
            ? 'Ditutup (Closed)'
            : 'Selesai (Resolved)',
    },
  ];

  const activeIndex =
    status === 'open'
      ? 0
      : status === 'in_progress'
        ? 1
        : 2;

  return (
    <div className="rounded-lg border border-border-subtle bg-surface-muted/70 p-3.5">
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
        <span className="font-medium text-slate-700 dark:text-slate-200">Timeline Penanganan</span>
        <span className="font-mono tabular-nums">
          Dibuat {new Date(createdAt).toLocaleDateString('id-ID')} · Diperbarui{' '}
          {new Date(updatedAt).toLocaleDateString('id-ID')}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {steps.map((step, idx) => {
          const isReached = idx <= activeIndex;
          const isRejectedStep = idx === 2 && status === 'rejected';
          return (
            <div
              key={step.key}
              className={`rounded-md border px-2.5 py-2 flex items-center gap-1.5 text-xs ${
                isRejectedStep
                  ? 'border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-medium'
                  : isReached
                    ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 font-medium'
                    : 'border-border-subtle bg-surface-card text-slate-400 dark:text-slate-500'
              }`}
            >
              {isRejectedStep ? (
                <XCircle className="h-3.5 w-3.5 shrink-0" />
              ) : isReached ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TicketRepliesThread({
  ticket,
  canWriteInternal,
}: {
  ticket: ServiceTicket;
  canWriteInternal: boolean;
}) {
  const {
    session,
    profiles,
    ticketReplies,
    getAuthHeaders,
    addTicketReply,
    notify,
  } = useEduCore();

  const [fetchedReplies, setFetchedReplies] = useState<ServiceTicketReply[] | null>(null);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [message, setMessage] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    setFetchedReplies(null);
    if (!session || session.isDemo) return;
    setLoadingReplies(true);
    fetch(`/api/tickets/${encodeURIComponent(ticket.id)}/replies`, {
      headers: getAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.data)) {
          setFetchedReplies(json.data as ServiceTicketReply[]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingReplies(false);
      });
    return () => {
      active = false;
    };
  }, [ticket.id, session, getAuthHeaders]);

  const visibleReplies = useMemo(() => {
    const base =
      session?.isDemo || fetchedReplies === null
        ? ticketReplies.filter((r) => r.ticket_id === ticket.id)
        : fetchedReplies;
    return base
      .filter((r) => (canWriteInternal ? true : !r.is_internal))
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
  }, [session?.isDemo, fetchedReplies, ticketReplies, ticket.id, canWriteInternal]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      const created = await addTicketReply({
        ticketId: ticket.id,
        message: trimmed,
        is_internal: canWriteInternal ? isInternal : false,
      });
      setFetchedReplies((prev) => (prev ? [...prev, created] : null));
      setMessage('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim balasan.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pt-5 border-t border-border-subtle space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Thread Tindak Lanjut & Balasan ({visibleReplies.length})</span>
        </div>
        {loadingReplies && (
          <span className="text-[11px] text-slate-400 dark:text-slate-500">Memuat balasan...</span>
        )}
      </div>

      {visibleReplies.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-border-subtle bg-surface-muted px-3 py-4 text-center">
          Belum ada balasan pada tiket ini.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {visibleReplies.map((reply) => {
            const author = reply.author_id
              ? profiles.find((p) => p.id === reply.author_id)
              : null;
            return (
              <div
                key={reply.id}
                className={`rounded-lg border p-3 text-xs ${
                  reply.is_internal
                    ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/40'
                    : 'border-border-subtle bg-surface-muted/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {author?.full_name ||
                        (reply.author_id === session?.id ? session?.full_name : 'Petugas')}
                    </span>
                    {reply.is_internal && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-medium">
                        <Lock className="h-2.5 w-2.5" />
                        <span>Catatan Internal</span>
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    {new Date(reply.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {reply.message}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={handleSendReply} className="space-y-2.5">
        <textarea
          rows={2}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            canWriteInternal && isInternal
              ? 'Tulis catatan internal (hanya terlihat oleh petugas berwenang)...'
              : 'Tulis balasan atau pembaruan untuk tiket ini...'
          }
          className="w-full rounded-lg border border-border-subtle px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canWriteInternal ? (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isInternal}
                onChange={(e) => setIsInternal(e.target.checked)}
                className="rounded border-border-strong text-amber-600 dark:text-amber-400 focus:ring-amber-500"
              />
              <span>Simpan sebagai Catatan Internal (privat petugas)</span>
            </label>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Balasan dapat dibaca oleh petugas penanggung jawab tiket.
            </span>
          )}

          <button
            type="submit"
            disabled={sending || !message.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Mengirim...' : 'Kirim Balasan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function SubmitTicketPage() {
  const { session, tickets, ticketReplies, submitServiceTicket, notify } = useEduCore();

  const [ticketType, setTicketType] = useState<TicketType>('sarpras');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedMyTicketId, setSelectedMyTicketId] = useState<string>('');

  const handleTurnstile = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  const myTickets = useMemo(() => {
    if (!session) return [];
    return tickets.filter((t) => t.submitted_by === session.id);
  }, [tickets, session]);

  const activeTicket =
    myTickets.find((t) => t.id === selectedMyTicketId) || myTickets[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketType === 'konseling' && isAnonymous && !turnstileToken) {
      notify('Selesaikan verifikasi Cloudflare Turnstile untuk tiket anonim.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitServiceTicket({
        ticket_type: ticketType,
        title: title.trim(),
        description: description.trim(),
        is_anonymous: ticketType === 'konseling' ? isAnonymous : false,
        turnstile_token: turnstileToken,
        attachmentFile,
      });
      setTitle('');
      setDescription('');
      setAttachmentFile(null);
      setTurnstileReset((n) => n + 1);
      if (!created.is_anonymous) {
        setSelectedMyTicketId(created.id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim tiket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Tiket Layanan & Konseling"
      subtitle="Laporkan kerusakan sarpras, ajukan peminjaman barang, atau kirim tiket konseling BK (opsi anonim tersedia)."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Buat Tiket Baru
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Jenis Layanan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  ['sarpras', 'Sarpras'],
                  ['peminjaman', 'Peminjaman'],
                  ['konseling', 'Konseling BK'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setTicketType(val);
                    if (val !== 'konseling') setIsAnonymous(false);
                  }}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors ${
                    ticketType === val
                      ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                      : 'border-border-subtle bg-surface-card text-slate-600 dark:text-slate-300 hover:bg-surface-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Judul Singkat
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ringkasan kebutuhan atau laporan"
              className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Deskripsi Lengkap
            </label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan lokasi, kronologi, atau kebutuhan secara objektif..."
              className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {ticketType === 'konseling' && (
            <div className="space-y-3 pt-1">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="mt-0.5 rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
                />
                <span>
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    Kirim sebagai anonim
                  </strong>{' '}
                  — Identitas Anda tidak disimpan (`submitted_by = null`) dan hanya Guru BK yang dapat membaca laporan.
                </span>
              </label>

              {isAnonymous && (
                <TurnstileWidget
                  onVerify={handleTurnstile}
                  resetSignal={turnstileReset}
                />
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Lampiran Foto (Opsional, R2 ≤ 2 MB)
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border-subtle px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-surface-muted cursor-pointer">
              <Paperclip className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span className="truncate">
                {attachmentFile
                  ? attachmentFile.name
                  : 'Unggah foto JPEG/PNG/WEBP'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>
              {submitting ? 'Mengirim & Triase AI...' : 'Kirim Tiket'}
            </span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="bg-surface-card border border-border-subtle rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
              Riwayat Tiket Saya ({myTickets.length})
            </h2>
            {myTickets.length === 0 ? (
              <EmptyState
                title="Belum ada tiket non-anonim"
                description="Tiket sarpras, peminjaman, atau konseling non-anonim yang Anda kirim akan muncul di sini beserta status dan balasannya."
              />
            ) : (
              <div className="divide-y divide-border-subtle">
                {myTickets.map((t) => {
                  const badge = getUrgencyBadge(t.urgency);
                  const publicRepliesCount = ticketReplies.filter(
                    (r) => r.ticket_id === t.id && !r.is_internal
                  ).length;
                  const isSelected = activeTicket?.id === t.id;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedMyTicketId(t.id)}
                      className={`w-full text-left py-3.5 px-3 -mx-3 rounded-lg transition-colors ${
                        isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : 'hover:bg-surface-muted'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <p className="font-medium text-sm text-slate-900 dark:text-slate-100">{t.title}</p>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {t.ticket_type} · Status: {t.status.replace('_', ' ')} ·{' '}
                        {new Date(t.created_at).toLocaleDateString('id-ID')}
                        {publicRepliesCount > 0 ? ` · ${publicRepliesCount} balasan` : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeTicket && (
            <div className="bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
              <div>
                <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 capitalize">
                  {activeTicket.ticket_type}
                </span>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeTicket.title}
                </h3>
                <p className="mt-2 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {activeTicket.description}
                </p>
              </div>

              <TicketStatusTimeline
                status={activeTicket.status}
                createdAt={activeTicket.created_at}
                updatedAt={activeTicket.updated_at}
              />

              {activeTicket.ai_summary && (
                <p className="text-xs text-slate-600 dark:text-slate-300 bg-surface-muted rounded-lg px-3 py-2 border border-border-subtle">
                  Ringkasan Triase: {activeTicket.ai_summary}
                </p>
              )}

              {activeTicket.rejection_reason && (
                <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  Alasan Penolakan: {activeTicket.rejection_reason}
                </div>
              )}

              {!activeTicket.is_anonymous && (
                <TicketRepliesThread
                  ticket={activeTicket}
                  canWriteInternal={false}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function BkTiketPage() {
  const {
    tickets,
    profiles,
    ticketAttachments,
    getAuthHeaders,
    updateTicketByStaff,
    notify,
  } = useEduCore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');

  const counselingTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets
      .filter((t) => {
        if (t.ticket_type !== 'konseling') return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (q) {
          const submitter = t.submitted_by
            ? profiles.find((p) => p.id === t.submitted_by)?.full_name || ''
            : '';
          const match =
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            submitter.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
  }, [tickets, profiles, searchQuery, statusFilter]);

  const [selectedId, setSelectedId] = useState<string>(
    counselingTickets[0]?.id || ''
  );
  const selected =
    counselingTickets.find((t) => t.id === selectedId) ||
    counselingTickets[0] ||
    null;

  const [status, setStatus] = useState<TicketStatus>(selected?.status || 'open');
  const [urgency, setUrgency] = useState<TicketUrgency>(
    selected?.urgency || 'normal'
  );
  const [internalNote, setInternalNote] = useState(
    selected?.internal_note || ''
  );
  const [rejectionReason, setRejectionReason] = useState(
    selected?.rejection_reason || ''
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selected) return;
    setStatus(selected.status);
    setUrgency(selected.urgency);
    setInternalNote(selected.internal_note || '');
    setRejectionReason(selected.rejection_reason || '');
  }, [selected?.id]);

  const selectTicket = (t: ServiceTicket) => {
    setSelectedId(t.id);
    setStatus(t.status);
    setUrgency(t.urgency);
    setInternalNote(t.internal_note || '');
    setRejectionReason(t.rejection_reason || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await updateTicketByStaff({
        ticketId: selected.id,
        status,
        urgency,
        internal_note: internalNote,
        rejection_reason: status === 'rejected' ? rejectionReason : null,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui tiket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Tiket Konseling BK"
      subtitle="Terurut otomatis dari urgensi tertinggi (Darurat → Penting → Normal). Catatan internal bersifat privat khusus Guru BK."
    >
      {/* Search & Status Filter */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul, deskripsi, atau pelapor..."
            className="w-full rounded-lg border border-border-subtle pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
          aria-label="Filter status tiket konseling"
          className="rounded-lg border border-border-subtle px-3 py-2 text-xs bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">Semua Status</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="rejected">Rejected</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-surface-card border border-border-subtle rounded-xl divide-y divide-border-subtle overflow-hidden">
          {counselingTickets.length === 0 ? (
            <EmptyState
              title="Tidak ada tiket konseling"
              description="Belum ada laporan konseling yang cocok dengan filter atau pencarian saat ini."
            />
          ) : (
            counselingTickets.map((t) => {
              const submitter = t.submitted_by
                ? profiles.find((p) => p.id === t.submitted_by)?.full_name
                : null;
              const isSelected = selected?.id === t.id;
              const badge = getUrgencyBadge(t.urgency);

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTicket(t)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : 'hover:bg-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1.5 font-medium text-sm text-slate-900 dark:text-slate-100">
                    {t.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t.is_anonymous
                      ? 'Pelapor Anonim'
                      : submitter || 'Siswa'} ·{' '}
                    {new Date(t.created_at).toLocaleDateString('id-ID')}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {!selected ? (
            <div className="bg-surface-card border border-border-subtle rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Pilih tiket konseling di sebelah kiri untuk meninjau detail.
            </div>
          ) : (
            <div className="bg-surface-card border border-border-subtle rounded-xl p-6 space-y-5">
              <form onSubmit={handleSave} className="space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-subtle">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {selected.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {selected.is_anonymous
                        ? 'Pengirim Anonim (submitted_by = null)'
                        : profiles.find((p) => p.id === selected.submitted_by)
                            ?.full_name || 'Pengguna'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[11px] ${
                        getUrgencyBadge(selected.urgency).className
                      }`}
                    >
                      {getUrgencyBadge(selected.urgency).label}
                    </span>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {selected.ai_fallback_used
                        ? 'Rule-Based Fallback'
                        : 'Gemini AI Triage'}
                    </p>
                  </div>
                </div>

                <TicketStatusTimeline
                  status={selected.status}
                  createdAt={selected.created_at}
                  updatedAt={selected.updated_at}
                />

                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Isi Laporan
                  </p>
                  <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                    {selected.description}
                  </p>
                </div>

                {selected.ai_summary && (
                  <div className="rounded-lg border border-indigo-100 dark:border-indigo-800/50 bg-indigo-50/50 dark:bg-indigo-950/40 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-800 dark:text-indigo-200 mb-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Ringkasan Triase Objektif</span>
                    </div>
                    <p className="text-xs text-indigo-950 dark:text-indigo-100 leading-relaxed">
                      {selected.ai_summary}
                    </p>
                  </div>
                )}

                {ticketAttachments[selected.id] && (
                  <TicketAttachmentViewer
                    objectKey={ticketAttachments[selected.id]}
                    getAuthHeaders={getAuthHeaders}
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Urgensi (Manual Override)
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as TicketUrgency)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="darurat">Darurat</option>
                      <option value="penting">Penting</option>
                      <option value="normal">Normal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Status Penanganan
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TicketStatus)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="rejected">Rejected</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Catatan Internal Privat (Hanya Terlihat oleh Guru BK)
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    placeholder="Catatan asesmen konselor BK..."
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {status === 'rejected' && (
                  <div>
                    <label className="block text-xs font-medium text-red-700 dark:text-red-300 mb-1">
                      Alasan Penolakan (Wajib)
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Jelaskan alasan penolakan tiket..."
                      className="w-full rounded-lg border border-red-200 dark:border-red-800/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Tindak Lanjut BK'}
                </button>
              </form>

              <TicketRepliesThread ticket={selected} canWriteInternal={true} />
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AdminTiketSarprasPage() {
  const {
    tickets,
    profiles,
    ticketAttachments,
    getAuthHeaders,
    updateTicketByStaff,
    notify,
  } = useEduCore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');

  // Strictly sarpras & peminjaman only (never konseling)
  const facilityTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets
      .filter((t) => {
        if (t.ticket_type !== 'sarpras' && t.ticket_type !== 'peminjaman') {
          return false;
        }
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (q) {
          const submitter = t.submitted_by
            ? profiles.find((p) => p.id === t.submitted_by)?.full_name || ''
            : '';
          const match =
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            submitter.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
  }, [tickets, profiles, searchQuery, statusFilter]);

  const [selectedId, setSelectedId] = useState<string>(
    facilityTickets[0]?.id || ''
  );
  const selected =
    facilityTickets.find((t) => t.id === selectedId) || facilityTickets[0] || null;

  const [status, setStatus] = useState<TicketStatus>(selected?.status || 'open');
  const [rejectionReason, setRejectionReason] = useState(
    selected?.rejection_reason || ''
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selected) return;
    setStatus(selected.status);
    setRejectionReason(selected.rejection_reason || '');
  }, [selected?.id]);

  const handleSelect = (t: ServiceTicket) => {
    setSelectedId(t.id);
    setStatus(t.status);
    setRejectionReason(t.rejection_reason || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await updateTicketByStaff({
        ticketId: selected.id,
        status,
        rejection_reason: status === 'rejected' ? rejectionReason : null,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui tiket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Tiket Sarpras & Peminjaman"
      subtitle="Kelola laporan kerusakan sarana prasarana dan permohonan peminjaman barang sekolah."
    >
      {/* Search & Status Filter */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari laporan sarpras atau peminjaman..."
            className="w-full rounded-lg border border-border-subtle pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
          aria-label="Filter status tiket sarpras"
          className="rounded-lg border border-border-subtle px-3 py-2 text-xs bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">Semua Status</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="rejected">Rejected</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-surface-card border border-border-subtle rounded-xl divide-y divide-border-subtle overflow-hidden">
          {facilityTickets.length === 0 ? (
            <EmptyState
              title="Tidak ada tiket sarpras"
              description="Belum ada tiket sarpras atau peminjaman yang cocok dengan filter saat ini."
            />
          ) : (
            facilityTickets.map((t) => {
              const submitter = t.submitted_by
                ? profiles.find((p) => p.id === t.submitted_by)?.full_name
                : 'Pengguna';
              const badge = getUrgencyBadge(t.urgency);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelect(t)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected?.id === t.id ? 'bg-indigo-50/60 dark:bg-indigo-950/40' : 'hover:bg-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300 capitalize">
                      {t.ticket_type}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-1.5 font-medium text-sm text-slate-900 dark:text-slate-100">
                    {t.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {submitter} · {t.status.replace('_', ' ')}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {!selected ? (
            <div className="bg-surface-card border border-border-subtle rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Pilih tiket untuk menindaklanjuti.
            </div>
          ) : (
            <div className="bg-surface-card border border-border-subtle rounded-xl p-6 space-y-5">
              <form onSubmit={handleSave} className="space-y-5">
                <div className="pb-4 border-b border-border-subtle flex items-start justify-between gap-4">
                  <div>
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 capitalize">
                      {selected.ticket_type}
                    </span>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {selected.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Pelapor:{' '}
                      {profiles.find((p) => p.id === selected.submitted_by)
                        ?.full_name || 'Pengguna'}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] ${
                      getUrgencyBadge(selected.urgency).className
                    }`}
                  >
                    {getUrgencyBadge(selected.urgency).label}
                  </span>
                </div>

                <TicketStatusTimeline
                  status={selected.status}
                  createdAt={selected.created_at}
                  updatedAt={selected.updated_at}
                />

                <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                  {selected.description}
                </p>

                {selected.ai_summary && (
                  <div className="rounded-lg border border-border-subtle bg-surface-muted p-3 text-xs text-slate-700 dark:text-slate-200">
                    Ringkasan AI: {selected.ai_summary}
                  </div>
                )}

                {ticketAttachments[selected.id] && (
                  <TicketAttachmentViewer
                    objectKey={ticketAttachments[selected.id]}
                    getAuthHeaders={getAuthHeaders}
                  />
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Status Tindak Lanjut TU
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TicketStatus)}
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="rejected">Rejected</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                {status === 'rejected' && (
                  <div>
                    <label className="block text-xs font-medium text-red-700 dark:text-red-300 mb-1">
                      Alasan Penolakan (Wajib)
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Contoh: Barang sedang digunakan kegiatan sekolah lain"
                      className="w-full rounded-lg border border-red-200 dark:border-red-800/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Perbarui Status Tiket'}
                </button>
              </form>

              <TicketRepliesThread ticket={selected} canWriteInternal={true} />
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
