import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, Badge, PageHeader, PageBody } from '../../components/ui';
import { UserCheck, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import type { TeacherAttendanceStatus } from '../../types/educore';

export function GuruKehadiranPage() {
  const { session, teacherAttendances, checkInTeacher, checkOutTeacher } = useEduCore();
  const [loading, setLoading] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];
  const myRecord = teacherAttendances.find((t) => t.teacher_id === session?.id && t.date === todayStr);

  const handleCheckIn = async () => {
    setLoading(true);
    try {
      await checkInTeacher('Check-in mandiri guru');
    } catch (err: any) {
      alert(err.message || 'Gagal melakukan check-in.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setLoading(true);
    try {
      await checkOutTeacher();
    } catch (err: any) {
      alert(err.message || 'Gagal melakukan check-out.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageBody>
      <PageHeader
        title="Check-In Harian Guru"
        description="Absensi harian tenaga pendidik (check-in dan check-out sekali per hari)."
      />

      <div className="max-w-xl mx-auto space-y-6">
        <Card className="p-8 text-center space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-50 dark:bg-primary-950 text-primary-600">
            <UserCheck className="h-8 w-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-50">Status Kehadiran Hari Ini</h3>
            <p className="text-xs text-neutral-500 mt-1">{new Date().toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
          </div>

          <div className="flex justify-center gap-4 py-3">
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle flex-1">
              <p className="text-xs text-neutral-500 font-medium">Jam Masuk</p>
              <p className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                {myRecord?.check_in ? new Date(myRecord.check_in).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle flex-1">
              <p className="text-xs text-neutral-500 font-medium">Jam Pulang</p>
              <p className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                {myRecord?.check_out ? new Date(myRecord.check_out).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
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
                <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500">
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
                      <td className="px-4 py-3 font-mono">{new Date(t.date).toLocaleDateString('id-ID')}</td>
                      <td className="px-4 py-3">
                        <Badge variant={t.status === 'hadir' ? 'success' : 'warning'}>{t.status.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">{t.check_in ? new Date(t.check_in).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                      <td className="px-4 py-3 font-mono">{t.check_out ? new Date(t.check_out).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    </PageBody>
  );
}

export function AdminRekapGuruPage() {
  const { teacherAttendances, profiles, upsertTeacherAttendance } = useEduCore();
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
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
        note: overrideNote,
      });
      setOverrideModal(false);
      setOverrideNote('');
    } catch (err: any) {
      alert(err.message || 'Gagal mengubah kehadiran guru.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageBody>
      <PageHeader
        title="Rekap Kehadiran Guru & Staf"
        description="Monitoring kehadiran mengajar guru harian oleh administrator."
        actions={
          <Button size="sm" onClick={() => setOverrideModal(true)}>
            Override / Input Manual Kehadiran
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Daftar Kehadiran Guru"
          description="Pilih tanggal untuk melihat rekapitulasi kehadiran seluruh guru."
          action={
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500">Tanggal:</span>
              <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="w-40 py-1" />
            </div>
          }
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500">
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
                        <div className="font-mono text-[11px] text-neutral-500">{t.nip || 'NIP Tidak Tercatat'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={record?.status === 'hadir' ? 'success' : record?.status === 'sakit' ? 'warning' : 'danger'}>
                          {record ? record.status.toUpperCase() : 'BELUM CHECK-IN'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">{record?.check_in ? new Date(record.check_in).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                      <td className="px-4 py-3 font-mono">{record?.check_out ? new Date(record.check_out).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                      <td className="px-4 py-3 text-neutral-600">{record?.note || '-'}</td>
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
    </PageBody>
  );
}
