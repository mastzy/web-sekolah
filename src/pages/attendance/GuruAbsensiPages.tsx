import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, Badge } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { UserCheck, Clock, CheckCircle2 } from 'lucide-react';
import { formatDateWIB, formatTimeWIB, getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import type { TeacherAttendanceStatus } from '../../types/educore';

export function GuruKehadiranPage() {
  const { session, teacherAttendances, checkInTeacher, checkOutTeacher, notify } = useEduCore();
  const [loading, setLoading] = useState(false);

  const todayStr = getTodayWIBIso();
  const myRecord = teacherAttendances.find((t) => t.teacher_id === session?.id && t.date === todayStr);

  const handleCheckIn = async () => {
    setLoading(true);
    try {
      await checkInTeacher('Check-in mandiri guru');
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal melakukan check-in.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setLoading(true);
    try {
      await checkOutTeacher();
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal melakukan check-out.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout
      title="Check-In Harian Guru"
      subtitle="Absensi harian tenaga pendidik (check-in dan check-out sekali per hari)."
      backTo={useRoleDashboardPath()}
    >
      <div className="max-w-xl mx-auto space-y-6">
        <Card className="p-8 text-center space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-50 dark:bg-primary-950 text-primary-600 dark:text-primary-400">
            <UserCheck className="h-8 w-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-50">Status Kehadiran Hari Ini</h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              {formatDateWIB(new Date(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>

          <div className="flex justify-center gap-4 py-3">
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle flex-1">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Jam Masuk</p>
              <p className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                {myRecord?.check_in ? formatTimeWIB(myRecord.check_in) : '--:--'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle flex-1">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Jam Pulang</p>
              <p className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                {myRecord?.check_out ? formatTimeWIB(myRecord.check_out) : '--:--'}
              </p>
            </div>
          </div>

          <div className="flex justify-center gap-3 pt-2">
            {!myRecord?.check_in ? (
              <Button size="lg" loading={loading} onClick={handleCheckIn} iconLeft={<CheckCircle2 className="h-5 w-5" />}>
                Check-In Sekarang
              </Button>
            ) : !myRecord?.check_out ? (
              <Button size="lg" variant="outline" loading={loading} onClick={handleCheckOut} iconLeft={<Clock className="h-5 w-5" />}>
                Check-Out Pulang
              </Button>
            ) : (
              <Badge variant="success" className="px-4 py-2 text-sm font-semibold">
                Kehadiran Hari Ini Telah Selesai Tercatat
              </Badge>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Riwayat Kehadiran Anda" description="Rekap presensi mengajar dalam beberapa hari terakhir." />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Masuk</th>
                    <th className="px-4 py-3">Pulang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {teacherAttendances.filter((t) => t.teacher_id === session?.id).map((t) => (
                    <tr key={t.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-3 font-mono">{formatDateWIB(t.date)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={t.status === 'hadir' ? 'success' : 'warning'}>{t.status.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">{t.check_in ? formatTimeWIB(t.check_in) : '-'}</td>
                      <td className="px-4 py-3 font-mono">{t.check_out ? formatTimeWIB(t.check_out) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}

export function AdminRekapGuruPage() {
  const { teacherAttendances, profiles, upsertTeacherAttendance, notify } = useEduCore();
  const [selectedDate, setSelectedDate] = useState(() => getTodayWIBIso());
  const [overrideModal, setOverrideModal] = useState(false);
  const [targetTeacherId, setTargetTeacherId] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<TeacherAttendanceStatus>('hadir');
  const [overrideNote, setOverrideNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const teachers = profiles.filter((p) => p.role === 'guru');

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTeacherId) return;
    setSubmitting(true);
    try {
      await upsertTeacherAttendance({
        teacher_id: targetTeacherId,
        date: selectedDate,
        status: overrideStatus,
        note: overrideNote.trim(),
      });
      setOverrideModal(false);
      setOverrideNote('');
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal mengubah kehadiran guru.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Rekap Kehadiran Guru & Staf"
      subtitle="Monitoring kehadiran mengajar guru harian oleh administrator."
      backTo={useRoleDashboardPath()}
      actions={
        <Button size="sm" onClick={() => setOverrideModal(true)}>
          Override / Input Manual Kehadiran
        </Button>
      }
    >
      <Card>
        <CardHeader
          title="Daftar Kehadiran Guru"
          description="Pilih tanggal untuk melihat rekapitulasi kehadiran seluruh guru."
          action={
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Tanggal:</span>
              <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="w-40 py-1" />
            </div>
          }
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3">Nama Guru & NIP</th>
                  <th className="px-4 py-3">Status Kehadiran</th>
                  <th className="px-4 py-3">Jam Masuk</th>
                  <th className="px-4 py-3">Jam Pulang</th>
                  <th className="px-4 py-3">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {teachers.map((t) => {
                  const record = teacherAttendances.find((ta) => ta.teacher_id === t.id && ta.date === selectedDate);
                  return (
                    <tr key={t.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">{t.full_name}</div>
                        <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">{t.nip || 'NIP Tidak Tercatat'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={record?.status === 'hadir' ? 'success' : record?.status === 'sakit' ? 'warning' : 'danger'}>
                          {record ? record.status.toUpperCase() : 'BELUM CHECK-IN'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">{record?.check_in ? formatTimeWIB(record.check_in) : '-'}</td>
                      <td className="px-4 py-3 font-mono">{record?.check_out ? formatTimeWIB(record.check_out) : '-'}</td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">{record?.note || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {/* Modal Override */}
      <Modal open={overrideModal} onClose={() => setOverrideModal(false)} title="Override / Koreksi Kehadiran Guru">
        <form onSubmit={handleSaveOverride} className="space-y-4">
          <Select label="Pilih Guru" value={targetTeacherId} onChange={(e) => setTargetTeacherId(e.target.value)} required>
            <option value="">-- Pilih Guru --</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Tanggal" type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} required />
            <Select label="Status" value={overrideStatus} onChange={(e) => setOverrideStatus(e.target.value as TeacherAttendanceStatus)}>
              <option value="hadir">Hadir</option>
              <option value="sakit">Sakit</option>
              <option value="izin">Izin</option>
              <option value="dinas_luar">Dinas Luar</option>
              <option value="alpha">Alpha</option>
            </Select>
          </div>
          <Input label="Catatan / Keterangan" value={overrideNote} onChange={(e) => setOverrideNote(e.target.value)} placeholder="Mis. Izin menghadiri seminar dinas" />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setOverrideModal(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan Perubahan</Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
