import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Megaphone,
  Package,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  User,
  UserCheck,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  PageBody,
  Pagination,
  Switch,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import type {
  GlobalSearchResponseData,
  SearchEntityType,
} from '../../types/educore';

const TYPE_META: Record<
  SearchEntityType | 'all',
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  all: { label: 'Semua', icon: Search },
  siswa: { label: 'Siswa', icon: User },
  guru: { label: 'Guru & Staf', icon: UserCheck },
  berita: { label: 'Pengumuman', icon: Megaphone },
  materi: { label: 'Materi', icon: FileText },
  buku: { label: 'Buku', icon: BookOpen },
  aset: { label: 'Aset', icon: Package },
  tiket: { label: 'Tiket', icon: Ticket },
  tagihan: { label: 'Tagihan SPP', icon: Receipt },
};

export function SearchPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQ = searchParams.get('q') || '';
  const initialType = (searchParams.get('type') as SearchEntityType | 'all') || 'all';
  const initialSemantic = searchParams.get('semantic') === '1';

  const [queryInput, setQueryInput] = useState(initialQ);
  const [activeQuery, setActiveQuery] = useState(initialQ.trim());
  const [activeType, setActiveType] = useState<SearchEntityType | 'all'>(initialType);
  const [semanticMode, setSemanticMode] = useState(initialSemantic);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [result, setResult] = useState<GlobalSearchResponseData | null>(null);

  useEffect(() => {
    const qUrl = searchParams.get('q') || '';
    const tUrl = (searchParams.get('type') as SearchEntityType | 'all') || 'all';
    const sUrl = searchParams.get('semantic') === '1';
    setQueryInput(qUrl);
    setActiveQuery(qUrl.trim());
    setActiveType(tUrl);
    setSemanticMode(sUrl);
  }, [searchParams]);

  useEffect(() => {
    if (!session || activeQuery.length < 2) {
      setResult(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const endpoint = semanticMode ? '/api/search/semantic' : '/api/search';
    const params = new URLSearchParams({
      q: activeQuery,
      type: activeType,
      page: String(page),
      limit: '20',
    });
    fetch(`${endpoint}?${params.toString()}`, {
      headers: getAuthHeaders(),
    })
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json?.data) {
          setResult(json.data as GlobalSearchResponseData);
        }
      })
      .catch(() => {
        if (!cancelled) setResult(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session, activeQuery, activeType, page, semanticMode, getAuthHeaders]);

  const syncParams = (
    nextQ: string,
    nextType: SearchEntityType | 'all',
    nextSemantic: boolean
  ) => {
    const p = new URLSearchParams();
    if (nextQ.trim()) p.set('q', nextQ.trim());
    if (nextType !== 'all') p.set('type', nextType);
    if (nextSemantic) p.set('semantic', '1');
    setSearchParams(p);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(queryInput.trim());
    syncParams(queryInput, activeType, semanticMode);
  };

  const totalAll = result
    ? Object.values(result.countsByType).reduce((sum, n) => sum + n, 0)
    : 0;

  const handleReindex = async () => {
    setReindexing(true);
    try {
      const res = await fetch('/api/search/reindex', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menjalankan reindex semantik.');
      const payload = json.data as { semanticConfigured?: boolean; message?: string };
      notify(
        payload?.message || 'Reindex semantik selesai.',
        payload?.semanticConfigured ? 'success' : 'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menjalankan reindex semantik.', 'error');
    } finally {
      setReindexing(false);
    }
  };

  return (
    <DashboardLayout
      title="Search 2.0 — Pencarian Lintas Modul"
      subtitle="Pencarian cepat berbasis full-text, trigram, serta semantic search (pgvector + Gemini Embedding) sesuai hak akses peran Anda."
      actions={
        session?.role === 'super_admin' ? (
          <Button
            variant="outline"
            size="sm"
            loading={reindexing}
            onClick={() => void handleReindex()}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Indeks Ulang Semantik
          </Button>
        ) : undefined
      }
    >
      <PageBody>
        <Card>
          <CardBody className="space-y-4">
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <Input
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Masukkan nama siswa, NISN, NIP, judul materi, kode aset, atau kode kuitansi..."
                  iconLeft={<Search className="h-4 w-4" />}
                />
              </div>
              <Button type="submit" size="md" loading={loading}>
                Cari Sekarang
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-border-subtle">
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(TYPE_META) as Array<SearchEntityType | 'all'>).map((tKey) => {
                  const isActive = activeType === tKey;
                  const count =
                    tKey === 'all'
                      ? totalAll
                      : result?.countsByType?.[tKey] ?? 0;
                  return (
                    <button
                      key={tKey}
                      type="button"
                      onClick={() => {
                        setActiveType(tKey);
                        setPage(1);
                        syncParams(activeQuery, tKey, semanticMode);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        isActive
                          ? 'bg-primary-50 border-primary-300 text-primary-700 dark:bg-primary-500/15 dark:border-primary-700 dark:text-primary-300'
                          : 'bg-surface-card border-border-subtle text-neutral-600 dark:text-neutral-300 hover:bg-surface-muted'
                      }`}
                    >
                      <span>{TYPE_META[tKey].label}</span>
                      {result && (
                        <span className="font-mono tabular-nums text-[11px] opacity-75">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                <Switch
                  checked={semanticMode}
                  onChange={(next) => {
                    setSemanticMode(next);
                    setPage(1);
                    syncParams(activeQuery, activeType, next);
                  }}
                  label="Pencarian cerdas (semantik)"
                />
              </div>
            </div>

            {semanticMode && result?.semanticEnabled && !result.fallbackUsed && (
              <Alert variant="success" title="Pencarian Semantik Aktif (pgvector + Gemini Embedding)">
                Kueri Anda dibandingkan dengan vektor 768-dimensi (`gemini-embedding-2`) dan digabungkan dengan relevansi full-text Search 2.0 sesuai hak akses RBAC.
              </Alert>
            )}

            {result?.fallbackUsed && semanticMode && (
              <Alert variant="info" title="Fallback ke Full-Text Search 2.0">
                GEMINI_API_KEY atau tabel embeddings (pgvector) belum aktif pada environment saat ini. Hasil di bawah tetap dicari secara akurat menggunakan Full-Text &amp; Trigram Search 2.0.
              </Alert>
            )}
          </CardBody>
        </Card>

        {activeQuery.length < 2 ? (
          <EmptyState
            icon={Search}
            title="Mulai Pencarian Lintas Modul"
            description="Ketik minimal 2 karakter pada kotak pencarian di atas untuk menelusuri seluruh data yang sesuai dengan hak akses peran Anda."
          />
        ) : loading && !result ? (
          <Card>
            <CardBody className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Menelusuri indeks pencarian SakuSekolah...
            </CardBody>
          </Card>
        ) : !result || result.items.length === 0 ? (
          <EmptyState
            icon={Search}
            title={`Tidak ada hasil untuk "${activeQuery}"`}
            description="Coba kata kunci lain atau pilih tab kategori 'Semua'."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="divide-y divide-border-subtle">
              {result.items.map((item) => {
                const meta = TYPE_META[item.type] || TYPE_META.all;
                const Icon = meta.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.url)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-surface-muted/50 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                            {item.title}
                          </p>
                          <Badge variant="neutral">{meta.label}</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-neutral-400 shrink-0" />
                  </button>
                );
              })}
            </div>
            <Pagination
              page={page}
              totalItems={result.total}
              pageSize={result.limit}
              onPageChange={setPage}
            />
          </Card>
        )}
      </PageBody>
    </DashboardLayout>
  );
}
