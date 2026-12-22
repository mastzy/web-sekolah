import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  Flag,
  Library,
  ShieldAlert,
  Ticket,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { SvgBarChart, SvgDonutChart, SvgLineChart } from '../../components/charts/SvgCharts';
import { Badge, Button, Card, CardBody, CardHeader, KpiCard, Select } from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { computeWeightedFinalScore } from '../../lib/grading';
import { getTodayWIBIso } from '../../lib/datetime';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatRupiahShort(amount: number) {
  if (amount >= 1_000_000) return `Rp${(amount / 1_000_000).toFixed(1)}jt`;
  return `Rp${amount.toLocaleString('id-ID')}`;
}

function getTodayIso(): string {
  return getTodayWIBIso();
}

// ============================================================================
// 1. SUPER ADMIN / TU OVERVIEW (/dashboard/admin)
// ============================================================================
export function AdminDashboardOverview() {
  const {
    session,
    students,
    profiles,
    invoices,
    tickets,
    teacherAttendances,
    libraryLoans,
    auditLogs,
    academicEvents,
  } = useEduCore();

  const today = getTodayIso();
  const visibleAcademicEvents = useMemo(() => {
    if (!session) return [];
    return academicEvents.filter(
      (ev) =>
        !ev.target_roles ||
        ev.target_roles.length === 0 ||
        ev.target_roles.includes(session.role)
    );
  }, [academicEvents, session]);
  const activeStudents = useMemo(() => students.filter((s) => s.is_active).length, [students]);
  const paidInvoices = useMemo(() => invoices.filter((i) => i.status === 'paid'), [invoices]);
  const pendingInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'pending_verification'),
    [invoices]
  );
  const unpaidInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'unpaid' || i.status === 'rejected'),
    [invoices]
  );
  const openTickets = useMemo(
    () => tickets.filter((t) => t.status === 'open' || t.status === 'in_progress'),
    [tickets]
  );
  const teachersPresentToday = useMemo(
    () =>
      teacherAttendances.filter((t) => t.date === today && t.status === 'hadir').length,
    [teacherAttendances, today]
  );
  const totalTeachers = useMemo(
    () => profiles.filter((p) => p.role === 'guru' || p.role === 'guru_bk').length,
    [profiles]
  );
  const overdueLoans = useMemo(
    () =>
      libraryLoans.filter(
        (l) => l.status !== 'returned' && l.due_at < today
      ),
    [libraryLoans, today]
  );

  const monthlyIncomeSeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of paidInvoices) {
      const key = `${inv.period_year}-${String(inv.period_month).padStart(2, '0')}`;
      map.set(key, (map.get(key) || 0) + inv.amount);
    }
    const entries = Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6);
    if (entries.length === 0) {
      return [
        { label: 'Okt', value: 0 },
        { label: 'Nov', value: 0 },
        { label: 'Des', value: 0 },
      ];
    }
    return entries.map(([ym, amt]) => {
      const monthIdx = Number(ym.slice(5)) - 1;
      return {
        label: MONTH_SHORT[monthIdx] || ym,
        value: Math.round(amt / 1000),
        hint: `Rp${amt.toLocaleString('id-ID')}`,
      };
    });
  }, [paidInvoices]);

  const totalPaidAmount = useMemo(
    () => paidInvoices.reduce((acc, i) => acc + i.amount, 0),
    [paidInvoices]
  );

  return (
    <DashboardLayout
      title="Ringkasan Operasional Sekolah"
      subtitle="Pantau statistik siswa, arus pembayaran SPP, kehadiran guru, dan antrean layanan Tata Usaha."
      actions={
        <div className="flex items-center gap-2">
          <Link to="/dashboard/admin/laporan">
            <Button variant="secondary" size="sm">
              Buka Laporan
            </Button>
          </Link>
          <Link to="/dashboard/admin/keuangan">
            <Button size="sm">Verifikasi SPP ({pendingInvoices.length})</Button>
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Siswa Aktif"
          value={activeStudents}
          subtext={`Dari ${students.length} data terdaftar`}
          icon={Users}
          tone="primary"
          tooltip="Jumlah peserta didik berstatus aktif tahun ajaran berjalan"
        />
        <KpiCard
          label="SPP Terbayar"
          value={formatRupiahShort(totalPaidAmount)}
          subtext={`${paidInvoices.length} tagihan lunas`}
          delta={{ label: `${pendingInvoices.length} menunggu`, positive: true }}
          icon={Wallet}
          tone="success"
          tooltip="Akumulasi tagihan SPP berstatus lunas"
        />
        <KpiCard
          label="Tiket Terbuka"
          value={openTickets.length}
          subtext={`${openTickets.filter((t) => t.urgency === 'darurat').length} prioritas darurat`}
          icon={Ticket}
          tone={openTickets.some((t) => t.urgency === 'darurat') ? 'danger' : 'warning'}
        />
        <KpiCard
          label="Guru Hadir Hari Ini"
          value={teachersPresentToday}
          suffix={`/${totalTeachers}`}
          subtext="Rekap presensi harian staf pengajar"
          icon={UserCheck}
          tone="info"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Tren Pemasukan SPP (Ribuan Rp)"
            description="Akumulasi penerimaan SPP per periode bulan yang telah terverifikasi lunas"
          />
          <CardBody>
            <SvgLineChart
              data={monthlyIncomeSeries}
              primaryLabel="Pemasukan SPP (x Rp1.000)"
              formatValue={(v) => `Rp${(v * 1000).toLocaleString('id-ID')}`}
            />
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Distribusi Status Tagihan SPP"
            description="Proporsi tagihan lunas, verifikasi TU, dan belum dibayar"
          />
          <CardBody>
            <SvgDonutChart
              centerLabel="Tagihan"
              centerValue={invoices.length}
              segments={[
                { label: 'Lunas', value: paidInvoices.length, color: 'var(--color-success-600)' },
                {
                  label: 'Menunggu Verifikasi',
                  value: pendingInvoices.length,
                  color: 'var(--color-warning-500)',
                },
                {
                  label: 'Belum Dibayar / Ditolak',
                  value: unpaidInvoices.length,
                  color: 'var(--color-neutral-400)',
                },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Yang Perlu Ditindaklanjuti"
            description="Daftar prioritas operasional hari ini untuk Tata Usaha"
          />
          <CardBody className="space-y-3">
            <Link
              to="/dashboard/admin/keuangan"
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3.5 hover:bg-surface-subtle transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-warning-50 dark:bg-warning-500/15 text-warning-700 dark:text-warning-500 flex items-center justify-center shrink-0">
                  <Wallet className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Verifikasi Bukti Transfer SPP
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {pendingInvoices.length} tagihan menunggu persetujuan TU
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-400 shrink-0" />
            </Link>

            <Link
              to="/dashboard/admin/tiket-sarpras"
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3.5 hover:bg-surface-subtle transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-danger-50 dark:bg-danger-500/15 text-danger-700 dark:text-danger-500 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Tiket Sarpras & Peminjaman Aktif
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {tickets.filter((t) => t.ticket_type !== 'konseling' && t.status === 'open').length} tiket terbuka menunggu penugasan
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-400 shrink-0" />
            </Link>

            <Link
              to="/dashboard/admin/perpustakaan"
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3.5 hover:bg-surface-subtle transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-info-50 dark:bg-info-500/15 text-info-700 dark:text-info-500 flex items-center justify-center shrink-0">
                  <Library className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Pinjaman Buku Jatuh Tempo
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {overdueLoans.length} pinjaman melewati tanggal kembali
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-400 shrink-0" />
            </Link>

            <Link
              to="/dashboard/admin/kalender"
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3.5 hover:bg-surface-subtle transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-400 flex items-center justify-center shrink-0">
                  <Calendar className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Agenda Kalender Akademik
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {visibleAcademicEvents.filter((e) => e.end_date >= today).length} agenda mendatang terjadwal
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-400 shrink-0" />
            </Link>
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Aktivitas Sistem Terbaru"
            description="5 catatan audit dan operasional terakhir"
          />
          <CardBody>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-6 text-center">
                Belum ada riwayat aktivitas tercatat.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {auditLogs.slice(0, 5).map((log) => (
                  <li key={log.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 font-mono">
                        {log.action}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        Entitas: {log.entity}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
                      {new Date(log.created_at).toLocaleDateString('id-ID')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 2. GURU OVERVIEW (/dashboard/guru)
// ============================================================================
export function GuruDashboardOverview() {
  const {
    session,
    classes,
    schedules,
    assignments,
    assignmentSubmissions,
    cbtExams,
    attendances,
    gradeEntries,
    teacherAttendances,
    checkInTeacher,
    notify,
  } = useEduCore();

  const today = getTodayIso();
  const weekday = new Date().getDay();
  const [checkingIn, setCheckingIn] = useState(false);

  const myClasses = useMemo(() => {
    const fromSchedule = new Set(
      schedules.filter((s) => s.teacher_id === session?.id).map((s) => s.class_id)
    );
    const homeroom = classes.filter((c) => c.homeroom_teacher_id === session?.id).map((c) => c.id);
    homeroom.forEach((id) => fromSchedule.add(id));
    if (fromSchedule.size === 0) {
      return classes;
    }
    return classes.filter((c) => fromSchedule.has(c.id));
  }, [classes, schedules, session?.id]);

  const todaySchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.day_of_week === weekday && (!s.teacher_id || s.teacher_id === session?.id))
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [schedules, weekday, session?.id]
  );

  const myTodayAttendance = useMemo(
    () =>
      teacherAttendances.find(
        (t) => t.teacher_id === session?.id && t.date === today
      ) || null,
    [teacherAttendances, session?.id, today]
  );

  const myPublishedExams = useMemo(
    () => cbtExams.filter((e) => e.is_published).length,
    [cbtExams]
  );

  const classAttendanceStats = useMemo(
    () =>
      myClasses.slice(0, 6).map((cls) => {
        const rows = attendances.filter((a) => a.class_id === cls.id);
        const hadir = rows.filter((a) => a.status === 'hadir').length;
        const pct = rows.length > 0 ? Math.round((hadir / rows.length) * 100) : 0;
        return { label: cls.name, value: pct, hint: `${hadir}/${rows.length} hadir` };
      }),
    [myClasses, attendances]
  );

  const classGradeStats = useMemo(
    () =>
      myClasses.slice(0, 6).map((cls) => {
        const rows = gradeEntries.filter((g) => g.class_id === cls.id);
        const avg =
          rows.length > 0
            ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length)
            : 0;
        return { label: cls.name, value: avg, color: 'var(--color-accent-500)' };
      }),
    [myClasses, gradeEntries]
  );

  const classesMissingTodayAttendance = useMemo(
    () =>
      myClasses.filter(
        (cls) => !attendances.some((a) => a.class_id === cls.id && a.date === today)
      ),
    [myClasses, attendances, today]
  );

  const handleQuickCheckIn = async () => {
    setCheckingIn(true);
    try {
      await checkInTeacher();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal check-in.', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <DashboardLayout
      title="Beranda Mengajar & Akademik"
      subtitle="Ringkasan jadwal hari ini, progres presensi kelas, nilai, dan kehadiran guru."
      actions={
        !myTodayAttendance?.check_in ? (
          <Button size="sm" onClick={handleQuickCheckIn} loading={checkingIn}>
            <UserCheck className="h-4 w-4" />
            <span>Check-In Sekarang</span>
          </Button>
        ) : (
          <Link to="/dashboard/guru/kehadiran">
            <Button variant="secondary" size="sm">
              <CheckCircle2 className="h-4 w-4 text-success-600 dark:text-success-400" />
              <span>Sudah Check-In ({new Date(myTodayAttendance.check_in).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })})</span>
            </Button>
          </Link>
        )
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Kelas Diampu"
          value={myClasses.length}
          subtext={`${todaySchedules.length} slot mengajar hari ini`}
          icon={Users}
          tone="primary"
        />
        <KpiCard
          label="Tugas & Pengumpulan"
          value={assignmentSubmissions.length}
          subtext={`Dari ${assignments.length} tugas kelas aktif`}
          icon={BookOpen}
          tone="info"
        />
        <KpiCard
          label="Ujian CBT Publik"
          value={myPublishedExams}
          subtext={`Total ${cbtExams.length} paket ujian`}
          icon={FileCheck2}
          tone="warning"
        />
        <KpiCard
          label="Presensi Harian Guru"
          value={myTodayAttendance?.check_in ? 'Hadir' : 'Belum'}
          subtext={
            myTodayAttendance?.check_out
              ? 'Check-Out selesai'
              : myTodayAttendance?.check_in
                ? 'Menunggu Check-Out'
                : 'Klik Check-In di kanan atas'
          }
          icon={UserCheck}
          tone={myTodayAttendance?.check_in ? 'success' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Persentase Kehadiran per Kelas (%)"
            description="Agregat kehadiran siswa dari seluruh catatan presensi kelas"
          />
          <CardBody>
            <SvgBarChart data={classAttendanceStats} unit="%" />
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Rata-rata Nilai Komponen per Kelas"
            description="Perbandingan rata-rata skor Tugas, UTS, dan UAS antar kelas"
          />
          <CardBody>
            <SvgBarChart data={classGradeStats} />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title={`Jadwal Mengajar Hari Ini (${DAY_NAMES[weekday]})`}
            description="Slot pelajaran aktif dan kelas yang belum diabsen hari ini"
          />
          <CardBody className="space-y-3">
            {todaySchedules.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Tidak ada jadwal slot mengajar tercatat untuk hari {DAY_NAMES[weekday]}.
              </p>
            ) : (
              todaySchedules.map((slot) => {
                const cls = classes.find((c) => c.id === slot.class_id);
                return (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {slot.subject}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {cls?.name || '-'} · {slot.room || 'Ruang Reguler'}
                      </p>
                    </div>
                    <Badge tone="primary" className="font-mono tabular-nums">
                      {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                    </Badge>
                  </div>
                );
              })
            )}

            {classesMissingTodayAttendance.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-semibold text-warning-700 dark:text-warning-500 mb-2">
                  Belum Diabsen Hari Ini ({classesMissingTodayAttendance.length} kelas)
                </p>
                <div className="flex flex-wrap gap-2">
                  {classesMissingTodayAttendance.map((cls) => (
                    <Link
                      key={cls.id}
                      to="/dashboard/guru/presensi"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-warning-200 dark:border-warning-700/40 bg-warning-50 dark:bg-warning-500/10 px-2.5 py-1 text-xs font-medium text-warning-800 dark:text-warning-400"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      <span>{cls.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Aktivitas Akademik Terbaru"
            description="5 tugas dan pengumpulan siswa terbaru"
          />
          <CardBody>
            {assignments.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Belum ada tugas kelas aktif.</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {assignments.slice(0, 5).map((asg) => {
                  const subCount = assignmentSubmissions.filter(
                    (s) => s.assignment_id === asg.id
                  ).length;
                  return (
                    <li key={asg.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {asg.title}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {asg.subject} · {subCount} pengumpulan
                        </p>
                      </div>
                      <Link
                        to="/dashboard/guru/materi"
                        className="text-xs font-medium text-primary-600 dark:text-primary-400 shrink-0 hover:underline"
                      >
                        Buka
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 3. GURU BK OVERVIEW (/dashboard/bk)
// ============================================================================
export function BkDashboardOverview() {
  const { tickets, studentRecords, students, profiles } = useEduCore();

  const counselingTickets = useMemo(
    () => tickets.filter((t) => t.ticket_type === 'konseling'),
    [tickets]
  );
  const openCounseling = useMemo(
    () =>
      counselingTickets.filter(
        (t) => t.status === 'open' || t.status === 'in_progress'
      ),
    [counselingTickets]
  );
  const emergencyCount = useMemo(
    () => openCounseling.filter((t) => t.urgency === 'darurat').length,
    [openCounseling]
  );

  const studentViolationTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of studentRecords) {
      if (r.record_type === 'pelanggaran') {
        totals.set(r.student_id, (totals.get(r.student_id) || 0) + r.points);
      }
    }
    return students
      .map((s) => {
        const p = profiles.find((pr) => pr.id === s.profile_id);
        return {
          student_id: s.id,
          name: p?.full_name || 'Siswa',
          points: totals.get(s.id) || 0,
        };
      })
      .filter((item) => item.points > 0)
      .sort((a, b) => b.points - a.points);
  }, [studentRecords, students, profiles]);

  const warningTierCount = studentViolationTotals.filter((s) => s.points > 25).length;
  const achievementCount = studentRecords.filter((r) => r.record_type === 'prestasi').length;

  return (
    <DashboardLayout
      title="Beranda Bimbingan Konseling"
      subtitle="Pemantauan tiket konseling rahasia, poin pelanggaran siswa, dan catatan prestasi."
      actions={
        <div className="flex items-center gap-2">
          <Link to="/dashboard/bk/disiplin">
            <Button variant="secondary" size="sm">
              Catat Poin Siswa
            </Button>
          </Link>
          <Link to="/dashboard/bk/tiket">
            <Button size="sm">Buka Tiket BK ({openCounseling.length})</Button>
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Tiket BK Terbuka"
          value={openCounseling.length}
          subtext={`Total ${counselingTickets.length} tiket konseling`}
          icon={ShieldAlert}
          tone="primary"
        />
        <KpiCard
          label="Prioritas Darurat"
          value={emergencyCount}
          subtext="Membutuhkan respons segera"
          icon={AlertTriangle}
          tone={emergencyCount > 0 ? 'danger' : 'success'}
        />
        <KpiCard
          label="Siswa Poin > 25"
          value={warningTierCount}
          subtext="Tahap peringatan & pemanggilan"
          icon={Flag}
          tone={warningTierCount > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Catatan Prestasi"
          value={achievementCount}
          subtext="Penghargaan akademik & non-akademik"
          icon={Award}
          tone="success"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Distribusi Urgensi Tiket Konseling"
            description="Klasifikasi triase AI & Guru BK"
          />
          <CardBody>
            <SvgDonutChart
              centerLabel="Tiket BK"
              centerValue={counselingTickets.length}
              segments={[
                {
                  label: 'Darurat',
                  value: counselingTickets.filter((t) => t.urgency === 'darurat').length,
                  color: 'var(--color-danger-600)',
                },
                {
                  label: 'Penting',
                  value: counselingTickets.filter((t) => t.urgency === 'penting').length,
                  color: 'var(--color-warning-500)',
                },
                {
                  label: 'Normal',
                  value: counselingTickets.filter((t) => t.urgency === 'normal').length,
                  color: 'var(--color-info-500)',
                },
              ]}
            />
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title="Rekap Catatan Pembinaan Siswa"
            description="Perbandingan jumlah catatan pelanggaran vs prestasi"
          />
          <CardBody>
            <SvgBarChart
              data={[
                {
                  label: 'Prestasi',
                  value: achievementCount,
                  color: 'var(--color-success-600)',
                },
                {
                  label: 'Pelanggaran',
                  value: studentRecords.filter((r) => r.record_type === 'pelanggaran').length,
                  color: 'var(--color-danger-600)',
                },
                {
                  label: 'Tiket Selesai',
                  value: counselingTickets.filter((t) => t.status === 'resolved').length,
                  color: 'var(--color-primary-600)',
                },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Antrean Tiket Konseling Prioritas"
            description="Tiket aktif yang menunggu tindak lanjut"
          />
          <CardBody className="space-y-2.5">
            {openCounseling.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Semua tiket konseling telah diselesaikan.</p>
            ) : (
              openCounseling.slice(0, 5).map((t) => (
                <Link
                  key={t.id}
                  to="/dashboard/bk/tiket"
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3 hover:bg-surface-subtle"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {t.title}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {t.is_anonymous ? 'Pengirim Anonim' : 'Siswa Teridentifikasi'}
                    </p>
                  </div>
                  <Badge
                    tone={
                      t.urgency === 'darurat'
                        ? 'danger'
                        : t.urgency === 'penting'
                          ? 'warning'
                          : 'info'
                    }
                  >
                    {t.urgency.toUpperCase()}
                  </Badge>
                </Link>
              ))
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Catatan Disiplin & Prestasi Terbaru"
            description="5 entri pembinaan peserta didik terakhir"
          />
          <CardBody>
            <ul className="divide-y divide-border-subtle">
              {studentRecords.slice(0, 5).map((rec) => {
                const stu = students.find((s) => s.id === rec.student_id);
                const p = profiles.find((pr) => pr.id === stu?.profile_id);
                return (
                  <li key={rec.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {rec.title}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {p?.full_name || 'Siswa'} · {rec.occurred_at}
                      </p>
                    </div>
                    <Badge tone={rec.record_type === 'prestasi' ? 'success' : 'danger'}>
                      {rec.record_type === 'prestasi' ? `+${rec.points}` : `-${rec.points}`} poin
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 4. SISWA OVERVIEW (/dashboard/siswa)
// ============================================================================
export function SiswaDashboardOverview() {
  const {
    session,
    students,
    classes,
    attendances,
    gradeEntries,
    assignments,
    assignmentSubmissions,
    cbtExams,
    cbtAttempts,
    schedules,
    libraryLoans,
    studentRecords,
  } = useEduCore();

  const weekday = new Date().getDay();
  const student = useMemo(
    () => students.find((s) => s.profile_id === session?.id) || students[0] || null,
    [students, session?.id]
  );
  const myClass = classes.find((c) => c.id === student?.class_id);

  const myAtt = useMemo(
    () => (student ? attendances.filter((a) => a.student_id === student.id) : []),
    [attendances, student]
  );
  const attPct = useMemo(() => {
    if (myAtt.length === 0) return 100;
    const hadir = myAtt.filter((a) => a.status === 'hadir').length;
    return Math.round((hadir / myAtt.length) * 100);
  }, [myAtt]);

  const subjectChartData = useMemo(() => {
    if (!student) return [];
    const myGrades = gradeEntries.filter((g) => g.student_id === student.id);
    const bySubj = new Map<string, { tugas?: number; uts?: number; uas?: number }>();
    for (const g of myGrades) {
      const curr = bySubj.get(g.subject) || {};
      curr[g.component] = g.score;
      bySubj.set(g.subject, curr);
    }
    return Array.from(bySubj.entries()).map(([subject, comps]) => ({
      label: subject.split(' ')[0],
      value: Math.round(computeWeightedFinalScore(comps) ?? comps.tugas ?? comps.uts ?? comps.uas ?? 0),
      hint: subject,
    }));
  }, [gradeEntries, student]);

  const overallGradeAvg = useMemo(() => {
    if (subjectChartData.length === 0) return '-';
    const sum = subjectChartData.reduce((acc, s) => acc + s.value, 0);
    return Math.round(sum / subjectChartData.length);
  }, [subjectChartData]);

  const pendingAssignments = useMemo(() => {
    if (!student) return [];
    return assignments.filter(
      (a) =>
        a.class_id === student.class_id &&
        !assignmentSubmissions.some(
          (sub) => sub.assignment_id === a.id && sub.student_id === student.id
        )
    );
  }, [assignments, assignmentSubmissions, student]);

  const availableExams = useMemo(() => {
    if (!student) return [];
    return cbtExams.filter(
      (e) =>
        e.is_published &&
        e.class_id === student.class_id &&
        !cbtAttempts.some((a) => a.exam_id === e.id && a.student_id === student.id && a.submitted_at)
    );
  }, [cbtExams, cbtAttempts, student]);

  const activeLoans = useMemo(
    () =>
      student
        ? libraryLoans.filter((l) => l.student_id === student.id && l.status !== 'returned')
        : [],
    [libraryLoans, student]
  );

  const todaySchedules = useMemo(
    () =>
      student
        ? schedules
            .filter((s) => s.class_id === student.class_id && s.day_of_week === weekday)
            .sort((a, b) => a.start_time.localeCompare(b.start_time))
        : [],
    [schedules, student, weekday]
  );

  const myRecords = useMemo(
    () => (student ? studentRecords.filter((r) => r.student_id === student.id) : []),
    [studentRecords, student]
  );

  return (
    <DashboardLayout
      title="Beranda Belajar Siswa"
      subtitle={`Kelas ${myClass?.name || '-'} · Pantau kehadiran, nilai rapor sementara, tugas, dan ujian CBT.`}
      actions={
        <Link to="/dashboard/siswa/cbt">
          <Button size="sm">Buka Portal CBT ({availableExams.length})</Button>
        </Link>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Kehadiran Saya"
          value={attPct}
          suffix="%"
          subtext={`${myAtt.filter((a) => a.status === 'hadir').length}/${myAtt.length} hari tercatat`}
          icon={ClipboardCheck}
          tone="success"
        />
        <KpiCard
          label="Rata-rata Rapor"
          value={overallGradeAvg}
          subtext={`${subjectChartData.length} mata pelajaran`}
          icon={Award}
          tone="primary"
        />
        <KpiCard
          label="Tugas Belum Selesai"
          value={pendingAssignments.length}
          subtext={`${availableExams.length} ujian CBT siap dikerjakan`}
          icon={BookOpen}
          tone={pendingAssignments.length > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Buku Dipinjam"
          value={activeLoans.length}
          subtext={`${myRecords.filter((r) => r.record_type === 'prestasi').length} catatan prestasi`}
          icon={Library}
          tone="info"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Grafik Nilai per Mata Pelajaran"
            description="Nilai akhir terbobot (30% Tugas, 30% UTS, 40% UAS)"
          />
          <CardBody>
            <SvgBarChart data={subjectChartData} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title={`Jadwal Kelas Hari Ini (${DAY_NAMES[weekday]})`}
            description="Mata pelajaran dan ruang belajar hari ini"
          />
          <CardBody className="space-y-2.5">
            {todaySchedules.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Tidak ada jadwal kelas tercatat untuk hari {DAY_NAMES[weekday]}.
              </p>
            ) : (
              todaySchedules.map((slot) => (
                <div
                  key={slot.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {slot.subject}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{slot.room || 'Ruang Kelas'}</p>
                  </div>
                  <Badge tone="primary" className="font-mono tabular-nums">
                    {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                  </Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader title="Yang Perlu Dikerjakan" description="Tugas aktif dan ujian CBT" />
          <CardBody className="space-y-2.5">
            {pendingAssignments.map((asg) => (
              <Link
                key={asg.id}
                to="/dashboard/siswa/materi"
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3 hover:bg-surface-subtle"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {asg.title}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{asg.subject}</p>
                </div>
                <Badge tone="warning">Tugas</Badge>
              </Link>
            ))}
            {availableExams.map((ex) => (
              <Link
                key={ex.id}
                to="/dashboard/siswa/cbt"
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3 hover:bg-surface-subtle"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {ex.title}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Durasi {ex.duration_minutes} menit</p>
                </div>
                <Badge tone="primary">CBT</Badge>
              </Link>
            ))}
            {pendingAssignments.length === 0 && availableExams.length === 0 && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Semua tugas dan ujian CBT sudah selesai.</p>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader title="Riwayat Presensi & Catatan Terbaru" />
          <CardBody>
            <ul className="divide-y divide-border-subtle">
              {myAtt.slice(0, 5).map((att) => (
                <li key={att.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono tabular-nums font-medium text-neutral-900 dark:text-neutral-100">
                      {att.date}
                    </p>
                    {att.note && <p className="text-xs text-neutral-500 dark:text-neutral-400">{att.note}</p>}
                  </div>
                  <Badge
                    tone={
                      att.status === 'hadir'
                        ? 'success'
                        : att.status === 'alpha'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {att.status.toUpperCase()}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}

// ============================================================================
// 5. WALI MURID OVERVIEW (/dashboard/wali)
// ============================================================================
export function WaliDashboardOverview() {
  const {
    session,
    students,
    profiles,
    classes,
    attendances,
    gradeEntries,
    invoices,
    studentRecords,
    academicEvents,
  } = useEduCore();

  const linkedChildren = useMemo(() => {
    const mine = students.filter((s) => s.guardian_id === session?.id);
    return mine.length > 0 ? mine : students.slice(0, 1);
  }, [students, session?.id]);

  const [selectedChildId, setSelectedChildId] = useState(linkedChildren[0]?.id || '');
  const activeChild =
    linkedChildren.find((c) => c.id === selectedChildId) || linkedChildren[0] || null;
  const childProfile = profiles.find((p) => p.id === activeChild?.profile_id);
  const childClass = classes.find((c) => c.id === activeChild?.class_id);

  const childAtt = useMemo(
    () => (activeChild ? attendances.filter((a) => a.student_id === activeChild.id) : []),
    [attendances, activeChild]
  );
  const childAttPct = useMemo(() => {
    if (childAtt.length === 0) return 100;
    return Math.round(
      (childAtt.filter((a) => a.status === 'hadir').length / childAtt.length) * 100
    );
  }, [childAtt]);

  const childGradeData = useMemo(() => {
    if (!activeChild) return [];
    const rows = gradeEntries.filter((g) => g.student_id === activeChild.id);
    const bySubj = new Map<string, { tugas?: number; uts?: number; uas?: number }>();
    for (const g of rows) {
      const curr = bySubj.get(g.subject) || {};
      curr[g.component] = g.score;
      bySubj.set(g.subject, curr);
    }
    return Array.from(bySubj.entries()).map(([subj, comps]) => ({
      label: subj.split(' ')[0],
      value: Math.round(computeWeightedFinalScore(comps) ?? comps.tugas ?? comps.uts ?? comps.uas ?? 0),
      hint: subj,
    }));
  }, [gradeEntries, activeChild]);

  const childAvg = useMemo(() => {
    if (childGradeData.length === 0) return '-';
    return Math.round(
      childGradeData.reduce((s, d) => s + d.value, 0) / childGradeData.length
    );
  }, [childGradeData]);

  const childInvoices = useMemo(
    () => (activeChild ? invoices.filter((i) => i.student_id === activeChild.id) : []),
    [invoices, activeChild]
  );
  const unpaidInvoices = useMemo(
    () => childInvoices.filter((i) => i.status !== 'paid'),
    [childInvoices]
  );
  const childRecords = useMemo(
    () => (activeChild ? studentRecords.filter((r) => r.student_id === activeChild.id) : []),
    [studentRecords, activeChild]
  );
  const visibleAcademicEvents = useMemo(() => {
    if (!session) return [];
    return academicEvents.filter(
      (ev) =>
        !ev.target_roles ||
        ev.target_roles.length === 0 ||
        ev.target_roles.includes(session.role)
    );
  }, [academicEvents, session]);
  const violationPoints = childRecords
    .filter((r) => r.record_type === 'pelanggaran')
    .reduce((s, r) => s + r.points, 0);

  return (
    <DashboardLayout
      title="Portal Orang Tua / Wali Murid"
      subtitle={`Memantau perkembangan ${childProfile?.full_name || 'Ananda'} (${childClass?.name || '-'}) secara real-time.`}
      actions={
        <div className="flex items-center gap-2">
          {linkedChildren.length > 1 && (
            <Select
              value={activeChild?.id || ''}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="w-44"
            >
              {linkedChildren.map((c) => {
                const cp = profiles.find((p) => p.id === c.profile_id);
                return (
                  <option key={c.id} value={c.id}>
                    {cp?.full_name || c.id}
                  </option>
                );
              })}
            </Select>
          )}
          <Link to="/dashboard/wali/tagihan">
            <Button size="sm">Bayar / Cek SPP ({unpaidInvoices.length})</Button>
          </Link>
          <Link to="/dashboard/wali/tiket">
            <Button size="sm" variant="secondary">Tiket Layanan</Button>
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Kehadiran Anak"
          value={childAttPct}
          suffix="%"
          subtext={`${childAtt.filter((a) => a.status === 'hadir').length}/${childAtt.length} hari hadir`}
          icon={ClipboardCheck}
          tone="success"
        />
        <KpiCard
          label="Rata-rata Nilai"
          value={childAvg}
          subtext={`${childGradeData.length} mata pelajaran`}
          icon={Award}
          tone="primary"
        />
        <KpiCard
          label="Tagihan SPP Aktif"
          value={unpaidInvoices.length}
          subtext={`${childInvoices.filter((i) => i.status === 'paid').length} bulan lunas`}
          icon={Wallet}
          tone={unpaidInvoices.length > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Poin Pelanggaran"
          value={violationPoints}
          subtext={`${childRecords.filter((r) => r.record_type === 'prestasi').length} prestasi tercatat`}
          icon={Flag}
          tone={violationPoints > 50 ? 'danger' : violationPoints > 25 ? 'warning' : 'success'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Capaian Nilai Anak per Mata Pelajaran"
            description="Akumulasi nilai sementara berjalan semester aktif"
          />
          <CardBody>
            <SvgBarChart data={childGradeData} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Tagihan & Agenda Sekolah"
            description="Status administrasi dan kalender akademik terdekat"
          />
          <CardBody className="space-y-3">
            {unpaidInvoices.slice(0, 3).map((inv) => (
              <Link
                key={inv.id}
                to="/dashboard/wali/tagihan"
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3 hover:bg-surface-subtle"
              >
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    SPP {MONTH_SHORT[inv.period_month - 1]} {inv.period_year}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                    Rp{inv.amount.toLocaleString('id-ID')}
                  </p>
                </div>
                <Badge tone={inv.status === 'pending_verification' ? 'info' : 'warning'}>
                  {inv.status === 'pending_verification' ? 'Menunggu TU' : 'Belum Bayar'}
                </Badge>
              </Link>
            ))}

            {visibleAcademicEvents.slice(0, 2).map((ev) => (
              <Link
                key={ev.id}
                to="/dashboard/wali/kalender"
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle p-3 hover:bg-surface-subtle"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {ev.title}
                  </p>
                  <p className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                    {ev.start_date} s.d. {ev.end_date}
                  </p>
                </div>
                <Clock className="h-4 w-4 text-neutral-400 shrink-0" />
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}
