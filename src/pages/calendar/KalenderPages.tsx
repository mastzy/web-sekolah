import React, { useMemo, useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, ConfirmDialog, Badge } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDateWIB, getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import { ROLE_LABELS } from '../../lib/rbac';
import type { AcademicEvent, AcademicEventType, UserRole } from '../../types/educore';

const ALL_ROLES: UserRole[] = [
  'super_admin',
  'guru',
  'guru_bk',
  'siswa',
  'wali_murid',
  'kepala_sekolah',
];

export function KalenderPage() {
  const { session, academicEvents, createAcademicEvent, updateAcademicEvent, deleteAcademicEvent, notify } = useEduCore();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [editEvent, setEditEvent] = useState<AcademicEvent | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<AcademicEventType>('kegiatan');
  const [startDate, setStartDate] = useState(() => getTodayWIBIso());
  const [endDate, setEndDate] = useState(() => getTodayWIBIso());
  const [targetRoles, setTargetRoles] = useState<UserRole[]>(ALL_ROLES);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AcademicEvent | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isAdmin = session?.role === 'super_admin' || session?.role === 'kepala_sekolah';

  const visibleEvents = useMemo(() => {
    if (!session) return [];
    return academicEvents.filter(
      (ev) =>
        !ev.target_roles ||
        ev.target_roles.length === 0 ||
        ev.target_roles.includes(session.role)
    );
  }, [academicEvents, session]);

  const toggleRole = (role: UserRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const openCreateModal = () => {
    setEditEvent(null);
    setTitle('');
    setDescription('');
    setEventType('kegiatan');
    setStartDate(getTodayWIBIso());
    setEndDate(getTodayWIBIso());
    setTargetRoles(ALL_ROLES);
    setModalOpen(true);
  };

  const openEditModal = (ev: AcademicEvent) => {
    setEditEvent(ev);
    setTitle(ev.title);
    setDescription(ev.description || '');
    setEventType(ev.event_type);
    setStartDate(ev.start_date);
    setEndDate(ev.end_date);
    setTargetRoles(ev.target_roles?.length ? ev.target_roles : ALL_ROLES);
    setModalOpen(true);
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (endDate < startDate) {
      notify('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 'error');
      return;
    }
    if (targetRoles.length === 0) {
      notify('Pilih minimal 1 role penerima agenda.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (editEvent) {
        await updateAcademicEvent(editEvent.id, {
          title: title.trim(),
          description: description.trim(),
          event_type: eventType,
          start_date: startDate,
          end_date: endDate,
          target_roles: targetRoles,
        });
      } else {
        await createAcademicEvent({
          title: title.trim(),
          description: description.trim(),
          event_type: eventType,
          start_date: startDate,
          end_date: endDate,
          target_roles: targetRoles,
        });
      }
      setModalOpen(false);
      setEditEvent(null);
      setTitle('');
      setDescription('');
      setTargetRoles(ALL_ROLES);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan agenda.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAcademicEvent(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menghapus agenda.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout
      title="Kalender Akademik Sekolah"
      subtitle="Jadwal kegiatan sekolah, ujian semester, hari libur nasional, dan agenda penting."
      backTo={useRoleDashboardPath()}
      actions={
        isAdmin ? (
          <Button size="sm" iconLeft={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            Tambah Agenda Kalender
          </Button>
        ) : null
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title={`${monthNames[month]} ${year}`}
            action={
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => setCurrentDate(new Date(year, month - 1, 1))} iconLeft={<ChevronLeft className="h-4 w-4" />} />
                <Button size="sm" variant="outline" onClick={() => setCurrentDate(new Date(year, month + 1, 1))} iconRight={<ChevronRight className="h-4 w-4" />} />
              </div>
            }
          />
          <CardBody>
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-neutral-500 dark:text-neutral-400 pb-3 border-b border-border-subtle">
              <span>Min</span>
              <span>Sen</span>
              <span>Sel</span>
              <span>Rab</span>
              <span>Kam</span>
              <span>Jum</span>
              <span>Sab</span>
            </div>
            <div className="grid grid-cols-7 gap-2 pt-3">
              {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-24 rounded-lg bg-surface-muted/30 opacity-40"></div>
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const dayEvents = visibleEvents.filter((ev) => dateStr >= ev.start_date && dateStr <= ev.end_date);

                return (
                  <div key={`day-${dayNum}`} className="h-24 rounded-lg border border-border-subtle bg-surface-card p-2 flex flex-col justify-between overflow-y-auto">
                    <span className="font-mono text-xs font-semibold text-neutral-700 dark:text-neutral-300">{dayNum}</span>
                    <div className="space-y-1">
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className={`text-[10px] px-1.5 py-0.5 rounded truncate font-medium ${
                            ev.event_type === 'libur' ? 'bg-danger-100 text-danger-700 dark:bg-danger-950 dark:text-danger-300' : ev.event_type === 'ujian' ? 'bg-warning-100 text-warning-700 dark:bg-warning-950 dark:text-warning-300' : 'bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-300'
                          }`}
                          title={ev.title}
                        >
                          {ev.title}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>

        <Card className="flex flex-col">
          <CardHeader title="Agenda Mendatang" description="Daftar kegiatan dan ujian dalam waktu dekat." />
          <CardBody className="flex-1 space-y-3 overflow-y-auto max-h-[500px]">
            {visibleEvents.length === 0 && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Belum ada agenda akademik untuk peran Anda.
              </p>
            )}
            {visibleEvents.map((ev) => (
              <div key={ev.id} className="p-3 rounded-xl border border-border-subtle bg-surface-muted/40 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Badge variant={ev.event_type === 'libur' ? 'danger' : ev.event_type === 'ujian' ? 'warning' : 'primary'}>
                    {ev.event_type.toUpperCase()}
                  </Badge>
                  <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">{formatDateWIB(ev.start_date)}</span>
                </div>
                <h4 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">{ev.title}</h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">{ev.description || 'Tidak ada deskripsi.'}</p>
                {isAdmin && (
                  <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
                    <Button size="sm" variant="ghost" onClick={() => openEditModal(ev)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger-600 dark:text-danger-400" onClick={() => setDeleteTarget(ev)}>
                      Hapus
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Modal Add/Edit */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editEvent ? 'Edit Agenda Kalender' : 'Tambah Agenda Akademik'}>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Judul Agenda" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Mis. Ujian Tengah Semester / Libur Hari Raya" />
          <Select label="Jenis Agenda" value={eventType} onChange={(e) => setEventType(e.target.value as AcademicEventType)}>
            <option value="kegiatan">Kegiatan Sekolah / Umum</option>
            <option value="ujian">Ujian / Evaluasi</option>
            <option value="libur">Hari Libur Nasional / Sekolah</option>
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Tanggal Mulai" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <Input label="Tanggal Selesai" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
          </div>
          <Input label="Keterangan Detail" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Deskripsi lengkap kegiatan" />
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-200">
                Target Role Penerima Agenda
              </label>
              <button
                type="button"
                onClick={() => setTargetRoles(ALL_ROLES)}
                className="text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:underline"
              >
                Pilih Semua Role
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ROLES.map((role) => {
                const checked = targetRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRole(role)}
                    aria-pressed={checked}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      checked
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300'
                        : 'border-border-subtle bg-surface-card text-neutral-500 dark:text-neutral-400 hover:bg-surface-muted'
                    }`}
                  >
                    {ROLE_LABELS[role]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan Agenda</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Hapus Agenda Kalender"
        message={
          <>
            Apakah Anda yakin ingin menghapus agenda{' '}
            <strong className="text-neutral-900 dark:text-neutral-100">{deleteTarget?.title}</strong>?
          </>
        }
        confirmText="Ya, Hapus"
      />
    </DashboardLayout>
  );
}
