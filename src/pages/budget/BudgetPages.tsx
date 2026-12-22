import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FolderTree,
  PackageCheck,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { SvgBarChart } from '../../components/charts/SvgCharts';
import { EmptyState, ErrorBanner, InlineSpinner } from '../../components/UiStates';
import {
  Alert,
  Badge,
  Button,
  Card,
  FileUpload,
  Input,
  KpiCard,
  Modal,
  Select,
  Tabs,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { apiFetch, ApiError } from '../../lib/apiFetch';
import type {
  BudgetCategoryRecord,
  BudgetRecord,
  ExpenseRecord,
  ExpenseStatus,
  ProcurementReceivedCandidate,
} from '../../types/educore';

interface EnrichedExpense extends ExpenseRecord {
  category_name: string;
  created_by_name: string;
  approved_by_name: string | null;
}

interface EnrichedBudget extends BudgetRecord {
  category_name: string;
}

interface CategoryBreakdownRow {
  category_id: string;
  category_name: string;
  parent_id: string | null;
  planned: number;
  realized: number;
  pending: number;
  remaining: number;
}

interface BudgetOverviewData {
  fiscalYear: string;
  availableFiscalYears: string[];
  categories: BudgetCategoryRecord[];
  budgets: EnrichedBudget[];
  expenses: EnrichedExpense[];
  summary: {
    totalPlanned: number;
    totalRealized: number;
    totalPaid: number;
    totalPending: number;
    remainingBudget: number;
    pendingCount: number;
  };
  categoryBreakdown: CategoryBreakdownRow[];
  procurementCandidates: ProcurementReceivedCandidate[];
}

const MONTH_OPTIONS = [
  { value: '', label: 'Tahunan (Sepanjang Tahun Ajaran)' },
  { value: '1', label: 'Januari' },
  { value: '2', label: 'Februari' },
  { value: '3', label: 'Maret' },
  { value: '4', label: 'April' },
  { value: '5', label: 'Mei' },
  { value: '6', label: 'Juni' },
  { value: '7', label: 'Juli' },
  { value: '8', label: 'Agustus' },
  { value: '9', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function getStatusBadge(status: ExpenseStatus): React.ReactNode {
  switch (status) {
    case 'pending':
      return <Badge variant="warning">Menunggu Persetujuan</Badge>;
    case 'approved':
      return <Badge variant="info">Disetujui (Siap Bayar)</Badge>;
    case 'paid':
      return <Badge variant="success">Sudah Dibayar</Badge>;
    case 'rejected':
      return <Badge variant="danger">Ditolak</Badge>;
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
}

function BudgetReceiptButton({
  objectKey,
  label,
  getAuthHeaders,
  notify,
}: {
  objectKey: string;
  label: string;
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
        notify(json.error || 'Gagal membuka lampiran.', 'error');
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
      onClick={handleOpen}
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

const DEMO_BUDGET_OVERVIEW: BudgetOverviewData = {
  fiscalYear: '2026/2027',
  availableFiscalYears: ['2026/2027', '2025/2026'],
  categories: [
    { id: 'cat-1', name: 'Operasional Sekolah', parent_id: null, is_active: true, created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'cat-2', name: 'Ekstrakurikuler', parent_id: null, is_active: true, created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'cat-3', name: 'Perpustakaan & Literasi', parent_id: null, is_active: true, created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'cat-4', name: 'Laboratorium & TIK', parent_id: null, is_active: true, created_at: '2026-07-01T00:00:00.000Z' },
  ],
  budgets: [
    { id: 'b-1', category_id: 'cat-1', category_name: 'Operasional Sekolah', fiscal_year: '2026/2027', period_month: null, planned_amount: 50000000, notes: 'Anggaran rutin tahun ajaran', created_by: 'demo-admin', created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'b-2', category_id: 'cat-2', category_name: 'Ekstrakurikuler', fiscal_year: '2026/2027', period_month: null, planned_amount: 20000000, notes: 'Pembinaan lomba & ekskul', created_by: 'demo-admin', created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'b-3', category_id: 'cat-3', category_name: 'Perpustakaan & Literasi', fiscal_year: '2026/2027', period_month: null, planned_amount: 15000000, notes: 'Pengadaan buku baru', created_by: 'demo-admin', created_at: '2026-07-01T00:00:00.000Z' },
    { id: 'b-4', category_id: 'cat-4', category_name: 'Laboratorium & TIK', fiscal_year: '2026/2027', period_month: null, planned_amount: 30000000, notes: 'Pemeliharaan perangkat lab', created_by: 'demo-admin', created_at: '2026-07-01T00:00:00.000Z' },
  ],
  expenses: [
    {
      id: 'exp-1',
      category_id: 'cat-1',
      category_name: 'Operasional Sekolah',
      fiscal_year: '2026/2027',
      description: 'Pengadaan ATK Semester Ganjil',
      amount: 12500000,
      expense_date: '2026-08-10',
      vendor: 'CV Pustaka Mandiri',
      receipt_key: null,
      status: 'paid',
      created_by: 'demo-admin',
      created_by_name: 'Admin Keuangan',
      approved_by: 'demo-kepsek',
      approved_by_name: 'Kepala Sekolah',
      approved_at: '2026-08-11T08:00:00.000Z',
      rejection_reason: null,
      created_at: '2026-08-10T08:00:00.000Z',
    },
    {
      id: 'exp-2',
      category_id: 'cat-4',
      category_name: 'Laboratorium & TIK',
      fiscal_year: '2026/2027',
      description: 'Perawatan Jaringan & Server CBT',
      amount: 18000000,
      expense_date: '2026-09-05',
      vendor: 'PT Mitra EduTech',
      receipt_key: null,
      status: 'pending',
      created_by: 'demo-admin',
      created_by_name: 'Admin Sarpras',
      approved_by: null,
      approved_by_name: null,
      approved_at: null,
      rejection_reason: null,
      created_at: '2026-09-05T08:00:00.000Z',
    },
  ],
  summary: {
    totalPlanned: 115000000,
    totalRealized: 30500000,
    totalPaid: 12500000,
    totalPending: 18000000,
    remainingBudget: 84500000,
    pendingCount: 1,
  },
  categoryBreakdown: [
    { category_id: 'cat-1', category_name: 'Operasional Sekolah', parent_id: null, planned: 50000000, realized: 12500000, pending: 0, remaining: 37500000 },
    { category_id: 'cat-2', category_name: 'Ekstrakurikuler', parent_id: null, planned: 20000000, realized: 0, pending: 0, remaining: 20000000 },
    { category_id: 'cat-3', category_name: 'Perpustakaan & Literasi', parent_id: null, planned: 15000000, realized: 0, pending: 0, remaining: 15000000 },
    { category_id: 'cat-4', category_name: 'Laboratorium & TIK', parent_id: null, planned: 30000000, realized: 18000000, pending: 18000000, remaining: 12000000 },
  ],
  procurementCandidates: [],
};

function useBudgetOverview() {
  const { getAuthHeaders } = useEduCore();
  const [fiscalYear, setFiscalYear] = useState('2026/2027');
  const [categoryId, setCategoryId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [data, setData] = useState<BudgetOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        fiscal_year: fiscalYear,
        category_id: categoryId,
        status: statusFilter,
      });
      const json = await apiFetch<{ data: BudgetOverviewData }>(
        `/api/budget/overview?${params.toString()}`,
        {
          headers: getAuthHeaders(),
          demoFallback: () => ({ data: DEMO_BUDGET_OVERVIEW }),
        }
      );
      setData(json.data);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat data anggaran.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [fiscalYear, categoryId, statusFilter, getAuthHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    fiscalYear,
    setFiscalYear,
    categoryId,
    setCategoryId,
    statusFilter,
    setStatusFilter,
    data,
    loading,
    error,
    reload: load,
  };
}

async function uploadExpenseFile(params: {
  file: File;
  purpose: 'expense_receipt' | 'expense_transfer_proof';
  expenseId: string;
  getAuthHeaders: () => Record<string, string>;
}): Promise<string> {
  const presignResp = await fetch('/api/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...params.getAuthHeaders(),
    },
    body: JSON.stringify({
      purpose: params.purpose,
      entity_id: params.expenseId,
      content_type: params.file.type,
      file_size_bytes: params.file.size,
    }),
  });
  const presignJson = await presignResp.json();
  if (!presignResp.ok) {
    throw new Error(presignJson.error || 'Gagal menyiapkan URL unggah bukti.');
  }
  const putResp = await fetch(presignJson.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': params.file.type },
    body: params.file,
  });
  if (!putResp.ok) {
    throw new Error('Gagal mengunggah berkas ke penyimpanan.');
  }
  const linkResp = await fetch('/api/upload/link', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...params.getAuthHeaders(),
    },
    body: JSON.stringify({
      purpose: params.purpose,
      entity_id: params.expenseId,
      object_key: presignJson.objectKey,
    }),
  });
  const linkJson = await linkResp.json();
  if (!linkResp.ok) {
    throw new Error(linkJson.error || 'Gagal menautkan berkas bukti.');
  }
  return presignJson.objectKey as string;
}

