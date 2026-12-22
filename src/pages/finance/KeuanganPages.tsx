import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Papa from 'papaparse';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileCheck,
  ImagePlus,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState } from '../../components/UiStates';
import { QrCodeSvg } from '../../components/QrCodeSvg';
import { useEduCore } from '../../context/EduCoreContext';
import { getTodayWIBIso } from '../../lib/datetime';
import { maskStudentName } from '../../lib/demoData';
import { env } from '../../lib/env';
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

const PAGE_SIZE = 20;

interface InvoiceSummaryData {
  total_paid_amount: number;
  total_arrears_amount: number;
  paid_count: number;
  pending_count: number;
  unpaid_count: number;
  rejected_count: number;
  total_count: number;
}

interface BulkPreviewData {
  to_bill_count: number;
  skipped_count: number;
  total_amount: number;
  student_previews: Array<{
    student_id: string;
    full_name: string;
    nisn: string;
    already_exists: boolean;
  }>;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function getStatusDisplay(status: InvoiceStatus): {
  label: string;
  colorClass: string;
  badgeClass: string;
} {
  switch (status) {
    case 'paid':
      return {
        label: 'Lunas (Paid)',
        colorClass: 'text-emerald-700 dark:text-emerald-300',
        badgeClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'pending_verification':
      return {
        label: 'Menunggu Verifikasi',
        colorClass: 'text-amber-700 dark:text-amber-300',
        badgeClass: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
      };
    case 'rejected':
      return {
        label: 'Ditolak',
        colorClass: 'text-red-700 dark:text-red-300',
        badgeClass: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60',
      };
    default:
      return {
        label: 'Belum Dibayar',
        colorClass: 'text-slate-700 dark:text-slate-200',
        badgeClass: 'bg-surface-muted text-slate-700 dark:text-slate-200 border-border-subtle',
      };
  }
}

export function AdminKeuanganPage() {
  const {
    session,
    invoices,
    students,
    profiles,
    classes,
    getAuthHeaders,
    generateBulkInvoices,
    notify,
  } = useEduCore();

  const [filterStatus, setFilterStatus] = useState<'all' | InvoiceStatus>('all');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [serverSummary, setServerSummary] = useState<InvoiceSummaryData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [month, setMonth] = useState(12);
  const [year, setYear] = useState(2026);
  const [amount, setAmount] = useState(450000);
  const [previewData, setPreviewData] = useState<BulkPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!classId && classes[0]?.id) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  const fetchSummary = useCallback(async () => {
    if (!session || session.isDemo) return;
    setSummaryLoading(true);
    try {
      const resp = await fetch('/api/invoices/summary', {
        headers: getAuthHeaders(),
      });
      if (resp.ok) {
        const json = await resp.json();
        if (json.data) {
          setServerSummary(json.data as InvoiceSummaryData);
        }
      }
    } catch {
      // Fall back cleanly to local calculation
    } finally {
      setSummaryLoading(false);
    }
  }, [session, getAuthHeaders]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary, invoices.length]);

  const localSummary = useMemo<InvoiceSummaryData>(() => {
    const totalPaidAmount = invoices
      .filter((i) => i.status === 'paid')
      .reduce((acc, i) => acc + Number(i.amount || 0), 0);
    const totalArrearsAmount = invoices
      .filter(
        (i) =>
          i.status === 'unpaid' ||
          i.status === 'pending_verification' ||
          i.status === 'rejected'
      )
      .reduce((acc, i) => acc + Number(i.amount || 0), 0);

    return {
      total_paid_amount: totalPaidAmount,
      total_arrears_amount: totalArrearsAmount,
      paid_count: invoices.filter((i) => i.status === 'paid').length,
      pending_count: invoices.filter((i) => i.status === 'pending_verification').length,
      unpaid_count: invoices.filter((i) => i.status === 'unpaid').length,
      rejected_count: invoices.filter((i) => i.status === 'rejected').length,
      total_count: invoices.length,
    };
  }, [invoices]);

  const summary = session?.isDemo ? localSummary : serverSummary ?? localSummary;

