import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  ImagePlus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState, InlineSpinner, TableSkeleton } from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import type {
  CbtAttempt,
  CbtExam,
  CbtOptionKey,
  CbtQuestion,
  CbtQuestionAnalyticsRow,
  GeneratedQuestionDraft,
} from '../../types/educore';

function QuestionImagePreview({
  imageKey,
  getAuthHeaders,
}: {
  imageKey: string;
  getAuthHeaders: () => Record<string, string>;
}) {
  const isDirectUrl =
    imageKey.startsWith('http://') ||
    imageKey.startsWith('https://') ||
    imageKey.startsWith('/');
  const [url, setUrl] = useState<string | null>(isDirectUrl ? imageKey : null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    if (isDirectUrl) {
      setUrl(imageKey);
      return;
    }
    let active = true;
    fetch(`/api/upload/signed-get?key=${encodeURIComponent(imageKey)}`, {
      headers: getAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.viewUrl) setUrl(data.viewUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [imageKey, isDirectUrl, getAuthHeaders]);

  if (!url) return null;
  if (imgError) {
    return (
      <div className="mt-3 rounded-lg border border-dashed border-border-strong bg-surface-muted px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        Ilustrasi soal tidak tersedia atau gagal dimuat.
      </div>
    );
  }
  return (
    <img
      src={url}
      alt="Ilustrasi soal CBT"
      onError={() => setImgError(true)}
      className="mt-3 max-h-56 rounded-lg border border-border-subtle object-contain bg-surface-muted"
    />
  );
}

export function GuruCbtPage() {
  const {
    session,
    classes,
    cbtExams,
    cbtQuestions,
    cbtAttempts,
    getAuthHeaders,
    createCbtExam,
    updateCbtExam,
    togglePublishExam,
    addCbtQuestion,
    addBatchCbtQuestions,
    editCbtQuestion,
    deleteCbtQuestion,
    reorderCbtQuestions,
    generateAiQuestions,
    notify,
  } = useEduCore();

  const myExams = useMemo(() => {
    if (!session) return [];
    return cbtExams.filter((e) => e.created_by === session.id);
  }, [cbtExams, session]);

  const [selectedExamId, setSelectedExamId] = useState<string>(myExams[0]?.id || '');
  const [rightTab, setRightTab] = useState<'questions' | 'monitoring'>('questions');

  // Create / Edit exam form
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [maxTabSwitches, setMaxTabSwitches] = useState(3);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [creatingExam, setCreatingExam] = useState(false);

  // Add / Edit question form
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOpt, setCorrectOpt] = useState<CbtOptionKey>('A');
  const [questionImageUrl, setQuestionImageUrl] = useState('');
  const [questionImage, setQuestionImage] = useState<File | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // AI Generator modal
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiSubject, setAiSubject] = useState('Matematika Wajib');
  const [aiGrade, setAiGrade] = useState('Kelas 10');
  const [aiTopic, setAiTopic] = useState('');
  const [aiMaterial, setAiMaterial] = useState('');
  const [aiCount, setAiCount] = useState(5);
  const [aiDifficulty, setAiDifficulty] = useState<'mudah' | 'sedang' | 'sulit' | 'campuran'>('sedang');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiRemainingQuota, setAiRemainingQuota] = useState<number | null>(null);
  const [aiDrafts, setAiDrafts] = useState<GeneratedQuestionDraft[]>([]);
  const [savingAiBatch, setSavingAiBatch] = useState(false);

  // Delete question confirm
  const [confirmDeleteQ, setConfirmDeleteQ] = useState<CbtQuestion | null>(null);

  useEffect(() => {
    if (!selectedExamId && myExams[0]) {
      setSelectedExamId(myExams[0].id);
    }
  }, [myExams, selectedExamId]);

  useEffect(() => {
    if (!classId && classes[0]) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  const selectedExam = myExams.find((e) => e.id === selectedExamId) || null;
  const examQuestions = useMemo(
    () =>
      cbtQuestions
        .filter((q) => q.exam_id === selectedExamId)
        .sort((a, b) => a.order_index - b.order_index),
    [cbtQuestions, selectedExamId]
  );

  const resetExamForm = () => {
    setEditingExamId(null);
    setTitle('');
    setDurationMinutes(30);
    setMaxTabSwitches(3);
    setShuffleQuestions(true);
    setStartsAt('');
    setEndsAt('');
  };

  const startEditExam = (exam: CbtExam) => {
    setEditingExamId(exam.id);
    setTitle(exam.title);
    setClassId(exam.class_id);
    setDurationMinutes(exam.duration_minutes);
    setMaxTabSwitches(exam.max_tab_switches);
    setShuffleQuestions(exam.shuffle_questions);
    setStartsAt(exam.starts_at ? exam.starts_at.slice(0, 16) : '');
    setEndsAt(exam.ends_at ? exam.ends_at.slice(0, 16) : '');
  };

  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setQuestionText('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setCorrectOpt('A');
    setQuestionImageUrl('');
    setQuestionImage(null);
  };

  const startEditQuestion = (q: CbtQuestion) => {
    setEditingQuestionId(q.id);
    setQuestionText(q.question_text);
    setOptA(q.options.A);
    setOptB(q.options.B);
    setOptC(q.options.C);
    setOptD(q.options.D);
    setCorrectOpt(q.correct_option);
    setQuestionImageUrl(
      q.image_key && (q.image_key.startsWith('http://') || q.image_key.startsWith('https://') || q.image_key.startsWith('/'))
        ? q.image_key
        : ''
    );
    setQuestionImage(null);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !classId) {
      notify('Judul ujian dan kelas target wajib diisi.', 'error');
      return;
    }
    if (Number(durationMinutes) <= 0) {
      notify('Durasi ujian harus lebih dari 0 menit.', 'error');
      return;
    }
    if (Number(maxTabSwitches) < 0) {
      notify('Batas pindah tab minimal 0.', 'error');
      return;
    }
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      notify('Waktu selesai ujian harus lebih lambat daripada waktu mulai.', 'error');
      return;
    }

    setCreatingExam(true);
    try {
      const payload = {
        title: title.trim(),
        class_id: classId,
        duration_minutes: Number(durationMinutes),
        shuffle_questions: shuffleQuestions,
        max_tab_switches: Number(maxTabSwitches),
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      };
      if (editingExamId) {
        await updateCbtExam(editingExamId, payload);
        resetExamForm();
      } else {
        const created = await createCbtExam(payload);
        setSelectedExamId(created.id);
        resetExamForm();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan paket ujian.', 'error');
    } finally {
      setCreatingExam(false);
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) return;
    if (
      !questionText.trim() ||
      !optA.trim() ||
      !optB.trim() ||
      !optC.trim() ||
      !optD.trim()
    ) {
      notify('Pertanyaan dan semua opsi A–D wajib diisi.', 'error');
      return;
    }

    setSavingQuestion(true);
    try {
      const trimmedUrl = questionImageUrl.trim();
      const payload = {
        question_text: questionText.trim(),
        options: {
          A: optA.trim(),
          B: optB.trim(),
          C: optC.trim(),
          D: optD.trim(),
        },
        correct_option: correctOpt,
        image_key: !questionImage && trimmedUrl ? trimmedUrl : undefined,
        imageFile: questionImage,
      };
      if (editingQuestionId) {
        await editCbtQuestion(editingQuestionId, payload);
      } else {
        await addCbtQuestion({
          exam_id: selectedExamId,
          ...payload,
        });
      }
      resetQuestionForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan soal.', 'error');
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleMoveQuestion = async (index: number, direction: -1 | 1) => {
    if (!selectedExamId) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= examQuestions.length) return;
    const reordered = [...examQuestions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    try {
      await reorderCbtQuestions(
        selectedExamId,
        reordered.map((q) => q.id)
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengurutkan soal.', 'error');
    }
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiSubject.trim() || !aiTopic.trim()) {
      notify('Mata pelajaran dan topik wajib diisi.', 'error');
      return;
    }
    setAiGenerating(true);
    try {
      const res = await generateAiQuestions({
        subject: aiSubject.trim(),
        grade_level: aiGrade.trim(),
        topic: aiTopic.trim(),
        source_material: aiMaterial.trim() || undefined,
        question_count: aiCount,
        difficulty: aiDifficulty,
      });
      setAiDrafts(res.questions);
      setAiRemainingQuota(res.remaining_quota);
      notify(`${res.questions.length} draf soal siap ditinjau sebelum disimpan.`, 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Gagal membuat soal otomatis dengan AI.',
        'error'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveAiBatch = async () => {
    if (!selectedExamId || aiDrafts.length === 0) return;
    for (let i = 0; i < aiDrafts.length; i += 1) {
      const d = aiDrafts[i];
      if (
        !d.question_text.trim() ||
        !d.options.A.trim() ||
        !d.options.B.trim() ||
        !d.options.C.trim() ||
        !d.options.D.trim()
      ) {
        notify(`Draf soal #${i + 1} masih memiliki pertanyaan atau opsi kosong.`, 'error');
        return;
      }
    }

    setSavingAiBatch(true);
    try {
      await addBatchCbtQuestions({
        exam_id: selectedExamId,
        questions: aiDrafts.map((d) => ({
          question_text: d.question_text.trim(),
          options: {
            A: d.options.A.trim(),
            B: d.options.B.trim(),
            C: d.options.C.trim(),
            D: d.options.D.trim(),
          },
          correct_option: d.correct_option,
        })),
      });
      setAiDrafts([]);
      setShowAiModal(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan batch soal AI.', 'error');
    } finally {
      setSavingAiBatch(false);
    }
  };

  return (
    <DashboardLayout
      title="Manajemen Ujian & Bank Soal CBT"
      subtitle="Kelola paket ujian, susun soal manual atau via Gemini AI (human-in-the-loop), atur urutan soal, dan pantau hasil kelas."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Exam List + Create Exam */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Paket Ujian Saya ({myExams.length})
            </h2>
            {myExams.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Belum ada paket ujian. Gunakan formulir di bawah untuk membuat ujian pertama.
              </p>
            ) : (
              <div className="space-y-2.5">
                {myExams.map((exam) => {
                  const cls = classes.find((c) => c.id === exam.class_id);
                  const qCount = cbtQuestions.filter((q) => q.exam_id === exam.id).length;
                  const attCount = cbtAttempts.filter((a) => a.exam_id === exam.id).length;
                  const active = exam.id === selectedExamId;

                  return (
                    <div
                      key={exam.id}
                      className={`rounded-lg border p-3.5 transition-colors ${
                        active ? 'border-indigo-300 dark:border-indigo-700/70 bg-indigo-50/40 dark:bg-indigo-950/40' : 'border-border-subtle bg-surface-card'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExamId(exam.id);
                          resetQuestionForm();
                        }}
                        className="w-full text-left"
                      >
                        <p className="font-medium text-sm text-slate-900 dark:text-slate-100">{exam.title}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {cls?.name || '-'} · {exam.duration_minutes} mnt · {qCount} soal · Max tab {exam.max_tab_switches}
                        </p>
                      </button>
                      <div className="mt-3 pt-2.5 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-xs font-medium ${
                            exam.is_published ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {exam.is_published ? 'Published' : 'Draf'} · {attCount} pengerjaan
                        </span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => startEditExam(exam)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300"
                            title="Edit paket ujian"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedExamId(exam.id);
                              setRightTab('monitoring');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300"
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                            <span>Hasil</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await togglePublishExam(exam.id, !exam.is_published);
                              } catch (err) {
                                notify(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal mengubah status publikasi ujian.',
                                  'error'
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200"
                          >
                            {exam.is_published ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Tarik Draf</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Publish</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveExam}
            className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingExamId ? 'Edit Paket Ujian' : 'Buat Paket Ujian Baru'}
              </h2>
              {editingExamId && (
                <button
                  type="button"
                  onClick={resetExamForm}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
                >
                  Batal Edit
                </button>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Judul Ujian
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: UTS Fisika Kelas X"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Kelas
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-2.5 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                  Durasi (Mnt)
                </label>
                <input
                  type="number"
                  min={1}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Max Pindah Tab
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={maxTabSwitches}
                  onChange={(e) => setMaxTabSwitches(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Mulai (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Selesai (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
              />
              <span>Acak urutan soal untuk setiap siswa</span>
            </label>
            <button
              type="submit"
              disabled={creatingExam}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
            >
              {creatingExam ? <InlineSpinner /> : <FilePlus2 className="h-4 w-4" />}
              <span>{creatingExam ? 'Menyimpan...' : 'Simpan Paket Ujian'}</span>
            </button>
          </form>
        </div>

        {/* Right: Questions & AI Generator */}
        <div className="lg:col-span-7 space-y-6">
          {!selectedExam ? (
            <EmptyState
              title="Pilih atau buat paket ujian"
              description="Pilih salah satu ujian di panel kiri untuk mengelola bank soal, urutan, dan hasil pengerjaan siswa."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 bg-surface-muted rounded-lg gap-1">
                  <button
                    type="button"
                    onClick={() => setRightTab('questions')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      rightTab === 'questions'
                        ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Bank Soal ({examQuestions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('monitoring')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      rightTab === 'monitoring'
                        ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Hasil & Monitoring Ujian
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAiModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Buat Soal Otomatis dengan AI</span>
                  </button>
                  <Link
                    to={`/dashboard/guru/cbt/${selectedExam.id}/hasil`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted whitespace-nowrap"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Buka Layar Penuh</span>
                  </Link>
                </div>
              </div>

              {rightTab === 'monitoring' ? (
                <ExamMonitoringPanel exam={selectedExam} />
              ) : (
                <>
                  <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
                    <div className="mb-4">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Bank Soal · {selectedExam.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        Total {examQuestions.length} Soal · Status{' '}
                        {selectedExam.is_published ? 'Published' : 'Draf'}
                      </p>
                    </div>

                {examQuestions.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                    Belum ada soal. Tambahkan soal manual di formulir bawah atau gunakan Generator Soal AI.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {examQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className={`rounded-lg border p-4 text-sm ${
                          editingQuestionId === q.id
                            ? 'border-indigo-400 bg-indigo-50/30 dark:bg-indigo-950/40'
                            : 'border-border-subtle'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {idx + 1}. {q.question_text}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveQuestion(idx, -1)}
                              title="Naikkan urutan"
                              className="p-1.5 rounded border border-border-subtle text-slate-600 dark:text-slate-300 hover:bg-surface-muted disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === examQuestions.length - 1}
                              onClick={() => handleMoveQuestion(idx, 1)}
                              title="Turunkan urutan"
                              className="p-1.5 rounded border border-border-subtle text-slate-600 dark:text-slate-300 hover:bg-surface-muted disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditQuestion(q)}
                              title="Edit soal"
                              className="p-1.5 rounded border border-border-subtle text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteQ(q)}
                              title="Hapus soal"
                              className="p-1.5 rounded border border-border-subtle text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {q.image_key && (
                          <QuestionImagePreview
                            imageKey={q.image_key}
                            getAuthHeaders={getAuthHeaders}
                          />
                        )}

                        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                          {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                            <div
                              key={opt}
                              className={`px-2.5 py-1.5 rounded border ${
                                q.correct_option === opt
                                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100 font-medium'
                                  : 'border-border-subtle bg-surface-muted text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {opt}. {q.options[opt]}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSaveQuestion}
                className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {editingQuestionId ? 'Edit Soal Terpilih' : 'Tambah Soal Baru'}
                  </h3>
                  {editingQuestionId && (
                    <button
                      type="button"
                      onClick={resetQuestionForm}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Pertanyaan
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder="Tuliskan teks soal di sini..."
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Opsi A
                    </label>
                    <input
                      type="text"
                      required
                      value={optA}
                      onChange={(e) => setOptA(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Opsi B
                    </label>
                    <input
                      type="text"
                      required
                      value={optB}
                      onChange={(e) => setOptB(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Opsi C
                    </label>
                    <input
                      type="text"
                      required
                      value={optC}
                      onChange={(e) => setOptC(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Opsi D
                    </label>
                    <input
                      type="text"
                      required
                      value={optD}
                      onChange={(e) => setOptD(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Kunci Jawaban Benar
                    </label>
                    <select
                      value={correctOpt}
                      onChange={(e) => setCorrectOpt(e.target.value as CbtOptionKey)}
                      className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                      <option value="D">D</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Unggah Gambar ke R2 (Opsional, ≤ 2 MB)
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-border-subtle px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-surface-muted cursor-pointer">
                      <ImagePlus className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
                      <span className="truncate">
                        {questionImage ? questionImage.name : 'Pilih gambar JPEG/PNG/WEBP'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => setQuestionImage(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Atau URL Gambar Soal (Opsional)
                  </label>
                  <input
                    type="url"
                    value={questionImageUrl}
                    onChange={(e) => setQuestionImageUrl(e.target.value)}
                    placeholder="https://contoh.domain/diagram-soal.png"
                    className="w-full rounded-lg border border-border-subtle px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="inline-flex items-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingQuestion ? (
                    <InlineSpinner />
                  ) : editingQuestionId ? (
                    <Save className="h-4 w-4" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>
                    {savingQuestion
                      ? 'Menyimpan...'
                      : editingQuestionId
                        ? 'Simpan Perubahan Soal'
                        : 'Tambah Soal'}
                  </span>
                </button>
              </form>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Confirm Delete Question Modal */}
      {confirmDeleteQ && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Hapus Soal CBT?</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
              {confirmDeleteQ.question_text}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteQ(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await deleteCbtQuestion(confirmDeleteQ.id);
                    if (editingQuestionId === confirmDeleteQ.id) resetQuestionForm();
                    setConfirmDeleteQ(null);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'Gagal menghapus soal.',
                      'error'
                    );
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Ya, Hapus Soal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Question Generator Modal (Human-in-the-loop DRAFT) */}
      {showAiModal && selectedExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-surface-card border border-border-subtle rounded-xl p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-subtle mb-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                  <span>Generator Soal Otomatis dengan Gemini AI</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Hasil AI tampil sebagai draf yang dapat disunting sebelum disimpan ke bank soal{' '}
                  <strong>{selectedExam.title}</strong>. Batas 3 permintaan/guru/hari.
                  {aiRemainingQuota !== null && ` (Sisa kuota hari ini: ${aiRemainingQuota})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-surface-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateAi} className="space-y-4 mb-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    placeholder="Contoh: Matematika Wajib"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Tingkat / Kelas
                  </label>
                  <input
                    type="text"
                    required
                    value={aiGrade}
                    onChange={(e) => setAiGrade(e.target.value)}
                    placeholder="Contoh: Kelas 10 SMA"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Topik / Kompetensi Dasar
                </label>
                <input
                  type="text"
                  required
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="Contoh: Sistem Persamaan Linear Dua Variabel dan Persamaan Kuadrat"
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Jumlah Soal (3–10)
                  </label>
                  <select
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} Soal
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Tingkat Kesulitan
                  </label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) =>
                      setAiDifficulty(
                        e.target.value as 'mudah' | 'sedang' | 'sulit' | 'campuran'
                      )
                    }
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="mudah">Mudah</option>
                    <option value="sedang">Sedang</option>
                    <option value="sulit">Sulit</option>
                    <option value="campuran">Campuran</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Materi Referensi (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={aiMaterial}
                  onChange={(e) => setAiMaterial(e.target.value)}
                  placeholder="Tempelkan ringkasan materi atau poin-poin pelajaran sebagai konteks soal..."
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {aiGenerating ? <InlineSpinner /> : <Sparkles className="h-4 w-4" />}
                  <span>{aiGenerating ? 'Menyusun Draf AI...' : 'Buat Draf Soal'}</span>
                </button>
              </div>
            </form>

            {aiDrafts.length > 0 && (
              <div className="border-t border-border-subtle pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pratinjau Draf Soal ({aiDrafts.length}) — Silakan Tinjau & Edit
                  </h3>
                  <button
                    type="button"
                    disabled={savingAiBatch}
                    onClick={handleSaveAiBatch}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingAiBatch ? <InlineSpinner /> : <Save className="h-4 w-4" />}
                    <span>
                      {savingAiBatch ? 'Menyimpan...' : 'Simpan Semua ke Bank Soal'}
                    </span>
                  </button>
                </div>

                {aiDrafts.map((draft, dIdx) => (
                  <div
                    key={draft.id}
                    className="rounded-xl border border-border-subtle bg-surface-muted/50 p-4 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        Draf Soal #{dIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAiDrafts((prev) => prev.filter((item) => item.id !== draft.id))
                        }
                        className="text-red-600 dark:text-red-400 hover:underline"
                      >
                        Hapus Draf
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={draft.question_text}
                      onChange={(e) =>
                        setAiDrafts((prev) =>
                          prev.map((item) =>
                            item.id === draft.id
                              ? { ...item, question_text: e.target.value }
                              : item
                          )
                        )
                      }
                      className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                        <div key={opt} className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-600 dark:text-slate-300 w-4">
                            {opt}
                          </span>
                          <input
                            type="text"
                            value={draft.options[opt]}
                            onChange={(e) =>
                              setAiDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? {
                                        ...item,
                                        options: {
                                          ...item.options,
                                          [opt]: e.target.value,
                                        },
                                      }
                                    : item
                                )
                              )
                            }
                            className="flex-1 rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Kunci Jawaban
                        </label>
                        <select
                          value={draft.correct_option}
                          onChange={(e) =>
                            setAiDrafts((prev) =>
                              prev.map((item) =>
                                item.id === draft.id
                                  ? {
                                      ...item,
                                      correct_option: e.target.value as CbtOptionKey,
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs"
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Pembahasan Singkat
                        </label>
                        <input
                          type="text"
                          value={draft.explanation}
                          onChange={(e) =>
                            setAiDrafts((prev) =>
                              prev.map((item) =>
                                item.id === draft.id
                                  ? { ...item, explanation: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

function ExamMonitoringPanel({ exam }: { exam: CbtExam }) {
  const {
    session,
    dataLoading,
    cbtQuestions,
    cbtAttempts,
    cbtAnswers,
    students,
    profiles,
    getAuthHeaders,
    refreshLiveData,
    resetCbtAttempt,
    notify,
  } = useEduCore();

  const [refreshing, setRefreshing] = useState(false);
  const [autoPoll, setAutoPoll] = useState(false);
  const [serverHardest, setServerHardest] = useState<CbtQuestionAnalyticsRow[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState<{
    attemptId: string;
    studentName: string;
  } | null>(null);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadAnalytics() {
      if (!session || session.isDemo) return;
      setAnalyticsLoading(true);
      try {
        const resp = await fetch(`/api/cbt/${encodeURIComponent(exam.id)}/analytics`, {
          headers: getAuthHeaders(),
        });
        if (resp.ok) {
          const json = await resp.json();
          if (active && Array.isArray(json.data?.hardest_top_5)) {
            setServerHardest(json.data.hardest_top_5 as CbtQuestionAnalyticsRow[]);
          }
        }
      } catch {
        // Fallback to local computation
      } finally {
        if (active) setAnalyticsLoading(false);
      }
    }
    void loadAnalytics();
    return () => {
      active = false;
    };
  }, [exam.id, session, getAuthHeaders, cbtAttempts.length]);

  useEffect(() => {
    if (!autoPoll || session?.isDemo) return;
    const id = setInterval(() => {
      void refreshLiveData();
    }, 30000);
    return () => clearInterval(id);
  }, [autoPoll, session?.isDemo, refreshLiveData]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshLiveData();
      notify('Data pengerjaan CBT diperbarui.', 'info');
    } finally {
      setRefreshing(false);
    }
  };

  const rows = useMemo(() => {
    const classStudents = students.filter(
      (s) => s.class_id === exam.class_id && s.is_active
    );
    return classStudents.map((stu) => {
      const prof = profiles.find((p) => p.id === stu.profile_id);
      const attempt =
        cbtAttempts.find((a) => a.exam_id === exam.id && a.student_id === stu.id) || null;

      let statusLabel: 'Belum Mulai' | 'Sedang Mengerjakan' | 'Selesai' | 'Dihentikan' =
        'Belum Mulai';
      let statusClass = 'text-slate-500 dark:text-slate-400';
      if (attempt) {
        if (attempt.is_terminated) {
          statusLabel = 'Dihentikan';
          statusClass = 'text-red-700 dark:text-red-300 font-semibold';
        } else if (attempt.submitted_at) {
          statusLabel = 'Selesai';
          statusClass = 'text-emerald-700 dark:text-emerald-300 font-semibold';
        } else {
          statusLabel = 'Sedang Mengerjakan';
          statusClass = 'text-amber-700 dark:text-amber-300 font-semibold';
        }
      }

      return {
        student: stu,
        full_name: prof?.full_name || 'Siswa',
        nisn: prof?.nisn || '-',
        attempt,
        statusLabel,
        statusClass,
      };
    });
  }, [exam, students, profiles, cbtAttempts]);

  const stats = useMemo(() => {
    const started = rows.filter((r) => r.attempt !== null);
    const completed = rows.filter((r) => r.attempt?.submitted_at);
    const terminatedCount = rows.filter((r) => r.attempt?.is_terminated).length;
    const scores = completed
      .map((r) => r.attempt?.score)
      .filter((s): s is number => typeof s === 'number');
    const avgScore =
      scores.length > 0
        ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1))
        : null;
    const minScore = scores.length > 0 ? Math.min(...scores) : null;
    const maxScore = scores.length > 0 ? Math.max(...scores) : null;
    const participationPct =
      rows.length > 0 ? Math.round((started.length / rows.length) * 100) : 0;

    return {
      avgScore,
      minScore,
      maxScore,
      terminatedCount,
      participationPct,
      startedCount: started.length,
      totalStudents: rows.length,
    };
  }, [rows]);

  const demoHardestTop5 = useMemo<CbtQuestionAnalyticsRow[]>(() => {
    const questions = cbtQuestions
      .filter((q) => q.exam_id === exam.id)
      .sort((a, b) => a.order_index - b.order_index);
    const submittedAttemptIds = new Set(
      cbtAttempts
        .filter((a) => a.exam_id === exam.id && Boolean(a.submitted_at))
        .map((a) => a.id)
    );
    return questions
      .map((q) => {
        const qAns = cbtAnswers.filter(
          (a) => a.question_id === q.id && submittedAttemptIds.has(a.attempt_id)
        );
        const correctCount = qAns.filter(
          (a) => a.is_correct === true || a.selected_option === q.correct_option
        ).length;
        const total = qAns.length;
        return {
          question_id: q.id,
          order_index: q.order_index,
          question_text: q.question_text,
          correct_option: q.correct_option,
          total_answers: total,
          correct_answers: correctCount,
          correct_pct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
        };
      })
      .filter((r) => r.total_answers > 0)
      .sort((a, b) => a.correct_pct - b.correct_pct)
      .slice(0, 5);
  }, [cbtQuestions, cbtAttempts, cbtAnswers, exam.id]);

  const hardestTop5 =
    !session?.isDemo && serverHardest.length > 0 ? serverHardest : demoHardestTop5;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-card border border-border-subtle rounded-xl p-4">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          Peserta terdaftar: <strong className="font-mono">{stats.totalStudents}</strong> siswa · Max pindah tab:{' '}
          <strong className="font-mono">{exam.max_tab_switches}×</strong>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPoll}
              onChange={(e) => setAutoPoll(e.target.checked)}
              className="rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
            />
            <span>Auto-refresh 30 detik</span>
          </label>
          <button
            type="button"
            disabled={refreshing}
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Partisipasi Siswa</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
            {stats.participationPct}%
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {stats.startedCount} dari {stats.totalStudents} siswa
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Rata-rata Skor</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.avgScore ?? '-'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Ujian selesai</p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Rentang (Min / Maks)</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {stats.minScore ?? '-'} / {stats.maxScore ?? '-'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Skala 0–100</p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Dihentikan (Tab Switch)</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-red-700 dark:text-red-300">
            {stats.terminatedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Melebihi batas tab</p>
        </div>
      </div>

      {dataLoading ? (
        <TableSkeleton rows={5} cols={7} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Belum ada peserta di kelas target"
          description="Tambahkan siswa aktif di kelas ini melalui Master Data untuk memantau hasil pengerjaan."
        />
      ) : (
        <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Siswa</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Skor</th>
                  <th className="py-3 px-4 text-right">Pindah Tab</th>
                  <th className="py-3 px-4">Mulai</th>
                  <th className="py-3 px-4">Selesai</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {rows.map((r) => (
                  <tr key={r.student.id} className="hover:bg-surface-muted/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{r.full_name}</p>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {r.nisn}
                      </p>
                    </td>
                    <td className={`py-3 px-4 text-xs ${r.statusClass}`}>
                      {r.statusLabel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {r.attempt?.score !== null && r.attempt?.score !== undefined
                        ? r.attempt.score
                        : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {r.attempt ? `${r.attempt.tab_switch_count}/${exam.max_tab_switches}` : '-'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {r.attempt?.started_at
                        ? new Date(r.attempt.started_at).toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {r.attempt?.submitted_at
                        ? new Date(r.attempt.submitted_at).toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {r.attempt ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmReset({
                              attemptId: r.attempt!.id,
                              studentName: r.full_name,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reset Pengerjaan</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analisis 5 Butir Soal Tersulit */}
      <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle bg-surface-muted/70 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Analisis 5 Butir Soal Tersulit
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Diurutkan dari persentase jawaban benar terendah pada attempt yang telah dikumpulkan.
            </p>
          </div>
          {analyticsLoading && <InlineSpinner />}
        </div>
        {hardestTop5.length === 0 ? (
          <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
            Belum ada data jawaban siswa yang cukup untuk analisis butir soal.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {hardestTop5.map((item, idx) => (
              <div
                key={item.question_id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    #{idx + 1} · Soal No. {item.order_index}: {item.question_text}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Kunci: {item.correct_option} · Benar {item.correct_answers} dari{' '}
                    {item.total_answers} peserta
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-md border font-mono tabular-nums font-semibold ${
                    item.correct_pct < 50
                      ? 'border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                      : item.correct_pct < 75
                        ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                        : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {item.correct_pct}% benar
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reset Pengerjaan CBT Siswa?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Seluruh jawaban pada attempt milik{' '}
              <strong>{confirmReset.studentName}</strong> akan dikosongkan dan status pengerjaan diatur ulang (skor, waktu selesai, dan jumlah pindah tab di-reset) agar siswa dapat mengulang ujian dari awal.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmReset(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={async () => {
                  setResetting(true);
                  try {
                    await resetCbtAttempt(exam.id, confirmReset.attemptId);
                    setConfirmReset(null);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'Gagal mereset attempt.',
                      'error'
                    );
                  } finally {
                    setResetting(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-60"
              >
                {resetting && <InlineSpinner />}
                <span>{resetting ? 'Mereset...' : 'Ya, Reset Pengerjaan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function GuruCbtHasilPage() {
  const { examId } = useParams<{ examId: string }>();
  const { cbtExams, classes } = useEduCore();

  const exam = cbtExams.find((e) => e.id === examId) || null;
  const cls = classes.find((c) => c.id === exam?.class_id);

  if (!exam) {
    return (
      <DashboardLayout title="Monitoring & Hasil CBT">
        <EmptyState
          title="Ujian CBT tidak ditemukan"
          description="Pastikan paket ujian masih tersedia di bank soal."
        />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={`Hasil & Monitoring · ${exam.title}`}
      subtitle={`Kelas ${cls?.name || '-'} · Durasi ${exam.duration_minutes} menit · Max pindah tab ${exam.max_tab_switches}`}
    >
      <div className="mb-5">
        <Link
          to="/dashboard/guru/cbt"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Bank Soal CBT</span>
        </Link>
      </div>

      <ExamMonitoringPanel exam={exam} />
    </DashboardLayout>
  );
}

export function SiswaCbtPage() {
  const {
    session,
    students,
    cbtExams,
    cbtQuestions,
    cbtAttempts,
    cbtAnswers,
    getAuthHeaders,
    startCbtAttempt,
    saveCbtAnswer,
    recordTabSwitch,
    submitCbtAttempt,
    notify,
  } = useEduCore();

  const myStudent = useMemo(
    () => students.find((s) => s.profile_id === session?.id) || null,
    [students, session?.id]
  );

  const publishedExams = useMemo(() => {
    if (!myStudent) return [];
    return cbtExams.filter(
      (e) => e.is_published && e.class_id === myStudent.class_id
    );
  }, [cbtExams, myStudent]);

  const [activeExam, setActiveExam] = useState<CbtExam | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<CbtAttempt | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  // Sync activeAttempt if updated in store
  useEffect(() => {
    if (!activeAttempt) return;
    const latest = cbtAttempts.find((a) => a.id === activeAttempt.id);
    if (latest) setActiveAttempt(latest);
  }, [cbtAttempts, activeAttempt]);

  const activeQuestions = useMemo(() => {
    if (!activeExam) return [];
    const list = cbtQuestions.filter((q) => q.exam_id === activeExam.id);
    if (!activeExam.shuffle_questions) {
      return [...list].sort((a, b) => a.order_index - b.order_index);
    }
    return [...list].sort((a, b) => a.id.localeCompare(b.id));
  }, [activeExam, cbtQuestions]);

  // Timer computed strictly from server deadline_at
  useEffect(() => {
    if (!activeAttempt || activeAttempt.submitted_at || activeAttempt.is_terminated) {
      return;
    }

    const updateTimer = () => {
      const deadlineMs = new Date(activeAttempt.deadline_at).getTime();
      const diff = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };

    updateTimer();
    const timerId = setInterval(updateTimer, 1000);
    return () => clearInterval(timerId);
  }, [activeAttempt]);

  // Periodic 30s auto-save of selected CBT answers while exam is active
  useEffect(() => {
    if (!activeAttempt || activeAttempt.submitted_at || activeAttempt.is_terminated) {
      return;
    }

    const syncInterval = setInterval(() => {
      const currentAnswers = cbtAnswers.filter(
        (a) => a.attempt_id === activeAttempt.id && a.selected_option
      );
      for (const ans of currentAnswers) {
        if (ans.selected_option) {
          void saveCbtAnswer({
            attemptId: activeAttempt.id,
            questionId: ans.question_id,
            selected_option: ans.selected_option,
          });
        }
      }
    }, 30000);

    return () => clearInterval(syncInterval);
  }, [activeAttempt, cbtAnswers, saveCbtAnswer]);

  // Anti-cheat visibilitychange detector
  useEffect(() => {
    if (
      !activeAttempt ||
      !activeExam ||
      activeAttempt.submitted_at ||
      activeAttempt.is_terminated
    ) {
      return;
    }

    const onVisibilityChange = async () => {
      if (document.visibilityState === 'hidden') {
        const updated = await recordTabSwitch(
          activeAttempt,
          activeExam.max_tab_switches
        );
        setActiveAttempt(updated);
        if (updated.is_terminated) {
          notify(
            'Ujian dihentikan otomatis karena melebihi batas pindah tab.',
            'error'
          );
          await submitCbtAttempt(updated);
        } else {
          notify(
            `Peringatan pindah tab (${updated.tab_switch_count}/${activeExam.max_tab_switches}).`,
            'info'
          );
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeAttempt, activeExam, recordTabSwitch, submitCbtAttempt, notify]);

  const handleStart = async (exam: CbtExam) => {
    if (!myStudent) return;
    try {
      const attempt = await startCbtAttempt(exam, myStudent.id);
      setActiveExam(exam);
      setActiveAttempt(attempt);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memulai ujian.', 'error');
    }
  };

  const handleSubmit = async () => {
    if (!activeAttempt) return;
    setSubmitting(true);
    try {
      const graded = await submitCbtAttempt(activeAttempt);
      setActiveAttempt(graded);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim jawaban.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (activeExam && activeAttempt) {
    const attemptAnswers = cbtAnswers.filter((a) => a.attempt_id === activeAttempt.id);
    const isFinished = Boolean(activeAttempt.submitted_at);

    return (
      <DashboardLayout
        title={activeExam.title}
        subtitle="Kerjakan soal sebelum batas waktu berakhir. Perpindahan tab dicatat otomatis oleh server."
      >
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span className="text-slate-600 dark:text-slate-300">Sisa Waktu:</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {isFinished ? 'Selesai' : formatTimer(remainingSeconds)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span className="text-slate-600 dark:text-slate-300">Pindah Tab:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeAttempt.tab_switch_count}/{activeExam.max_tab_switches}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isFinished ? (
              <button
                type="button"
                onClick={() => {
                  setActiveExam(null);
                  setActiveAttempt(null);
                }}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Kembali ke Daftar Ujian
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? <InlineSpinner /> : <Send className="h-4 w-4" />}
                <span>{submitting ? 'Menilai...' : 'Kumpulkan Ujian'}</span>
              </button>
            )}
          </div>
        </div>

        {isFinished && (
          <div className="bg-surface-card border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-6 mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {activeAttempt.is_terminated
                  ? 'Ujian Dihentikan Otomatis (Melebihi Batas Pindah Tab)'
                  : 'Ujian Telah Dikumpulkan'}
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                Skor Akhir Anda
              </h2>
            </div>
            <p className="text-4xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              {activeAttempt.score ?? 0}
            </p>
          </div>
        )}

        <div className="space-y-4">
          {activeQuestions.map((q, idx) => {
            const saved = attemptAnswers.find((a) => a.question_id === q.id);
            return (
              <div
                key={q.id}
                className="bg-surface-card border border-border-subtle rounded-xl p-5"
              >
                <p className="font-medium text-sm text-slate-900 dark:text-slate-100">
                  {idx + 1}. {q.question_text}
                </p>
                {q.image_key && (
                  <QuestionImagePreview
                    imageKey={q.image_key}
                    getAuthHeaders={getAuthHeaders}
                  />
                )}
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const selected = saved?.selected_option === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={isFinished}
                        onClick={() =>
                          saveCbtAnswer({
                            attemptId: activeAttempt.id,
                            questionId: q.id,
                            selected_option: opt,
                          })
                        }
                        className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100 font-medium'
                            : 'border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted'
                        } disabled:cursor-default`}
                      >
                        <span className="font-mono font-semibold mr-2">{opt}.</span>
                        <span>{q.options[opt]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Ujian CBT Online"
      subtitle="Daftar ujian yang dipublikasikan untuk kelas Anda."
    >
      {publishedExams.length === 0 ? (
        <EmptyState
          title="Belum ada ujian CBT dipublikasikan"
          description="Ujian yang telah diterbitkan oleh guru untuk kelas Anda akan muncul di halaman ini."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {publishedExams.map((exam) => {
            const attempt = myStudent
              ? cbtAttempts.find(
                  (a) => a.exam_id === exam.id && a.student_id === myStudent.id
                )
              : undefined;
            const qCount = cbtQuestions.filter((q) => q.exam_id === exam.id).length;

            return (
              <div
                key={exam.id}
                className="bg-surface-card border border-border-subtle rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {exam.title}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {exam.duration_minutes} menit · {qCount} soal · Max pindah tab {exam.max_tab_switches}
                  </p>
                </div>

                {attempt?.submitted_at ? (
                  <div className="flex items-center justify-between pt-3 border-t border-border-subtle">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Selesai · Skor{' '}
                        <span className="font-mono tabular-nums font-bold">
                          {attempt.score ?? 0}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStart(exam)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Lihat Ringkasan
                    </button>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-border-subtle flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleStart(exam)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{attempt ? 'Lanjutkan Ujian' : 'Mulai Ujian'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
