import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Award, Download, Printer, Save } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState, InlineSpinner, TableSkeleton } from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import { downloadCsv } from '../../lib/csv';
import {
  computeWeightedFinalScore,
  getPredikat,
  GRADE_WEIGHTS_FORMULA_LABEL,
} from '../../lib/grading';
import type { GradeComponent } from '../../types/educore';

const SUBJECT_PRESETS = [
  'Matematika Wajib',
  'Fisika',
  'Kimia',
  'Biologi',
  'Bahasa Indonesia',
  'Bahasa Inggris',
  'Sejarah Indonesia',
  'Informatika',
];

const WEIGHTS_LABEL = 'Bobot Tetap: Tugas 30% · UTS 30% · UAS 40%';

interface ServerGradeSummaryRow {
  student_id: string;
  class_id: string;
  subject: string;
  tugas: number | null;
  uts: number | null;
  uas: number | null;
  final_score: number | null;
}

export function GuruNilaiPage() {
  const {
    session,
    dataLoading,
    classes,
    students,
    profiles,
    gradeEntries,
    getAuthHeaders,
    upsertGradeEntries,
    notify,
  } = useEduCore();

  const availableClasses = useMemo(() => {
    if (!session) return classes;
    const mine = classes.filter((c) => c.homeroom_teacher_id === session.id);
    const others = classes.filter((c) => c.homeroom_teacher_id !== session.id);
    return [...mine, ...others];
  }, [classes, session]);

  const [selectedClassId, setSelectedClassId] = useState(
    availableClasses[0]?.id || ''
  );
  const [subject, setSubject] = useState(SUBJECT_PRESETS[0]);
  const [draftGrid, setDraftGrid] = useState<
    Record<string, { tugas: string; uts: string; uas: string }>
  >({});
  const [serverSummaries, setServerSummaries] = useState<ServerGradeSummaryRow[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedClassId && availableClasses[0]) {
      setSelectedClassId(availableClasses[0].id);
    }
  }, [availableClasses, selectedClassId]);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.class_id === selectedClassId && s.is_active)
        .map((s) => {
          const prof = profiles.find((p) => p.id === s.profile_id);
          return {
            ...s,
            full_name: prof?.full_name || 'Siswa',
            nisn: prof?.nisn || '-',
          };
        }),
    [students, profiles, selectedClassId]
  );

  const loadServerSummary = useCallback(async () => {
    if (!session || !selectedClassId || !subject.trim()) return;
    setLoadingSummary(true);
    try {
      const qs = new URLSearchParams({
        class_id: selectedClassId,
        subject: subject.trim(),
      });
      const resp = await fetch(`/api/grades/summary?${qs.toString()}`, {
        headers: getAuthHeaders(),
      });
      if (resp.ok) {
        const json = await resp.json();
        setServerSummaries((json.summaries || json.data?.summaries || []) as ServerGradeSummaryRow[]);
      }
    } catch {
      // Fallback gracefully when offline
    } finally {
      setLoadingSummary(false);
    }
  }, [session, selectedClassId, subject, getAuthHeaders]);

  useEffect(() => {
    void loadServerSummary();
  }, [loadServerSummary]);

  useEffect(() => {
    const cleanSubject = subject.trim().toLowerCase();
    const nextGrid: Record<string, { tugas: string; uts: string; uas: string }> = {};
    for (const stu of classStudents) {
      const stuGrades = gradeEntries.filter(
        (g) =>
          g.student_id === stu.id &&
          g.subject.trim().toLowerCase() === cleanSubject
      );
      const t = stuGrades.find((g) => g.component === 'tugas')?.score;
      const u1 = stuGrades.find((g) => g.component === 'uts')?.score;
      const u2 = stuGrades.find((g) => g.component === 'uas')?.score;
      nextGrid[stu.id] = {
        tugas: t !== undefined ? String(t) : '',
        uts: u1 !== undefined ? String(u1) : '',
        uas: u2 !== undefined ? String(u2) : '',
      };
    }
    setDraftGrid(nextGrid);
  }, [classStudents, gradeEntries, subject]);

  const handleCellChange = (
    studentId: string,
    comp: GradeComponent,
    value: string
  ) => {
    setDraftGrid((prev) => ({
      ...prev,
      [studentId]: {
        tugas: prev[studentId]?.tugas ?? '',
        uts: prev[studentId]?.uts ?? '',
        uas: prev[studentId]?.uas ?? '',
        [comp]: value,
      },
    }));
  };

  const handleSaveBatch = async () => {
    const cleanSubject = subject.trim();
    if (!selectedClassId || !cleanSubject) {
      notify('Pilih kelas dan isi nama mata pelajaran.', 'error');
      return;
    }

    const records: Array<{
      student_id: string;
      class_id: string;
      subject: string;
      component: GradeComponent;
      score: number;
    }> = [];

    for (const stu of classStudents) {
      const row = draftGrid[stu.id];
      if (!row) continue;
      for (const comp of ['tugas', 'uts', 'uas'] as GradeComponent[]) {
        const raw = (row[comp] || '').trim();
        if (raw === '') continue;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          notify(
            `Nilai ${comp.toUpperCase()} untuk ${stu.full_name} harus angka antara 0 dan 100.`,
            'error'
          );
          return;
        }
        records.push({
          student_id: stu.id,
          class_id: selectedClassId,
          subject: cleanSubject,
          component: comp,
          score: Number(num.toFixed(2)),
        });
      }
    }

    if (records.length === 0) {
      notify('Isi minimal satu nilai siswa sebelum menyimpan batch.', 'info');
      return;
    }

    setSaving(true);
    try {
      await upsertGradeEntries(records);
      await loadServerSummary();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan nilai.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const recapRows = useMemo(() => {
    const cleanSubject = subject.trim().toLowerCase();
    return classStudents.map((stu) => {
      const srv = serverSummaries.find(
        (s) =>
          s.student_id === stu.id &&
          s.subject.trim().toLowerCase() === cleanSubject
      );
      const stuGrades = gradeEntries.filter(
        (g) =>
          g.student_id === stu.id &&
          g.subject.trim().toLowerCase() === cleanSubject
      );
      const tugas = stuGrades.find((g) => g.component === 'tugas')?.score ?? srv?.tugas ?? null;
      const uts = stuGrades.find((g) => g.component === 'uts')?.score ?? srv?.uts ?? null;
      const uas = stuGrades.find((g) => g.component === 'uas')?.score ?? srv?.uas ?? null;

      // Prefer server calculation on live mode; use identical formula if demo mutated locally
      const finalScore =
        !session?.isDemo && srv
          ? srv.final_score
          : computeWeightedFinalScore({ tugas, uts, uas }) ?? srv?.final_score ?? null;
      const predikat = getPredikat(finalScore);
      return {
        ...stu,
        tugas,
        uts,
        uas,
        finalScore,
        predikat,
      };
    });
  }, [classStudents, gradeEntries, serverSummaries, subject, session?.isDemo]);

  const handleExportCsv = () => {
    const cls = classes.find((c) => c.id === selectedClassId);
    const safeCls = (cls?.name || 'kelas').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const safeSubj = subject.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadCsv(
      `nilai_${safeCls}_${safeSubj}.csv`,
      [
        'NISN',
        'Nama Siswa',
        'Mata Pelajaran',
        'Tugas (30%)',
        'UTS (30%)',
        'UAS (40%)',
        'Nilai Akhir (Server)',
        'Predikat',
      ],
      recapRows.map((r) => [
        r.nisn,
        r.full_name,
        subject.trim(),
        r.tugas ?? '',
        r.uts ?? '',
        r.uas ?? '',
        r.finalScore ?? '',
        r.predikat.grade,
      ])
    );
    notify('Rekap nilai kelas berhasil diekspor ke CSV.', 'success');
  };

  return (
    <DashboardLayout
      title="Penilaian & Input Nilai Siswa"
      subtitle="Input inline Tugas, UTS, dan UAS per mata pelajaran. Nilai akhir dihitung di server dengan bobot Tugas 30%, UTS 30%, dan UAS 40%."
    >
      {/* Controls */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-5 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Kelas
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · Tingkat {c.grade_level}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Mata Pelajaran
            </label>
            <input
              type="text"
              list="educore-subject-list"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Contoh: Matematika Wajib"
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-[220px]"
            />
            <datalist id="educore-subject-list">
              {SUBJECT_PRESETS.map((sub) => (
                <option key={sub} value={sub} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={recapRows.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            disabled={saving || classStudents.length === 0}
            onClick={handleSaveBatch}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? <InlineSpinner /> : <Save className="h-4 w-4" />}
            <span>{saving ? 'Menyimpan Batch...' : 'Simpan Batch Nilai'}</span>
          </button>
        </div>
      </div>

      <div className="mb-4 rounded-xl border border-indigo-100 dark:border-indigo-800/50 bg-indigo-50/60 dark:bg-indigo-950/40 px-4 py-2.5 text-xs text-indigo-900 dark:text-indigo-100 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Rumus Server:</strong> {GRADE_WEIGHTS_FORMULA_LABEL} ({WEIGHTS_LABEL})
        </span>
        <span className="font-mono text-indigo-700 dark:text-indigo-300">
          {loadingSummary ? 'Menghitung di server...' : 'Skor akhir sinkron server'}
        </span>
      </div>

      {dataLoading ? (
        <TableSkeleton rows={5} cols={7} />
      ) : classStudents.length === 0 ? (
        <EmptyState
          icon={Award}
          title="Belum ada siswa aktif di kelas ini"
          description="Pilih kelas lain atau tambahkan data siswa melalui Master Data TU."
        />
      ) : (
        <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle bg-surface-muted/70 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Tabel Input Inline Siswa × Komponen — {subject || 'Mata Pelajaran'}
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{WEIGHTS_LABEL}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Siswa</th>
                  <th className="py-3 px-3 text-right">Tugas (30%)</th>
                  <th className="py-3 px-3 text-right">UTS (30%)</th>
                  <th className="py-3 px-3 text-right">UAS (40%)</th>
                  <th className="py-3 px-4 text-right">Nilai Akhir (Server)</th>
                  <th className="py-3 px-4">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {recapRows.map((row) => {
                  const draft = draftGrid[row.id] || { tugas: '', uts: '', uas: '' };
                  return (
                    <tr key={row.id} className="hover:bg-surface-muted/70">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{row.full_name}</p>
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.nisn}
                        </p>
                      </td>
                      {(['tugas', 'uts', 'uas'] as GradeComponent[]).map((comp) => (
                        <td key={comp} className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            aria-label={`Nilai ${comp.toUpperCase()} ${row.full_name}`}
                            value={draft[comp]}
                            onChange={(e) =>
                              handleCellChange(row.id, comp, e.target.value)
                            }
                            placeholder="0–100"
                            className="w-20 rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-right text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </td>
                      ))}
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {row.finalScore ?? '-'}
                      </td>
                      <td className={`py-2.5 px-4 text-xs font-semibold ${row.predikat.colorClass}`}>
                        {row.predikat.grade} · {row.predikat.label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

function useRaporStudentData(mode: 'siswa' | 'wali', requestedStudentId?: string) {
  const { session, students, profiles, classes, gradeEntries, getAuthHeaders } = useEduCore();
  const [selectedStudentId, setSelectedStudentId] = useState(requestedStudentId || '');
  const [serverRows, setServerRows] = useState<ServerGradeSummaryRow[]>([]);
  const [loading, setLoading] = useState(false);

  const targetStudents = useMemo(() => {
    if (!session) return [];
    const matched =
      mode === 'siswa'
        ? students.filter((s) => s.profile_id === session.id)
        : students.filter((s) => s.guardian_id === session.id);

    return matched.map((s) => {
      const prof = profiles.find((p) => p.id === s.profile_id);
      const cls = classes.find((c) => c.id === s.class_id);
      const homeroom = cls?.homeroom_teacher_id
        ? profiles.find((p) => p.id === cls.homeroom_teacher_id)
        : null;
      return {
        ...s,
        full_name: prof?.full_name || 'Siswa',
        nisn: prof?.nisn || '-',
        class_name: cls?.name || '-',
        homeroom_name: homeroom?.full_name || 'Wali Kelas',
      };
    });
  }, [students, profiles, classes, session, mode]);

  useEffect(() => {
    if (
      requestedStudentId &&
      targetStudents.some((s) => s.id === requestedStudentId)
    ) {
      setSelectedStudentId(requestedStudentId);
      return;
    }
    if (
      targetStudents.length > 0 &&
      !targetStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(targetStudents[0].id);
    }
  }, [targetStudents, selectedStudentId, requestedStudentId]);

  const activeStudent =
    targetStudents.find((s) => s.id === selectedStudentId) || targetStudents[0] || null;

  useEffect(() => {
    let active = true;
    async function load() {
      if (!activeStudent || !session) return;
      setLoading(true);
      try {
        const resp = await fetch(
          `/api/grades/summary?student_id=${encodeURIComponent(activeStudent.id)}`,
          { headers: getAuthHeaders() }
        );
        if (resp.ok) {
          const json = await resp.json();
          if (active) {
            setServerRows((json.summaries || json.data?.summaries || []) as ServerGradeSummaryRow[]);
          }
        }
      } catch {
        // Use context entries on offline demo fallback
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [activeStudent?.id, session, getAuthHeaders]);

  const subjectSummaries = useMemo(() => {
    if (!activeStudent) return [];
    const stuGrades = gradeEntries.filter((g) => g.student_id === activeStudent.id);
    const subjectNames = new Set<string>([
      ...stuGrades.map((g) => g.subject),
      ...serverRows.map((s) => s.subject),
    ]);

    return Array.from(subjectNames)
      .sort((a, b) => a.localeCompare(b))
      .map((subjectName) => {
        const entries = stuGrades.filter(
          (g) => g.subject.trim().toLowerCase() === subjectName.trim().toLowerCase()
        );
        const srv = serverRows.find(
          (s) => s.subject.trim().toLowerCase() === subjectName.trim().toLowerCase()
        );
        const tugas = entries.find((e) => e.component === 'tugas')?.score ?? srv?.tugas ?? null;
        const uts = entries.find((e) => e.component === 'uts')?.score ?? srv?.uts ?? null;
        const uas = entries.find((e) => e.component === 'uas')?.score ?? srv?.uas ?? null;

        const finalScore =
          !session?.isDemo && srv
            ? srv.final_score
            : computeWeightedFinalScore({ tugas, uts, uas }) ?? srv?.final_score ?? null;
        const predikat = getPredikat(finalScore);
        return {
          subject: subjectName,
          tugas,
          uts,
          uas,
          finalScore,
          predikat,
        };
      });
  }, [activeStudent, gradeEntries, serverRows, session?.isDemo]);

  const overallAverage = useMemo(() => {
    const scores = subjectSummaries
      .map((s) => s.finalScore)
      .filter((v): v is number => v !== null);
    if (scores.length === 0) return null;
    const sum = scores.reduce((acc, v) => acc + v, 0);
    return Number((sum / scores.length).toFixed(2));
  }, [subjectSummaries]);

  return {
    targetStudents,
    activeStudent,
    selectedStudentId,
    setSelectedStudentId,
    subjectSummaries,
    overallAverage,
    overallPredikat: getPredikat(overallAverage),
    loading,
  };
}

export function RaporSementaraPage({ mode }: { mode: 'siswa' | 'wali' }) {
  const {
    targetStudents,
    activeStudent,
    setSelectedStudentId,
    subjectSummaries,
    overallAverage,
    overallPredikat,
    loading,
  } = useRaporStudentData(mode);

  const printRoute =
    mode === 'siswa'
      ? '/dashboard/siswa/rapor/print'
      : `/dashboard/wali/rapor/print${
          activeStudent ? `?studentId=${encodeURIComponent(activeStudent.id)}` : ''
        }`;

  return (
    <DashboardLayout
      title={mode === 'siswa' ? 'Rapor Sementara Saya' : 'Rapor Sementara Anak'}
      subtitle="Rekap capaian nilai Tugas (30%), UTS (30%), dan UAS (40%) yang dihitung server untuk pemantauan akademik."
    >
      <div className="no-print bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {mode === 'wali' && targetStudents.length > 1 ? (
            <select
              value={activeStudent?.id || ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {targetStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.class_name})
                </option>
              ))}
            </select>
          ) : activeStudent ? (
            <div className="text-sm">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{activeStudent.full_name}</span>
              <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                NISN {activeStudent.nisn}
              </span>
              <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-300">Kelas {activeStudent.class_name}</span>
            </div>
          ) : (
            <span className="text-sm text-slate-500 dark:text-slate-400">
              Data siswa belum terhubung pada akun ini.
            </span>
          )}
        </div>

        <Link
          to={printRoute}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Rapor Sementara</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Mata Pelajaran Dinilai</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {subjectSummaries.length}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Rata-rata Nilai Akhir</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
            {overallAverage ?? '-'}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Predikat Sementara</p>
          <p className={`mt-1.5 text-2xl font-bold ${overallPredikat.colorClass}`}>
            {overallPredikat.grade} · {overallPredikat.label}
          </p>
        </div>
      </div>

      {loading && subjectSummaries.length === 0 ? (
        <TableSkeleton rows={4} cols={6} />
      ) : (
        <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-border-subtle bg-surface-muted/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Laporan Hasil Belajar Sementara — SakuSekolah
              </h2>
              {activeStudent && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Peserta Didik: {activeStudent.full_name} · Kelas {activeStudent.class_name} · Wali Kelas: {activeStudent.homeroom_name}
                </p>
              )}
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Angkatan {activeStudent?.enrollment_year || '-'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Mata Pelajaran</th>
                  <th className="py-3 px-4 text-right">Tugas (30%)</th>
                  <th className="py-3 px-4 text-right">UTS (30%)</th>
                  <th className="py-3 px-4 text-right">UAS (40%)</th>
                  <th className="py-3 px-4 text-right">Nilai Akhir</th>
                  <th className="py-3 px-6">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {subjectSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-6 text-center text-slate-500 dark:text-slate-400">
                      Belum ada nilai yang diinput oleh guru mata pelajaran.
                    </td>
                  </tr>
                ) : (
                  subjectSummaries.map((row) => (
                    <tr key={row.subject} className="hover:bg-surface-muted/70">
                      <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-slate-100">
                        {row.subject}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.tugas ?? '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.uts ?? '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.uas ?? '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {row.finalScore ?? '-'}
                      </td>
                      <td className={`py-3.5 px-6 text-xs font-semibold ${row.predikat.colorClass}`}>
                        {row.predikat.grade} · {row.predikat.label}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-3.5 border-t border-border-subtle bg-surface-muted text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              Rumus Nilai Akhir: 30% Tugas + 30% UTS + 40% UAS (dihitung di server).
            </span>
            <span>A ≥ 85 · B ≥ 75 · C ≥ 65 · D &lt; 65</span>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export function RaporPrintPage({ mode }: { mode: 'siswa' | 'wali' }) {
  const [searchParams] = useSearchParams();
  const requestedStudentId = searchParams.get('studentId') || undefined;
  const { profiles, schoolSettings } = useEduCore();
  const {
    activeStudent,
    subjectSummaries,
    overallAverage,
    overallPredikat,
  } = useRaporStudentData(mode, requestedStudentId);

  const principalProfile = profiles.find((p) => p.role === 'kepala_sekolah');
  const backPath = mode === 'siswa' ? '/dashboard/siswa/rapor' : '/dashboard/wali/rapor';

  return (
    <div className="min-h-screen bg-surface-muted py-8 px-4 print:bg-white print:p-0">
      <div className="no-print max-w-4xl mx-auto mb-4 flex items-center justify-between gap-4">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Rapor Sementara</span>
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Dokumen</span>
        </button>
      </div>

      <div className="print-sheet max-w-4xl mx-auto bg-surface-card border border-border-subtle rounded-xl p-8 sm:p-10 text-slate-900 dark:text-slate-100">
        {/* Kop Surat Sekolah */}
        <div className="border-b-2 border-slate-900 dark:border-slate-200 pb-4 mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {schoolSettings?.school_name || 'SMA Negeri / SakuSekolah'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {schoolSettings?.school_address || 'Laporan Hasil Belajar Sementara (Mid-Term / Semester Academic Transcript)'}
            </p>
          </div>
          <div className="text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <p>Tahun Ajaran {schoolSettings?.active_academic_year || '2026/2027'}</p>
            <p className="mt-0.5">
              Dicetak: {new Date().toLocaleDateString('id-ID')}
            </p>
          </div>
        </div>

        {/* Identitas Siswa */}
        {activeStudent ? (
          <div className="grid grid-cols-2 gap-4 text-sm mb-6 bg-surface-muted border border-border-subtle rounded-lg p-4 print:bg-white">
            <div className="space-y-1">
              <p>
                <span className="text-slate-500 dark:text-slate-400">Nama Peserta Didik:</span>{' '}
                <strong className="text-slate-900 dark:text-slate-100">{activeStudent.full_name}</strong>
              </p>
              <p>
                <span className="text-slate-500 dark:text-slate-400">NISN:</span>{' '}
                <span className="font-mono tabular-nums">{activeStudent.nisn}</span>
              </p>
            </div>
            <div className="space-y-1">
              <p>
                <span className="text-slate-500 dark:text-slate-400">Kelas:</span>{' '}
                <strong>{activeStudent.class_name}</strong>
              </p>
              <p>
                <span className="text-slate-500 dark:text-slate-400">Wali Kelas:</span>{' '}
                <span>{activeStudent.homeroom_name}</span>
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">Data peserta didik tidak ditemukan.</p>
        )}

        {/* Tabel Nilai */}
        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-left border-collapse border border-border-strong text-sm mb-6">
          <thead>
            <tr className="bg-surface-muted print:bg-slate-100 text-xs font-semibold text-slate-700 dark:text-slate-200 print:text-slate-700">
              <th className="border border-border-strong py-2.5 px-3 w-10 text-center">No</th>
              <th className="border border-border-strong py-2.5 px-4">Mata Pelajaran</th>
              <th className="border border-border-strong py-2.5 px-3 text-right">Tugas (30%)</th>
              <th className="border border-border-strong py-2.5 px-3 text-right">UTS (30%)</th>
              <th className="border border-border-strong py-2.5 px-3 text-right">UAS (40%)</th>
              <th className="border border-border-strong py-2.5 px-3 text-right">Nilai Akhir</th>
              <th className="border border-border-strong py-2.5 px-4">Predikat</th>
            </tr>
          </thead>
          <tbody>
            {subjectSummaries.length === 0 ? (
              <tr>
                <td colSpan={7} className="border border-border-strong py-6 px-4 text-center text-slate-500 dark:text-slate-400">
                  Belum ada nilai mata pelajaran tercatat.
                </td>
              </tr>
            ) : (
              subjectSummaries.map((row, idx) => (
                <tr key={row.subject}>
                  <td className="border border-border-strong py-2.5 px-3 text-center font-mono tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-border-strong py-2.5 px-4 font-medium">
                    {row.subject}
                  </td>
                  <td className="border border-border-strong py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.tugas ?? '-'}
                  </td>
                  <td className="border border-border-strong py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.uts ?? '-'}
                  </td>
                  <td className="border border-border-strong py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.uas ?? '-'}
                  </td>
                  <td className="border border-border-strong py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                    {row.finalScore ?? '-'}
                  </td>
                  <td className="border border-border-strong py-2.5 px-4 text-xs font-semibold">
                    {row.predikat.grade} ({row.predikat.label})
                  </td>
                </tr>
              ))
            )}
            <tr className="bg-surface-muted font-semibold">
              <td colSpan={5} className="border border-border-strong py-2.5 px-4 text-right">
                Rata-rata Keseluruhan
              </td>
              <td className="border border-border-strong py-2.5 px-3 text-right font-mono tabular-nums">
                {overallAverage ?? '-'}
              </td>
              <td className="border border-border-strong py-2.5 px-4 text-xs">
                {overallPredikat.grade} · {overallPredikat.label}
              </td>
            </tr>
          </tbody>
        </table>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-10">
          Keterangan Pembobotan: Nilai Akhir = 30% Tugas + 30% UTS + 40% UAS. Dokumen ini adalah rapor sementara hasil belajar berjalan sebelum penerbitan rapor resmi akhir semester.
        </p>

        {/* Kolom Tanda Tangan Wali Kelas & Kepala Sekolah */}
        <div className="grid grid-cols-2 gap-12 text-xs text-slate-800 dark:text-slate-100 pt-4">
          <div className="text-center">
            <p>Wali Kelas {activeStudent?.class_name || ''},</p>
            <p className="font-semibold">Wali Kelas</p>
            <div className="h-20" />
            <p className="border-t border-border-strong inline-block px-8 pt-1 font-medium">
              {activeStudent?.homeroom_name || 'Wali Kelas'}
            </p>
          </div>
          <div className="text-center">
            <p>Mengetahui,</p>
            <p className="font-semibold">Kepala Sekolah</p>
            <div className="h-20" />
            <p className="border-t border-border-strong inline-block px-8 pt-1 font-medium">
              {schoolSettings?.headmaster_name || principalProfile?.full_name || 'Kepala Sekolah'}
            </p>
            {principalProfile?.nip && (
              <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                NIP. {principalProfile.nip}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