function BudgetSummarySection({
  overview,
}: {
  overview: BudgetOverviewData;
}) {
  const { summary, categoryBreakdown } = overview;
  const absorptionPct =
    summary.totalPlanned > 0
      ? Math.round((summary.totalRealized / summary.totalPlanned) * 100)
      : 0;

  const barData = categoryBreakdown.slice(0, 8).map((row) => ({
    label:
      row.category_name.length > 14
        ? `${row.category_name.slice(0, 12)}…`
        : row.category_name,
    value: Math.round(row.realized / 1000000),
    hint: `Pagu ${formatRupiah(row.planned)} | Realisasi ${formatRupiah(row.realized)}`,
    color:
      row.planned > 0 && row.realized > row.planned
        ? 'var(--color-danger-500)'
        : 'var(--color-primary-600)',
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Pagu Anggaran"
          value={formatRupiah(summary.totalPlanned)}
          subtext={`Tahun Fiskal ${overview.fiscalYear}`}
          icon={Wallet}
          tone="primary"
          animateCount={false}
        />
        <KpiCard
          label="Realisasi (Disetujui + Dibayar)"
          value={formatRupiah(summary.totalRealized)}
          subtext={`Serapan ${absorptionPct}% | Dibayar: ${formatRupiah(summary.totalPaid)}`}
          icon={TrendingUp}
          tone="info"
          animateCount={false}
        />
        <KpiCard
          label="Menunggu Persetujuan Kepsek"
          value={summary.pendingCount}
          suffix=" ajuan"
          subtext={`Total nominal: ${formatRupiah(summary.totalPending)}`}
          icon={Clock}
          tone="warning"
        />
        <KpiCard
          label="Sisa Anggaran Tersedia"
          value={formatRupiah(summary.remainingBudget)}
          subtext={
            summary.remainingBudget < 0
              ? 'Melebihi pagu terencana'
              : 'Pagu dikurangi realisasi'
          }
          icon={Banknote}
          tone={summary.remainingBudget < 0 ? 'danger' : 'success'}
          animateCount={false}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Realisasi per Kategori (Juta Rp)
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Arahkan kursor pada batang grafik untuk melihat pagu vs realisasi.
              </p>
            </div>
          </div>
          <SvgBarChart
            data={barData}
            unit=" Jt"
            formatValue={(v) => `Rp ${v} Jt`}
          />
        </Card>

        <Card className="lg:col-span-7 p-5 space-y-3 overflow-x-auto">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Pagu vs Realisasi & Sisa Anggaran
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Kategori induk mencakup akumulasi seluruh sub-kategori di bawahnya.
            </p>
          </div>
          {categoryBreakdown.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="Belum ada pagu atau pengeluaran"
              description="Tetapkan pagu anggaran atau catat pengeluaran untuk melihat perbandingan kategori."
            />
          ) : (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 pr-3 font-medium">Kategori</th>
                  <th className="py-2 px-3 font-medium text-right">Pagu</th>
                  <th className="py-2 px-3 font-medium text-right">Realisasi</th>
                  <th className="py-2 px-3 font-medium text-right">Sisa</th>
                  <th className="py-2 pl-3 font-medium text-right">Serapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {categoryBreakdown.map((row) => {
                  const pct =
                    row.planned > 0 ? Math.round((row.realized / row.planned) * 100) : 0;
                  return (
                    <tr key={row.category_id}>
                      <td className="py-2.5 pr-3 font-medium text-neutral-900 dark:text-neutral-100">
                        <span className={row.parent_id ? 'pl-3 text-neutral-600 dark:text-neutral-300' : ''}>
                          {row.parent_id ? `↳ ${row.category_name}` : row.category_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(row.planned)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(row.realized)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          row.remaining < 0
                            ? 'text-danger-600 dark:text-danger-400'
                            : 'text-success-700 dark:text-success-400'
                        }`}
                      >
                        {formatRupiah(row.remaining)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                        <Badge variant={pct > 100 ? 'danger' : pct > 80 ? 'warning' : 'neutral'}>
                          {pct}%
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

// ============================================================================
// SUPER ADMIN / TU — /dashboard/admin/anggaran
// ============================================================================
export function AdminAnggaranPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const {
    fiscalYear,
    setFiscalYear,
    categoryId,
    setCategoryId,
    statusFilter,
    setStatusFilter,
    data,
    loading,
    error,
    reload,
  } = useBudgetOverview();

  const [activeTab, setActiveTab] = useState<'expenses' | 'budgets' | 'categories'>('expenses');

  // Modals
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catParentId, setCatParentId] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budCatId, setBudCatId] = useState('');
  const [budYear, setBudYear] = useState('2026/2027');
  const [budMonth, setBudMonth] = useState('');
  const [budAmount, setBudAmount] = useState('');
  const [budNotes, setBudNotes] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expCatId, setExpCatId] = useState('');
  const [expYear, setExpYear] = useState('2026/2027');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expReceiptFile, setExpReceiptFile] = useState<File | null>(null);
  const [savingExp, setSavingExp] = useState(false);

  const [procCandidate, setProcCandidate] = useState<ProcurementReceivedCandidate | null>(null);
  const [procCatId, setProcCatId] = useState('');
  const [procDate, setProcDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingProc, setSavingProc] = useState(false);

  const [payExpense, setPayExpense] = useState<EnrichedExpense | null>(null);
  const [transferFile, setTransferFile] = useState<File | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  const activeCategories = useMemo(
    () => (data?.categories || []).filter((c) => c.is_active),
    [data]
  );

  const parentCategories = useMemo(
    () => (data?.categories || []).filter((c) => c.parent_id === null),
    [data]
  );

  useEffect(() => {
    if (activeCategories.length > 0) {
      if (!budCatId) setBudCatId(activeCategories[0].id);
      if (!expCatId) setExpCatId(activeCategories[0].id);
      if (!procCatId) setProcCatId(activeCategories[0].id);
    }
  }, [activeCategories, budCatId, expCatId, procCatId]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (catName.trim().length < 2) {
      notify('Nama kategori minimal 2 karakter.', 'error');
      return;
    }
    setSavingCat(true);
    try {
      const resp = await fetch('/api/budget/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: catName.trim(),
          parent_id: catParentId || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menambah kategori.');
      notify('Kategori anggaran berhasil ditambahkan.', 'success');
      setCatName('');
      setCatParentId('');
      setCatModalOpen(false);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah kategori.', 'error');
    } finally {
      setSavingCat(false);
    }
  };

  const handleToggleCategory = async (cat: BudgetCategoryRecord) => {
    try {
      const resp = await fetch(`/api/budget/categories/${cat.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ is_active: !cat.is_active }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal mengubah status kategori.');
      notify(
        cat.is_active ? 'Kategori dinonaktifkan.' : 'Kategori diaktifkan kembali.',
        'success'
      );
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui kategori.', 'error');
    }
  };

  const handleDeleteCategory = async (cat: BudgetCategoryRecord) => {
    try {
      const resp = await fetch(`/api/budget/categories/${cat.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Kategori gagal dihapus.');
      notify('Kategori berhasil dihapus.', 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Kategori gagal dihapus.', 'error');
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(budAmount);
    if (!budCatId || !Number.isFinite(numericAmount) || numericAmount < 0) {
      notify('Pilih kategori dan masukkan nominal pagu valid (>= 0).', 'error');
      return;
    }
    setSavingBudget(true);
    try {
      const resp = await fetch('/api/budget/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          category_id: budCatId,
          fiscal_year: budYear,
          period_month: budMonth ? Number(budMonth) : null,
          planned_amount: numericAmount,
          notes: budNotes.trim() || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan pagu anggaran.');
      notify('Pagu anggaran berhasil disimpan.', 'success');
      setBudAmount('');
      setBudNotes('');
      setBudgetModalOpen(false);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan pagu anggaran.', 'error');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    try {
      const resp = await fetch(`/api/budget/budgets/${budgetId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menghapus pagu.');
      notify('Baris pagu anggaran dihapus.', 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus pagu.', 'error');
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(expAmount);
    if (!expCatId || !Number.isFinite(numericAmount) || numericAmount <= 0 || expDesc.trim().length < 3) {
      notify('Lengkapi kategori, nominal > 0, dan deskripsi pengeluaran.', 'error');
      return;
    }
    if (expReceiptFile && expReceiptFile.size > 2 * 1024 * 1024) {
      notify('Ukuran file bukti nota maksimal 2 MB.', 'error');
      return;
    }
    setSavingExp(true);
    try {
      const resp = await fetch('/api/budget/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          category_id: expCatId,
          fiscal_year: expYear,
          expense_date: expDate,
          amount: numericAmount,
          description: expDesc.trim(),
          vendor: expVendor.trim() || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal mencatat pengeluaran.');
      const createdId = String(json.data.expense.id);
      if (expReceiptFile) {
        await uploadExpenseFile({
          file: expReceiptFile,
          purpose: 'expense_receipt',
          expenseId: createdId,
          getAuthHeaders,
        });
      }
      notify(
        'Pengajuan pengeluaran berhasil dicatat (status: Menunggu Persetujuan Kepala Sekolah).',
        'success'
      );
      setExpAmount('');
      setExpDesc('');
      setExpVendor('');
      setExpReceiptFile(null);
      setExpModalOpen(false);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.', 'error');
    } finally {
      setSavingExp(false);
    }
  };

  const handleCreateProcurementExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!procCandidate || !procCatId) return;
    setSavingProc(true);
    try {
      const resp = await fetch('/api/budget/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          category_id: procCatId,
          fiscal_year: fiscalYear === 'all' ? '2026/2027' : fiscalYear,
          expense_date: procDate,
          amount: procCandidate.total_amount,
          description: `[Pengadaan] ${procCandidate.item_name}`,
          vendor: procCandidate.vendor,
          procurement_request_id: procCandidate.id,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal membuat pengajuan dari pengadaan.');
      notify(
        'Pengajuan pengeluaran dari pengadaan berhasil dibuat dengan status Menunggu Persetujuan Kepala Sekolah.',
        'success'
      );
      setProcCandidate(null);
      await reload();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Gagal membuat pengajuan dari pengadaan.',
        'error'
      );
    } finally {
      setSavingProc(false);
    }
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payExpense) return;
    if (transferFile && transferFile.size > 2 * 1024 * 1024) {
      notify('Ukuran bukti transfer maksimal 2 MB.', 'error');
      return;
    }
    setSavingPay(true);
    try {
      let transferKey: string | null = null;
      if (transferFile) {
        transferKey = await uploadExpenseFile({
          file: transferFile,
          purpose: 'expense_transfer_proof',
          expenseId: payExpense.id,
          getAuthHeaders,
        });
      }
      const resp = await fetch(`/api/budget/expenses/${payExpense.id}/mark-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ transfer_proof_key: transferKey }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menandai pembayaran.');
      notify('Pengeluaran berhasil ditandai Sudah Dibayar.', 'success');
      setPayExpense(null);
      setTransferFile(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menandai pembayaran.', 'error');
    } finally {
      setSavingPay(false);
    }
  };

  const unlinkedProcurements = (data?.procurementCandidates || []).filter(
    (p) => !p.linked_expense_id
  );

  return (
    <DashboardLayout
      title="Anggaran & Pengeluaran Sekolah"
      subtitle="Kelola kategori, pagu anggaran tahunan/bulanan, pengajuan biaya, bukti nota R2, dan pelunasan."
      backTo={useRoleDashboardPath()}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCatModalOpen(true)}>
            <FolderTree className="h-4 w-4" />
            <span>Kategori</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setBudgetModalOpen(true)}>
            <Wallet className="h-4 w-4" />
            <span>Atur Pagu</span>
          </Button>
          <Button size="sm" onClick={() => setExpModalOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Catat Pengeluaran</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Filter Bar */}
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Tahun Fiskal"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(e.target.value)}
            >
              {(data?.availableFiscalYears || ['2025/2026', '2026/2027', '2027/2028']).map(
                (y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                )
              )}
            </Select>
            <Select
              label="Kategori Anggaran"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="all">Semua Kategori</option>
              {(data?.categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parent_id ? `↳ ${c.name}` : c.name}
                </option>
              ))}
            </Select>
            <Select
              label="Status Pengeluaran"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Persetujuan</option>
              <option value="approved">Disetujui (Siap Bayar)</option>
              <option value="paid">Sudah Dibayar</option>
              <option value="rejected">Ditolak</option>
            </Select>
          </div>
        </Card>

        {error && <ErrorBanner message={error} onRetry={reload} />}

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat data anggaran dan realisasi...</span>
          </Card>
        ) : data ? (
          <>
            <BudgetSummarySection overview={data} />

            <Tabs
              active={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  value: 'expenses',
                  label: 'Daftar Pengeluaran',
                  count: data.expenses.length,
                },
                {
                  value: 'budgets',
                  label: 'Pagu Anggaran',
                  count: data.budgets.length,
                },
                {
                  value: 'categories',
                  label: 'Struktur Kategori',
                  count: data.categories.length,
                },
              ]}
            />

            {activeTab === 'expenses' && (
              <div className="space-y-5">
                {unlinkedProcurements.length > 0 && (
                  <Card className="p-5 border-primary-200 dark:border-primary-800/60 bg-primary-50/40 dark:bg-primary-950/20 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <PackageCheck className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          Pengadaan Diterima Siap Diajukan ke Anggaran
                        </h3>
                      </div>
                      <Badge variant="info">
                        {unlinkedProcurements.length} pengadaan belum ditautkan
                      </Badge>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">
                      Pilih kategori anggaran untuk membuat pengajuan pengeluaran (status awal{' '}
                      <strong>Menunggu Persetujuan Kepala Sekolah</strong> — tidak otomatis disetujui).
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {unlinkedProcurements.map((pr) => (
                        <div
                          key={pr.id}
                          className="rounded-xl border border-border-subtle bg-surface-card p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                              {pr.item_name}
                            </p>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {pr.vendor || 'Vendor umum'} · Diterima {pr.received_at.slice(0, 10)}
                            </p>
                            <p className="mt-1 text-xs font-mono font-semibold text-primary-700 dark:text-primary-400">
                              {formatRupiah(pr.total_amount)}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setProcCandidate(pr)}
                          >
                            Ajukan ke Anggaran
                          </Button>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                <Card className="p-5 overflow-x-auto">
                  {data.expenses.length === 0 ? (
                    <EmptyState
                      icon={Receipt}
                      title="Belum ada transaksi pengeluaran"
                      description="Catat pengajuan pengeluaran baru atau ubah filter di atas."
                      ctaLabel="Catat Pengeluaran"
                      onCta={() => setExpModalOpen(true)}
                    />
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                          <th className="py-2.5 pr-3 font-medium">Tanggal</th>
                          <th className="py-2.5 px-3 font-medium">Deskripsi & Vendor</th>
                          <th className="py-2.5 px-3 font-medium">Kategori</th>
                          <th className="py-2.5 px-3 font-medium text-right">Nominal</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium">Lampiran</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Aksi TU</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.expenses.map((exp) => (
                          <tr key={exp.id} className="align-top">
                            <td className="py-3 pr-3 font-mono whitespace-nowrap text-neutral-600 dark:text-neutral-300">
                              {exp.expense_date}
                            </td>
                            <td className="py-3 px-3 min-w-[220px]">
                              <p className="font-medium text-neutral-900 dark:text-neutral-100">
                                {exp.description}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {exp.vendor && <span>Vendor: {exp.vendor}</span>}
                                {exp.procurement_request_id && (
                                  <Badge variant="info">Dari Pengadaan</Badge>
                                )}
                              </div>
                              {exp.status === 'rejected' && exp.rejection_reason && (
                                <p className="mt-1 text-[11px] text-danger-600 dark:text-danger-400">
                                  Alasan ditolak: {exp.rejection_reason}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300">
                              {exp.category_name}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                              {formatRupiah(exp.amount)}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {getStatusBadge(exp.status)}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1.5">
                                {exp.receipt_key ? (
                                  <BudgetReceiptButton
                                    objectKey={exp.receipt_key}
                                    label="Nota"
                                    getAuthHeaders={getAuthHeaders}
                                    notify={notify}
                                  />
                                ) : (
                                  <span className="text-[11px] text-neutral-400">-</span>
                                )}
                                {exp.transfer_proof_key && (
                                  <BudgetReceiptButton
                                    objectKey={exp.transfer_proof_key}
                                    label="Bukti TF"
                                    getAuthHeaders={getAuthHeaders}
                                    notify={notify}
                                  />
                                )}
                              </div>
                            </td>
                            <td className="py-3 pl-3 text-right whitespace-nowrap">
                              {exp.status === 'approved' ? (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => setPayExpense(exp)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Tandai Dibayar</span>
                                </Button>
                              ) : exp.status === 'pending' ? (
                                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                  Menunggu Kepsek
                                </span>
                              ) : (
                                <span className="text-[11px] text-neutral-400">Selesai</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              </div>
            )}

            {activeTab === 'budgets' && (
              <Card className="p-5 overflow-x-auto">
                {data.budgets.length === 0 ? (
                  <EmptyState
                    icon={Wallet}
                    title="Belum ada pagu anggaran"
                    description="Tambahkan rencana pagu tahunan atau bulanan per kategori."
                    ctaLabel="Atur Pagu Anggaran"
                    onCta={() => setBudgetModalOpen(true)}
                  />
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                        <th className="py-2.5 pr-3 font-medium">Kategori</th>
                        <th className="py-2.5 px-3 font-medium">Tahun Fiskal</th>
                        <th className="py-2.5 px-3 font-medium">Periode</th>
                        <th className="py-2.5 px-3 font-medium text-right">Pagu Direncanakan</th>
                        <th className="py-2.5 px-3 font-medium">Catatan</th>
                        <th className="py-2.5 pl-3 font-medium text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {data.budgets.map((b) => (
                        <tr key={b.id}>
                          <td className="py-3 pr-3 font-medium text-neutral-900 dark:text-neutral-100">
                            {b.category_name}
                          </td>
                          <td className="py-3 px-3 font-mono">{b.fiscal_year}</td>
                          <td className="py-3 px-3">
                            {b.period_month
                              ? MONTH_OPTIONS.find((m) => m.value === String(b.period_month))?.label
                              : 'Tahunan'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatRupiah(b.planned_amount)}
                          </td>
                          <td className="py-3 px-3 text-neutral-500 dark:text-neutral-400">{b.notes || '-'}</td>
                          <td className="py-3 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteBudget(b.id)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-danger-600 hover:bg-danger-50 dark:hover:bg-danger-950/40"
                              aria-label="Hapus pagu"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            )}

            {activeTab === 'categories' && (
              <Card className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Kelola kategori induk dan sub-kategori untuk pengelompokan laporan realisasi.
                  </p>
                  <Button size="sm" variant="secondary" onClick={() => setCatModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Kategori</span>
                  </Button>
                </div>
                <div className="divide-y divide-border-subtle">
                  {parentCategories.map((parent) => {
                    const children = data.categories.filter((c) => c.parent_id === parent.id);
                    return (
                      <div key={parent.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                              {parent.name}
                            </span>
                            <Badge variant={parent.is_active ? 'success' : 'neutral'}>
                              {parent.is_active ? 'Aktif' : 'Nonaktif'}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleCategory(parent)}
                            >
                              {parent.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(parent)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-danger-600"
                              aria-label="Hapus kategori"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {children.length > 0 && (
                          <div className="pl-5 space-y-1.5 border-l border-border-subtle">
                            {children.map((child) => (
                              <div
                                key={child.id}
                                className="flex items-center justify-between gap-2 text-xs py-1"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-neutral-700 dark:text-neutral-200 font-medium">
                                    ↳ {child.name}
                                  </span>
                                  <Badge variant={child.is_active ? 'success' : 'neutral'}>
                                    {child.is_active ? 'Aktif' : 'Nonaktif'}
                                  </Badge>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleToggleCategory(child)}
                                  >
                                    {child.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                  </Button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(child)}
                                    className="p-1 rounded-lg text-neutral-400 hover:text-danger-600"
                                    aria-label="Hapus sub-kategori"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
          </>
        ) : null}
      </div>

      {/* Modal Tambah Kategori */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Tambah Kategori Anggaran"
        description="Buat kategori utama baru atau sub-kategori di bawah induk yang ada."
      >
        <form onSubmit={handleCreateCategory} className="space-y-4">
          <Input
            label="Nama Kategori"
            placeholder="Mis. Pemeliharaan Listrik & AC"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            required
          />
          <Select
            label="Kategori Induk (Opsional)"
            value={catParentId}
            onChange={(e) => setCatParentId(e.target.value)}
          >
            <option value="">-- Kategori Utama (Root) --</option>
            {parentCategories.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCatModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingCat}>
              {savingCat ? <InlineSpinner /> : null}
              <span>Simpan Kategori</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Atur Pagu Anggaran */}
      <Modal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title="Atur Pagu Anggaran"
        description="Jika kategori, tahun, dan periode sudah memiliki pagu, nilainya akan diperbarui."
      >
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <Select
            label="Kategori Anggaran"
            value={budCatId}
            onChange={(e) => setBudCatId(e.target.value)}
            required
          >
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent_id ? `↳ ${c.name}` : c.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Tahun Fiskal"
              value={budYear}
              onChange={(e) => setBudYear(e.target.value)}
              placeholder="2026/2027"
              required
            />
            <Select
              label="Periode"
              value={budMonth}
              onChange={(e) => setBudMonth(e.target.value)}
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </div>
          <Input
            label="Nominal Pagu (Rp)"
            type="number"
            min={0}
            step={1000}
            value={budAmount}
            onChange={(e) => setBudAmount(e.target.value)}
            placeholder="25000000"
            required
          />
          <Textarea
            label="Catatan (Opsional)"
            rows={2}
            value={budNotes}
            onChange={(e) => setBudNotes(e.target.value)}
            placeholder="Rincian pos anggaran..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setBudgetModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingBudget}>
              {savingBudget ? <InlineSpinner /> : null}
              <span>Simpan Pagu</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Catat Pengeluaran */}
      <Modal
        open={expModalOpen}
        onClose={() => setExpModalOpen(false)}
        title="Catat Pengajuan Pengeluaran"
        description="Pengajuan baru selalu berstatus Menunggu Persetujuan Kepala Sekolah."
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <Select
            label="Kategori Anggaran"
            value={expCatId}
            onChange={(e) => setExpCatId(e.target.value)}
            required
          >
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent_id ? `↳ ${c.name}` : c.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Tahun Fiskal"
              value={expYear}
              onChange={(e) => setExpYear(e.target.value)}
              required
            />
            <Input
              label="Tanggal"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              required
            />
            <Input
              label="Nominal (Rp)"
              type="number"
              min={1}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="1500000"
              required
            />
          </div>
          <Input
            label="Vendor / Penerima (Opsional)"
            value={expVendor}
            onChange={(e) => setExpVendor(e.target.value)}
            placeholder="CV Mitra Jaya"
          />
          <Textarea
            label="Deskripsi Pengeluaran"
            rows={2}
            value={expDesc}
            onChange={(e) => setExpDesc(e.target.value)}
            placeholder="Jelaskan peruntukan belanja..."
            required
          />
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
              Bukti Nota / Invoice (PDF, JPG, PNG, WEBP ≤ 2 MB — Opsional)
            </label>
            <FileUpload
              accept="application/pdf,image/jpeg,image/png,image/webp"
              file={expReceiptFile}
              onFileSelect={setExpReceiptFile}
              hint="PDF / Gambar maksimal 2 MB"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setExpModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingExp}>
              {savingExp ? <InlineSpinner /> : null}
              <span>Ajukan Pengeluaran</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Konfirmasi Pengadaan -> Anggaran */}
      <Modal
        open={Boolean(procCandidate)}
        onClose={() => setProcCandidate(null)}
        title="Buat Pengajuan Pengeluaran dari Pengadaan"
        description="Konfirmasi kategori anggaran untuk barang pengadaan yang telah diterima."
      >
        {procCandidate && (
          <form onSubmit={handleCreateProcurementExpense} className="space-y-4">
            <Alert variant="info">
              Pengajuan ini akan masuk dengan status <strong>Menunggu Persetujuan</strong> dan
              tetap memerlukan persetujuan Kepala Sekolah sebelum dibayar.
            </Alert>
            <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-3 text-xs space-y-1">
              <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                {procCandidate.item_name}
              </p>
              <p className="text-neutral-500 dark:text-neutral-400">
                Vendor: {procCandidate.vendor || '-'} · Nominal:{' '}
                <strong className="font-mono">{formatRupiah(procCandidate.total_amount)}</strong>
              </p>
            </div>
            <Select
              label="Pilih Kategori Anggaran"
              value={procCatId}
              onChange={(e) => setProcCatId(e.target.value)}
              required
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parent_id ? `↳ ${c.name}` : c.name}
                </option>
              ))}
            </Select>
            <Input
              label="Tanggal Pencatatan"
              type="date"
              value={procDate}
              onChange={(e) => setProcDate(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setProcCandidate(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={savingProc}>
                {savingProc ? <InlineSpinner /> : null}
                <span>Buat Pengajuan Pending</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Tandai Dibayar */}
      <Modal
        open={Boolean(payExpense)}
        onClose={() => {
          setPayExpense(null);
          setTransferFile(null);
        }}
        title="Tandai Pengeluaran Sudah Dibayar"
        description="Unggah bukti transfer pembayaran (opsional) lalu konfirmasi pelunasan."
      >
        {payExpense && (
          <form onSubmit={handleMarkPaid} className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-3 text-xs space-y-1">
              <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                {payExpense.description}
              </p>
              <p className="text-neutral-500 dark:text-neutral-400">
                Nominal:{' '}
                <strong className="font-mono text-neutral-900 dark:text-neutral-100">
                  {formatRupiah(payExpense.amount)}
                </strong>
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                Bukti Transfer / Pembayaran (PDF, JPG, PNG, WEBP ≤ 2 MB)
              </label>
              <FileUpload
                accept="application/pdf,image/jpeg,image/png,image/webp"
                file={transferFile}
                onFileSelect={setTransferFile}
                hint="Opsional — PDF atau Gambar maks 2 MB"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setPayExpense(null);
                  setTransferFile(null);
                }}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingPay}>
                {savingPay ? <InlineSpinner /> : null}
                <span>Konfirmasi Sudah Dibayar</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}

// ============================================================================
// KEPALA SEKOLAH — /dashboard/kepsek/anggaran
// ============================================================================
export function KepsekAnggaranPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const {
    fiscalYear,
    setFiscalYear,
    categoryId,
    setCategoryId,
    statusFilter,
    setStatusFilter,
    data,
    loading,
    error,
    reload,
  } = useBudgetOverview();

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<EnrichedExpense | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const pendingExpenses = useMemo(
    () => (data?.expenses || []).filter((e) => e.status === 'pending'),
    [data]
  );

  const handleApprove = async (exp: EnrichedExpense) => {
    setReviewingId(exp.id);
    try {
      const resp = await fetch(`/api/budget/expenses/${exp.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ decision: 'approve' }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menyetujui pengeluaran.');
      notify('Pengeluaran disetujui dan siap dibayar oleh TU.', 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyetujui pengeluaran.', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 3) {
      notify('Alasan penolakan minimal 3 karakter.', 'error');
      return;
    }
    setReviewingId(rejectTarget.id);
    try {
      const resp = await fetch(`/api/budget/expenses/${rejectTarget.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          decision: 'reject',
          rejection_reason: rejectReason.trim(),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menolak pengeluaran.');
      notify('Pengeluaran ditolak dengan alasan tercatat.', 'info');
      setRejectTarget(null);
      setRejectReason('');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menolak pengeluaran.', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <DashboardLayout
      title="Persetujuan & Monitoring Anggaran"
      subtitle="Tinjau pengajuan pengeluaran sekolah, setujui atau tolak dengan catatan, dan pantau serapan pagu."
      backTo={useRoleDashboardPath()}
    >
      <div className="space-y-6">
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Tahun Fiskal"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(e.target.value)}
            >
              {(data?.availableFiscalYears || ['2025/2026', '2026/2027', '2027/2028']).map(
                (y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                )
              )}
            </Select>
            <Select
              label="Kategori Anggaran"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="all">Semua Kategori</option>
              {(data?.categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parent_id ? `↳ ${c.name}` : c.name}
                </option>
              ))}
            </Select>
            <Select
              label="Status Pengeluaran"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Persetujuan</option>
              <option value="approved">Disetujui</option>
              <option value="paid">Sudah Dibayar</option>
              <option value="rejected">Ditolak</option>
            </Select>
          </div>
        </Card>

        {error && <ErrorBanner message={error} onRetry={reload} />}

        {loading && !data ? (
          <Card className="p-8 flex items-center justify-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
            <InlineSpinner />
            <span>Memuat ringkasan anggaran sekolah...</span>
          </Card>
        ) : data ? (
          <>
            <BudgetSummarySection overview={data} />

            {/* Antrean Persetujuan Pending */}
            <Card className="p-5 space-y-4 border-warning-200 dark:border-warning-800/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Antrean Persetujuan Kepala Sekolah
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Hanya Kepala Sekolah yang dapat menyetujui atau menolak pengajuan biaya.
                  </p>
                </div>
                <Badge variant="warning">{pendingExpenses.length} menunggu keputusan</Badge>
              </div>

              {pendingExpenses.length === 0 ? (
                <Alert variant="success">
                  Seluruh pengajuan pengeluaran pada filter ini telah ditinjau.
                </Alert>
              ) : (
                <div className="space-y-3">
                  {pendingExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="rounded-xl border border-border-subtle bg-surface-muted/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="primary">{exp.category_name}</Badge>
                          <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                            {exp.expense_date}
                          </span>
                          {exp.procurement_request_id && (
                            <Badge variant="info">Dari Pengadaan</Badge>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          {exp.description}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Vendor: {exp.vendor || '-'} · Diajukan oleh {exp.created_by_name}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <span className="text-sm font-bold font-mono text-neutral-900 dark:text-white">
                            {formatRupiah(exp.amount)}
                          </span>
                          {exp.receipt_key && (
                            <BudgetReceiptButton
                              objectKey={exp.receipt_key}
                              label="Lihat Nota"
                              getAuthHeaders={getAuthHeaders}
                              notify={notify}
                            />
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={reviewingId === exp.id}
                          onClick={() => {
                            setRejectTarget(exp);
                            setRejectReason('');
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Tolak</span>
                        </Button>
                        <Button
                          size="sm"
                          disabled={reviewingId === exp.id}
                          onClick={() => handleApprove(exp)}
                        >
                          {reviewingId === exp.id ? (
                            <InlineSpinner />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>Setujui</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Riwayat Lengkap */}
            <Card className="p-5 overflow-x-auto space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Seluruh Riwayat Pengeluaran
                </h3>
              </div>
              {data.expenses.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="Tidak ada riwayat pengeluaran"
                  description="Belum ada catatan pengeluaran sesuai filter yang dipilih."
                />
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                      <th className="py-2 pr-3 font-medium">Tanggal</th>
                      <th className="py-2 px-3 font-medium">Deskripsi</th>
                      <th className="py-2 px-3 font-medium">Kategori</th>
                      <th className="py-2 px-3 font-medium text-right">Nominal</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 pl-3 font-medium">Lampiran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {data.expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                          {exp.expense_date}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-neutral-900 dark:text-neutral-100">
                            {exp.description}
                          </p>
                          {exp.rejection_reason && (
                            <p className="text-[11px] text-danger-600 dark:text-danger-400">
                              Catatan: {exp.rejection_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{exp.category_name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatRupiah(exp.amount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {getStatusBadge(exp.status)}
                        </td>
                        <td className="py-2.5 pl-3">
                          <div className="flex flex-wrap gap-1.5">
                            {exp.receipt_key && (
                              <BudgetReceiptButton
                                objectKey={exp.receipt_key}
                                label="Nota"
                                getAuthHeaders={getAuthHeaders}
                                notify={notify}
                              />
                            )}
                            {exp.transfer_proof_key && (
                              <BudgetReceiptButton
                                objectKey={exp.transfer_proof_key}
                                label="Bukti TF"
                                getAuthHeaders={getAuthHeaders}
                                notify={notify}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </>
        ) : null}
      </div>

      {/* Modal Alasan Penolakan */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectReason('');
        }}
        title="Tolak Pengajuan Pengeluaran"
        description="Alasan penolakan wajib diisi agar Tata Usaha dapat menindaklanjuti."
      >
        {rejectTarget && (
          <form onSubmit={handleRejectSubmit} className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-3 text-xs space-y-1">
              <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                {rejectTarget.description}
              </p>
              <p className="font-mono text-neutral-600 dark:text-neutral-300">
                {formatRupiah(rejectTarget.amount)}
              </p>
            </div>
            <Textarea
              label="Alasan Penolakan"
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Mis. Lampirkan penawaran pembanding atau tunda ke bulan depan."
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason('');
                }}
              >
                Batal
              </Button>
              <Button type="submit" variant="danger" disabled={reviewingId === rejectTarget.id}>
                {reviewingId === rejectTarget.id ? <InlineSpinner /> : null}
                <span>Tolak Pengajuan</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
