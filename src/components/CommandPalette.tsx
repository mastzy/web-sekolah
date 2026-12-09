import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Compass,
  Receipt,
  Search,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import { ROLE_MENUS } from '../lib/rbac';

interface SearchResultItem {
  id: string;
  group: 'Navigasi' | 'Siswa' | 'Tagihan' | 'Tiket' | 'Perpustakaan';
  title: string;
  subtitle: string;
  path: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const {
    session,
    profiles,
    students,
    classes,
    invoices,
    tickets,
    libraryBooks,
    getAuthHeaders,
  } = useEduCore();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteResults, setRemoteResults] = useState<{
    students: Array<{ id: string; full_name: string; nisn: string | null }>;
    invoices: Array<{
      id: string;
      receipt_code: string | null;
      period_month: number;
      period_year: number;
      status: string;
      amount: number;
    }>;
    tickets: Array<{
      id: string;
      title: string;
      ticket_type: string;
      status: string;
      urgency: string;
    }>;
    books: Array<{
      id: string;
      title: string;
      author: string | null;
      category: string | null;
    }>;
  } | null>(null);
  const [searching, setSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDebounced('');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open || !session || debounced.length < 2) {
      setRemoteResults(null);
      return;
    }
    if (session.isDemo) {
      setRemoteResults(null);
      return;
    }

    let cancelled = false;
    setSearching(true);
    fetch(`/api/search?q=${encodeURIComponent(debounced)}`, {
      headers: getAuthHeaders(),
    })
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.data) {
          setRemoteResults(json.data);
        }
      })
      .catch(() => {
        if (!cancelled) setRemoteResults(null);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, session, debounced, getAuthHeaders]);

  const items = useMemo<SearchResultItem[]>(() => {
    if (!session) return [];
    const q = debounced.toLowerCase();
    const results: SearchResultItem[] = [];

    const roleMenus = ROLE_MENUS[session.role] || [];
    const navMatches = roleMenus
      .filter((m) => !q || m.label.toLowerCase().includes(q) || (m.group || '').toLowerCase().includes(q))
      .slice(0, 5);

    for (const nav of navMatches) {
      results.push({
        id: `nav:${nav.path}`,
        group: 'Navigasi',
        title: nav.label,
        subtitle: nav.group || 'Halaman modul',
        path: nav.path,
      });
    }

    if (q.length < 2) {
      return results;
    }

    const canSeeStudents = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(
      session.role
    );
    const canSeeInvoices = session.role === 'super_admin';
    const canSeeTickets = ['super_admin', 'guru_bk', 'kepala_sekolah'].includes(session.role);
    const libNav = roleMenus.find((m) => m.path.endsWith('/perpustakaan'));

    if (!session.isDemo && remoteResults) {
      if (canSeeStudents) {
        const studentPath =
          session.role === 'super_admin'
            ? '/dashboard/admin/master'
            : session.role === 'guru'
              ? '/dashboard/guru/presensi'
              : session.role === 'guru_bk'
                ? '/dashboard/bk/disiplin'
                : '/dashboard/kepsek/disiplin';
        for (const s of remoteResults.students.slice(0, 5)) {
          results.push({
            id: `stu:${s.id}`,
            group: 'Siswa',
            title: s.full_name,
            subtitle: `NISN ${s.nisn || '-'}`,
            path: studentPath,
          });
        }
      }
      if (canSeeInvoices) {
        for (const inv of remoteResults.invoices.slice(0, 5)) {
          results.push({
            id: `inv:${inv.id}`,
            group: 'Tagihan',
            title: inv.receipt_code || `SPP ${inv.period_month}/${inv.period_year}`,
            subtitle: `Rp${inv.amount.toLocaleString('id-ID')} · ${inv.status}`,
            path: `/dashboard/admin/keuangan/${inv.id}`,
          });
        }
      }
      if (canSeeTickets) {
        for (const tkt of remoteResults.tickets.slice(0, 5)) {
          const tPath =
            session.role === 'guru_bk'
              ? '/dashboard/bk/tiket'
              : session.role === 'super_admin'
                ? '/dashboard/admin/tiket-sarpras'
                : '/dashboard/kepsek';
          results.push({
            id: `tkt:${tkt.id}`,
            group: 'Tiket',
            title: tkt.title,
            subtitle: `${tkt.ticket_type.toUpperCase()} · ${tkt.urgency}`,
            path: tPath,
          });
        }
      }
      if (libNav) {
        for (const b of remoteResults.books.slice(0, 5)) {
          results.push({
            id: `book:${b.id}`,
            group: 'Perpustakaan',
            title: b.title,
            subtitle: `${b.author || 'Anonim'} · ${b.category || 'Umum'}`,
            path: libNav.path,
          });
        }
      }
      return results;
    }

    // Local / Demo Search
    if (canSeeStudents) {
      const studentPath =
        session.role === 'super_admin'
          ? '/dashboard/admin/master'
          : session.role === 'guru'
            ? '/dashboard/guru/presensi'
            : session.role === 'guru_bk'
              ? '/dashboard/bk/disiplin'
              : '/dashboard/kepsek/disiplin';
      const matchingStu = students
        .map((s) => {
          const p = profiles.find((pr) => pr.id === s.profile_id);
          const cls = classes.find((c) => c.id === s.class_id);
          return { s, p, cls };
        })
        .filter(
          ({ p, cls }) =>
            p &&
            (p.full_name.toLowerCase().includes(q) ||
              (p.nisn || '').toLowerCase().includes(q) ||
              (cls?.name || '').toLowerCase().includes(q))
        )
        .slice(0, 5);
      for (const { s, p, cls } of matchingStu) {
        results.push({
          id: `stu:${s.id}`,
          group: 'Siswa',
          title: p!.full_name,
          subtitle: `NISN ${p!.nisn || '-'} · ${cls?.name || '-'}`,
          path: studentPath,
        });
      }
    }

    if (canSeeInvoices) {
      const matchingInv = invoices
        .filter(
          (i) =>
            (i.receipt_code || '').toLowerCase().includes(q) ||
            `${i.period_month}/${i.period_year}`.includes(q) ||
            i.status.toLowerCase().includes(q)
        )
        .slice(0, 5);
      for (const inv of matchingInv) {
        results.push({
          id: `inv:${inv.id}`,
          group: 'Tagihan',
          title: inv.receipt_code || `SPP ${inv.period_month}/${inv.period_year}`,
          subtitle: `Rp${inv.amount.toLocaleString('id-ID')} · ${inv.status}`,
          path: `/dashboard/admin/keuangan/${inv.id}`,
        });
      }
    }

    if (canSeeTickets) {
      const tPath =
        session.role === 'guru_bk'
          ? '/dashboard/bk/tiket'
          : session.role === 'super_admin'
            ? '/dashboard/admin/tiket-sarpras'
            : '/dashboard/kepsek';
      const matchingTkt = tickets
        .filter((t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
        .slice(0, 5);
      for (const t of matchingTkt) {
        results.push({
          id: `tkt:${t.id}`,
          group: 'Tiket',
          title: t.title,
          subtitle: `${t.ticket_type.toUpperCase()} · ${t.urgency} · ${t.status}`,
          path: tPath,
        });
      }
    }

    if (libNav) {
      const matchingBooks = libraryBooks
        .filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            (b.author || '').toLowerCase().includes(q) ||
            (b.category || '').toLowerCase().includes(q)
        )
        .slice(0, 5);
      for (const b of matchingBooks) {
        results.push({
          id: `book:${b.id}`,
          group: 'Perpustakaan',
          title: b.title,
          subtitle: `${b.author || 'Anonim'} · Tersedia ${b.available_copies}/${b.total_copies}`,
          path: libNav.path,
        });
      }
    }

    return results;
  }, [session, debounced, remoteResults, students, profiles, classes, invoices, tickets, libraryBooks]);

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
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        navigate(items[activeIndex].path);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, navigate, onClose]);

  if (!open) return null;

  const grouped = items.reduce<Record<string, SearchResultItem[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const groupIcon = (group: SearchResultItem['group']) => {
    switch (group) {
      case 'Siswa':
        return User;
      case 'Tagihan':
        return Receipt;
      case 'Tiket':
        return Ticket;
      case 'Perpustakaan':
        return BookOpen;
      default:
        return Compass;
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-neutral-950/50 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat EduCore SIM"
    >
      <div className="animate-scale-in w-full max-w-xl rounded-2xl border border-border-subtle bg-surface-elevated shadow-pop overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border-subtle">
          <Search className="h-4 w-4 text-neutral-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari menu, siswa, kode kuitansi, tiket, atau buku..."
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />
          {searching && (
            <span className="text-[11px] font-mono text-neutral-400">Mencari...</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:bg-surface-subtle hover:text-neutral-700 dark:hover:text-neutral-200"
            aria-label="Tutup pencarian"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500">
              Tidak ditemukan hasil untuk &ldquo;{debounced}&rdquo;.
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupItems]) => {
              const Icon = groupIcon(groupName as SearchResultItem['group']);
              return (
                <div key={groupName} className="mb-2 last:mb-0">
                  <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {groupName}
                  </p>
                  <div className="space-y-0.5">
                    {groupItems.map((item) => {
                      runningIndex += 1;
                      const currentIdx = runningIndex;
                      const active = currentIdx === activeIndex;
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
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border-subtle bg-surface-subtle flex items-center justify-between text-[11px] text-neutral-500">
          <span>Gunakan ↑ ↓ untuk navigasi, Enter untuk buka</span>
          <span className="font-mono">ESC tutup</span>
        </div>
      </div>
    </div>
  );
}
