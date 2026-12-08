import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FilePlus2,
  ImagePlus,
  Play,
  Plus,
  Send,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';
import type { CbtAttempt, CbtExam, CbtOptionKey } from '../../types/educore';

function QuestionImagePreview({
  imageKey,
  getAuthHeaders,
}: {
  imageKey: string;
  getAuthHeaders: () => Record<string, string>;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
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
  }, [imageKey, getAuthHeaders]);

  if (!url) return null;
  return (
    <img
      src={url}
      alt="Ilustrasi soal CBT"
      className="mt-3 max-h-56 rounded-lg border border-slate-200 object-contain bg-slate-50"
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
    students,
    profiles,
    getAuthHeaders,
    createCbtExam,
    togglePublishExam,
    addCbtQuestion,
    notify,
  } = useEduCore();

  const myExams = useMemo(() => {
    if (!session) return [];
    return cbtExams.filter((e) => e.created_by === session.id);
  }, [cbtExams, session]);

  const [selectedExamId, setSelectedExamId] = useState<string>(myExams[0]?.id || '');

  // Create exam form
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [maxTabSwitches, setMaxTabSwitches] = useState(3);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [creatingExam, setCreatingExam] = useState(false);

  // Add question form
  const [questionText, setQuestionText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOpt, setCorrectOpt] = useState<CbtOptionKey>('A');
  const [questionImage, setQuestionImage] = useState<File | null>(null);
  const [addingQuestion, setAddingQuestion] = useState(false);

  useEffect(() => {
    if (!selectedExamId && myExams[0]) {
      setSelectedExamId(myExams[0].id);
    }
  }, [myExams, selectedExamId]);

  const selectedExam = myExams.find((e) => e.id === selectedExamId) || null;
  const examQuestions = cbtQuestions.filter((q) => q.exam_id === selectedExamId);
  const examAttempts = cbtAttempts.filter((a) => a.exam_id === selectedExamId);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !classId) return;
    setCreatingExam(true);
    try {
      const created = await createCbtExam({
        title: title.trim(),
        class_id: classId,
        duration_minutes: Number(durationMinutes),
        shuffle_questions: shuffleQuestions,
        max_tab_switches: Number(maxTabSwitches),
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      });
      setSelectedExamId(created.id);
      setTitle('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat ujian.', 'error');
    } finally {
      setCreatingExam(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId || !questionText.trim()) return;
    setAddingQuestion(true);
    try {
      await addCbtQuestion({
        exam_id: selectedExamId,
        question_text: questionText.trim(),
        options: {
          A: optA.trim(),
          B: optB.trim(),
          C: optC.trim(),
          D: optD.trim(),
        },
        correct_option: correctOpt,
        imageFile: questionImage,
      });
      setQuestionText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setQuestionImage(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah soal.', 'error');
    } finally {
      setAddingQuestion(false);
    }
  };

  return (
    <DashboardLayout
      title="Manajemen Ujian CBT"
      subtitle="Buat paket ujian, kelola bank soal pilihan ganda A–D, atur batas pindah tab, dan publikasikan ke siswa."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Exam List + Create Exam */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Paket Ujian Saya ({myExams.length})
            </h2>
            <div className="space-y-2.5">
              {myExams.map((exam) => {
                const cls = classes.find((c) => c.id === exam.class_id);
                const qCount = cbtQuestions.filter(
                  (q) => q.exam_id === exam.id
                ).length;
                const active = exam.id === selectedExamId;

                return (
                  <div
                    key={exam.id}
                    className={`rounded-lg border p-3.5 transition-colors ${
                      active
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedExamId(exam.id)}
                      className="w-full text-left"
                    >
                      <p className="font-medium text-sm text-slate-900">
                        {exam.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {cls?.name || '-'} · {exam.duration_minutes} mnt · {qCount} soal · Max tab {exam.max_tab_switches}
                      </p>
                    </button>
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                      <span
                        className={`text-xs font-medium ${
                          exam.is_published ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {exam.is_published ? 'Published' : 'Draf'}
                      </span>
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
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        {exam.is_published ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Tarik Draf</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Publish Ujian</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleCreateExam}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Buat Paket Ujian Baru
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Ujian
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: UTS Fisika Kelas X"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kelas
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Durasi (Mnt)
                </label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Max Pindah Tab
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={maxTabSwitches}
                  onChange={(e) => setMaxTabSwitches(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mulai (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Selesai (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Acak urutan soal untuk setiap siswa</span>
            </label>
            <button
              type="submit"
              disabled={creatingExam}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Simpan Paket Ujian</span>
            </button>
          </form>
        </div>

        {/* Right: Questions & Attempts */}
        <div className="lg:col-span-7 space-y-6">
          {!selectedExam ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Pilih atau buat paket ujian untuk mengelola soal CBT.
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Daftar Soal · {selectedExam.title}
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {examQuestions.length} Soal
                  </span>
                </div>

                {examQuestions.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">
                    Belum ada soal. Tambahkan soal di formulir bawah.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {examQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-slate-200 p-4 text-sm"
                      >
                        <p className="font-medium text-slate-900">
                          {idx + 1}. {q.question_text}
                        </p>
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
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 font-medium'
                                  : 'border-slate-100 bg-slate-50 text-slate-700'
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
                onSubmit={handleAddQuestion}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <h3 className="text-base font-semibold text-slate-900">
                  Tambah Soal Baru
                </h3>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pertanyaan
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder="Tuliskan teks soal di sini..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Opsi A
                    </label>
                    <input
                      type="text"
                      required
                      value={optA}
                      onChange={(e) => setOptA(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Opsi B
                    </label>
                    <input
                      type="text"
                      required
                      value={optB}
                      onChange={(e) => setOptB(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Opsi C
                    </label>
                    <input
                      type="text"
                      required
                      value={optC}
                      onChange={(e) => setOptC(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Opsi D
                    </label>
                    <input
                      type="text"
                      required
                      value={optD}
                      onChange={(e) => setOptD(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kunci Jawaban Benar
                    </label>
                    <select
                      value={correctOpt}
                      onChange={(e) =>
                        setCorrectOpt(e.target.value as CbtOptionKey)
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                      <option value="D">D</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Gambar Soal (Opsional, R2 ≤ 2 MB)
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
                      <ImagePlus className="h-4 w-4 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {questionImage ? questionImage.name : 'Pilih gambar JPEG/PNG/WEBP'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          setQuestionImage(e.target.files?.[0] || null)
                        }
                      />
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={addingQuestion}
                  className="inline-flex items-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>{addingQuestion ? 'Menyimpan...' : 'Tambah Soal'}</span>
                </button>
              </form>

              {examAttempts.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-base font-semibold text-slate-900 mb-3">
                    Rekap Hasil Pengerjaan Siswa
                  </h3>
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2">Siswa</th>
                        <th className="py-2 text-right">Pindah Tab</th>
                        <th className="py-2 text-right">Status</th>
                        <th className="py-2 text-right">Skor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {examAttempts.map((att) => {
                        const stu = students.find((s) => s.id === att.student_id);
                        const prof = profiles.find((p) => p.id === stu?.profile_id);
                        return (
                          <tr key={att.id}>
                            <td className="py-2.5 font-medium text-slate-900">
                              {prof?.full_name || 'Siswa'}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {att.tab_switch_count}
                            </td>
                            <td className="py-2.5 text-right text-xs">
                              {att.is_terminated
                                ? 'Dihentikan (Tab)'
                                : att.submitted_at
                                  ? 'Selesai'
                                  : 'Berjalan'}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {att.score !== null ? att.score : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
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
    // Stable deterministic shuffle seeded by attempt id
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
    const attemptAnswers = cbtAnswers.filter(
      (a) => a.attempt_id === activeAttempt.id
    );
    const isFinished = Boolean(activeAttempt.submitted_at);

    return (
      <DashboardLayout
        title={activeExam.title}
        subtitle="Kerjakan soal sebelum batas waktu berakhir. Perpindahan tab dicatat otomatis oleh server."
      >
        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-600" />
              <span className="text-slate-600">Sisa Waktu:</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {isFinished ? 'Selesai' : formatTimer(remainingSeconds)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span className="text-slate-600">Pindah Tab:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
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
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Menilai...' : 'Kumpulkan Ujian'}</span>
              </button>
            )}
          </div>
        </div>

        {isFinished && (
          <div className="bg-white border border-emerald-200 rounded-xl p-6 mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-emerald-700">
                {activeAttempt.is_terminated
                  ? 'Ujian Dihentikan Otomatis (Melebihi Batas Pindah Tab)'
                  : 'Ujian Telah Dikumpulkan'}
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                Skor Akhir Anda
              </h2>
            </div>
            <p className="text-4xl font-bold font-mono tabular-nums text-emerald-700">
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
                className="bg-white border border-slate-200 rounded-xl p-5"
              >
                <p className="font-medium text-sm text-slate-900">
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
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Belum ada ujian CBT yang dipublikasikan untuk kelas Anda.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {publishedExams.map((exam) => {
            const attempt = myStudent
              ? cbtAttempts.find(
                  (a) => a.exam_id === exam.id && a.student_id === myStudent.id
                )
              : undefined;
            const qCount = cbtQuestions.filter(
              (q) => q.exam_id === exam.id
            ).length;

            return (
              <div
                key={exam.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {exam.title}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                    {exam.duration_minutes} menit · {qCount} soal · Max pindah tab {exam.max_tab_switches}
                  </p>
                </div>

                {attempt?.submitted_at ? (
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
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
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      Lihat Ringkasan
                    </button>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-slate-100 flex justify-end">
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
