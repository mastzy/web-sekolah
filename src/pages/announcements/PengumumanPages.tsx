import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Edit3,
  Languages,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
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
  const { session, announcements, locale, getLocalizedText } = useEduCore();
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
    <div className="no-print mb-6 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/40 p-4">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900 dark:text-indigo-100">
          <Megaphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span>
            {locale === 'en' ? `School Announcements (${matching.length})` : `Pengumuman Sekolah (${matching.length})`}
          </span>
        </div>
        <Link
          to="/pengumuman"
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-indigo-100 whitespace-nowrap"
        >
          <span>{locale === 'en' ? 'View All' : 'Lihat Semua'}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {matching.map((item) => {
          const loc = getLocalizedText('announcement', item.id, item.title, item.content);
          return (
            <div
              key={item.id}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate" title={loc.title}>
                {loc.title}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                {loc.content}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ManagePengumumanPage() {
  const {
    announcements,
    profiles,
    contentTranslations,
    dataLoading,
    dataError,
    refreshLiveData,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    saveContentTranslation,
    generateAiTranslationDraft,
    notify,
  } = useEduCore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'id' | 'en'>('id');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [enTitle, setEnTitle] = useState('');
  const [enContent, setEnContent] = useState('');
  const [enStatus, setEnStatus] = useState<'draft' | 'published'>('draft');
  const [translatingAi, setTranslatingAi] = useState(false);
  const [targetRoles, setTargetRoles] = useState<UserRole[]>(ALL_ROLES);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setEditorTab('id');
    setTitle('');
    setContent('');
    setEnTitle('');
    setEnContent('');
    setEnStatus('draft');
    setTargetRoles(ALL_ROLES);
    setIsActive(true);
  };

  const handleStartEdit = (ann: Announcement) => {
    setEditingId(ann.id);
    setEditorTab('id');
    setTitle(ann.title);
    setContent(ann.content);
    const existingEn = contentTranslations.find(
      (t) => t.entity_type === 'announcement' && t.entity_id === ann.id && t.locale === 'en'
    );
    setEnTitle(existingEn?.title || '');
    setEnContent(existingEn?.content || '');
    setEnStatus(existingEn?.status || 'draft');
    setTargetRoles(ann.target_roles);
    setIsActive(ann.is_active);
  };

  const toggleRole = (role: UserRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleAiTranslate = async () => {
    if (!title.trim() || !content.trim()) {
      notify('Isi judul dan konten Bahasa Indonesia terlebih dahulu sebelum menerjemahkan.', 'warning');
      return;
    }
    setTranslatingAi(true);
    try {
      const draft = await generateAiTranslationDraft({
        entity_type: 'announcement',
        entity_id: editingId || undefined,
        title: title.trim(),
        content: content.trim(),
        target_locale: 'en',
        save_draft: Boolean(editingId),
      });
      setEnTitle(draft.title || '');
      setEnContent(draft.content || '');
      setEnStatus(draft.status);
      setEditorTab('en');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menerjemahkan konten dengan AI.', 'error');
    } finally {
      setTranslatingAi(false);
    }
  };

  const handleSaveEnOnly = async (nextStatus: 'draft' | 'published') => {
    if (!editingId) {
      notify('Simpan pengumuman Bahasa Indonesia terlebih dahulu atau klik Terbitkan Pengumuman.', 'warning');
      return;
    }
    if (!enTitle.trim() || !enContent.trim()) {
      notify('Judul dan isi terjemahan English wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveContentTranslation({
        entity_type: 'announcement',
        entity_id: editingId,
        locale: 'en',
        title: enTitle.trim(),
        content: enContent.trim(),
        status: nextStatus,
      });
      setEnStatus(saved.status);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan terjemahan English.', 'error');
    } finally {
      setSaving(false);
    }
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
      const savedAnn = editingId
        ? await updateAnnouncement(editingId, payload)
        : await createAnnouncement(payload);

      if (enTitle.trim() && enContent.trim()) {
        await saveContentTranslation({
          entity_type: 'announcement',
          entity_id: savedAnn.id,
          locale: 'en',
          title: enTitle.trim(),
          content: enContent.trim(),
          status: enStatus,
        });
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
      subtitle="Terbitkan pengumuman resmi sekolah dengan target role spesifik, status aktif/nonaktif, dan versi bahasa Inggris opsional."
      backTo={useRoleDashboardPath()}
    >
      <div className="space-y-6">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Pengumuman' : 'Buat Pengumuman Baru'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
              <div className="inline-flex rounded-lg bg-surface-muted p-0.5">
                <button
                  type="button"
                  onClick={() => setEditorTab('id')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    editorTab === 'id'
                      ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Bahasa Indonesia (ID)
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('en')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    editorTab === 'en'
                      ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Languages className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>English (Opsional)</span>
                </button>
              </div>

              <button
                type="button"
                disabled={translatingAi}
                onClick={() => void handleAiTranslate()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60"
              >
                {translatingAi ? <InlineSpinner className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                <span>Terjemahkan dengan AI</span>
              </button>
            </div>

            {editorTab === 'id' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Judul Pengumuman
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Jadwal Pembagian Rapor Semester Ganjil"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Isi Pengumuman
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Tuliskan informasi lengkap untuk warga sekolah..."
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-lg border border-indigo-100 dark:border-indigo-800/50 bg-indigo-50/40 dark:bg-indigo-950/40 p-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-indigo-900 dark:text-indigo-100">
                    Versi Bahasa Inggris ({enStatus === 'published' ? 'Published' : 'Draft'})
                  </span>
                  <select
                    value={enStatus}
                    onChange={(e) => setEnStatus(e.target.value as 'draft' | 'published')}
                    className="rounded border border-indigo-200 dark:border-indigo-800/60 bg-surface-card px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    <option value="draft">Draft (Belum Tayang)</option>
                    <option value="published">Published (Tayang saat EN aktif)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    English Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={enTitle}
                    onChange={(e) => setEnTitle(e.target.value)}
                    placeholder="English announcement title..."
                    className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    English Content (Optional)
                  </label>
                  <textarea
                    rows={4}
                    value={enContent}
                    onChange={(e) => setEnContent(e.target.value)}
                    placeholder="Review AI draft or write English translation..."
                    className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {editingId && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveEnOnly('draft')}
                      className="px-2.5 py-1 rounded-lg border border-border-subtle bg-surface-card text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
                    >
                      Simpan Draft EN
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveEnOnly('published')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700"
                    >
                      Review & Terbitkan EN
                    </button>
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Target Penerima
                </label>
                <button
                  type="button"
                  onClick={() => setTargetRoles(ALL_ROLES)}
                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Pilih Semua Role
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_ROLES.map((role) => (
                  <label
                    key={role}
                    className="flex items-center gap-2 rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-surface-muted"
                  >
                    <input
                      type="checkbox"
                      checked={targetRoles.includes(role)}
                      onChange={() => toggleRole(role)}
                      className="rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
                    />
                    <span className="truncate">{ROLE_LABELS[role]}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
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
                const enTrans = contentTranslations.find(
                  (t) => t.entity_type === 'announcement' && t.entity_id === ann.id && t.locale === 'en'
                );
                return (
                  <div
                    key={ann.id}
                    className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded border font-medium ${
                              ann.is_active
                                ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'border-border-subtle bg-surface-muted text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {ann.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                          {enTrans && (
                            <span
                              className={`px-2 py-0.5 rounded border font-medium ${
                                enTrans.status === 'published'
                                  ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                                  : 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              EN: {enTrans.status === 'published' ? 'Published' : 'Draft'}
                            </span>
                          )}
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {new Date(ann.created_at).toLocaleDateString('id-ID')}
                          </span>
                          {author && (
                            <span className="text-slate-500 dark:text-slate-400">· {author.full_name}</span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          {ann.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateAnnouncement(ann.id, { is_active: !ann.is_active })
                          }
                          className="px-2.5 py-1 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
                        >
                          {ann.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(ann)}
                          title="Edit"
                          className="p-1.5 rounded-lg border border-border-subtle text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(ann)}
                          title="Hapus"
                          className="p-1.5 rounded-lg border border-border-subtle text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {ann.content}
                    </p>

                    <div className="pt-2 border-t border-border-subtle flex flex-wrap gap-1.5">
                      {ann.target_roles.map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded bg-surface-muted text-[11px] font-medium text-slate-700 dark:text-slate-200"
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
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Hapus Pengumuman?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Pengumuman <strong>{confirmDelete.title}</strong> akan dihapus permanen.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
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
  const {
    session,
    announcements,
    profiles,
    locale,
    getLocalizedText,
    dataLoading,
    dataError,
    refreshLiveData,
  } = useEduCore();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!session) return [];
    const q = query.trim().toLowerCase();
    return announcements.filter((a) => {
      if (!a.is_active || !a.target_roles.includes(session.role)) return false;
      const loc = getLocalizedText('announcement', a.id, a.title, a.content);
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          a.content.toLowerCase().includes(q) ||
          loc.title.toLowerCase().includes(q) ||
          loc.content.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [announcements, session, query, getLocalizedText]);

  return (
    <DashboardLayout
      title={locale === 'en' ? 'School Announcement Board' : 'Papan Pengumuman Sekolah'}
      subtitle={
        locale === 'en'
          ? 'Official active announcements addressed to your role (EN translation shown when published).'
          : 'Seluruh pengumuman resmi aktif yang ditujukan untuk peran Anda.'
      }
      backTo={useRoleDashboardPath()}
    >
      <div className="space-y-5">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        <div className="bg-surface-card border border-border-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                locale === 'en'
                  ? 'Search announcement title or content...'
                  : 'Cari judul atau isi pengumuman...'
              }
              className="w-full rounded-lg border border-border-subtle pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
              <span>{locale === 'en' ? 'Manage Announcements' : 'Kelola Pengumuman'}</span>
            </Link>
          )}
        </div>

        {dataLoading && announcements.length === 0 ? (
          <CardSkeleton count={3} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title={locale === 'en' ? 'No active announcements' : 'Belum ada pengumuman aktif'}
            description={
              locale === 'en'
                ? 'Latest official announcements from the Principal or Admin will appear here.'
                : 'Pengumuman terbaru dari Kepala Sekolah atau Tata Usaha akan tampil di sini.'
            }
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((ann) => {
              const author = profiles.find((p) => p.id === ann.published_by);
              const loc = getLocalizedText('announcement', ann.id, ann.title, ann.content);
              return (
                <article
                  key={ann.id}
                  className="bg-surface-card border border-border-subtle rounded-xl p-6 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-indigo-700 dark:text-indigo-300">
                        {locale === 'en' ? 'Published by' : 'Diterbitkan oleh'}{' '}
                        {author?.full_name || 'Pimpinan Sekolah'}
                      </span>
                      {loc.isTranslated && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                          EN
                        </span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums">
                      {new Date(ann.created_at).toLocaleDateString(
                        locale === 'en' ? 'en-US' : 'id-ID',
                        {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        }
                      )}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{loc.title}</h2>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {loc.content}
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
