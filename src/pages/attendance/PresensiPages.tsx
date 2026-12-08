import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';
import type { AttendanceStatus } from '../../types/educore';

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
    new Date().toISOString().slice(0, 10)
  );
  const [draftMap, setDraftMap] = useState<Record<string, AttendanceStatus>>({});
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
    const nextMap: Record<string, AttendanceStatus> = {};
    for (const stu of classStudents) {
      const existing = attendances.find(
        (a) => a.student_id === stu.id && a.date === selectedDate
      );
      nextMap[stu.id] = existing ? existing.status : 'hadir';
    }
    setDraftMap(nextMap);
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
      }));
      await upsertAttendances(payload);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan presensi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Presensi Cepat Wali Kelas"
      subtitle="Pilih kelas perwalian dan tanggal untuk mencatat atau memperbarui kehadiran harian siswa."
    >
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Kelas Perwalian
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {homeroomClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · Tingkat {c.grade_level}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Tanggal Presensi
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={markAllPresent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">NISN</th>
                <th className="py-3 px-4 text-right">Status Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {classStudents.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-10 px-4 text-center text-slate-500">
                    Belum ada siswa aktif di kelas ini.
                  </td>
                </tr>
              ) : (
                classStudents.map((stu) => {
                  const currentStatus = draftMap[stu.id] || 'hadir';
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {stu.full_name}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {stu.nisn}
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
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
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

  const targetStudents = useMemo(() => {
    if (!session) return [];
    if (mode === 'siswa') {
      return students.filter((s) => s.profile_id === session.id);
    }
    return students.filter((s) => s.guardian_id === session.id);
  }, [students, session, mode]);

  const targetIds = useMemo(
    () => new Set(targetStudents.map((s) => s.id)),
    [targetStudents]
  );

  const myAttendances = useMemo(
    () =>
      attendances
        .filter((a) => targetIds.has(a.student_id))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [attendances, targetIds]
  );

  const counts = useMemo(() => {
    return {
      hadir: myAttendances.filter((a) => a.status === 'hadir').length,
      sakit: myAttendances.filter((a) => a.status === 'sakit').length,
      izin: myAttendances.filter((a) => a.status === 'izin').length,
      alpha: myAttendances.filter((a) => a.status === 'alpha').length,
    };
  }, [myAttendances]);

  return (
    <DashboardLayout
      title={mode === 'siswa' ? 'Riwayat Presensi Saya' : 'Riwayat Presensi Anak'}
      subtitle="Rekap kehadiran harian yang tercatat oleh wali kelas (hanya baca)."
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Hadir</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {counts.hadir}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Sakit</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {counts.sakit}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Izin</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-700">
            {counts.izin}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Alpha</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-700">
            {counts.alpha}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Tanggal</th>
              {mode === 'wali' && <th className="py-3 px-4">Nama Siswa</th>}
              <th className="py-3 px-4">Kelas</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {myAttendances.length === 0 ? (
              <tr>
                <td colSpan={mode === 'wali' ? 4 : 3} className="py-10 px-4 text-center text-slate-500">
                  Belum ada catatan presensi yang tersimpan.
                </td>
              </tr>
            ) : (
              myAttendances.map((att) => {
                const stu = targetStudents.find((s) => s.id === att.student_id);
                const prof = profiles.find((p) => p.id === stu?.profile_id);
                const cls = classes.find((c) => c.id === att.class_id);
                const statusColor =
                  att.status === 'hadir'
                    ? 'text-emerald-700'
                    : att.status === 'alpha'
                      ? 'text-red-700'
                      : att.status === 'sakit'
                        ? 'text-amber-700'
                        : 'text-indigo-700';

                return (
                  <tr key={att.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {att.date}
                    </td>
                    {mode === 'wali' && (
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {prof?.full_name || 'Siswa'}
                      </td>
                    )}
                    <td className="py-3 px-4 text-slate-600">{cls?.name || '-'}</td>
                    <td className={`py-3 px-4 font-medium capitalize ${statusColor}`}>
                      {att.status}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </DashboardLayout>
  );
}
