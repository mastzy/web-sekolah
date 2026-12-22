import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  FileUp,
  Languages,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  CardSkeleton,
  EmptyState,
  ErrorBanner,
  InlineSpinner,
  TableSkeleton,
} from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import type { Assignment, Material } from '../../types/educore';

function MaterialAttachmentButton({
  fileKey,
  getAuthHeaders,
}: {
  fileKey: string;
  getAuthHeaders: () => Record<string, string>;
}) {
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    setOpening(true);
    try {
      const resp = await fetch(
        `/api/upload/signed-get?key=${encodeURIComponent(fileKey)}`,
        { headers: getAuthHeaders() }
      );
      const json = await resp.json();
      if (resp.ok && json.viewUrl) {
        const a = document.createElement('a');
        a.href = json.viewUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
    } finally {
      setOpening(false);
    }
  };

  return (
    <button
      type="button"
      disabled={opening}
      onClick={handleOpen}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50"
    >
      {opening ? <InlineSpinner className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
      <span>{opening ? 'Membuka...' : 'Unduh Berkas Materi'}</span>
    </button>
  );
}

export function GuruMateriPage() {
  const {
    session,
    classes,
    materials,
    assignments,
    contentTranslations,
    dataLoading,
    dataError,
    refreshLiveData,
    getAuthHeaders,
    createMaterial,
    updateMaterial,
    deleteMaterial,
    saveContentTranslation,
    generateAiTranslationDraft,
    notify,
  } = useEduCore();

  const [searchParams] = useSearchParams();
  const [filterClassId, setFilterClassId] = useState('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'id' | 'en'>('id');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [subject, setSubject] = useState('Matematika Wajib');
  const [title, setTitle] = useState(() => searchParams.get('draftTitle') || '');
  const [description, setDescription] = useState(() => searchParams.get('draftContent') || '');
  const [enTitle, setEnTitle] = useState('');
  const [enDescription, setEnDescription] = useState('');
  const [enStatus, setEnStatus] = useState<'draft' | 'published'>('draft');
  const [translatingAi, setTranslatingAi] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Material | null>(null);

  useEffect(() => {
    if (!classId && classes[0]) setClassId(classes[0].id);
  }, [classes, classId]);

  const visibleMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (
        session?.role === 'guru' &&
        m.created_by !== session.id &&
        filterClassId === 'all'
      ) {
        return true;
      }
      if (filterClassId !== 'all' && m.class_id !== filterClassId) return false;
      return true;
    });
  }, [materials, session, filterClassId]);

  const resetForm = () => {
    setEditingId(null);
    setEditorTab('id');
    setTitle('');
    setDescription('');
    setEnTitle('');
    setEnDescription('');
    setEnStatus('draft');
    setLinkUrl('');
    setFile(null);
  };

  const handleStartEdit = (m: Material) => {
    setEditingId(m.id);
    setEditorTab('id');
    setClassId(m.class_id);
    setSubject(m.subject);
    setTitle(m.title);
    setDescription(m.description || '');
    const existingEn = contentTranslations.find(
      (t) => t.entity_type === 'material' && t.entity_id === m.id && t.locale === 'en'
    );
    setEnTitle(existingEn?.title || '');
    setEnDescription(existingEn?.content || '');
    setEnStatus(existingEn?.status || 'draft');
    setLinkUrl(m.link_url || '');
    setFile(null);
  };

  const handleAiTranslate = async () => {
    if (!title.trim()) {
      notify('Isi judul materi Bahasa Indonesia terlebih dahulu.', 'warning');
      return;
    }
    setTranslatingAi(true);
    try {
      const draft = await generateAiTranslationDraft({
        entity_type: 'material',
        entity_id: editingId || undefined,
        title: title.trim(),
        content: description.trim() || title.trim(),
        target_locale: 'en',
        save_draft: Boolean(editingId),
      });
      setEnTitle(draft.title || '');
      setEnDescription(draft.content || '');
      setEnStatus(draft.status);
      setEditorTab('en');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menerjemahkan materi dengan AI.', 'error');
    } finally {
      setTranslatingAi(false);
    }
  };

  const handleFileChange = (selected: File | undefined) => {
    if (!selected) {
      setFile(null);
      return;
    }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(selected.type)) {
      notify('Format berkas materi harus PDF, JPEG, PNG, atau WEBP.', 'error');
      return;
    }
    if (selected.size > 2 * 1024 * 1024) {
      notify('Ukuran berkas maksimum adalah 2 MB.', 'error');
      return;
    }
    setFile(selected);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || !subject.trim() || !title.trim()) {
      notify('Kelas, mata pelajaran, dan judul materi wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        class_id: classId,
        subject: subject.trim(),
        title: title.trim(),
        description: description.trim() || null,
        link_url: linkUrl.trim() || null,
        file,
      };
      const savedMat = editingId
        ? await updateMaterial(editingId, payload)
        : await createMaterial(payload);

      if (enTitle.trim()) {
        await saveContentTranslation({
          entity_type: 'material',
          entity_id: savedMat.id,
          locale: 'en',
          title: enTitle.trim(),
          content: enDescription.trim() || enTitle.trim(),
          status: enStatus,
        });
      }
      resetForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan materi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="E-Materi & Tugas Kelas"
      subtitle="Bagikan modul ajar, tautan sumber belajar, atau berkas PDF/gambar ke siswa, lalu kelola tugas per materi."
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
                {editingId ? 'Edit Materi Ajar' : 'Unggah / Tambah Materi Baru'}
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Kelas Target
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Mata Pelajaran
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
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
                    Judul Materi
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Modul Bab 4 Trigonometri Dasar"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Ringkasan / Deskripsi (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Jelaskan pokok bahasan atau petunjuk membaca..."
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-lg border border-indigo-100 dark:border-indigo-800/50 bg-indigo-50/40 dark:bg-indigo-950/40 p-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-indigo-900 dark:text-indigo-100">
                    English Version ({enStatus === 'published' ? 'Published' : 'Draft'})
                  </span>
                  <select
                    value={enStatus}
                    onChange={(e) => setEnStatus(e.target.value as 'draft' | 'published')}
                    className="rounded border border-indigo-200 dark:border-indigo-800/60 bg-surface-card px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Material Title (EN)
                  </label>
                  <input
                    type="text"
                    value={enTitle}
                    onChange={(e) => setEnTitle(e.target.value)}
                    placeholder="English material title..."
                    className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Summary / Description (EN)
                  </label>
                  <textarea
                    rows={3}
                    value={enDescription}
                    onChange={(e) => setEnDescription(e.target.value)}
                    placeholder="English summary..."
                    className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Tautan Referensi URL (Opsional)
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://buku.kemdikbud.go.id/..."
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Berkas PDF / Gambar ke R2 (Opsional, ≤ 2 MB)
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-muted px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-surface-muted cursor-pointer">
                <FileUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate">
                  {file ? file.name : 'Pilih berkas PDF, PNG, JPG, atau WEBP'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleFileChange(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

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
                    ? 'Simpan Perubahan Materi'
                    : 'Publikasikan Materi'}
              </span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-surface-card border border-border-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Daftar Materi ({visibleMaterials.length})
                </span>
              </div>
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs"
              >
                <option value="all">Semua Kelas</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name}
                  </option>
                ))}
              </select>
            </div>

            {dataLoading && materials.length === 0 ? (
              <CardSkeleton count={3} />
            ) : visibleMaterials.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="Belum ada materi ajar"
                description="Gunakan formulir di sebelah kiri untuk mengunggah modul PDF atau tautan belajar."
              />
            ) : (
              <div className="space-y-3.5">
                {visibleMaterials.map((m) => {
                  const cls = classes.find((c) => c.id === m.class_id);
                  const taskCount = assignments.filter(
                    (a) => a.material_id === m.id
                  ).length;

                  return (
                    <div
                      key={m.id}
                      className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                              {m.subject}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Kelas {cls?.name || '-'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {new Date(m.created_at).toLocaleDateString('id-ID')}
                            </span>
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                            {m.title}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(m)}
                            title="Edit materi"
                            className="p-1.5 rounded-lg border border-border-subtle text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(m)}
                            title="Hapus materi"
                            className="p-1.5 rounded-lg border border-border-subtle text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {m.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {m.description}
                        </p>
                      )}

                      <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {m.link_url && (
                            <a
                              href={m.link_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-surface-muted"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Buka Tautan</span>
                            </a>
                          )}
                          {m.file_key && (
                            <MaterialAttachmentButton
                              fileKey={m.file_key}
                              getAuthHeaders={getAuthHeaders}
                            />
                          )}
                        </div>

                        <Link
                          to={`/dashboard/guru/materi/${m.id}/tugas`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          <span>Kelola Tugas ({taskCount})</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Hapus Materi Ajar?</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Materi <strong>{confirmDelete.title}</strong> beserta tugas terkait akan dihapus.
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
                    await deleteMaterial(confirmDelete.id);
                    if (editingId === confirmDelete.id) resetForm();
                    setConfirmDelete(null);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'Gagal menghapus materi.',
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

export function GuruTugasPage() {
  const { materialId } = useParams<{ materialId: string }>();
  const {
    materials,
    classes,
    students,
    profiles,
    assignments,
    assignmentSubmissions,
    dataLoading,
    createAssignment,
    deleteAssignment,
    notify,
  } = useEduCore();

  const material = materials.find((m) => m.id === materialId) || null;
  const cls = classes.find((c) => c.id === material?.class_id);

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const materialAssignments = useMemo(
    () => assignments.filter((a) => a.material_id === materialId),
    [assignments, materialId]
  );

  const [selectedAssignmentId, setSelectedAssignmentId] = useState(
    materialAssignments[0]?.id || ''
  );

  useEffect(() => {
    if (
      materialAssignments.length > 0 &&
      !materialAssignments.some((a) => a.id === selectedAssignmentId)
    ) {
      setSelectedAssignmentId(materialAssignments[0].id);
    }
  }, [materialAssignments, selectedAssignmentId]);

  const activeAssignment =
    materialAssignments.find((a) => a.id === selectedAssignmentId) ||
    materialAssignments[0] ||
    null;

  const classStudents = useMemo(() => {
    if (!material) return [];
    return students
      .filter((s) => s.class_id === material.class_id && s.is_active)
      .map((s) => {
        const prof = profiles.find((p) => p.id === s.profile_id);
        return {
          ...s,
          full_name: prof?.full_name || 'Siswa',
          nisn: prof?.nisn || '-',
        };
      });
  }, [students, profiles, material]);

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!material || !title.trim() || !instructions.trim()) {
      notify('Judul dan instruksi tugas wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await createAssignment({
        material_id: material.id,
        class_id: material.class_id,
        subject: material.subject,
        title: title.trim(),
        instructions: instructions.trim(),
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
      });
      setTitle('');
      setInstructions('');
      setDueDate('');
      setSelectedAssignmentId(created.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat tugas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!material) {
    return (
      <DashboardLayout title="Kelola Tugas Materi">
        <EmptyState
          title="Materi tidak ditemukan"
          description="Pastikan materi masih terdaftar pada daftar e-materi guru."
        />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={`Tugas · ${material.title}`}
      subtitle={`Kelas ${cls?.name || '-'} · Mata Pelajaran ${material.subject}`}
    >
      <div className="space-y-6">
        <Link
          to="/dashboard/guru/materi"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Daftar Materi</span>
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateAssignment}
            className="lg:col-span-5 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Buat Tugas Baru untuk Materi Ini
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Judul Tugas
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Latihan Soal Hal. 45"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Instruksi Pengerjaan
              </label>
              <textarea
                rows={4}
                required
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Jelaskan langkah pengerjaan tugas dan format pengumpulan..."
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Tenggat Waktu (Opsional)
              </label>
              <input
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? <InlineSpinner /> : <Plus className="h-4 w-4" />}
              <span>{saving ? 'Menyimpan...' : 'Publikasikan Tugas'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-5">
            <div className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Daftar Tugas ({materialAssignments.length})
              </h2>
              {materialAssignments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Belum ada tugas untuk materi ini. Buat tugas pertama di panel kiri.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {materialAssignments.map((asg) => {
                    const selected = activeAssignment?.id === asg.id;
                    const submittedCount = assignmentSubmissions.filter(
                      (s) => s.assignment_id === asg.id && s.status === 'submitted'
                    ).length;

                    return (
                      <div
                        key={asg.id}
                        className={`rounded-lg border p-3.5 transition-colors ${
                          selected
                            ? 'border-indigo-300 dark:border-indigo-700/70 bg-indigo-50/40 dark:bg-indigo-950/40'
                            : 'border-border-subtle bg-surface-card'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedAssignmentId(asg.id)}
                            className="text-left flex-1"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {asg.title}
                            </p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                              {asg.instructions}
                            </p>
                            <p className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {submittedCount}/{classStudents.length} siswa mengumpulkan
                              {asg.due_date
                                ? ` · Batas ${new Date(asg.due_date).toLocaleString('id-ID')}`
                                : ''}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAssignment(asg.id)}
                            title="Hapus tugas"
                            className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {activeAssignment && (
              <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-border-subtle bg-surface-muted">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Status Pengumpulan Siswa — {activeAssignment.title}
                  </h3>
                </div>
                {dataLoading ? (
                  <TableSkeleton rows={4} cols={4} />
                ) : classStudents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada siswa aktif di kelas ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-4">Siswa</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4">Waktu Kumpul</th>
                          <th className="py-2.5 px-4">Catatan Siswa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle text-xs">
                        {classStudents.map((stu) => {
                          const sub = assignmentSubmissions.find(
                            (s) =>
                              s.assignment_id === activeAssignment.id &&
                              s.student_id === stu.id
                          );
                          const isSubmitted = sub?.status === 'submitted';

                          return (
                            <tr key={stu.id} className="hover:bg-surface-muted/70">
                              <td className="py-3 px-4">
                                <p className="font-medium text-slate-900 dark:text-slate-100">
                                  {stu.full_name}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {stu.nisn}
                                </p>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`font-semibold ${
                                    isSubmitted ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {isSubmitted ? 'Sudah Dikumpulkan' : 'Belum Mengumpulkan'}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {sub?.submitted_at
                                  ? new Date(sub.submitted_at).toLocaleString('id-ID')
                                  : '-'}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs">
                                {sub?.note || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentMateriPage({ mode }: { mode: 'siswa' | 'wali' }) {
  const {
    session,
    students,
    profiles,
    classes,
    materials,
    assignments,
    assignmentSubmissions,
    locale,
    getLocalizedText,
    dataLoading,
    dataError,
    refreshLiveData,
    getAuthHeaders,
    submitAssignment,
    notify,
  } = useEduCore();

  const targetStudents = useMemo(() => {
    if (!session) return [];
    const matched =
      mode === 'siswa'
        ? students.filter((s) => s.profile_id === session.id)
        : students.filter((s) => s.guardian_id === session.id);

    return matched.map((s) => {
      const prof = profiles.find((p) => p.id === s.profile_id);
      const cls = classes.find((c) => c.id === s.class_id);
      return {
        ...s,
        full_name: prof?.full_name || 'Siswa',
        class_name: cls?.name || '-',
      };
    });
  }, [session, students, profiles, classes, mode]);

  const [selectedStudentId, setSelectedStudentId] = useState(
    targetStudents[0]?.id || ''
  );
  const [submitModalAssignment, setSubmitModalAssignment] = useState<Assignment | null>(
    null
  );
  const [submitNote, setSubmitNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (
      targetStudents.length > 0 &&
      !targetStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(targetStudents[0].id);
    }
  }, [targetStudents, selectedStudentId]);

  const activeStudent =
    targetStudents.find((s) => s.id === selectedStudentId) || targetStudents[0] || null;

  const classMaterials = useMemo(() => {
    if (!activeStudent) return [];
    return materials.filter((m) => m.class_id === activeStudent.class_id);
  }, [materials, activeStudent]);

  const classAssignments = useMemo(() => {
    if (!activeStudent) return [];
    return assignments.filter((a) => a.class_id === activeStudent.class_id);
  }, [assignments, activeStudent]);

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitModalAssignment) return;
    setSubmitting(true);
    try {
      await submitAssignment(submitModalAssignment.id, submitNote);
      setSubmitModalAssignment(null);
      setSubmitNote('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengumpulkan tugas.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title={mode === 'siswa' ? 'E-Materi & Tugas Kelas' : 'Materi & Tugas Anak'}
      subtitle="Akses modul ajar guru dan pantau status pengumpulan tugas kelas."
    >
      <div className="space-y-6">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        {activeStudent && (
          <div className="bg-surface-card border border-border-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeStudent.full_name}
              </span>
              <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-300">Kelas {activeStudent.class_name}</span>
            </div>
            {mode === 'wali' && targetStudents.length > 1 && (
              <select
                value={activeStudent.id}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs font-medium"
              >
                {targetStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.class_name})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Tugas Kelas Section */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daftar Tugas Kelas ({classAssignments.length})
            </h2>
          </div>

          {dataLoading && assignments.length === 0 ? (
            <CardSkeleton count={2} />
          ) : !activeStudent || classAssignments.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Belum ada tugas kelas aktif"
              description="Tugas yang diterbitkan oleh guru mata pelajaran akan tampil di bagian ini."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classAssignments.map((asg) => {
                const sub = assignmentSubmissions.find(
                  (s) =>
                    s.assignment_id === asg.id && s.student_id === activeStudent.id
                );
                const isSubmitted = sub?.status === 'submitted';
                const isOverdue = Boolean(
                  asg.due_date &&
                    !isSubmitted &&
                    new Date(asg.due_date).getTime() < Date.now()
                );

                return (
                  <div
                    key={asg.id}
                    className="bg-surface-card border border-border-subtle rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          {asg.subject}
                        </span>
                        {isSubmitted ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Selesai Dikumpulkan</span>
                          </span>
                        ) : isOverdue ? (
                          <span className="px-2 py-0.5 rounded border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-[11px] font-semibold text-red-700 dark:text-red-300">
                            Terlambat
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                            Belum Dikumpulkan
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {asg.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {asg.instructions}
                      </p>

                      {asg.due_date && (
                        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            Tenggat: {new Date(asg.due_date).toLocaleString('id-ID')}
                          </span>
                        </div>
                      )}

                      {sub?.note && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 bg-surface-muted border border-border-subtle rounded-lg px-3 py-2">
                          Catatan: {sub.note}
                        </p>
                      )}
                    </div>

                    {mode === 'siswa' && (
                      <div className="pt-3 border-t border-border-subtle flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitModalAssignment(asg);
                            setSubmitNote(sub?.note || '');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium ${
                            isSubmitted
                              ? 'border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted'
                              : 'bg-indigo-600 text-white hover:bg-indigo-700'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{isSubmitted ? 'Perbarui Catatan' : 'Tandai Selesai'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Materi Belajar Section */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Materi Pembelajaran ({classMaterials.length})
            </h2>
          </div>

          {dataLoading && materials.length === 0 ? (
            <CardSkeleton count={2} />
          ) : !activeStudent || classMaterials.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Belum ada materi ajar tersedia"
              description="Modul dan tautan materi dari guru kelas Anda akan muncul di sini."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classMaterials.map((m) => {
                const loc = getLocalizedText('material', m.id, m.title, m.description);
                return (
                <div
                  key={m.id}
                  className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-indigo-700 dark:text-indigo-300">{m.subject}</span>
                        {loc.isTranslated && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                            EN
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums">
                        {new Date(m.created_at).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID')}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {loc.title}
                    </h3>
                  </div>

                  {loc.content && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {loc.content}
                    </p>
                  )}

                  {(m.link_url || m.file_key) && (
                    <div className="pt-2 border-t border-border-subtle flex flex-wrap gap-2">
                      {m.link_url && (
                        <a
                          href={m.link_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-surface-muted"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{locale === 'en' ? 'Open Material Link' : 'Buka Tautan Materi'}</span>
                        </a>
                      )}
                      {m.file_key && (
                        <MaterialAttachmentButton
                          fileKey={m.file_key}
                          getAuthHeaders={getAuthHeaders}
                        />
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Submit Assignment Modal */}
      {submitModalAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleConfirmSubmit}
            className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Konfirmasi Pengumpulan Tugas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {submitModalAssignment.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalAssignment(null)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Catatan Pengumpulan (Opsional)
              </label>
              <textarea
                rows={3}
                value={submitNote}
                onChange={(e) => setSubmitNote(e.target.value)}
                placeholder="Contoh: Sudah dikumpulkan ke guru atau tautan Google Drive tugas..."
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalAssignment(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting && <InlineSpinner />}
                <span>{submitting ? 'Menyimpan...' : 'Tandai Selesai'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