  const availableYears = useMemo(() => {
    const set = new Set<number>([2025, 2026]);
    for (const inv of invoices) set.add(inv.period_year);
    return Array.from(set).sort((a, b) => b - a);
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (filterStatus !== 'all' && inv.status !== filterStatus) return false;
      const stu = students.find((s) => s.id === inv.student_id);
      if (filterClassId !== 'all' && stu?.class_id !== filterClassId) return false;
      if (filterMonth !== 'all' && inv.period_month !== Number(filterMonth)) return false;
      if (filterYear !== 'all' && inv.period_year !== Number(filterYear)) return false;
      if (q) {
        const prof = profiles.find((p) => p.id === stu?.profile_id);
        const nameMatch = (prof?.full_name || '').toLowerCase().includes(q);
        const nisnMatch = (prof?.nisn || '').toLowerCase().includes(q);
        const codeMatch = (inv.receipt_code || '').toLowerCase().includes(q);
        if (!nameMatch && !nisnMatch && !codeMatch) return false;
      }
      return true;
    });
  }, [
    invoices,
    students,
    profiles,
    filterStatus,
    filterClassId,
    filterMonth,
    filterYear,
    searchQuery,
  ]);

  useEffect(() => {
    setPage(1);
  }, [filterStatus, filterClassId, filterMonth, filterYear, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedInvoices = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const openGenerateModal = () => {
    setPreviewData(null);
    setShowModal(true);
  };

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || amount <= 0) return;

    if (session?.isDemo) {
      const classStudents = students.filter(
        (s) => s.class_id === classId && s.is_active
      );
      const previews = classStudents.map((s) => {
        const prof = profiles.find((p) => p.id === s.profile_id);
        const alreadyExists = invoices.some(
          (inv) =>
            inv.student_id === s.id &&
            inv.period_month === month &&
            inv.period_year === year
        );
        return {
          student_id: s.id,
          full_name: prof?.full_name || 'Siswa',
          nisn: prof?.nisn || '-',
          already_exists: alreadyExists,
        };
      });
      const toBillCount = previews.filter((p) => !p.already_exists).length;
      setPreviewData({
        to_bill_count: toBillCount,
        skipped_count: previews.length - toBillCount,
        total_amount: toBillCount * amount,
        student_previews: previews,
      });
      return;
    }

    setPreviewLoading(true);
    try {
      const resp = await fetch('/api/invoices/bulk-generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          class_id: classId,
          period_month: month,
          period_year: year,
          amount,
          preview: true,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memuat pratinjau tagihan.');
      }
      setPreviewData(json.data as BulkPreviewData);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat pratinjau.', 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmGenerate = async () => {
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
      setPreviewData(null);
      void fetchSummary();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat tagihan.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportCsv = () => {
    const rows = filtered.map((inv) => {
      const stu = students.find((s) => s.id === inv.student_id);
      const prof = profiles.find((p) => p.id === stu?.profile_id);
      const cls = classes.find((c) => c.id === stu?.class_id);
      return {
        Siswa: prof?.full_name || 'Siswa',
        NISN: prof?.nisn || '-',
        Kelas: cls?.name || '-',
        Periode: `${MONTH_NAMES[inv.period_month - 1]} ${inv.period_year}`,
        Nominal: inv.amount,
        Status: inv.status,
        'Tanggal Verifikasi': inv.verified_at
          ? new Date(inv.verified_at).toLocaleDateString('id-ID')
          : '-',
        'Kode Kuitansi': inv.receipt_code || '-',
      };
    });

    const csv = `\uFEFF${Papa.unparse(rows)}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-spp-${getTodayWIBIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`${rows.length} tagihan SPP berhasil diekspor ke CSV.`, 'success');
  };

  return (
    <DashboardLayout
      title="Keuangan SPP & Verifikasi"
      subtitle="Ringkasan pemasukan, filter tagihan bulanan, pratinjau penerbitan massal, dan verifikasi bukti transfer wali murid."
    >
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pemasukan (Lunas)</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {summaryLoading && !serverSummary
              ? '...'
              : formatRupiah(summary.total_paid_amount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {summary.paid_count} tagihan lunas
          </p>
        </div>

        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Tunggakan & Belum Lunas
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summaryLoading && !serverSummary
              ? '...'
              : formatRupiah(summary.total_arrears_amount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {summary.unpaid_count} belum bayar · {summary.rejected_count} ditolak
          </p>
        </div>

        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Verifikasi TU</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
            {summaryLoading && !serverSummary ? '...' : summary.pending_count}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Bukti transfer perlu ditinjau</p>
        </div>

        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Tagihan Terdaftar</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
            {summaryLoading && !serverSummary ? '...' : summary.total_count}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Seluruh periode SPP tercatat</p>
        </div>
      </div>

      {/* Filters & Action Bar */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap p-1 bg-surface-muted rounded-lg gap-1">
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
                    ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Ekspor CSV</span>
            </button>
            <button
              type="button"
              onClick={openGenerateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Generate Tagihan Massal</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border-subtle">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NISN, atau kode kuitansi..."
              className="w-full rounded-lg border border-border-subtle pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            aria-label="Filter Kelas"
            className="rounded-lg border border-border-subtle px-3 py-2 text-xs bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            aria-label="Filter Bulan"
            className="rounded-lg border border-border-subtle px-3 py-2 text-xs bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Bulan</option>
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={String(idx + 1)}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            aria-label="Filter Tahun"
            className="rounded-lg border border-border-subtle px-3 py-2 text-xs bg-surface-card font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Tahun</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Tidak ada tagihan yang cocok"
            description="Ubah filter status, kelas, periode, atau kata kunci pencarian untuk melihat daftar tagihan SPP."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Siswa</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Periode</th>
                    <th className="py-3 px-4 text-right">Nominal</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Kode Kuitansi</th>
                    <th className="py-3 px-4 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-sm">
                  {pagedInvoices.map((inv) => {
                    const stu = students.find((s) => s.id === inv.student_id);
                    const prof = profiles.find((p) => p.id === stu?.profile_id);
                    const cls = classes.find((c) => c.id === stu?.class_id);
                    const st = getStatusDisplay(inv.status);

                    return (
                      <tr key={inv.id} className="hover:bg-surface-muted/70">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {prof?.full_name || 'Siswa'}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {prof?.nisn || '-'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{cls?.name || '-'}</td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                          {MONTH_NAMES[inv.period_month - 1]} {inv.period_year}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatRupiah(inv.amount)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {inv.receipt_code || '-'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Link
                            to={`/dashboard/admin/keuangan/${inv.id}`}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Detail & Verifikasi</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-border-subtle bg-surface-muted text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums">
                Menampilkan {(page - 1) * PAGE_SIZE + 1}–
                {Math.min(page * PAGE_SIZE, filtered.length)} dari {filtered.length} tagihan
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Sebelumnya</span>
                </button>
                <span className="font-mono tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modal Generate Tagihan Massal (Preview -> Konfirmasi) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg bg-surface-card border border-border-subtle rounded-xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Generate Tagihan SPP Massal
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tinjau jumlah siswa yang akan ditagih sebelum menerbitkan tagihan resmi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!previewData ? (
              <form onSubmit={handlePreview} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Target Kelas
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Bulan
                    </label>
                    <select
                      value={month}
                      onChange={(e) => setMonth(Number(e.target.value))}
                      className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {MONTH_NAMES.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Tahun
                    </label>
                    <input
                      type="number"
                      min={2024}
                      max={2035}
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                      className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Nominal Tagihan (IDR)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={5000}
                    required
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={previewLoading}
                    className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {previewLoading ? 'Menghitung Pratinjau...' : 'Pratinjau Tagihan'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/60 dark:bg-indigo-950/40 p-3">
                    <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                      Akan Ditagih
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono tabular-nums text-indigo-900 dark:text-indigo-100">
                      {previewData.to_bill_count} siswa
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-surface-muted p-3">
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Duplikat Dilewati
                    </p>
                    <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-800 dark:text-slate-100">
                      {previewData.skipped_count} siswa
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/40 p-3">
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      Total Nominal
                    </p>
                    <p className="mt-1 text-sm font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-100">
                      {formatRupiah(previewData.total_amount)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-border-subtle max-h-52 overflow-y-auto divide-y divide-border-subtle">
                  {previewData.student_previews.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                      Tidak ada siswa aktif di kelas ini.
                    </p>
                  ) : (
                    previewData.student_previews.map((sp) => (
                      <div
                        key={sp.student_id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {sp.full_name}
                          </span>
                          <span className="ml-2 font-mono text-slate-400 dark:text-slate-500">{sp.nisn}</span>
                        </div>
                        {sp.already_exists ? (
                          <span className="text-slate-500 dark:text-slate-400">Sudah ada · dilewati</span>
                        ) : (
                          <span className="font-mono text-indigo-700 dark:text-indigo-300 font-medium">
                            +{formatRupiah(amount)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="flex justify-between items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPreviewData(null)}
                    className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
                  >
                    Ubah Parameter
                  </button>
                  <button
                    type="button"
                    disabled={generating || previewData.to_bill_count === 0}
                    onClick={handleConfirmGenerate}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {generating
                      ? 'Menerbitkan...'
                      : `Terbitkan ${previewData.to_bill_count} Tagihan`}
                  </button>
                </div>
              </div>
            )}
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
  const [showRejectModal, setShowRejectModal] = useState(false);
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
      setShowRejectModal(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verifikasi gagal.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  if (!invoice) {
    return (
      <DashboardLayout title="Detail Tagihan">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">Data tagihan tidak ditemukan.</p>
          <Link
            to="/dashboard/admin/keuangan"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400"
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
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Keuangan</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Informasi Tagihan</h2>
          <dl className="divide-y divide-border-subtle text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Nama Siswa</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{profile?.full_name || '-'}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">NISN / Kelas</dt>
              <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-100">
                {profile?.nisn || '-'} · {cls?.name || '-'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Periode Tagihan</dt>
              <dd className="text-slate-800 dark:text-slate-100">
                {MONTH_NAMES[invoice.period_month - 1]} {invoice.period_year}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Nominal</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatRupiah(invoice.amount)}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Status</dt>
              <dd className={`font-medium ${st.colorClass}`}>{st.label}</dd>
            </div>
            {invoice.receipt_code && (
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Kode Kuitansi</dt>
                <dd className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                  {invoice.receipt_code}
                </dd>
              </div>
            )}
            {invoice.rejection_reason && (
              <div className="py-2.5">
                <dt className="text-slate-500 dark:text-slate-400 mb-1">Alasan Penolakan</dt>
                <dd className="text-red-700 dark:text-red-300 text-xs">{invoice.rejection_reason}</dd>
              </div>
            )}
          </dl>

          {invoice.status !== 'paid' && (
            <div className="pt-4 border-t border-border-subtle flex flex-wrap gap-3">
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
                onClick={() => setShowRejectModal(true)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm font-medium hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-60"
              >
                <XCircle className="h-4 w-4" />
                <span>Tolak Bukti</span>
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-surface-card border border-border-subtle rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Lampiran Bukti Transfer (Signed URL)
          </h2>
          {!invoice.proof_object_key ? (
            <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted py-12 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
              Wali murid belum mengunggah bukti pembayaran untuk tagihan ini.
            </div>
          ) : proofError ? (
            <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 py-8 px-4 text-center text-sm text-red-700 dark:text-red-300">
              {proofError}
            </div>
          ) : signedViewUrl ? (
            <div className="space-y-2">
              <img
                src={signedViewUrl}
                alt="Bukti pembayaran SPP"
                onError={() =>
                  setProofError(
                    'Gambar bukti pembayaran gagal dimuat. Periksa akses R2 atau muat ulang halaman.'
                  )
                }
                className="w-full max-h-96 object-contain rounded-lg border border-border-subtle bg-surface-muted"
              />
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 break-all">
                Key: {invoice.proof_object_key}
              </p>
            </div>
          ) : isDemoAsset ? (
            <div className="rounded-lg border border-border-subtle bg-surface-muted p-6 text-sm text-slate-700 dark:text-slate-200">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Pratinjau Bukti Transfer Contoh
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 font-mono">
                Object Key: {invoice.proof_object_key}
              </p>
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                Transfer Bank · Nominal {formatRupiah(invoice.amount)} · Ref #SIM-2026-12
              </p>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {loadingProof ? 'Memuat signed URL berkas...' : 'Lampiran tidak tersedia.'}
            </div>
          )}
        </div>
      </div>

      {/* Reject Reason Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Tolak Bukti Pembayaran
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Alasan penolakan akan ditampilkan langsung di portal wali murid.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Alasan Penolakan (Wajib)
              </label>
              <textarea
                rows={3}
                required
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Contoh: Nominal transfer tidak sesuai atau gambar buram tidak terbaca"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processing || rejectionReason.trim().length < 3}
                onClick={() => handleDecision('reject')}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {processing ? 'Memproses...' : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </div>
        </div>
      )}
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

  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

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

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const closeUploadModal = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setUploadTargetId(null);
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileError(null);
  };

  const handleSelectFile = (file: File | undefined) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setFileError(null);
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setFileError('Format berkas tidak valid. Gunakan JPEG, PNG, atau WEBP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFileError(
        `Ukuran berkas (${(file.size / (1024 * 1024)).toFixed(2)} MB) melebihi batas 2 MB.`
      );
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleConfirmUpload = async () => {
    if (!uploadTargetId || !selectedFile) return;
    setUploading(true);
    try {
      await uploadAndLinkFile({
        file: selectedFile,
        purpose: 'invoice_proof',
        entity_id: uploadTargetId,
      });
      notify('Bukti pembayaran berhasil diunggah. Menunggu verifikasi TU.', 'success');
      closeUploadModal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunggah bukti.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const activeUploadInvoice = uploadTargetId
    ? myInvoices.find((i) => i.id === uploadTargetId) || null
    : null;

  return (
    <DashboardLayout
      title="Tagihan SPP Anak"
      subtitle="Unggah bukti pembayaran (JPEG/PNG/WEBP maksimal 2 MB) dan unduh kuitansi digital ber-QR."
    >
      <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
        {myInvoices.length === 0 ? (
          <EmptyState
            title="Belum ada tagihan SPP"
            description="Tagihan bulanan yang diterbitkan oleh bagian Keuangan / TU akan tampil di sini."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Siswa</th>
                  <th className="py-3 px-4">Periode</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Catatan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {myInvoices.map((inv) => {
                  const stu = myChildren.find((c) => c.id === inv.student_id);
                  const prof = profiles.find((p) => p.id === stu?.profile_id);
                  const st = getStatusDisplay(inv.status);

                  return (
                    <tr key={inv.id} className="hover:bg-surface-muted/70">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {prof?.full_name || 'Siswa'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                        {MONTH_NAMES[inv.period_month - 1]} {inv.period_year}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatRupiah(inv.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-red-700 dark:text-red-300 max-w-xs">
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
                          <button
                            type="button"
                            onClick={() => setUploadTargetId(inv.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 whitespace-nowrap"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>
                              {inv.status === 'pending_verification'
                                ? 'Ganti Bukti'
                                : 'Unggah Bukti'}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload Proof Modal with Client-Side Image Preview */}
      {uploadTargetId && activeUploadInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Unggah Bukti Pembayaran SPP
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {MONTH_NAMES[activeUploadInvoice.period_month - 1]}{' '}
                  {activeUploadInvoice.period_year} ·{' '}
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                    {formatRupiah(activeUploadInvoice.amount)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeUploadModal}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Tutup modal unggah"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface-muted px-4 py-6 text-center cursor-pointer hover:bg-surface-muted/70 transition-colors">
              <ImagePlus className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Pilih foto struk/bukti transfer (JPEG, PNG, WEBP · maks 2 MB)
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleSelectFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>

            {fileError && (
              <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {fileError}
              </div>
            )}

            {previewUrl && selectedFile && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Pratinjau Gambar Sebelum Unggah:
                </p>
                <img
                  src={previewUrl}
                  alt="Pratinjau bukti transfer"
                  className="w-full max-h-60 object-contain rounded-lg border border-border-subtle bg-surface-muted"
                />
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {selectedFile.name} · {(selectedFile.size / 1024).toFixed(0)} KB
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeUploadModal}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!selectedFile || uploading}
                onClick={handleConfirmUpload}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {uploading ? 'Mengunggah...' : 'Kirim Bukti Pembayaran'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export function WaliKuitansiPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const { invoices, students, profiles, classes, schoolSettings } = useEduCore();

  const invoice = invoices.find((i) => i.id === invoiceId);
  const student = students.find((s) => s.id === invoice?.student_id);
  const profile = profiles.find((p) => p.id === student?.profile_id);
  const cls = classes.find((c) => c.id === student?.class_id);

  if (!invoice || !invoice.receipt_code) {
    return (
      <DashboardLayout title="Kuitansi Digital">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Kuitansi belum tersedia karena pembayaran belum berstatus lunas.
          </p>
          <Link
            to="/dashboard/wali/tagihan"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Tagihan SPP</span>
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const baseUrl = env.publicAppUrl.replace(/\/+$/, '');
  const verifyUrl = `${baseUrl}/verify/${invoice.receipt_code}`;

  return (
    <DashboardLayout
      title="Kuitansi Pembayaran Resmi"
      subtitle="Simpan atau cetak kuitansi ini. QR Code mengarah ke halaman verifikasi publik sekolah."
    >
      <div className="no-print mb-5 flex items-center justify-between gap-4">
        <Link
          to="/dashboard/wali/tagihan"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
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

      <div className="print-sheet max-w-2xl mx-auto bg-surface-card border border-border-subtle rounded-xl p-8">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-border-subtle">
          <div>
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
              Tanda Terima Pembayaran Sah
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {schoolSettings?.school_name || 'SakuSekolah'} · Kuitansi SPP
            </p>
            {schoolSettings?.school_address && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{schoolSettings.school_address}</p>
            )}
            <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
              Kode: {invoice.receipt_code}
            </p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <FileCheck className="h-4 w-4" />
              <span>LUNAS</span>
            </span>
            {invoice.verified_at && (
              <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {new Date(invoice.verified_at).toLocaleDateString('id-ID')}
              </p>
            )}
          </div>
        </div>

        <div className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
          <dl className="sm:col-span-8 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Nama Siswa</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{profile?.full_name || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Kelas</dt>
              <dd className="text-slate-800 dark:text-slate-100">{cls?.name || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Periode SPP</dt>
              <dd className="text-slate-800 dark:text-slate-100">
                {MONTH_NAMES[invoice.period_month - 1]} {invoice.period_year}
              </dd>
            </div>
            <div className="flex justify-between gap-4 pt-2 border-t border-border-subtle">
              <dt className="font-medium text-slate-700 dark:text-slate-200">Total Dibayar</dt>
              <dd className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 text-base">
                {formatRupiah(invoice.amount)}
              </dd>
            </div>
          </dl>

          <div className="sm:col-span-4 flex flex-col items-center">
            <QrCodeSvg value={verifyUrl} size={136} />
            <p className="mt-2 text-[10px] font-mono text-slate-400 dark:text-slate-500 text-center break-all">
              {verifyUrl}
            </p>
            <Link
              to={`/verify/${invoice.receipt_code}`}
              className="no-print mt-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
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
    <div className="min-h-screen bg-surface-muted flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <span className="block font-semibold text-slate-900 dark:text-slate-100">Verifikasi Kuitansi SPP</span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
              </span>
            </div>
          </div>
          <Link to="/login" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
            Portal Login
          </Link>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Memeriksa keaslian kode kuitansi...
          </div>
        ) : notFound || !record ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-3xl font-bold font-mono text-slate-900 dark:text-slate-100">404</p>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              Kode kuitansi tidak ditemukan
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pastikan kode kuitansi pada QR Code sesuai dan sudah diverifikasi oleh TU.
            </p>
          </div>
        ) : (
          <div className="pt-5 space-y-4">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              Kuitansi Terverifikasi Sah · Kode {record.receipt_code}
            </div>

            <dl className="divide-y divide-border-subtle text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Nama Siswa (Ter-mask)</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{record.masked_student_name}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Periode</dt>
                <dd className="text-slate-800 dark:text-slate-100">
                  {MONTH_NAMES[record.period_month - 1]} {record.period_year}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Nominal</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatRupiah(record.amount)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                <dd className="font-semibold text-emerald-700 dark:text-emerald-300 uppercase">
                  {record.status}
                </dd>
              </div>
              {record.verified_at && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Diverifikasi Pada</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-100">
                    {new Date(record.verified_at).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </dd>
                </div>
              )}
            </dl>

            <div className="rounded-lg border border-dashed border-indigo-300 dark:border-indigo-700/70 bg-indigo-50/60 dark:bg-indigo-950/30 px-4 py-3 text-center space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                <ShieldCheck className="h-4 w-4" />
                <span>Stempel Verifikasi Sah · SakuSekolah</span>
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Satu Pintu Informasi &amp; Layanan Sekolah · Data siswa disamarkan untuk privasi.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
