import React, { useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';
import type { SchoolClass } from '../../types/educore';

export function AdminMasterDataPage() {
  const {
    session,
    classes,
    students,
    profiles,
    auditLogs,
    addClass,
    updateClass,
    deleteClass,
    addStudent,
    updateStudent,
    createAdminUser,
    notify,
  } = useEduCore();

  const [tab, setTab] = useState<'students' | 'teachers' | 'classes' | 'audit'>('students');
  const [search, setSearch] = useState('');

  // Class create/edit state
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [gradeLevel, setGradeLevel] = useState(10);
  const [homeroomId, setHomeroomId] = useState('');

  // Student form state
  const [studentName, setStudentName] = useState('');
  const [studentNisn, setStudentNisn] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentClassId, setStudentClassId] = useState(classes[0]?.id || '');
  const [guardianId, setGuardianId] = useState('');
  const [enrollmentYear, setEnrollmentYear] = useState(2026);

  // Staff / Teacher / Guardian account creation state
  const [staffRole, setStaffRole] = useState<'guru' | 'guru_bk' | 'wali_murid'>('guru');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffNip, setStaffNip] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [guardianPin, setGuardianPin] = useState('');

  const [saving, setSaving] = useState(false);

  const teachers = profiles.filter(
    (p) => p.role === 'guru' || p.role === 'guru_bk'
  );
  const guardians = profiles.filter((p) => p.role === 'wali_murid');
  const staffAndGuardians = profiles.filter(
    (p) => p.role === 'guru' || p.role === 'guru_bk' || p.role === 'wali_murid'
  );

  const enrichedStudents = students
    .map((s) => {
      const p = profiles.find((pr) => pr.id === s.profile_id);
      const cls = classes.find((c) => c.id === s.class_id);
      const guard = s.guardian_id
        ? profiles.find((g) => g.id === s.guardian_id)
        : null;
      return {
        ...s,
        full_name: p?.full_name || 'Tanpa Nama',
        nisn: p?.nisn || '-',
        class_name: cls?.name || '-',
        guardian_name: guard?.full_name || 'Belum terhubung',
      };
    })
    .filter((s) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.class_name.toLowerCase().includes(q)
      );
    });

  const resetClassForm = () => {
    setEditingClassId(null);
    setClassName('');
    setGradeLevel(10);
    setHomeroomId('');
  };

  const startEditClass = (cls: SchoolClass) => {
    setEditingClassId(cls.id);
    setClassName(cls.name);
    setGradeLevel(cls.grade_level);
    setHomeroomId(cls.homeroom_teacher_id || '');
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    setSaving(true);
    try {
      if (editingClassId) {
        await updateClass(editingClassId, {
          name: className.trim(),
          grade_level: Number(gradeLevel),
          homeroom_teacher_id: homeroomId || null,
        });
      } else {
        await addClass({
          name: className.trim(),
          grade_level: Number(gradeLevel),
          homeroom_teacher_id: homeroomId || null,
        });
      }
      resetClassForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan kelas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClass = async (cls: SchoolClass) => {
    setSaving(true);
    try {
      await deleteClass(cls.id);
      if (editingClassId === cls.id) resetClassForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus kelas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !studentNisn.trim() || !studentClassId) return;
    setSaving(true);
    try {
      await addStudent({
        full_name: studentName.trim(),
        nisn: studentNisn.trim(),
        class_id: studentClassId,
        guardian_id: guardianId || null,
        enrollment_year: Number(enrollmentYear),
        email: studentEmail.trim() || undefined,
        password: studentPassword || undefined,
      });
      setStudentName('');
      setStudentNisn('');
      setStudentEmail('');
      setStudentPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaffOrGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim() || !staffPassword) return;
    setSaving(true);
    try {
      await createAdminUser({
        role: staffRole,
        full_name: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        nip: staffRole !== 'wali_murid' && staffNip.trim() ? staffNip.trim() : null,
        phone: staffPhone.trim() || null,
        guardian_pin:
          staffRole === 'wali_murid' && guardianPin.trim()
            ? guardianPin.trim()
            : undefined,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffNip('');
      setStaffPhone('');
      setGuardianPin('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat akun.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Master Data Sekolah"
      subtitle="Kelola data kelas, peserta didik, akun guru/wali murid, serta log audit aktivitas sistem."
    >
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Kelas Aktif</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {classes.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Siswa Terdaftar</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {students.filter((s) => s.is_active).length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Guru, BK & Wali Terdaftar</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {staffAndGuardians.length}
          </p>
        </div>
      </div>

      {/* Segmented Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg gap-1">
          <button
            type="button"
            onClick={() => setTab('students')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'students'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Siswa ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('teachers')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'teachers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Guru & Wali ({staffAndGuardians.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('classes')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'classes'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Kelas ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'audit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Logs ({auditLogs.length})
          </button>
        </div>

        {tab === 'students' && (
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NISN, atau kelas..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}
      </div>

      {tab === 'students' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">NISN</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Wali Murid</th>
                    <th className="py-3 px-4 text-right">Angkatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {enrichedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                        Tidak ada siswa yang sesuai pencarian.
                      </td>
                    </tr>
                  ) : (
                    enrichedStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {s.full_name}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                          {s.nisn}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Kelas ${s.full_name}`}
                            value={s.class_id}
                            onChange={(e) =>
                              updateStudent(s.id, { class_id: e.target.value }).catch((err) =>
                                notify(
                                  err instanceof Error ? err.message : 'Gagal memindah kelas.',
                                  'error'
                                )
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {classes.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Wali ${s.full_name}`}
                            value={s.guardian_id || ''}
                            onChange={(e) =>
                              updateStudent(s.id, {
                                guardian_id: e.target.value || null,
                              }).catch((err) =>
                                notify(
                                  err instanceof Error ? err.message : 'Gagal menautkan wali.',
                                  'error'
                                )
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="">Belum terhubung</option>
                            {guardians.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.full_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {s.enrollment_year}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleAddStudent}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Tambah Siswa</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Nama lengkap siswa"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NISN
              </label>
              <input
                type="text"
                required
                value={studentNisn}
                onChange={(e) => setStudentNisn(e.target.value)}
                placeholder="10 digit NISN"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {!session?.isDemo && (
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Login Siswa (Supabase Auth)
                  </label>
                  <input
                    type="email"
                    required
                    value={studentEmail}
                    onChange={(e) => setStudentEmail(e.target.value)}
                    placeholder="siswa@sekolah.my.id"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kata Sandi Awal (min. 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={studentPassword}
                    onChange={(e) => setStudentPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kelas
                </label>
                <select
                  value={studentClassId}
                  onChange={(e) => setStudentClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                  Tahun Masuk
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  value={enrollmentYear}
                  onChange={(e) => setEnrollmentYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Wali Murid (Opsional)
              </label>
              <select
                value={guardianId}
                onChange={(e) => setGuardianId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Belum dihubungkan</option>
                {guardians.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.full_name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan Siswa</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'teachers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Nama Lengkap</th>
                    <th className="py-3 px-4">Peran</th>
                    <th className="py-3 px-4">NIP</th>
                    <th className="py-3 px-4">Telepon</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {staffAndGuardians.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {p.full_name}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-indigo-700 uppercase">
                        {p.role.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {p.nip || '-'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {p.phone || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleCreateStaffOrGuardian}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Tambah Guru / BK / Wali Murid
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Peran Akun
              </label>
              <select
                value={staffRole}
                onChange={(e) =>
                  setStaffRole(e.target.value as 'guru' | 'guru_bk' | 'wali_murid')
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="guru">Guru / Wali Kelas</option>
                <option value="guru_bk">Guru BK</option>
                <option value="wali_murid">Wali Murid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Nama lengkap dengan gelar"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Akun
              </label>
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="pengguna@sekolah.my.id"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kata Sandi Awal (min. 8 karakter)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {staffRole !== 'wali_murid' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIP (Opsional)
                </label>
                <input
                  type="text"
                  value={staffNip}
                  onChange={(e) => setStaffNip(e.target.value)}
                  placeholder="NIP pegawai"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PIN Akses Wali (untuk Login NISN + PIN)
                </label>
                <input
                  type="text"
                  minLength={4}
                  maxLength={16}
                  value={guardianPin}
                  onChange={(e) => setGuardianPin(e.target.value)}
                  placeholder="Contoh: 123456"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nomor Telepon (Opsional)
              </label>
              <input
                type="text"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan Akun</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Nama Kelas</th>
                  <th className="py-3 px-4">Tingkat</th>
                  <th className="py-3 px-4">Wali Kelas</th>
                  <th className="py-3 px-4 text-right">Siswa</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {classes.map((cls) => {
                  const teacher = profiles.find(
                    (p) => p.id === cls.homeroom_teacher_id
                  );
                  const count = students.filter((s) => s.class_id === cls.id).length;
                  return (
                    <tr key={cls.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {cls.name}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        Kelas {cls.grade_level}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {teacher?.full_name || 'Belum ditentukan'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {count}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditClass(cls)}
                            className="p-1.5 rounded text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                            title="Edit kelas"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={saving || count > 0}
                            onClick={() => handleDeleteClass(cls)}
                            className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40"
                            title={
                              count > 0
                                ? 'Kosongkan siswa terlebih dahulu'
                                : 'Hapus kelas'
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleSaveClass}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {editingClassId ? 'Edit Data Kelas' : 'Tambah Kelas'}
              </h2>
              {editingClassId && (
                <button
                  type="button"
                  onClick={resetClassForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Batal</span>
                </button>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kelas
              </label>
              <input
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Contoh: X-IPA-2"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tingkat (7–12)
              </label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {[7, 8, 9, 10, 11, 12].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    Tingkat {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Wali Kelas
              </label>
              <select
                value={homeroomId}
                onChange={(e) => setHomeroomId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Pilih wali kelas</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>{editingClassId ? 'Perbarui Kelas' : 'Simpan Kelas'}</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Aktor</th>
                <th className="py-3 px-4">Aksi</th>
                <th className="py-3 px-4">Entitas</th>
                <th className="py-3 px-4">Ringkasan Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {auditLogs.map((log) => {
                const actor = profiles.find((p) => p.id === log.actor_id);
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </td>
                    <td className="py-3 px-4 text-slate-800">
                      {actor?.full_name || 'Sistem'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-medium text-indigo-700">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">
                      {log.entity}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 truncate max-w-xs">
                      {log.payload ? JSON.stringify(log.payload) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </DashboardLayout>
  );
}

export function AdminAsetPage() {
  const { assets, addAsset } = useEduCore();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Elektronik Kelas');
  const [location, setLocation] = useState('');
  const [condition, setCondition] = useState<'Baik' | 'Perlu Perbaikan' | 'Dipinjam'>('Baik');
  const [quantity, setQuantity] = useState(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim() || !location.trim()) return;
    addAsset({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      category,
      location: location.trim(),
      condition,
      quantity,
    });
    setCode('');
    setName('');
    setLocation('');
    setQuantity(1);
  };

  return (
    <DashboardLayout
      title="Inventaris & Aset Sarpras"
      subtitle="Daftar aset sarana prasarana sekolah yang dikelola Tata Usaha."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Kode Aset</th>
                <th className="py-3 px-4">Nama Barang</th>
                <th className="py-3 px-4">Lokasi</th>
                <th className="py-3 px-4">Kondisi</th>
                <th className="py-3 px-4 text-right">Unit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {assets.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700">
                    {item.code}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.category}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{item.location}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-medium ${
                        item.condition === 'Baik'
                          ? 'text-emerald-700'
                          : item.condition === 'Dipinjam'
                            ? 'text-indigo-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {item.condition}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {item.quantity}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Catat Aset Baru</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kode Inventaris
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="INV-LAB-050"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Barang
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Proyektor, Meja Lab, dll."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kategori
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Unit
              </label>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lokasi
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ruang / Lab"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kondisi
              </label>
              <select
                value={condition}
                onChange={(e) =>
                  setCondition(
                    e.target.value as 'Baik' | 'Perlu Perbaikan' | 'Dipinjam'
                  )
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Baik">Baik</option>
                <option value="Perlu Perbaikan">Perlu Perbaikan</option>
                <option value="Dipinjam">Dipinjam</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Aset</span>
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}
