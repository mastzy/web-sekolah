import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useEduCore } from '../../context/EduCoreContext';
import {
  downloadCsv,
  exportMonthlyAttendanceMatrixCsv,
} from '../../lib/csv';
import { ROLE_LABELS } from '../../lib/rbac';
import type { Profile, SchoolClass, UserRole } from '../../types/educore';

const PAGE_SIZE = 25;

interface ParsedCsvStudentRow {
  rowNum: number;
  full_name: string;
  nisn: string;
  class_name: string;
  enrollment_year: number;
  valid: boolean;
  errorReason: string | null;
}

function PaginationBar({
  page,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  if (totalItems === 0) return null;
  const start = (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(totalItems, page * PAGE_SIZE);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border-subtle bg-surface-muted/70 text-xs text-slate-600 dark:text-slate-300">
      <span className="font-mono tabular-nums">
        Menampilkan {start}–{end} dari {totalItems} data
      </span>
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-40 whitespace-nowrap"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Sebelumnya</span>
        </button>
        <span className="font-mono tabular-nums px-1">
          Hal {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle bg-surface-card text-slate-700 dark:text-slate-200 hover:bg-surface-muted disabled:opacity-40 whitespace-nowrap"
        >
          <span>Berikutnya</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function AdminMasterDataPage() {
  const {
    session,
    classes,
    students,
    profiles,
    attendances,
    auditLogs,
    addClass,
    updateClass,
    deleteClass,
    addStudent,
    linkExistingStudentProfile,
    updateStudent,
    updateProfileByAdmin,
    importStudentsBatch,
    createAdminUser,
    notify,
  } = useEduCore();

  const [tab, setTab] = useState<'students' | 'teachers' | 'classes' | 'audit'>('students');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Class create/edit state
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [gradeLevel, setGradeLevel] = useState(10);
  const [homeroomId, setHomeroomId] = useState('');

  // Student create / link mode
  const [studentFormMode, setStudentFormMode] = useState<'create' | 'link'>('create');
  const [linkProfileId, setLinkProfileId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentNisn, setStudentNisn] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentClassId, setStudentClassId] = useState(classes[0]?.id || '');
  const [guardianId, setGuardianId] = useState('');
  const [enrollmentYear, setEnrollmentYear] = useState(2026);

  // Student Edit Modal
  const [editingStudent, setEditingStudent] = useState<{
    id: string;
    full_name: string;
    nisn: string;
    class_id: string;
    guardian_id: string;
    enrollment_year: number;
    is_active: boolean;
  } | null>(null);

  // Staff / Profile Edit Modal
  const [editingProfile, setEditingProfile] = useState<{
    id: string;
    full_name: string;
    nip: string;
    phone: string;
    role: UserRole;
  } | null>(null);

  // Staff / Teacher / Guardian account creation state
  const [staffRole, setStaffRole] = useState<
    'super_admin' | 'guru' | 'guru_bk' | 'kepala_sekolah' | 'wali_murid'
  >('guru');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffNip, setStaffNip] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [guardianPin, setGuardianPin] = useState('');

  // CSV Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [parsedCsvRows, setParsedCsvRows] = useState<ParsedCsvStudentRow[]>([]);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    skipped: number;
    errors: Array<{ row: number; nisn: string; reason: string }>;
  } | null>(null);

  // Monthly Attendance Matrix CSV Export Modal
  const [attExportOpen, setAttExportOpen] = useState(false);
  const [attExportClassId, setAttExportClassId] = useState(classes[0]?.id || '');
  const [attExportMonth, setAttExportMonth] = useState(new Date().getMonth() + 1);
  const [attExportYear, setAttExportYear] = useState(new Date().getFullYear());

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [tab, search, classFilter, statusFilter, roleFilter, gradeFilter]);

  useEffect(() => {
    if (!studentClassId && classes[0]) setStudentClassId(classes[0].id);
    if (!attExportClassId && classes[0]) setAttExportClassId(classes[0].id);
  }, [classes, studentClassId, attExportClassId]);

  const guruTeachers = useMemo(
    () => profiles.filter((p) => p.role === 'guru'),
    [profiles]
  );
  const guardians = useMemo(
    () => profiles.filter((p) => p.role === 'wali_murid'),
    [profiles]
  );
  const unlinkedStudentProfiles = useMemo(() => {
    const linkedIds = new Set(students.map((s) => s.profile_id));
    return profiles.filter((p) => p.role === 'siswa' && !linkedIds.has(p.id));
  }, [profiles, students]);

  const enrichedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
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
          grade_level: cls?.grade_level || 0,
          guardian_name: guard?.full_name || 'Belum terhubung',
        };
      })
      .filter((s) => {
        if (classFilter && s.class_id !== classFilter) return false;
        if (gradeFilter !== 'all' && String(s.grade_level) !== gradeFilter) return false;
        if (statusFilter === 'active' && !s.is_active) return false;
        if (statusFilter === 'inactive' && s.is_active) return false;
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.class_name.toLowerCase().includes(q)
        );
      });
  }, [students, profiles, classes, search, classFilter, gradeFilter, statusFilter]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (!q) return true;
      return (
        p.full_name.toLowerCase().includes(q) ||
        (p.nip || '').toLowerCase().includes(q) ||
        (p.nisn || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q)
      );
    });
  }, [profiles, roleFilter, search]);

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((cls) => {
      if (gradeFilter !== 'all' && String(cls.grade_level) !== gradeFilter) {
        return false;
      }
      if (!q) return true;
      const teacher = profiles.find((p) => p.id === cls.homeroom_teacher_id);
      return (
        cls.name.toLowerCase().includes(q) ||
        (teacher?.full_name || '').toLowerCase().includes(q)
      );
    });
  }, [classes, profiles, gradeFilter, search]);

  const filteredAuditLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((log) => {
      const actor = profiles.find((p) => p.id === log.actor_id);
      return (
        log.action.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        (actor?.full_name || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, profiles, search]);

  const pagedStudents = enrichedStudents.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );
  const pagedProfiles = filteredProfiles.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );
  const pagedClasses = filteredClasses.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );
  const pagedAuditLogs = filteredAuditLogs.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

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

  const handleAddOrLinkStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentClassId) return;
    setSaving(true);
    try {
      if (studentFormMode === 'link') {
        if (!linkProfileId) {
          throw new Error('Pilih profil siswa yang akan ditautkan.');
        }
        await linkExistingStudentProfile({
          profile_id: linkProfileId,
          class_id: studentClassId,
          guardian_id: guardianId || null,
          enrollment_year: Number(enrollmentYear),
        });
        setLinkProfileId('');
      } else {
        if (!studentName.trim() || !studentNisn.trim()) return;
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
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSaving(true);
    try {
      await updateStudent(editingStudent.id, {
        full_name: editingStudent.full_name.trim(),
        nisn: editingStudent.nisn.trim(),
        class_id: editingStudent.class_id,
        guardian_id: editingStudent.guardian_id || null,
        enrollment_year: Number(editingStudent.enrollment_year),
        is_active: editingStudent.is_active,
      });
      setEditingStudent(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSaving(true);
    try {
      await updateProfileByAdmin(editingProfile.id, {
        full_name: editingProfile.full_name.trim(),
        nip: editingProfile.nip.trim() || null,
        phone: editingProfile.phone.trim() || null,
        role: editingProfile.role,
      });
      setEditingProfile(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui profil.', 'error');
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

  const handleExportCurrentTab = () => {
    if (tab === 'students') {
      downloadCsv(
        'sakusekolah_data_siswa.csv',
        ['NISN', 'Nama Siswa', 'Kelas', 'Wali Murid', 'Angkatan', 'Status'],
        enrichedStudents.map((s) => [
          s.nisn,
          s.full_name,
          s.class_name,
          s.guardian_name,
          s.enrollment_year,
          s.is_active ? 'Aktif' : 'Nonaktif',
        ])
      );
    } else if (tab === 'teachers') {
      downloadCsv(
        'sakusekolah_profil_pengguna.csv',
        ['Nama Lengkap', 'Peran', 'NIP', 'NISN', 'Telepon'],
        filteredProfiles.map((p) => [
          p.full_name,
          ROLE_LABELS[p.role],
          p.nip || '',
          p.nisn || '',
          p.phone || '',
        ])
      );
    } else if (tab === 'classes') {
      downloadCsv(
        'sakusekolah_daftar_kelas.csv',
        ['Nama Kelas', 'Tingkat', 'Wali Kelas', 'Jumlah Siswa'],
        filteredClasses.map((cls) => {
          const teacher = profiles.find((p) => p.id === cls.homeroom_teacher_id);
          const count = students.filter((s) => s.class_id === cls.id).length;
          return [
            cls.name,
            cls.grade_level,
            teacher?.full_name || 'Belum ditentukan',
            count,
          ];
        })
      );
    } else {
      downloadCsv(
        'sakusekolah_audit_logs.csv',
        ['Waktu', 'Aktor', 'Aksi', 'Entitas', 'ID Entitas', 'Payload'],
        filteredAuditLogs.map((log) => {
          const actor = profiles.find((p) => p.id === log.actor_id);
          return [
            log.created_at,
            actor?.full_name || 'Sistem',
            log.action,
            log.entity,
            log.entity_id || '',
            log.payload ? JSON.stringify(log.payload) : '',
          ];
        })
      );
    }
    notify('Berkas CSV berhasil diunduh.', 'success');
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const classNamesLower = new Set(
          classes.map((c) => c.name.trim().toLowerCase())
        );
        const existingNisn = new Set(
          profiles.map((p) => (p.nisn ? p.nisn.trim() : '')).filter(Boolean)
        );
        const fileSeenNisn = new Set<string>();

        const parsed: ParsedCsvStudentRow[] = results.data.map((raw, idx) => {
          const fullName = String(raw.full_name || raw.nama || '').trim();
          const nisn = String(raw.nisn || '').trim();
          const classNameVal = String(raw.class_name || raw.kelas || '').trim();
          const yearRaw = Number(raw.enrollment_year || raw.angkatan || 2026);
          const enrollmentYr = Number.isFinite(yearRaw) ? Math.trunc(yearRaw) : 0;

          let errorReason: string | null = null;
          if (fullName.length < 2) {
            errorReason = 'Nama minimal 2 karakter.';
          } else if (nisn.length < 5) {
            errorReason = 'NISN minimal 5 karakter.';
          } else if (!classNameVal || !classNamesLower.has(classNameVal.toLowerCase())) {
            errorReason = `Kelas "${classNameVal || '-'}" tidak terdaftar.`;
          } else if (enrollmentYr < 2015 || enrollmentYr > 2040) {
            errorReason = 'Tahun angkatan harus 2015–2040.';
          } else if (existingNisn.has(nisn) || fileSeenNisn.has(nisn)) {
            errorReason = 'NISN duplikat (akan dilewati server).';
          }
          if (nisn) fileSeenNisn.add(nisn);

          return {
            rowNum: idx + 1,
            full_name: fullName,
            nisn,
            class_name: classNameVal,
            enrollment_year: enrollmentYr || 2026,
            valid: errorReason === null,
            errorReason,
          };
        });

        setParsedCsvRows(parsed);
      },
      error: (err) => {
        notify(`Gagal membaca berkas CSV: ${err.message}`, 'error');
      },
    });
  };

  const handleConfirmCsvImport = async () => {
    const candidateRows = parsedCsvRows.filter(
      (r) =>
        r.full_name.length >= 2 &&
        r.nisn.length >= 5 &&
        r.class_name.length > 0 &&
        r.enrollment_year >= 2015 &&
        r.enrollment_year <= 2040
    );
    if (candidateRows.length === 0) {
      notify('Tidak ada baris valid untuk dikirim.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await importStudentsBatch(
        candidateRows.map((r) => ({
          full_name: r.full_name,
          nisn: r.nisn,
          class_name: r.class_name,
          enrollment_year: r.enrollment_year,
        }))
      );
      setImportResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal impor siswa CSV.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportMonthlyAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === attExportClassId);
    if (!cls) return;
    const classStudents = students
      .filter((s) => s.class_id === cls.id)
      .map((s) => {
        const p = profiles.find((pr) => pr.id === s.profile_id);
        return {
          id: s.id,
          full_name: p?.full_name || 'Siswa',
          nisn: p?.nisn || '-',
        };
      });
    exportMonthlyAttendanceMatrixCsv({
      className: cls.name,
      month: attExportMonth,
      year: attExportYear,
      students: classStudents,
      attendances,
    });
    setAttExportOpen(false);
    notify(`Matriks presensi ${cls.name} berhasil diunduh.`, 'success');
  };

  const staffCount = profiles.filter((p) => p.role !== 'siswa').length;

  return (
    <DashboardLayout
      title="Master Data Sekolah"
      subtitle="Kelola penuh data kelas, peserta didik, seluruh akun staf/pengguna, impor/ekspor CSV, serta log audit sistem."
    >
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Kelas Aktif</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {classes.length}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Siswa Aktif</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {students.filter((s) => s.is_active).length}
          </p>
        </div>
        <div className="bg-surface-card border border-border-subtle rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Staf, Guru, Kepsek & Wali</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {staffCount}
          </p>
        </div>
      </div>

      {/* Tab Switcher + CSV Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="inline-flex flex-wrap p-1 bg-surface-muted rounded-lg gap-1">
          <button
            type="button"
            onClick={() => setTab('students')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'students'
                ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Siswa ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('teachers')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'teachers'
                ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Staf & Pengguna ({profiles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('classes')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'classes'
                ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Kelas ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'audit'
                ? 'bg-surface-card text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Audit Logs ({auditLogs.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'students' && (
            <button
              type="button"
              onClick={() => {
                setImportModalOpen(true);
                setParsedCsvRows([]);
                setImportResult(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Impor CSV Siswa</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAttExportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Matriks Presensi CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportCurrentTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor CSV Tab Ini</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'students'
                ? 'Cari nama siswa, NISN, atau kelas...'
                : tab === 'teachers'
                  ? 'Cari nama, NIP, NISN, atau telepon...'
                  : tab === 'classes'
                    ? 'Cari nama kelas atau wali kelas...'
                    : 'Cari aksi, aktor, atau entitas...'
            }
            className="w-full rounded-lg border border-border-subtle bg-surface-card pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {tab === 'students' && (
          <>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              aria-label="Filter Tingkat Siswa"
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Semua Tingkat (7–12)</option>
              {[7, 8, 9, 10, 11, 12].map((lvl) => (
                <option key={lvl} value={String(lvl)}>
                  Tingkat {lvl}
                </option>
              ))}
            </select>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
              }
              className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </>
        )}

        {tab === 'teachers' && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Peran</option>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        )}

        {tab === 'classes' && (
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Semua Tingkat (7–12)</option>
            {[7, 8, 9, 10, 11, 12].map((lvl) => (
              <option key={lvl} value={String(lvl)}>
                Tingkat {lvl}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* TAB: SISWA */}
      {tab === 'students' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">NISN</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">Wali Murid</th>
                    <th className="py-3 px-4 text-right">Angkatan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-sm">
                  {pagedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada siswa yang sesuai filter atau pencarian.
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-surface-muted/70">
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {s.full_name}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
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
                            className="rounded border border-border-subtle bg-surface-card px-2 py-1 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                            className="rounded border border-border-subtle bg-surface-card px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="">Belum terhubung</option>
                            {guardians.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.full_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {s.enrollment_year}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span
                            className={
                              s.is_active ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {s.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingStudent({
                                id: s.id,
                                full_name: s.full_name,
                                nisn: s.nisn === '-' ? '' : s.nisn,
                                class_id: s.class_id,
                                guardian_id: s.guardian_id || '',
                                enrollment_year: s.enrollment_year,
                                is_active: s.is_active,
                              })
                            }
                            className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            title="Edit data siswa"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              totalItems={enrichedStudents.length}
              onPageChange={setPage}
            />
          </div>

          {/* Right Form: Tambah / Tautkan Siswa */}
          <form
            onSubmit={handleAddOrLinkStudent}
            className="lg:col-span-4 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Siswa</h2>
              <div className="inline-flex rounded-md border border-border-subtle p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setStudentFormMode('create')}
                  className={`px-2 py-1 rounded ${
                    studentFormMode === 'create'
                      ? 'bg-indigo-600 text-white font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Baru
                </button>
                <button
                  type="button"
                  onClick={() => setStudentFormMode('link')}
                  className={`px-2 py-1 rounded ${
                    studentFormMode === 'link'
                      ? 'bg-indigo-600 text-white font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Tautkan Profil
                </button>
              </div>
            </div>

            {studentFormMode === 'link' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Pilih Profil Siswa Belum Tertaut
                </label>
                <select
                  required
                  value={linkProfileId}
                  onChange={(e) => setLinkProfileId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">
                    {unlinkedStudentProfiles.length === 0
                      ? 'Semua profil siswa sudah tertaut'
                      : '-- Pilih profil siswa --'}
                  </option>
                  {unlinkedStudentProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.nisn || 'tanpa NISN'})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nama lengkap siswa"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    NISN
                  </label>
                  <input
                    type="text"
                    required
                    value={studentNisn}
                    onChange={(e) => setStudentNisn(e.target.value)}
                    placeholder="10 digit NISN"
                    className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {!session?.isDemo && (
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                        Email Login Siswa (Supabase Auth)
                      </label>
                      <input
                        type="email"
                        required
                        value={studentEmail}
                        onChange={(e) => setStudentEmail(e.target.value)}
                        placeholder="siswa@sekolah.my.id"
                        className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                        Kata Sandi Awal (min. 8 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={studentPassword}
                        onChange={(e) => setStudentPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Kelas
                </label>
                <select
                  value={studentClassId}
                  onChange={(e) => setStudentClassId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                  Tahun Masuk
                </label>
                <input
                  type="number"
                  min={2015}
                  max={2040}
                  value={enrollmentYear}
                  onChange={(e) => setEnrollmentYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Wali Murid (Opsional)
              </label>
              <select
                value={guardianId}
                onChange={(e) => setGuardianId(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
              <span>
                {studentFormMode === 'link' ? 'Tautkan Siswa ke Kelas' : 'Simpan Siswa'}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* TAB: STAF & PENGGUNA (PROFILES) */}
      {tab === 'teachers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nama Lengkap</th>
                    <th className="py-3 px-4">Peran</th>
                    <th className="py-3 px-4">NIP / NISN</th>
                    <th className="py-3 px-4">Telepon</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-sm">
                  {pagedProfiles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada profil yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedProfiles.map((p) => (
                      <tr key={p.id} className="hover:bg-surface-muted/70">
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {p.full_name}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                          {ROLE_LABELS[p.role]}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {p.nip || p.nisn || '-'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {p.phone || '-'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProfile({
                                id: p.id,
                                full_name: p.full_name,
                                nip: p.nip || '',
                                phone: p.phone || '',
                                role: p.role,
                              })
                            }
                            className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            title="Edit profil"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              totalItems={filteredProfiles.length}
              onPageChange={setPage}
            />
          </div>

          <form
            onSubmit={handleCreateStaffOrGuardian}
            className="lg:col-span-4 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tambah Staf, Guru & Wali Murid
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Peran Akun
              </label>
              <select
                value={staffRole}
                onChange={(e) =>
                  setStaffRole(
                    e.target.value as
                      | 'super_admin'
                      | 'guru'
                      | 'guru_bk'
                      | 'kepala_sekolah'
                      | 'wali_murid'
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="guru">Guru / Wali Kelas</option>
                <option value="guru_bk">Guru BK</option>
                <option value="super_admin">Super Admin / TU</option>
                <option value="kepala_sekolah">Kepala Sekolah</option>
                <option value="wali_murid">Wali Murid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Nama lengkap dengan gelar"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Email Akun
              </label>
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="pengguna@sekolah.my.id"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kata Sandi Awal (min. 8 karakter)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {staffRole !== 'wali_murid' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  NIP (Opsional)
                </label>
                <input
                  type="text"
                  value={staffNip}
                  onChange={(e) => setStaffNip(e.target.value)}
                  placeholder="NIP pegawai"
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  PIN Akses Wali (untuk Login NISN + PIN)
                </label>
                <input
                  type="text"
                  minLength={4}
                  maxLength={16}
                  value={guardianPin}
                  onChange={(e) => setGuardianPin(e.target.value)}
                  placeholder="Contoh: 123456"
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Nomor Telepon (Opsional)
              </label>
              <input
                type="text"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

      {/* TAB: KELAS */}
      {tab === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nama Kelas</th>
                    <th className="py-3 px-4">Tingkat</th>
                    <th className="py-3 px-4">Wali Kelas</th>
                    <th className="py-3 px-4 text-right">Siswa</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-sm">
                  {pagedClasses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada kelas yang sesuai pencarian.
                      </td>
                    </tr>
                  ) : (
                    pagedClasses.map((cls) => {
                      const teacher = profiles.find(
                        (p) => p.id === cls.homeroom_teacher_id
                      );
                      const count = students.filter((s) => s.class_id === cls.id).length;
                      return (
                        <tr key={cls.id} className="hover:bg-surface-muted/70">
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {cls.name}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            Kelas {cls.grade_level}
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                            {teacher?.full_name || 'Belum ditentukan'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {count}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => startEditClass(cls)}
                                className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                                title="Edit kelas"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving || count > 0}
                                onClick={() => handleDeleteClass(cls)}
                                className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
                                title={
                                  count > 0
                                    ? 'Kosongkan siswa terlebih dahulu sebelum menghapus kelas'
                                    : 'Hapus kelas'
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              totalItems={filteredClasses.length}
              onPageChange={setPage}
            />
          </div>

          <form
            onSubmit={handleSaveClass}
            className="lg:col-span-4 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingClassId ? 'Edit Data Kelas' : 'Tambah Kelas'}
              </h2>
              {editingClassId && (
                <button
                  type="button"
                  onClick={resetClassForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Batal</span>
                </button>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Nama Kelas
              </label>
              <input
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Contoh: X-IPA-2"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Tingkat (7–12)
              </label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {[7, 8, 9, 10, 11, 12].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    Tingkat {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Wali Kelas (Guru)
              </label>
              <select
                value={homeroomId}
                onChange={(e) => setHomeroomId(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Belum ditentukan</option>
                {guruTeachers.map((t) => (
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

      {/* TAB: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Aktor</th>
                  <th className="py-3 px-4">Aksi</th>
                  <th className="py-3 px-4">Entitas</th>
                  <th className="py-3 px-4">Ringkasan Payload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {pagedAuditLogs.map((log) => {
                  const actor = profiles.find((p) => p.id === log.actor_id);
                  return (
                    <tr key={log.id} className="hover:bg-surface-muted/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-slate-800 dark:text-slate-100">
                        {actor?.full_name || 'Sistem'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-medium text-indigo-700 dark:text-indigo-300">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {log.entity}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 truncate max-w-xs">
                        {log.payload ? JSON.stringify(log.payload) : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            totalItems={filteredAuditLogs.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* MODAL: EDIT SISWA */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleSaveEditStudent}
            className="w-full max-w-md bg-surface-card rounded-xl border border-border-subtle p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Edit Data Siswa</h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={editingStudent.full_name}
                onChange={(e) =>
                  setEditingStudent((prev) =>
                    prev ? { ...prev, full_name: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  NISN
                </label>
                <input
                  type="text"
                  required
                  value={editingStudent.nisn}
                  onChange={(e) =>
                    setEditingStudent((prev) =>
                      prev ? { ...prev, nisn: e.target.value } : null
                    )
                  }
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Tahun Masuk
                </label>
                <input
                  type="number"
                  min={2015}
                  max={2040}
                  value={editingStudent.enrollment_year}
                  onChange={(e) =>
                    setEditingStudent((prev) =>
                      prev ? { ...prev, enrollment_year: Number(e.target.value) } : null
                    )
                  }
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kelas
              </label>
              <select
                value={editingStudent.class_id}
                onChange={(e) =>
                  setEditingStudent((prev) =>
                    prev ? { ...prev, class_id: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                Wali Murid
              </label>
              <select
                value={editingStudent.guardian_id}
                onChange={(e) =>
                  setEditingStudent((prev) =>
                    prev ? { ...prev, guardian_id: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Belum terhubung</option>
                {guardians.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.full_name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 pt-1">
              <input
                type="checkbox"
                checked={editingStudent.is_active}
                onChange={(e) =>
                  setEditingStudent((prev) =>
                    prev ? { ...prev, is_active: e.target.checked } : null
                  )
                }
                className="rounded border-border-strong text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
              />
              <span>Status Siswa Aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT PROFIL STAF / PENGGUNA */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleSaveEditProfile}
            className="w-full max-w-md bg-surface-card rounded-xl border border-border-subtle p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Edit Profil Pengguna
              </h3>
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={editingProfile.full_name}
                onChange={(e) =>
                  setEditingProfile((prev) =>
                    prev ? { ...prev, full_name: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Peran Sistem
              </label>
              <select
                value={editingProfile.role}
                onChange={(e) =>
                  setEditingProfile((prev) =>
                    prev ? { ...prev, role: e.target.value as UserRole } : null
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  NIP (Opsional)
                </label>
                <input
                  type="text"
                  value={editingProfile.nip}
                  onChange={(e) =>
                    setEditingProfile((prev) =>
                      prev ? { ...prev, nip: e.target.value } : null
                    )
                  }
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Telepon
                </label>
                <input
                  type="text"
                  value={editingProfile.phone}
                  onChange={(e) =>
                    setEditingProfile((prev) =>
                      prev ? { ...prev, phone: e.target.value } : null
                    )
                  }
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Profil'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: IMPOR CSV SISWA */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-3xl bg-surface-card rounded-xl border border-border-subtle p-6 space-y-4 shadow-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Impor Massal Siswa via CSV
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kolom wajib: <span className="font-mono">full_name</span>,{' '}
                  <span className="font-mono">nisn</span>,{' '}
                  <span className="font-mono">class_name</span>,{' '}
                  <span className="font-mono">enrollment_year</span>. NISN duplikat akan dilewati otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border border-dashed border-border-strong rounded-lg p-4 bg-surface-muted">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="text-xs text-slate-700 dark:text-slate-200 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-indigo-600 file:text-white hover:file:bg-indigo-700"
              />
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'template_impor_siswa.csv',
                    ['full_name', 'nisn', 'class_name', 'enrollment_year'],
                    [
                      ['Budi Santoso', '0094812399', classes[0]?.name || 'X-IPA-1', 2026],
                    ]
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Template CSV</span>
              </button>
            </div>

            {parsedCsvRows.length > 0 && (
              <div className="overflow-y-auto border border-border-subtle rounded-lg flex-1 min-h-[160px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle bg-surface-muted text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Nama Lengkap</th>
                      <th className="py-2 px-3">NISN</th>
                      <th className="py-2 px-3">Kelas</th>
                      <th className="py-2 px-3">Angkatan</th>
                      <th className="py-2 px-3">Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {parsedCsvRows.map((r) => (
                      <tr key={r.rowNum} className={r.valid ? '' : 'bg-amber-50/50 dark:bg-amber-950/40'}>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {r.rowNum}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {r.full_name || '-'}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {r.nisn || '-'}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{r.class_name || '-'}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {r.enrollment_year}
                        </td>
                        <td className="py-2 px-3">
                          {r.valid ? (
                            <span className="text-emerald-700 dark:text-emerald-300 font-medium">Siap Impor</span>
                          ) : (
                            <span className="text-red-700 dark:text-red-300">{r.errorReason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {importResult && (
              <div className="rounded-lg border border-border-subtle bg-surface-muted p-3 text-xs space-y-1.5">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  Hasil Impor: <span className="text-emerald-700 dark:text-emerald-300">{importResult.inserted} berhasil</span>{' '}
                  · <span className="text-amber-700 dark:text-amber-300">{importResult.skipped} dilewati</span>
                </p>
                {importResult.errors.length > 0 && (
                  <ul className="space-y-1 text-red-700 dark:text-red-300 max-h-24 overflow-y-auto">
                    {importResult.errors.map((err, idx) => (
                      <li key={`${err.row}-${err.nisn}-${idx}`}>
                        Baris {err.row} ({err.nisn}): {err.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={saving || parsedCsvRows.length === 0}
                onClick={handleConfirmCsvImport}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Memproses Impor...' : 'Simpan & Impor ke Sistem'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EKSPOR MATRIKS PRESENSI BULANAN */}
      {attExportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleExportMonthlyAttendance}
            className="w-full max-w-md bg-surface-card rounded-xl border border-border-subtle p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ekspor Matriks Presensi Bulanan CSV
              </h3>
              <button
                type="button"
                onClick={() => setAttExportOpen(false)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menghasilkan tabel siswa × tanggal (H/S/I/A) beserta total dan persentase kehadiran bulanan.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kelas
              </label>
              <select
                value={attExportClassId}
                onChange={(e) => setAttExportClassId(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Bulan (1–12)
                </label>
                <select
                  value={attExportMonth}
                  onChange={(e) => setAttExportMonth(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      Bulan {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Tahun
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  value={attExportYear}
                  onChange={(e) => setAttExportYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAttExportOpen(false)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Matriks CSV</span>
              </button>
            </div>
          </form>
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
        <div className="lg:col-span-8 bg-surface-card border border-border-subtle rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-subtle bg-surface-muted text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Kode Aset</th>
                <th className="py-3 px-4">Nama Barang</th>
                <th className="py-3 px-4">Lokasi</th>
                <th className="py-3 px-4">Kondisi</th>
                <th className="py-3 px-4 text-right">Unit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-sm">
              {assets.map((item) => (
                <tr key={item.id} className="hover:bg-surface-muted/70">
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700 dark:text-slate-200">
                    {item.code}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.category}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-200">{item.location}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-medium ${
                        item.condition === 'Baik'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : item.condition === 'Dipinjam'
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.condition}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {item.quantity}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-surface-card border border-border-subtle rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Catat Aset Baru</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Kode Inventaris
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="INV-LAB-050"
              className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
              Nama Barang
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Proyektor, Meja Lab, dll."
              className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kategori
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Jumlah Unit
              </label>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Lokasi
              </label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ruang / Lab"
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                Kondisi
              </label>
              <select
                value={condition}
                onChange={(e) =>
                  setCondition(
                    e.target.value as 'Baik' | 'Perlu Perbaikan' | 'Dipinjam'
                  )
                }
                className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm bg-surface-card focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
