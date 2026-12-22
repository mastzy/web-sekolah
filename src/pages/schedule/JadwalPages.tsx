import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Edit3, MapPin, Plus, Trash2, User, X } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  CardSkeleton,
  EmptyState,
  ErrorBanner,
  InlineSpinner,
} from '../../components/UiStates';
import { useEduCore } from '../../context/EduCoreContext';
import type { Schedule } from '../../types/educore';

const DAYS: Array<{ value: number; label: string; short: string }> = [
  { value: 1, label: 'Senin', short: 'Sen' },
  { value: 2, label: 'Selasa', short: 'Sel' },
  { value: 3, label: 'Rabu', short: 'Rab' },
  { value: 4, label: 'Kamis', short: 'Kam' },
  { value: 5, label: 'Jumat', short: 'Jum' },
  { value: 6, label: 'Sabtu', short: 'Sab' },
];

const SUBJECT_COLOR_PALETTE = [
  'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100',
  'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100',
  'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100',
  'border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100',
  'border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100',
  'border-violet-200 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/40 text-violet-900 dark:text-violet-100',
];

function getSubjectCardStyle(subject: string): string {
  let hash = 0;
  for (let i = 0; i < subject.length; i += 1) {
    hash = (hash * 31 + subject.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_COLOR_PALETTE[hash % SUBJECT_COLOR_PALETTE.length];
}

function WeeklyScheduleGrid({
  items,
  profiles,
  classes,
  showClassBadge,
  onEdit,
  onDelete,
}: {
  items: Schedule[];
  profiles: Array<{ id: string; full_name: string }>;
  classes: Array<{ id: string; name: string }>;
  showClassBadge?: boolean;
  onEdit?: (item: Schedule) => void;
  onDelete?: (item: Schedule) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
      {DAYS.map((day) => {
        const daySlots = items
          .filter((s) => s.day_of_week === day.value)
          .sort((a, b) => a.start_time.localeCompare(b.start_time));

        return (
          <div
            key={day.value}
            className="bg-surface-card border border-border-subtle rounded-xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-border-subtle bg-surface-muted flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{day.label}</span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {daySlots.length} sesi
              </span>
            </div>
            <div className="p-3 space-y-2.5 flex-1">
              {daySlots.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-6">Tidak ada jadwal</p>
              ) : (
                daySlots.map((slot) => {
                  const teacher = slot.teacher_id
                    ? profiles.find((p) => p.id === slot.teacher_id)
                    : null;
                  const cls = classes.find((c) => c.id === slot.class_id);

                  return (
                    <div
                      key={slot.id}
                      className={`rounded-lg border p-3 text-xs space-y-1.5 ${getSubjectCardStyle(
                        slot.subject
                      )}`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-semibold leading-snug">{slot.subject}</span>
                        {(onEdit || onDelete) && (
                          <div className="flex items-center gap-1 shrink-0">
                            {onEdit && (
                              <button
                                type="button"
                                onClick={() => onEdit(slot)}
                                title="Edit jadwal"
                                className="p-1 rounded bg-surface-card/80 text-slate-700 dark:text-slate-200 hover:bg-surface-card"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                            )}
                            {onDelete && (
                              <button
                                type="button"
                                onClick={() => onDelete(slot)}
                                title="Hapus jadwal"
                                className="p-1 rounded bg-surface-card/80 text-red-600 dark:text-red-400 hover:bg-surface-card"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 font-mono tabular-nums text-[11px] opacity-90">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>
                          {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                        </span>
                      </div>

                      {showClassBadge && cls && (
                        <p className="text-[11px] font-medium opacity-90">
                          Kelas {cls.name}
                        </p>
                      )}

                      {teacher && (
                        <div className="flex items-center gap-1.5 text-[11px] opacity-85">
                          <User className="h-3 w-3 shrink-0" />
                          <span className="truncate">{teacher.full_name}</span>
                        </div>
                      )}

                      {slot.room && (
                        <div className="flex items-center gap-1.5 text-[11px] opacity-80">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{slot.room}</span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AdminJadwalPage() {
  const {
    classes,
    profiles,
    schedules,
    dataLoading,
    dataError,
    refreshLiveData,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    notify,
  } = useEduCore();

  const [selectedClassId, setSelectedClassId] = useState(classes[0]?.id || '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formClassId, setFormClassId] = useState(classes[0]?.id || '');
  const [subject, setSubject] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('08:30');
  const [teacherId, setTeacherId] = useState('');
  const [room, setRoom] = useState('');
  const [saving, setSaving] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Schedule | null>(null);

  useEffect(() => {
    if (!selectedClassId && classes[0]) setSelectedClassId(classes[0].id);
    if (!formClassId && classes[0]) setFormClassId(classes[0].id);
  }, [classes, selectedClassId, formClassId]);

  const teachers = useMemo(
    () =>
      profiles.filter(
        (p) => p.role === 'guru' || p.role === 'guru_bk' || p.role === 'kepala_sekolah'
      ),
    [profiles]
  );

  const visibleSchedules = useMemo(
    () =>
      selectedClassId
        ? schedules.filter((s) => s.class_id === selectedClassId)
        : schedules,
    [schedules, selectedClassId]
  );

  const resetForm = () => {
    setEditingId(null);
    setSubject('');
    setDayOfWeek(1);
    setStartTime('07:00');
    setEndTime('08:30');
    setTeacherId('');
    setRoom('');
    setConflictError(null);
  };

  const handleStartEdit = (slot: Schedule) => {
    setEditingId(slot.id);
    setFormClassId(slot.class_id);
    setSubject(slot.subject);
    setDayOfWeek(slot.day_of_week);
    setStartTime(slot.start_time.slice(0, 5));
    setEndTime(slot.end_time.slice(0, 5));
    setTeacherId(slot.teacher_id || '');
    setRoom(slot.room || '');
    setConflictError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConflictError(null);
    if (!formClassId || !subject.trim()) {
      notify('Kelas dan mata pelajaran wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        class_id: formClassId,
        subject: subject.trim(),
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        teacher_id: teacherId || null,
        room: room.trim() || null,
      };
      if (editingId) {
        await updateSchedule(editingId, payload);
      } else {
        await createSchedule(payload);
      }
      setSelectedClassId(formClassId);
      resetForm();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan jadwal pelajaran.';
      setConflictError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Manajemen Jadwal Pelajaran"
      subtitle="Atur jadwal mingguan per kelas (Senin–Sabtu) dengan validasi otomatis bentrok jadwal kelas dan guru pengampu."
    >
      <div className="space-y-6">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        {/* Top Form + Class Selector */}
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Slot Jadwal Pelajaran' : 'Tambah Slot Jadwal Pelajaran'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sistem akan menolak (HTTP 409) jika waktu bertabrakan di kelas atau guru yang sama.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              >
                Batal Edit
              </button>
            )}
          </div>

          {conflictError && (
            <ErrorBanner message={conflictError} />
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kelas
              </label>
              <select
                value={formClassId}
                onChange={(e) => setFormClassId(e.target.value)}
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
                placeholder="Contoh: Matematika Wajib"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Hari
              </label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Mulai
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-2.5 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Selesai
                </label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-2.5 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Guru Pengampu (Opsional)
              </label>
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">— Belum ditentukan —</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Ruangan (Opsional)
              </label>
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="Contoh: Lab Komputer 1"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="sm:col-span-2 flex items-end justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? <InlineSpinner /> : <Plus className="h-4 w-4" />}
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : editingId
                      ? 'Simpan Perubahan Jadwal'
                      : 'Tambah Slot Jadwal'}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* Weekly Grid Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pratinjau Grid Mingguan (Senin–Sabtu)
            </h2>
          </div>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            aria-label="Filter Kelas Jadwal"
            className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>
        </div>

        {dataLoading && schedules.length === 0 ? (
          <CardSkeleton count={6} />
        ) : visibleSchedules.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="Belum ada jadwal pelajaran di kelas ini"
            description="Tambahkan slot mata pelajaran menggunakan formulir di atas."
          />
        ) : (
          <WeeklyScheduleGrid
            items={visibleSchedules}
            profiles={profiles}
            classes={classes}
            onEdit={handleStartEdit}
            onDelete={(slot) => setConfirmDelete(slot)}
          />
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-surface-card border border-border-subtle rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Hapus Slot Jadwal?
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
              Hapus pelajaran <strong>{confirmDelete.subject}</strong> (
              {confirmDelete.start_time.slice(0, 5)}–{confirmDelete.end_time.slice(0, 5)}) dari jadwal kelas?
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
                    await deleteSchedule(confirmDelete.id);
                    if (editingId === confirmDelete.id) resetForm();
                    setConfirmDelete(null);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'Gagal menghapus jadwal.',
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

export function GuruJadwalPage() {
  const { session, schedules, classes, profiles, dataLoading, dataError, refreshLiveData } =
    useEduCore();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [filterClassId, setFilterClassId] = useState('all');

  const items = useMemo(() => {
    if (!session) return [];
    return schedules.filter((s) => {
      if (scope === 'mine' && s.teacher_id !== session.id) return false;
      if (filterClassId !== 'all' && s.class_id !== filterClassId) return false;
      return true;
    });
  }, [schedules, session, scope, filterClassId]);

  return (
    <DashboardLayout
      title="Jadwal Mengajar Saya"
      subtitle="Jadwal jam pelajaran mingguan yang Anda ampu beserta ruangan kelas."
    >
      <div className="space-y-5">
        {dataError && (
          <ErrorBanner message={dataError} onRetry={() => refreshLiveData()} />
        )}

        <div className="bg-surface-card border border-border-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 bg-surface-muted rounded-lg gap-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                scope === 'mine'
                  ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Jadwal Saya
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                scope === 'all'
                  ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Seluruh Kelas
            </button>
          </div>

          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            aria-label="Filter Kelas"
            className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>
        </div>

        {dataLoading && schedules.length === 0 ? (
          <CardSkeleton count={6} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="Belum ada jadwal mengajar tercatat"
            description="Jadwal yang ditetapkan oleh Tata Usaha untuk akun Anda akan tampil di sini."
          />
        ) : (
          <WeeklyScheduleGrid
            items={items}
            profiles={profiles}
            classes={classes}
            showClassBadge
          />
        )}
      </div>
    </DashboardLayout>
  );
}

export function ReadOnlyJadwalPage({ mode }: { mode: 'siswa' | 'wali' }) {
  const { session, students, profiles, classes, schedules, dataLoading, dataError, refreshLiveData } =
    useEduCore();

  const targetStudents = useMemo(() => {
    if (!session) return [];
    const list =
      mode === 'siswa'
        ? students.filter((s) => s.profile_id === session.id)
        : students.filter((s) => s.guardian_id === session.id);
    return list.map((s) => {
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

  const classSchedules = useMemo(() => {
    if (!activeStudent) return [];
    return schedules.filter((s) => s.class_id === activeStudent.class_id);
  }, [schedules, activeStudent]);

  return (
    <DashboardLayout
      title={mode === 'siswa' ? 'Jadwal Pelajaran Kelas' : 'Jadwal Pelajaran Anak'}
      subtitle="Jadwal belajar mingguan Senin hingga Sabtu beserta guru pengampu dan lokasi ruangan."
    >
      <div className="space-y-5">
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

        {dataLoading && schedules.length === 0 ? (
          <CardSkeleton count={6} />
        ) : !activeStudent || classSchedules.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="Jadwal pelajaran belum tersedia"
            description="Jadwal kelas yang diterbitkan oleh bagian Tata Usaha akan tampil otomatis di halaman ini."
          />
        ) : (
          <WeeklyScheduleGrid
            items={classSchedules}
            profiles={profiles}
            classes={classes}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
