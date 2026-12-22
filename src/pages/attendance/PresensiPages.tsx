import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Download, Save } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';
import { exportMonthlyAttendanceMatrixCsv } from '../../lib/csv';
import { getTodayWIBIso } from '../../lib/datetime';
import type { Attendance, AttendanceStatus } from '../../types/educore';

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'hadir',
    label: 'Hadir',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
  },
  {
    value: 'sakit',
    label: 'Sakit',
    activeClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    value: 'izin',
    label: 'Izin',
    activeClass: 'bg-indigo-600 text-white border-indigo-600',
  },
  {
    value: 'alpha',
    label: 'Alpha',
    activeClass: 'bg-red-600 text-white border-red-600',
  },
];

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export function GuruPresensiPage() {
  const {
    session,
    classes,
    students,
    profiles,
    attendances,
    upsertAttendances,
    notify,
  } = useEduCore();

  const homeroomClasses = useMemo(() => {
    if (!session) return [];
    const mine = classes.filter((c) => c.homeroom_teacher_id === session.id);
    return mine.length > 0 ? mine : classes;
  }, [classes, session]);

  const [selectedClassId, setSelectedClassId] = useState(
    homeroomClasses[0]?.id || ''
  );
  const [selectedDate, setSelectedDate] = useState(
    () => getTodayWIBIso()
  );
  const [draftMap, setDraftMap] = useState<Record<string, AttendanceStatus>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.class_id === selectedClassId && s.is_active)
        .map((s) => {
          const p = profiles.find((pr) => pr.id === s.profile_id);
          return {
            ...s,
            full_name: p?.full_name || 'Siswa',
            nisn: p?.nisn || '-',
          };
        }),
    [students, profiles, selectedClassId]
  );

  useEffect(() => {
    if (!selectedClassId && homeroomClasses[0]) {
      setSelectedClassId(homeroomClasses[0].id);
    }
  }, [homeroomClasses, selectedClassId]);

  useEffect(() => {
    const nextStatusMap: Record<string, AttendanceStatus> = {};
    const nextNoteMap: Record<string, string> = {};
    for (const stu of classStudents) {
      const existing = attendances.find(
        (a) => a.student_id === stu.id && a.date === selectedDate
      );
      nextStatusMap[stu.id] = existing ? existing.status : 'hadir';
      nextNoteMap[stu.id] = existing?.note || '';
    }
    setDraftMap(nextStatusMap);
    setNoteMap(nextNoteMap);
  }, [classStudents, attendances, selectedDate]);

  const markAllPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of classStudents) {
      next[stu.id] = 'hadir';
    }
    setDraftMap(next);
  };

  const handleSave = async () => {
    if (!selectedClassId || classStudents.length === 0) return;
    setSaving(true);
    try {
      const payload = classStudents.map((stu) => ({
        student_id: stu.id,
        class_id: selectedClassId,
        date: selectedDate,
        status: draftMap[stu.id] || 'hadir',
        note: noteMap[stu.id]?.trim() || null,
      }));
      await upsertAttendances(payload);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan presensi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportMonthlyCsv = () => {
    const cls = classes.find((c) => c.id === selectedClassId);
    if (!cls) return;
    const [yrStr, moStr] = selectedDate.split('-');
    exportMonthlyAttendanceMatrixCsv({
      className: cls.name,
      month: Number(moStr) || new Date().getMonth() + 1,
      year: Number(yrStr) || new Date().getFullYear(),
      students: classStudents,
      attendances,
    });
    notify(`Rekap presensi ${cls.name} (${moStr}/${yrStr}) diunduh.`, 'success');
  };

  return (
    <DashboardLayout
      title="Presensi Cepat Wali Kelas"
      subtitle="Pilih kelas perwalian dan tanggal untuk mencatat status kehadiran beserta catatan sakit/izin siswa."
    >
      <div className="bg-surface-card border border-border-subtle rounded-xl p-5 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Kelas Perwalian
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {homeroomClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · Tingkat {c.grade_level}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Tanggal Presensi
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={classStudents.length === 0}
            onClick={handleExportMonthlyCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Ekspor CSV Bulan Ini</span>
          </button>
          <button
            type="button"
            onClick={markAllPresent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Tandai Semua Hadir</span>
          </button>
          <button
            type="button"
            disabled={saving || classStudents.length === 0}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Presensi'}</span>
          </button>
        </div>
      </div>

      <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">NISN</th>
                <th className="py-3 px-4">Catatan (Sakit / Izin / Keterangan)</th>
                <th className="py-3 px-4 text-right">Status Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-sm">
              {classStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                    Belum ada siswa aktif di kelas ini.
                  </td>
                </tr>
              ) : (
                classStudents.map((stu) => {
                  const currentStatus = draftMap[stu.id] || 'hadir';
                  return (
                    <tr key={stu.id} className="hover:bg-surface-muted/60">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {stu.full_name}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {stu.nisn}
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        <input
                          type="text"
                          value={noteMap[stu.id] || ''}
                          onChange={(e) =>
                            setNoteMap((prev) => ({
                              ...prev,
                              [stu.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            currentStatus === 'hadir'
                              ? 'Catatan opsional...'
                              : 'Tulis alasan sakit / izin / keterangan...'
                          }
                          className="w-full rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex justify-end gap-1.5">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setDraftMap((prev) => ({
                                  ...prev,
                                  [stu.id]: opt.value,
                                }))
                              }
                              className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                                currentStatus === opt.value
                                  ? opt.activeClass
                                  : 'border-border-subtle bg-surface-card text-slate-600 dark:text-slate-300 hover:bg-surface-muted'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function ReadOnlyPresensiPage({ mode }: { mode: 'siswa' | 'wali' }) {
  const { session, students, profiles, classes, attendances } = useEduCore();
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedDayStr, setSelectedDayStr] = useState<string | null>(null);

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
  }, [students, profiles, classes, session, mode]);

  useEffect(() => {
    if (targetStudents.length > 0 && !targetStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(targetStudents[0].id);
    }
  }, [targetStudents, selectedStudentId]);

  const activeStudent =
    targetStudents.find((s) => s.id === selectedStudentId) || targetStudents[0] || null;

  const studentAttendances = useMemo(() => {
    if (!activeStudent) return [];
    return attendances
      .filter((a) => a.student_id === activeStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendances, activeStudent]);

  const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-`;
  const monthAttendances = useMemo(
    () => studentAttendances.filter((a) => a.date.startsWith(monthPrefix)),
    [studentAttendances, monthPrefix]
  );

  const monthCounts = useMemo(() => {
    const hadir = monthAttendances.filter((a) => a.status === 'hadir').length;
    const sakit = monthAttendances.filter((a) => a.status === 'sakit').length;
    const izin = monthAttendances.filter((a) => a.status === 'izin').length;
    const alpha = monthAttendances.filter((a) => a.status === 'alpha').length;
    const total = hadir + sakit + izin + alpha;
    const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;
    return { hadir, sakit, izin, alpha, total, pct };
  }, [monthAttendances]);

  // Last 3 months statistics (relative to selectedMonth/selectedYear)
  const threeMonthStats = useMemo(() => {
    const buckets: Array<{
      label: string;
      hadir: number;
      sakit: number;
      izin: number;
      alpha: number;
      total: number;
      pct: number;
    }> = [];
    for (let offset = 2; offset >= 0; offset -= 1) {
      const d = new Date(selectedYear, selectedMonth - 1 - offset, 1);
      const yr = d.getFullYear();
      const mo = d.getMonth() + 1;
      const prefix = `${yr}-${String(mo).padStart(2, '0')}-`;
      const items = studentAttendances.filter((a) => a.date.startsWith(prefix));
      const hadir = items.filter((a) => a.status === 'hadir').length;
      const sakit = items.filter((a) => a.status === 'sakit').length;
      const izin = items.filter((a) => a.status === 'izin').length;
      const alpha = items.filter((a) => a.status === 'alpha').length;
      const total = hadir + sakit + izin + alpha;
      buckets.push({
        label: `${MONTH_NAMES_ID[mo - 1]} ${yr}`,
        hadir,
        sakit,
        izin,
        alpha,
        total,
        pct: total > 0 ? Math.round((hadir / total) * 100) : 0,
      });
    }
    return buckets;
  }, [selectedYear, selectedMonth, studentAttendances]);

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const firstDayJs = new Date(selectedYear, selectedMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingEmpty = (firstDayJs + 6) % 7; // Mon=0..Sun=6
    const attByDate = new Map<string, Attendance>();
    for (const att of monthAttendances) {
      attByDate.set(att.date, att);
    }

    const cells: Array<{
      key: string;
      day: number | null;
      dateStr: string | null;
      record: Attendance | null;
    }> = [];

    for (let i = 0; i < leadingEmpty; i += 1) {
      cells.push({ key: `empty-${i}`, day: null, dateStr: null, record: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${monthPrefix}${String(d).padStart(2, '0')}`;
      cells.push({
        key: dateStr,
        day: d,
        dateStr,
        record: attByDate.get(dateStr) || null,
      });
    }
    return cells;
  }, [selectedYear, selectedMonth, monthPrefix, monthAttendances]);

  const shiftMonth = (delta: number) => {
    const d = new Date(selectedYear, selectedMonth - 1 + delta, 1);
    setSelectedYear(d.getFullYear());
    setSelectedMonth(d.getMonth() + 1);
    setSelectedDayStr(null);
  };

  const selectedDayRecord = selectedDayStr
    ? monthAttendances.find((a) => a.date === selectedDayStr) || null
    : null;

  return (
    <DashboardLayout
      title={mode === 'siswa' ? 'Riwayat Presensi Saya' : 'Riwayat Presensi Anak'}
      subtitle="Kalender kehadiran bulanan, statistik 3 bulan terakhir, dan catatan wali kelas."
    >
      {/* Header Controls: Child selector + Month navigator */}
      <div className="bg-surface-card border border-border-subtle rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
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
              <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-300">Kelas {activeStudent.class_name}</span>
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-2 rounded-lg border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-muted text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-[155px] justify-center">
            <CalendarDays className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>
              {MONTH_NAMES_ID[selectedMonth - 1]} {selectedYear}
            </span>
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-2 rounded-lg border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bulan Berjalan Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-6">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Kehadiran Bulan Ini</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {monthCounts.pct}%
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Hadir</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {monthCounts.hadir}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sakit</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
            {monthCounts.sakit}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Izin</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
            {monthCounts.izin}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Alpha</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-300">
            {monthCounts.alpha}
          </p>
        </div>
      </div>

      {/* Kalender Bulanan + Ringkasan 3 Bulan Terakhir */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6 items-start">
        <div className="lg:col-span-8 bg-surface-card border border-border-subtle rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Kalender Kehadiran — {MONTH_NAMES_ID[selectedMonth - 1]} {selectedYear}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
              <span className="text-emerald-700 dark:text-emerald-300">■ Hadir</span>
              <span className="text-amber-700 dark:text-amber-300">■ Sakit</span>
              <span className="text-indigo-700 dark:text-indigo-300">■ Izin</span>
              <span className="text-red-700 dark:text-red-300">■ Alpha</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            {WEEKDAYS_ID.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell) => {
              if (!cell.day) {
                return <div key={cell.key} className="h-16 rounded-lg bg-surface-muted/60" />;
              }
              const st = cell.record?.status;
              const styleClass =
                st === 'hadir'
                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                  : st === 'sakit'
                    ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100'
                    : st === 'izin'
                      ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100'
                      : st === 'alpha'
                        ? 'border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-100'
                        : 'border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200';

              const isSelected = selectedDayStr === cell.dateStr;

              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() =>
                    setSelectedDayStr(
                      isSelected ? null : cell.dateStr
                    )
                  }
                  title={cell.record?.note || undefined}
                  className={`h-16 p-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors ${styleClass} ${
                    isSelected ? 'ring-2 ring-indigo-600' : 'hover:border-border-strong'
                  }`}
                >
                  <span className="font-mono tabular-nums text-xs font-semibold">
                    {cell.day}
                  </span>
                  {st ? (
                    <span className="text-[10px] font-semibold uppercase tracking-wide truncate">
                      {st}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">-</span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedDayStr && (
            <div className="mt-4 rounded-lg border border-border-subtle bg-surface-muted p-3 text-xs">
              <p className="font-medium text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                Tanggal {selectedDayStr}
              </p>
              {selectedDayRecord ? (
                <p className="mt-1 text-slate-700 dark:text-slate-200">
                  Status: <span className="font-semibold uppercase">{selectedDayRecord.status}</span>
                  {selectedDayRecord.note
                    ? ` · Catatan: ${selectedDayRecord.note}`
                    : ' · Tidak ada catatan tambahan.'}
                </p>
              ) : (
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Tidak ada catatan presensi pada tanggal ini.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Statistik 3 Bulan Terakhir */}
        <div className="lg:col-span-4 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Statistik 3 Bulan Terakhir
          </h2>
          <div className="space-y-3">
            {threeMonthStats.map((bucket) => (
              <div
                key={bucket.label}
                className="rounded-lg border border-border-subtle p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-100">{bucket.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {bucket.pct}% hadir
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{ width: `${bucket.pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>H: {bucket.hadir}</span>
                  <span>S: {bucket.sakit}</span>
                  <span>I: {bucket.izin}</span>
                  <span>A: {bucket.alpha}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabel Riwayat Lengkap + Catatan */}
      <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle bg-surface-muted/70">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Daftar Riwayat Presensi & Catatan
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Tanggal</th>
                {mode === 'wali' && <th className="py-3 px-4">Nama Siswa</th>}
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-sm">
              {studentAttendances.length === 0 ? (
                <tr>
                  <td
                    colSpan={mode === 'wali' ? 5 : 4}
                    className="py-10 px-4 text-center text-slate-500 dark:text-slate-400"
                  >
                    Belum ada catatan presensi yang tersimpan.
                  </td>
                </tr>
              ) : (
                studentAttendances.map((att) => {
                  const cls = classes.find((c) => c.id === att.class_id);
                  const statusColor =
                    att.status === 'hadir'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : att.status === 'alpha'
                        ? 'text-red-700 dark:text-red-300'
                        : att.status === 'sakit'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-indigo-700 dark:text-indigo-300';

                  return (
                    <tr key={att.id} className="hover:bg-surface-muted/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {att.date}
                      </td>
                      {mode === 'wali' && (
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {activeStudent?.full_name || 'Siswa'}
                        </td>
                      )}
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {cls?.name || '-'}
                      </td>
                      <td className={`py-3 px-4 font-medium capitalize ${statusColor}`}>
                        {att.status}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 text-xs">
                        {att.note || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
