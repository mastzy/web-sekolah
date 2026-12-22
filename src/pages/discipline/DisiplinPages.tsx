import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, Badge } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState } from '../../components/UiStates';
import { Flag, Plus, Printer } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { formatDateWIB, getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import type { StudentRecordType, Student } from '../../types/educore';

export function DisiplinPage() {
  const { session, studentRecords, students, profiles, classes, createStudentRecord, notify } = useEduCore();
  const [selectedClassId, setSelectedClassId] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [recordType, setRecordType] = useState<StudentRecordType>('pelanggaran');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [points, setPoints] = useState(10);
  const [occurredAt, setOccurredAt] = useState(() => getTodayWIBIso());
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const canManage = session?.role === 'super_admin' || session?.role === 'guru_bk';

  const filteredStudents = students.filter((s: Student) => selectedClassId === 'ALL' || s.class_id === selectedClassId);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !title.trim()) return;
    setSubmitting(true);
    try {
      await createStudentRecord({
        student_id: studentId,
        record_type: recordType,
        title: title.trim(),
        description: description.trim(),
        points: Number(points),
        occurred_at: occurredAt.slice(0, 10),
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setPoints(10);
      setOccurredAt(getTodayWIBIso());
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan catatan.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Disiplin & Prestasi Siswa"
      subtitle="Pencatatan pelanggaran, prestasi, poin penalti, serta tingkat pembinaan BK."
      backTo={useRoleDashboardPath()}
      actions={
        canManage ? (
          <Button size="sm" iconLeft={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
            Catat Pelanggaran / Prestasi
          </Button>
        ) : null
      }
    >
      <Card>
        <CardHeader
          title="Rekap Poin Disiplin per Siswa"
          description="Akumulasi poin pelanggaran menentukan tindakan BK: 0-25 Aman, 26-50 Peringatan, >50 Panggilan Orang Tua."
          action={
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Kelas:</span>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs text-neutral-800 dark:text-neutral-200"
              >
                <option value="ALL">Semua Kelas</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          }
        />
        <CardBody className="p-0">
          {filteredStudents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Flag}
                title="Belum ada siswa pada filter kelas ini"
                description="Pilih kelas lain atau tambahkan data siswa melalui menu Master Data."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">Nama Siswa & NISN</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3 text-center">Total Poin Pelanggaran</th>
                    <th className="px-4 py-3">Status Pembinaan</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {filteredStudents.map((stu: Student) => {
                    const profile = profiles.find((p) => p.id === stu.profile_id);
                    const studentName = profile ? profile.full_name : 'Siswa #';
                    const studentNisn = profile?.nisn || '-';
                    const recs = studentRecords.filter((r) => r.student_id === stu.id);
                    const totalPoints = recs.filter((r) => r.record_type === 'pelanggaran').reduce((sum, r) => sum + r.points, 0);
                    const cls = classes.find((c) => c.id === stu.class_id);

                    const tierVariant = totalPoints <= 25 ? 'success' : totalPoints <= 50 ? 'warning' : 'danger';
                    const tierLabel = totalPoints <= 25 ? 'Aman' : totalPoints <= 50 ? 'Peringatan BK' : 'Panggilan Orang Tua';

                    return (
                      <tr key={stu.id} className="hover:bg-surface-muted/40">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{studentName}</div>
                          <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">{studentNisn}</div>
                        </td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{cls?.name || '-'}</td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-base">{totalPoints}</td>
                        <td className="px-4 py-3">
                          <Badge variant={tierVariant}>{tierLabel}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            iconLeft={<Printer className="h-3.5 w-3.5" />}
                            onClick={() => navigate(`/dashboard/${session?.role === 'super_admin' ? 'admin' : 'bk'}/disiplin/${stu.id}/print`)}
                          >
                            Cetak Rapor Disiplin
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Modal Record */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Tambah Catatan Disiplin atau Prestasi">
        <form onSubmit={handleSave} className="space-y-4">
          <Select label="Pilih Siswa" value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
            <option value="">-- Pilih Siswa --</option>
            {students.map((s) => {
              const prof = profiles.find((p) => p.id === s.profile_id);
              return (
                <option key={s.id} value={s.id}>{prof ? `${prof.full_name} (${prof.nisn})` : s.id}</option>
              );
            })}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Jenis Catatan" value={recordType} onChange={(e) => setRecordType(e.target.value as StudentRecordType)}>
              <option value="pelanggaran">Pelanggaran Tata Tertib</option>
              <option value="prestasi">Prestasi / Penghargaan</option>
              <option value="konseling">Catatan Konseling BK</option>
            </Select>
            <Input label="Jumlah Poin" type="number" min={1} value={points} onChange={(e) => setPoints(Number(e.target.value))} required />
          </div>
          <Input label="Judul Kasus / Prestasi" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Mis. Terlambat hadir upacara / Juara 1 Olimpiade" />
          <Input label="Deskripsi Detail" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Kronologi atau keterangan tambahan" />
          <Input label="Tanggal Kejadian" type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan Catatan</Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}

export function DisiplinPrintPage() {
  const { studentId } = useParams();
  const { students, profiles, classes, studentRecords, schoolSettings } = useEduCore();
  const student = students.find((s) => s.id === studentId);
  const profile = student ? profiles.find((p) => p.id === student.profile_id) : null;
  const cls = classes.find((c) => c.id === student?.class_id);
  const recs = studentRecords.filter((r) => r.student_id === studentId);
  const totalPoints = recs.filter((r) => r.record_type === 'pelanggaran').reduce((sum, r) => sum + r.points, 0);

  return (
    <div className="print-sheet min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100 p-8 max-w-3xl mx-auto space-y-6 print:p-0">
      <div className="text-center border-b-2 border-neutral-900 dark:border-neutral-200 pb-4 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider">
          SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
        </p>
        <h2 className="text-xl font-bold uppercase">{schoolSettings.school_name || 'SakuSekolah'}</h2>
        <p className="text-xs text-neutral-600 dark:text-neutral-300">{schoolSettings.school_address} · Telp: {schoolSettings.school_phone}</p>
        <h3 className="text-sm font-bold uppercase tracking-wider mt-3">SURAT KETERANGAN / LAPORAN DISIPLIN SISWA</h3>
      </div>

      <div className="grid grid-cols-2 gap-4 text-xs bg-surface-muted p-4 rounded-xl border border-border-subtle">
        <div><strong>Nama Siswa:</strong> {profile?.full_name || '-'}</div>
        <div><strong>NISN:</strong> {profile?.nisn || '-'}</div>
        <div><strong>Kelas:</strong> {cls?.name || '-'}</div>
        <div><strong>Total Poin Pelanggaran:</strong> <span className="font-mono font-bold text-red-600 dark:text-red-400">{totalPoints} Poin</span></div>
      </div>

      <div className="space-y-3">
        <h4 className="font-bold text-xs uppercase tracking-wide">Riwayat Catatan & Pelanggaran</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border border-border-strong">
          <thead>
            <tr className="bg-surface-muted border-b border-border-strong">
              <th className="p-2.5">Tanggal</th>
              <th className="p-2.5">Jenis</th>
              <th className="p-2.5">Judul / Keterangan</th>
              <th className="p-2.5 text-right">Poin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {recs.map((r) => (
              <tr key={r.id}>
                <td className="p-2.5 font-mono">{formatDateWIB(r.occurred_at)}</td>
                <td className="p-2.5 uppercase font-medium">{r.record_type}</td>
                <td className="p-2.5">
                  <div className="font-semibold">{r.title}</div>
                  <div className="text-neutral-500 dark:text-neutral-400">{r.description}</div>
                </td>
                <td className="p-2.5 text-right font-mono font-bold">{r.points}</td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>
      </div>

      <div className="flex justify-between pt-12 text-xs">
        <div className="text-center">
          <p>Orang Tua / Wali Murid</p>
          <div className="h-16"></div>
          <p className="font-semibold border-b border-neutral-900 dark:border-neutral-200 inline-block px-8">( ________________________ )</p>
        </div>
        <div className="text-center">
          <p>Guru Bimbingan Konseling (BK)</p>
          <div className="h-16"></div>
          <p className="font-semibold border-b border-neutral-900 dark:border-neutral-200 inline-block px-8">Tim Konseling Sekolah</p>
        </div>
      </div>

      <div className="print:hidden text-center pt-6">
        <Button onClick={() => window.print()} iconLeft={<Printer className="h-4 w-4" />}>
          Cetak Dokumen Sekarang
        </Button>
      </div>
    </div>
  );
}
