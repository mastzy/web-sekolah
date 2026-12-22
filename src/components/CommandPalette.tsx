import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Compass,
  FileText,
  Megaphone,
  Package,
  Receipt,
  Search,
  Sparkles,
  Ticket,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import { ROLE_MENUS } from '../lib/rbac';
import type { GlobalSearchResultItem, SearchEntityType } from '../types/educore';

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  path: string;
  type: 'nav' | SearchEntityType;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const TYPE_GROUP_LABEL: Record<SearchEntityType, string> = {
  siswa: 'Siswa',
  guru: 'Guru & Staf',
  berita: 'Pengumuman & Berita',
  materi: 'Materi Ajar',
  buku: 'Perpustakaan',
  aset: 'Aset Sarpras',
  tiket: 'Tiket Layanan',
  tagihan: 'Tagihan SPP',
};

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { session, getAuthHeaders } = useEduCore();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [semanticMode, setSemanticMode] = useState(false);
  const [semanticActive, setSemanticActive] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteItems, setRemoteItems] = useState<GlobalSearchResultItem[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [searching, setSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDebounced('');
      setActiveIndex(0);
      setRemoteItems([]);
      setTotalMatches(0);
      setSemanticActive(false);
      setFallbackNotice(false);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 260);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open || !session || debounced.length < 2) {
      setRemoteItems([]);
      setTotalMatches(0);
      setFallbackNotice(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const endpoint = semanticMode ? '/api/search/semantic' : '/api/search';
    fetch(`${endpoint}?q=${encodeURIComponent(debounced)}&limit=20`, {
      headers: getAuthHeaders(),
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const payload = json?.data;
        if (payload && Array.isArray(payload.items)) {
          setRemoteItems(payload.items);
          setTotalMatches(Number(payload.total || payload.items.length));
          setSemanticActive(Boolean(semanticMode && payload.semanticEnabled && !payload.fallbackUsed));
          setFallbackNotice(Boolean(semanticMode && payload.fallbackUsed));
        } else {
          setRemoteItems([]);
          setTotalMatches(0);
          setSemanticActive(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRemoteItems([]);
          setTotalMatches(0);
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, session, debounced, semanticMode, getAuthHeaders]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!session) return [];
    const q = debounced.toLowerCase();
    const results: PaletteItem[] = [];

    const roleMenus = ROLE_MENUS[session.role] || [];
    const navMatches = roleMenus
      .filter(
        (m) =>
          !q ||
          m.label.toLowerCase().includes(q) ||
          (m.group || '').toLowerCase().includes(q)
      )
      .slice(0, 5);

    for (const nav of navMatches) {
      results.push({
        id: `nav:${nav.path}`,
        group: 'Navigasi Cepat',
        title: nav.label,
        subtitle: nav.group || 'Halaman modul',
        path: nav.path,
        type: 'nav',
      });
    }

    if (q.length >= 2) {
      const perGroupCount: Partial<Record<SearchEntityType, number>> = {};
      for (const hit of remoteItems) {
        const current = perGroupCount[hit.type] || 0;
        if (current >= 4) continue;
        perGroupCount[hit.type] = current + 1;
        results.push({
          id: hit.id,
          group: TYPE_GROUP_LABEL[hit.type] || 'Lainnya',
          title: hit.title,
          subtitle: hit.subtitle,
          path: hit.url,
          type: hit.type,
        });
      }
    }

    return results;
  }, [session, debounced, remoteItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length, debounced]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length > 0 ? (prev - 1 + items.length) % items.length : 0
        );
      } else if (e.key === 'Enter') {
        if (items[activeIndex]) {
          e.preventDefault();
          navigate(items[activeIndex].path);
          onClose();
        } else if (debounced.length >= 2) {
          e.preventDefault();
          navigate(
            `/search?q=${encodeURIComponent(debounced)}${semanticMode ? '&semantic=1' : ''}`
          );
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, debounced, semanticMode, navigate, onClose]);

  if (!open) return null;

  const grouped = items.reduce<Record<string, PaletteItem[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const itemIcon = (type: PaletteItem['type']) => {
    switch (type) {
      case 'siswa':
        return User;
      case 'guru':
        return UserCheck;
      case 'berita':
        return Megaphone;
      case 'materi':
        return FileText;
      case 'buku':
        return BookOpen;
      case 'aset':
        return Package;
      case 'tiket':
        return Ticket;
      case 'tagihan':
        return Receipt;
      default:
        return Compass;
    }
  };

  let runningIndex = -1;

  const goToSearchPage = () => {
    const qParam = debounced || query.trim();
    navigate(
      `/search?q=${encodeURIComponent(qParam)}${semanticMode ? '&semantic=1' : ''}`
    );
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-start justify-center pt-[10vh] px-4 bg-neutral-950/50 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Search 2.0 SakuSekolah"
    >
      <div className="animate-scale-in w-full max-w-2xl rounded-2xl border border-border-subtle bg-surface-elevated shadow-pop overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border-subtle">
          <Search className="h-4 w-4 text-neutral-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari siswa, guru, pengumuman, materi, buku, aset, tiket, atau tagihan..."
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />
          {searching && (
            <span className="text-[11px] font-mono text-neutral-400">Mencari...</span>
          )}
          <button
            type="button"
            onClick={() => setSemanticMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              semanticMode
                ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300'
                : 'border-border-subtle bg-surface-subtle text-neutral-600 dark:text-neutral-300 hover:text-neutral-900'
            }`}
            title="Aktifkan pencarian cerdas semantik (pgvector + Gemini Embedding)"
          >
            <Sparkles className="h-3 w-3" />
            <span>Pencarian cerdas</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:bg-surface-subtle hover:text-neutral-700 dark:hover:text-neutral-200"
            aria-label="Tutup pencarian"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {semanticActive && (
          <div className="px-4 py-1.5 bg-success-50 dark:bg-success-900/20 border-b border-success-200 dark:border-success-800/40 text-[11px] text-success-700 dark:text-success-200">
            Pencarian Semantik Aktif (pgvector + Gemini Embedding 768-dim).
          </div>
        )}

        {fallbackNotice && (
          <div className="px-4 py-1.5 bg-info-50 dark:bg-info-700/20 border-b border-info-100 dark:border-info-700/40 text-[11px] text-info-700 dark:text-info-100">
            GEMINI_API_KEY atau pgvector belum aktif di environment ini; otomatis menggunakan Full-Text &amp; Trigram Search 2.0.
          </div>
        )}

        <div className="max-h-[56vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
              {debounced.length < 2
                ? 'Ketik minimal 2 karakter untuk mencari di seluruh modul SakuSekolah.'
                : `Tidak ditemukan hasil untuk "${debounced}".`}
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupItems]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  {groupName}
                </p>
                <div className="space-y-0.5">
                  {groupItems.map((item) => {
                    runningIndex += 1;
                    const currentIdx = runningIndex;
                    const active = currentIdx === activeIndex;
                    const Icon = itemIcon(item.type);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(currentIdx)}
                        onClick={() => {
                          navigate(item.path);
                          onClose();
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                          active
                            ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-400'
                            : 'text-neutral-700 dark:text-neutral-200 hover:bg-surface-subtle'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0 opacity-75" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{item.title}</p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            {item.subtitle}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-neutral-400 hidden sm:inline">
                          Enter
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border-subtle bg-surface-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
          <span>Gunakan ↑ ↓ untuk navigasi, Enter buka, ESC tutup</span>
          {debounced.length >= 2 && (
            <button
              type="button"
              onClick={goToSearchPage}
              className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              <span>
                Lihat semua hasil{totalMatches > 0 ? ` (${totalMatches})` : ''}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
