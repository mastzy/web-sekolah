import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Edit3,
  Megaphone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  CardSkeleton,
  EmptyState,
  ErrorBanner,
  InlineSpinner,
} from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import { ROLE_LABELS } from '../../lib/rbac';
import type { Announcement, UserRole } from '../../types/educore';

const ALL_ROLES: UserRole[] = [
  'super_admin',
  'guru',
  'guru_bk',
  'siswa',
  'wali_murid',
  'kepala_sekolah',
];

export function AnnouncementBanner() {
  const { session, announcements } = useEduCore();
  const location = useLocation();

  const matching = useMemo(() => {
    if (!session) return [];
    return announcements
      .filter((a) => a.is_active && a.target_roles.includes(session.role))
      .slice(0, 3);
  }, [announcements, session]);

  if (!session || location.pathname === '/pengumuman' || matching.length === 0) {
    return null;
  }

  return (
    <div className="no-print mb-6 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
          <Megaphone className="h-4 w-4 text-indigo-600 shrink-0" />
          <span>Pengumuman Sekolah ({matching.length})</span>
        </div>
        <Link
          to="/pengumuman"
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 whitespace-nowrap"
        >
          <span>Lihat Semua</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {matching.map((item) => (
          <div
            key={item.id}
            className="rounded-lg border border-indigo-100 bg-white px-3.5 py-2.5"
          >
            <p className="text-xs font-semibold text-slate-900 truncate">
              {item.title}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-2">
              {item.content}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ManagePengumumanPage() {
  const {
    announcements,
    profiles,
    dataLoading,
    dataError,
    refreshLiveData,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    notify,
  } = useEduCore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [targetRoles, setTargetRoles] = useState<UserRole[]>(ALL_ROLES);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setTargetRoles(ALL_ROLES);
    setIsActive(true);
  };

  const handleStartEdit = (ann: Announcement) => {
    setEditingId(ann.id);
    setTitle(ann.title);
    setContent(ann.content);
    setTargetRoles(ann.target_roles);
    setIsActive(ann.is_active);
  };

  const toggleRole = (role: UserRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      notify('Judul dan isi pengumuman wajib diisi.', 'error');
      return;
    }
    if (targetRoles.length === 0) {
      notify('Pilih minimal 1 role penerima pengumuman.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        target_roles: targetRoles,
        is_active: isActive,
      };
      if (editingId) {
        await updateAnnouncement(editingId, payload);
      } else {
        await createAnnouncement(payload);
      }
      resetForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Pengumuman Sekolah"
      subtitle="Terbitkan pengumuman resmi sekolah dengan target role spesifik dan kontrol status aktif/nonaktif."
    >
      <div className="space-y-6">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? 'Edit Pengumuman' : 'Buat Pengumuman Baru'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Pengumuman
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Jadwal Pembagian Rapor Semester Ganjil"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Isi Pengumuman
              </label>
              <textarea
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Tuliskan informasi lengkap untuk warga sekolah..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Target Penerima
                </label>
                <button
                  type="button"
                  onClick={() => setTargetRoles(ALL_ROLES)}
                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                >
                  Pilih Semua Role
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_ROLES.map((role) => (
                  <label
                    key={role}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={targetRoles.includes(role)}
                      onChange={() => toggleRole(role)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="truncate">{ROLE_LABELS[role]}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Aktifkan sekarang (tampil di banner dashboard role target)</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? <InlineSpinner /> : <Plus className="h-4 w-4" />}
              <span>
                {saving
                  ? 'Menyimpan...'
                  : editingId
                    ? 'Simpan Perubahan'
                    : 'Terbitkan Pengumuman'}
              </span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3.5">
            {dataLoading && announcements.length === 0 ? (
              <CardSkeleton count={3} />
            ) : announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="Belum ada pengumuman"
                description="Buat pengumuman pertama di formulir kiri agar tampil di dashboard seluruh role target."
              />
            ) : (
              announcements.map((ann) => {
                const author = profiles.find((p) => p.id === ann.published_by);
                return (
                  <div
                    key={ann.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded border font-medium ${
                              ann.is_active
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {ann.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {new Date(ann.created_at).toLocaleDateString('id-ID')}
                          </span>
                          {author && (
                            <span className="text-slate-500">· {author.full_name}</span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                          {ann.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateAnnouncement(ann.id, { is_active: !ann.is_active })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {ann.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(ann)}
                          title="Edit"
                          className="p-1.5 rounded-lg border border-slate-200 text-indigo-600 hover:bg-indigo-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(ann)}
                          title="Hapus"
                          className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {ann.content}
                    </p>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {ann.target_roles.map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-medium text-slate-700"
                        >
                          {ROLE_LABELS[r]}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Hapus Pengumuman?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Pengumuman <strong>{confirmDelete.title}</strong> akan dihapus permanen.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await deleteAnnouncement(confirmDelete.id);
                    if (editingId === confirmDelete.id) resetForm();
                    setConfirmDelete(null);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'Gagal menghapus pengumuman.',
                      'error'
                    );
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export function AllPengumumanPage() {
  const { session, announcements, profiles, dataLoading, dataError, refreshLiveData } =
    useEduCore();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!session) return [];
    const q = query.trim().toLowerCase();
    return announcements.filter((a) => {
      if (!a.is_active || !a.target_roles.includes(session.role)) return false;
      if (q) {
        return (
          a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [announcements, session, query]);

  return (
    <DashboardLayout
      title="Papan Pengumuman Sekolah"
      subtitle="Seluruh pengumuman resmi aktif yang ditujukan untuk peran Anda."
    >
      <div className="space-y-5">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul atau isi pengumuman..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          {(session?.role === 'kepala_sekolah' || session?.role === 'super_admin') && (
            <Link
              to={
                session.role === 'kepala_sekolah'
                  ? '/dashboard/kepsek/pengumuman'
                  : '/dashboard/admin/pengumuman'
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Kelola Pengumuman</span>
            </Link>
          )}
        </div>

        {dataLoading && announcements.length === 0 ? (
          <CardSkeleton count={3} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title="Belum ada pengumuman aktif"
            description="Pengumuman terbaru dari Kepala Sekolah atau Tata Usaha akan tampil di sini."
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((ann) => {
              const author = profiles.find((p) => p.id === ann.published_by);
              return (
                <article
                  key={ann.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-indigo-700">
                      Diterbitkan oleh {author?.full_name || 'Pimpinan Sekolah'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {new Date(ann.created_at).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900">{ann.title}</h2>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {ann.content}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
