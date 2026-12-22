import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, ConfirmDialog, Badge, Tabs } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState } from '../../components/UiStates';
import { Trophy, Plus, UserCheck, Calendar, Clock } from 'lucide-react';
import { getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import type { Extracurricular, AttendanceStatus } from '../../types/educore';

const SCHEDULE_DAY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Senin' },
  { value: 2, label: 'Selasa' },
  { value: 3, label: 'Rabu' },
  { value: 4, label: 'Kamis' },
  { value: 5, label: 'Jumat' },
  { value: 6, label: 'Sabtu' },
];

function getScheduleDayLabel(day: number | null | undefined): string {
  if (!day) return 'Fleksibel';
  return SCHEDULE_DAY_OPTIONS.find((d) => d.value === day)?.label || 'Fleksibel';
}

export function EkskulPage() {
  const { session, extracurriculars, extracurricularMembers, profiles, students, createExtracurricular, updateExtracurricular, deleteExtracurricular, joinExtracurricular, leaveExtracurricular, upsertExtracurricularAttendance, notify } = useEduCore();
  const [activeTab, setActiveTab] = useState<'katalog' | 'absensi'>('katalog');

  const [modalOpen, setModalOpen] = useState(false);
  const [editEkskul, setEditEkskul] = useState<Extracurricular | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scheduleDay, setScheduleDay] = useState(1);
  const [scheduleTime, setScheduleTime] = useState('15:00');
  const [coachId, setCoachId] = useState('');
  const [capacity, setCapacity] = useState(30);
  const [submitting, setSubmitting] = useState(false);
  const [membershipLoadingId, setMembershipLoadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Extracurricular | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Attendance management state
  const [selectedEkskulId, setSelectedEkskulId] = useState('');
  const [attDate, setAttDate] = useState(() => getTodayWIBIso());
  const [attMap, setAttMap] = useState<Record<string, AttendanceStatus>>({});

  const isAdmin = session?.role === 'super_admin';
  const isSiswa = session?.role === 'siswa';

  const myStu = isSiswa ? students.find((s) => s.profile_id === session?.id) : null;
  const myMemberships = myStu ? extracurricularMembers.filter((m) => m.student_id === myStu.id) : [];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const normalizedDay = scheduleDay >= 1 && scheduleDay <= 6 ? scheduleDay : 1;
      if (editEkskul) {
        await updateExtracurricular(editEkskul.id, {
          name: name.trim(),
          description: description.trim(),
          schedule_day: normalizedDay,
          schedule_time: scheduleTime,
          coach_id: coachId || null,
          capacity,
        });
      } else {
        await createExtracurricular({
          name: name.trim(),
          description: description.trim(),
          schedule_day: normalizedDay,
          schedule_time: scheduleTime,
          coach_id: coachId || null,
          capacity,
          is_active: true,
        });
      }
      setModalOpen(false);
      setEditEkskul(null);
      setName('');
      setDescription('');
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan ekstrakurikuler.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAttendance = async () => {
    if (!selectedEkskulId) return;
    setSubmitting(true);
    try {
      const members = extracurricularMembers.filter((m) => m.extracurricular_id === selectedEkskulId);
      if (members.length === 0) {
        notify('Belum ada anggota terdaftar pada ekstrakurikuler ini.', 'info');
        return;
      }
      const records = members.map((m) => ({
        member_id: m.id,
        status: attMap[m.id] || 'hadir',
      }));
      await upsertExtracurricularAttendance(selectedEkskulId, attDate, records);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan presensi.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMembership = async (ekskulId: string, joined: boolean) => {
    setMembershipLoadingId(ekskulId);
    try {
      if (joined) {
        await leaveExtracurricular(ekskulId);
      } else {
        await joinExtracurricular(ekskulId);
      }
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal memperbarui keanggotaan ekstrakurikuler.'), 'error');
    } finally {
      setMembershipLoadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteExtracurricular(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menghapus ekstrakurikuler.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const selectedMembers = selectedEkskulId
    ? extracurricularMembers.filter((m) => m.extracurricular_id === selectedEkskulId)
    : [];

  return (
    <DashboardLayout
      title="Ekstrakurikuler Sekolah"
      subtitle="Kegiatan pembinaan bakat, pendaftaran siswa, dan presensi kehadiran pembina."
      backTo={useRoleDashboardPath()}
      actions={
        isAdmin ? (
          <Button size="sm" iconLeft={<Plus className="h-4 w-4" />} onClick={() => { setEditEkskul(null); setName(''); setDescription(''); setScheduleDay(1); setScheduleTime('15:00'); setCoachId(''); setCapacity(30); setModalOpen(true); }}>
            Tambah Ekstrakurikuler
          </Button>
        ) : null
      }
    >
      <Tabs
        active={activeTab}
        onChange={setActiveTab}
        items={[
          { value: 'katalog', label: 'Katalog Kegiatan', count: extracurriculars.length },
          { value: 'absensi', label: 'Presensi & Kehadiran' },
        ]}
      />

      {activeTab === 'katalog' ? (
        extracurriculars.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="Belum ada kegiatan ekstrakurikuler"
            description="Ekstrakurikuler yang tersedia di sekolah akan tampil di katalog ini."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {extracurriculars.map((ek) => {
              const coach = profiles.find((p) => p.id === ek.coach_id);
              const members = extracurricularMembers.filter((m) => m.extracurricular_id === ek.id);
              const isJoined = myMemberships.some((m) => m.extracurricular_id === ek.id);
              const isFull = members.length >= (ek.capacity || 30);

              return (
                <Card key={ek.id} className="flex flex-col justify-between">
                  <CardBody className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-100 dark:bg-accent-950 text-accent-700 dark:text-accent-300 font-bold">
                        <Trophy className="h-5 w-5" />
                      </span>
                      <Badge variant={isFull ? 'danger' : 'success'}>
                        {members.length} / {ek.capacity || 30} Kuota
                      </Badge>
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-neutral-900 dark:text-neutral-100">{ek.name}</h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 line-clamp-2">{ek.description || 'Tidak ada deskripsi.'}</p>
                    </div>
                    <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-300 bg-surface-muted/50 p-3 rounded-lg">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        <span>Hari: {getScheduleDayLabel(ek.schedule_day)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        <span>Jam: {ek.schedule_time || '15:00'} WIB</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        <span>Pembina: {coach ? coach.full_name : 'Belum Ditentukan'}</span>
                      </div>
                    </div>
                  </CardBody>
                  <div className="px-5 py-3.5 bg-surface-muted/60 border-t border-border-subtle flex items-center justify-between">
                    {isSiswa && myStu ? (
                      isJoined ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-danger-600 dark:text-danger-400"
                          loading={membershipLoadingId === ek.id}
                          disabled={membershipLoadingId !== null}
                          onClick={() => handleToggleMembership(ek.id, true)}
                        >
                          Keluar Ekskul
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          disabled={isFull || membershipLoadingId !== null}
                          loading={membershipLoadingId === ek.id}
                          onClick={() => handleToggleMembership(ek.id, false)}
                        >
                          {isFull ? 'Kuota Penuh' : 'Ikuti Ekskul'}
                        </Button>
                      )
                    ) : isAdmin ? (
                      <div className="flex gap-2 w-full justify-end">
                        <Button size="sm" variant="ghost" onClick={() => { setEditEkskul(ek); setName(ek.name); setDescription(ek.description || ''); setScheduleDay(ek.schedule_day && ek.schedule_day >= 1 && ek.schedule_day <= 6 ? ek.schedule_day : 1); setScheduleTime(ek.schedule_time || '15:00'); setCoachId(ek.coach_id || ''); setCapacity(ek.capacity || 30); setModalOpen(true); }}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" className="text-danger-600 dark:text-danger-400" onClick={() => setDeleteTarget(ek)}>
                          Hapus
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">{members.length} Anggota Terdaftar</span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        <Card>
          <CardHeader title="Input Presensi Ekstrakurikuler" description="Catat kehadiran anggota ekstrakurikuler per tanggal kegiatan." />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
              <Select label="Pilih Ekstrakurikuler" value={selectedEkskulId} onChange={(e) => setSelectedEkskulId(e.target.value)}>
                <option value="">-- Pilih Kegiatan --</option>
                {extracurriculars.map((ek) => (
                  <option key={ek.id} value={ek.id}>{ek.name}</option>
                ))}
              </Select>
              <Input label="Tanggal Kegiatan" type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} />
            </div>

            {selectedEkskulId && (
              selectedMembers.length === 0 ? (
                <EmptyState
                  icon={Trophy}
                  title="Belum ada anggota terdaftar"
                  description="Siswa yang mendaftar ke ekstrakurikuler ini akan muncul di daftar presensi."
                />
              ) : (
                <div className="pt-4 space-y-3">
                  <h4 className="font-semibold text-xs text-neutral-700 dark:text-neutral-300">Daftar Anggota</h4>
                  <div className="border border-border-subtle rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                        <tr>
                          <th className="px-4 py-3">Nama Siswa</th>
                          <th className="px-4 py-3">NISN</th>
                          <th className="px-4 py-3">Status Kehadiran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {selectedMembers.map((m) => {
                          const stu = students.find((s) => s.id === m.student_id);
                          const prof = stu ? profiles.find((p) => p.id === stu.profile_id) : null;
                          const curStatus = attMap[m.id] || 'hadir';
                          return (
                            <tr key={m.id} className="hover:bg-surface-muted/40">
                              <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">{prof?.full_name || 'Siswa #'}</td>
                              <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-300">{prof?.nisn || '-'}</td>
                              <td className="px-4 py-3">
                                <div className="flex gap-2">
                                  {(['hadir', 'sakit', 'izin', 'alpha'] as AttendanceStatus[]).map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      onClick={() => setAttMap((prev) => ({ ...prev, [m.id]: st }))}
                                      className={`px-2.5 py-1 rounded text-[11px] font-medium uppercase transition-colors ${
                                        curStatus === st
                                          ? st === 'hadir' ? 'bg-success-600 text-white' : st === 'sakit' ? 'bg-info-600 text-white' : st === 'izin' ? 'bg-warning-600 text-white' : 'bg-danger-600 text-white'
                                          : 'bg-surface-muted text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'
                                      }`}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end pt-2">
                    <Button size="sm" loading={submitting} onClick={handleSaveAttendance}>
                      Simpan Presensi Ekskul
                    </Button>
                  </div>
                </div>
              )
            )}
          </CardBody>
        </Card>
      )}

      {/* Modal Add/Edit */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editEkskul ? 'Edit Ekstrakurikuler' : 'Tambah Ekstrakurikuler Baru'}>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Nama Ekstrakurikuler" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Mis. Paskibra / Pramuka / Basket" />
          <Input label="Deskripsi" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Keterangan singkat kegiatan" />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Hari Latihan" value={scheduleDay} onChange={(e) => setScheduleDay(Number(e.target.value))}>
              {SCHEDULE_DAY_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </Select>
            <Input label="Jam Mulai" type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Pembina (Guru)" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
              <option value="">-- Pilih Pembina --</option>
              {profiles.filter((p) => p.role === 'guru' || p.role === 'guru_bk').map((g) => (
                <option key={g.id} value={g.id}>{g.full_name}</option>
              ))}
            </Select>
            <Input label="Kapasitas Maksimal" type="number" min={5} max={100} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Hapus Ekstrakurikuler"
        message={
          <>
            Apakah Anda yakin ingin menghapus kegiatan{' '}
            <strong className="text-neutral-900 dark:text-neutral-100">{deleteTarget?.name}</strong>?
          </>
        }
        confirmText="Ya, Hapus"
      />
    </DashboardLayout>
  );
}
