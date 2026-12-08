import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  FileCheck,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { QrCodeSvg } from '../../components/QrCodeSvg';
import { useEduCore } from '../../context/EduCoreContext';
import { maskStudentName } from '../../lib/demoData';
import type { InvoiceStatus } from '../../types/educore';

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function getStatusDisplay(status: InvoiceStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'paid':
      return { label: 'Lunas (Paid)', colorClass: 'text-emerald-700' };
    case 'pending_verification':
      return { label: 'Menunggu Verifikasi', colorClass: 'text-amber-700' };
    case 'rejected':
      return { label: 'Ditolak', colorClass: 'text-red-700' };
    default:
      return { label: 'Belum Dibayar', colorClass: 'text-slate-700' };
  }
}

export function AdminKeuanganPage() {
  const {
    invoices,
    students,
    profiles,
    classes,
    generateBulkInvoices,
    notify,
  } = useEduCore();

  const [filterStatus, setFilterStatus] = useState<'all' | InvoiceStatus>('all');
  const [showModal, setShowModal] = useState(false);

  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [month, setMonth] = useState(12);
  const [year, setYear] = useState(2026);
  const [amount, setAmount] = useState(450000);
  const [generating, setGenerating] = useState(false);

  const filtered = useMemo(
    () =>
      invoices.filter((inv) =>
        filterStatus === 'all' ? true : inv.status === filterStatus
      ),
    [invoices, filterStatus]
  );

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || amount <= 0) return;
    setGenerating(true);
    try {
      await generateBulkInvoices({
        class_id: classId,
        period_month: month,
        period_year: year,
        amount,
      });
      setShowModal(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat tagihan.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <DashboardLayout
      title="Keuangan SPP & Verifikasi"
      subtitle="Terbitkan tagihan bulanan per kelas dan verifikasi bukti pembayaran dari wali murid."
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg gap-1">
          {(
            [
              ['all', 'Semua'],
              ['unpaid', 'Belum Bayar'],
              ['pending_verification', 'Menunggu Verifikasi'],
              ['paid', 'Lunas'],
              ['rejected', 'Ditolak'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilterStatus(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filterStatus === val
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Generate Tagihan</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Periode</th>
                <th className="py-3 px-4 text-right">Nominal</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Kode Kuitansi</th>
                <th className="py-3 px-4 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-slate-500">
                    Tidak ada tagihan pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const stu = students.find((s) => s.id === inv.student_id);
                  const prof = profiles.find((p) => p.id === stu?.profile_id);
                  const cls = classes.find((c) => c.id === stu?.class_id);
                  const st = getStatusDisplay(inv.status);

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {prof?.full_name || 'Siswa'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{cls?.name || '-'}</td>
                      <td className="py-3 px-4 text-slate-700">
                        {MONTH_NAMES[inv.period_month - 1]} {inv.period_year}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatRupiah(inv.amount)}
                      </td>
                      <td className={`py-3 px-4 font-medium text-xs ${st.colorClass}`}>
                        {st.label}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {inv.receipt_code || '-'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={`/dashboard/admin/keuangan/${inv.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail & Verifikasi</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-1">
              Generate Tagihan SPP Massal
            </h2>
            <p className="text-xs text-slate-500 mb-5">
              Siswa yang sudah memiliki tagihan pada periode tersebut akan dilewati otomatis.
            </p>
            <form onSubmit={handleGenerate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Kelas
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Bulan
                  </label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tahun
                  </label>
                  <input
                    type="number"
                    min={2024}
                    max={2035}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nominal Tagihan (IDR)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {generating ? 'Memproses...' : 'Terbitkan Tagihan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export function AdminInvoiceVerifyPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const {
    invoices,
    students,
    profiles,
    classes,
    getAuthHeaders,
    verifyInvoice,
    notify,
  } = useEduCore();

  const invoice = invoices.find((i) => i.id === invoiceId);
  const student = students.find((s) => s.id === invoice?.student_id);
  const profile = profiles.find((p) => p.id === student?.profile_id);
  const cls = classes.find((c) => c.id === student?.class_id);

  const [signedViewUrl, setSignedViewUrl] = useState<string | null>(null);
  const [isDemoAsset, setIsDemoAsset] = useState(false);
  const [loadingProof, setLoadingProof] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProof() {
      if (!invoice?.proof_object_key) {
        if (active) {
          setSignedViewUrl(null);
          setIsDemoAsset(false);
          setProofError(null);
        }
        return;
      }
      setLoadingProof(true);
      setProofError(null);
      try {
        const res = await fetch(
          `/api/upload/signed-get?key=${encodeURIComponent(invoice.proof_object_key)}`,
          { headers: getAuthHeaders() }
        );
        if (!res.ok) {
          throw new Error('Gagal memuat tautan bukti pembayaran.');
        }
        const data = await res.json();
        if (active) {
          setSignedViewUrl(data.viewUrl || null);
          setIsDemoAsset(Boolean(data.isDemoAsset));
        }
      } catch (err) {
        if (active) {
          setProofError(
            err instanceof Error ? err.message : 'Gagal memuat bukti pembayaran.'
          );
        }
      } finally {
        if (active) setLoadingProof(false);
      }
    }
    loadProof();
    return () => {
      active = false;
    };
  }, [invoice?.proof_object_key, getAuthHeaders]);

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!invoice) return;
    if (decision === 'reject' && rejectionReason.trim().length < 3) {
      notify('Alasan penolakan wajib diisi minimal 3 karakter.', 'error');
      return;
    }
    setProcessing(true);
    try {
      await verifyInvoice({
        invoiceId: invoice.id,
        decision,
        rejection_reason: decision === 'reject' ? rejectionReason.trim() : undefined,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verifikasi gagal.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  if (!invoice) {
    return (
      <DashboardLayout title="Detail Tagihan">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600">Data tagihan tidak ditemukan.</p>
          <Link
            to="/dashboard/admin/keuangan"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Tagihan</span>
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const st = getStatusDisplay(invoice.status);

  return (
    <DashboardLayout
      title="Verifikasi Pembayaran SPP"
      subtitle="Periksa keabsahan bukti transfer sebelum menerbitkan kode kuitansi QR."
    >
      <div className="mb-5">
        <Link
          to="/dashboard/admin/keuangan"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Keuangan</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Informasi Tagihan</h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Nama Siswa</dt>
              <dd className="font-medium text-slate-900">{profile?.full_name || '-'}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">NISN / Kelas</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {profile?.nisn || '-'} · {cls?.name || '-'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Periode Tagihan</dt>
              <dd className="text-slate-800">
                {MONTH_NAMES[invoice.period_month - 1]} {invoice.period_year}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Nominal</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {formatRupiah(invoice.amount)}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Status</dt>
              <dd className={`font-medium ${st.colorClass}`}>{st.label}</dd>
            </div>
            {invoice.receipt_code && (
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Kode Kuitansi</dt>
                <dd className="font-mono font-semibold text-emerald-700">
                  {invoice.receipt_code}
                </dd>
              </div>
            )}
            {invoice.rejection_reason && (
              <div className="py-2.5">
                <dt className="text-slate-500 mb-1">Alasan Penolakan</dt>
                <dd className="text-red-700 text-xs">{invoice.rejection_reason}</dd>
              </div>
            )}
          </dl>

          {invoice.status !== 'paid' && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Penolakan (wajib jika menolak)
                </label>
                <textarea
                  rows={2}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Contoh: Nominal transfer tidak sesuai atau gambar buram"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleDecision('approve')}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Setujui Pembayaran</span>
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleDecision('reject')}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm font-medium hover:bg-red-100 disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Tolak Bukti</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Lampiran Bukti Transfer (Signed URL)
          </h2>
          {!invoice.proof_object_key ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-12 px-4 text-center text-sm text-slate-500">
              Wali murid belum mengunggah bukti pembayaran untuk tagihan ini.
            </div>
          ) : proofError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 py-8 px-4 text-center text-sm text-red-700">
              {proofError}
            </div>
          ) : signedViewUrl ? (
            <div className="space-y-2">
              <img
                src={signedViewUrl}
                alt="Bukti pembayaran SPP"
                className="w-full max-h-96 object-contain rounded-lg border border-slate-200 bg-slate-50"
              />
              <p className="font-mono text-xs text-slate-500 break-all">
                Key: {invoice.proof_object_key}
              </p>
            </div>
          ) : isDemoAsset ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-sm text-slate-700">
              <p className="font-medium text-slate-900">
                Pratinjau Bukti Transfer Contoh
              </p>
              <p className="mt-1 text-xs text-slate-600 font-mono">
                Object Key: {invoice.proof_object_key}
              </p>
              <p className="mt-3 text-xs text-slate-600">
                Transfer Bank · Nominal {formatRupiah(invoice.amount)} · Ref #SIM-2026-12
              </p>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-slate-500">
              {loadingProof ? 'Memuat signed URL berkas...' : 'Lampiran tidak tersedia.'}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function WaliTagihanPage() {
  const {
    session,
    students,
    profiles,
    invoices,
    uploadAndLinkFile,
    notify,
  } = useEduCore();

  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const myChildren = useMemo(() => {
    if (!session) return [];
    return students.filter((s) => s.guardian_id === session.id);
  }, [students, session]);

  const childIds = useMemo(
    () => new Set(myChildren.map((c) => c.id)),
    [myChildren]
  );

  const myInvoices = useMemo(
    () => invoices.filter((inv) => childIds.has(inv.student_id)),
    [invoices, childIds]
  );

  const handleFileChange = async (invoiceId: string, file: File | undefined) => {
    if (!file) return;
    setUploadingId(invoiceId);
    try {
      await uploadAndLinkFile({
        file,
        purpose: 'invoice_proof',
        entity_id: invoiceId,
      });
      notify('Bukti pembayaran berhasil diunggah. Menunggu verifikasi TU.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunggah bukti.', 'error');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <DashboardLayout
      title="Tagihan SPP Anak"
      subtitle="Unggah bukti pembayaran (JPEG/PNG/WEBP maksimal 2 MB) dan unduh kuitansi digital ber-QR."
    >
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">Periode</th>
                <th className="py-3 px-4 text-right">Nominal</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Catatan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {myInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                    Belum ada tagihan SPP untuk siswa terkait.
                  </td>
                </tr>
              ) : (
                myInvoices.map((inv) => {
                  const stu = myChildren.find((c) => c.id === inv.student_id);
                  const prof = profiles.find((p) => p.id === stu?.profile_id);
                  const st = getStatusDisplay(inv.status);

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {prof?.full_name || 'Siswa'}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {MONTH_NAMES[inv.period_month - 1]} {inv.period_year}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatRupiah(inv.amount)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium ${st.colorClass}`}>
                        {st.label}
                      </td>
                      <td className="py-3 px-4 text-xs text-red-700 max-w-xs">
                        {inv.rejection_reason || '-'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {inv.status === 'paid' && inv.receipt_code ? (
                          <Link
                            to={`/dashboard/wali/tagihan/${inv.id}/kuitansi`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 whitespace-nowrap"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>Kuitansi QR</span>
                          </Link>
                        ) : (
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 cursor-pointer whitespace-nowrap">
                            <Upload className="h-3.5 w-3.5" />
                            <span>
                              {uploadingId === inv.id
                                ? 'Mengunggah...'
                                : inv.status === 'pending_verification'
                                  ? 'Ganti Bukti'
                                  : 'Unggah Bukti'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              disabled={uploadingId === inv.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                handleFileChange(inv.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function WaliKuitansiPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const { invoices, students, profiles, classes } = useEduCore();

  const invoice = invoices.find((i) => i.id === invoiceId);
  const student = students.find((s) => s.id === invoice?.student_id);
  const profile = profiles.find((p) => p.id === student?.profile_id);
  const cls = classes.find((c) => c.id === student?.class_id);

  if (!invoice || !invoice.receipt_code) {
    return (
      <DashboardLayout title="Kuitansi Digital">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600">
            Kuitansi belum tersedia karena pembayaran belum berstatus lunas.
          </p>
          <Link
            to="/dashboard/wali/tagihan"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Tagihan SPP</span>
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const verifyUrl = `${window.location.origin}/verify/${invoice.receipt_code}`;

  return (
    <DashboardLayout
      title="Kuitansi Pembayaran Resmi"
      subtitle="Simpan atau cetak kuitansi ini. QR Code mengarah ke halaman verifikasi publik sekolah."
    >
      <div className="no-print mb-5 flex items-center justify-between gap-4">
        <Link
          to="/dashboard/wali/tagihan"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Daftar Tagihan</span>
        </Link>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Kuitansi</span>
        </button>
      </div>

      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-indigo-600">EduCore SIM · Kuitansi SPP</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Tanda Terima Pembayaran Sah
            </h2>
            <p className="mt-1 text-xs font-mono text-slate-500">
              Kode: {invoice.receipt_code}
            </p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <FileCheck className="h-4 w-4" />
              <span>LUNAS</span>
            </span>
            {invoice.verified_at && (
              <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                {new Date(invoice.verified_at).toLocaleDateString('id-ID')}
              </p>
            )}
          </div>
        </div>

        <div className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
          <dl className="sm:col-span-8 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Nama Siswa</dt>
              <dd className="font-medium text-slate-900">{profile?.full_name || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Kelas</dt>
              <dd className="text-slate-800">{cls?.name || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Periode SPP</dt>
              <dd className="text-slate-800">
                {MONTH_NAMES[invoice.period_month - 1]} {invoice.period_year}
              </dd>
            </div>
            <div className="flex justify-between gap-4 pt-2 border-t border-slate-100">
              <dt className="font-medium text-slate-700">Total Dibayar</dt>
              <dd className="font-mono tabular-nums font-bold text-slate-900 text-base">
                {formatRupiah(invoice.amount)}
              </dd>
            </div>
          </dl>

          <div className="sm:col-span-4 flex flex-col items-center">
            <QrCodeSvg value={verifyUrl} size={136} />
            <Link
              to={`/verify/${invoice.receipt_code}`}
              className="mt-2 text-xs font-medium text-indigo-600 hover:underline"
            >
              Buka Verifikasi Publik
            </Link>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

interface PublicVerifyPayload {
  receipt_code: string;
  masked_student_name: string;
  period_month: number;
  period_year: number;
  amount: number;
  status: InvoiceStatus;
  verified_at: string | null;
}

export function PublicVerifyPage() {
  const { receipt_code } = useParams<{ receipt_code: string }>();
  const { invoices, students, profiles } = useEduCore();

  const [record, setRecord] = useState<PublicVerifyPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function verify() {
      setLoading(true);
      setNotFound(false);

      // Check local active session demo invoices first if newly created in preview
      const demoMatch = invoices.find((i) => i.receipt_code === receipt_code);
      if (demoMatch) {
        const stu = students.find((s) => s.id === demoMatch.student_id);
        const prof = profiles.find((p) => p.id === stu?.profile_id);
        if (active) {
          setRecord({
            receipt_code: demoMatch.receipt_code!,
            masked_student_name: maskStudentName(prof?.full_name || 'Siswa'),
            period_month: demoMatch.period_month,
            period_year: demoMatch.period_year,
            amount: demoMatch.amount,
            status: demoMatch.status,
            verified_at: demoMatch.verified_at,
          });
          setLoading(false);
          return;
        }
      }

      try {
        const resp = await fetch(`/api/verify/${encodeURIComponent(receipt_code || '')}`);
        if (!resp.ok) {
          if (active) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }
        const data = (await resp.json()) as PublicVerifyPayload;
        if (active) {
          setRecord(data);
          setLoading(false);
        }
      } catch {
        if (active) {
          setNotFound(true);
          setLoading(false);
        }
      }
    }
    verify();
    return () => {
      active = false;
    };
  }, [receipt_code, invoices, students, profiles]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <span className="font-semibold text-slate-900">Verifikasi Kuitansi SPP</span>
          </div>
          <Link to="/login" className="text-xs font-medium text-indigo-600 hover:underline">
            Portal Login
          </Link>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Memeriksa keaslian kode kuitansi...
          </div>
        ) : notFound || !record ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-3xl font-bold font-mono text-slate-900">404</p>
            <p className="text-sm font-medium text-slate-800">
              Kode kuitansi tidak ditemukan
            </p>
            <p className="text-xs text-slate-500">
              Pastikan kode kuitansi pada QR Code sesuai dan sudah diverifikasi oleh TU.
            </p>
          </div>
        ) : (
          <div className="pt-5 space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              Kuitansi Terverifikasi Sah · Kode {record.receipt_code}
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Nama Siswa (Ter-mask)</dt>
                <dd className="font-medium text-slate-900">{record.masked_student_name}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Periode</dt>
                <dd className="text-slate-800">
                  {MONTH_NAMES[record.period_month - 1]} {record.period_year}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Nominal</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatRupiah(record.amount)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-emerald-700 uppercase">
                  {record.status}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
