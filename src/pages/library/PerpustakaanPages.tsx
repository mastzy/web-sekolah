import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, ConfirmDialog, Badge, Tabs, SearchInput } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState } from '../../components/UiStates';
import { Library, Plus, UserCheck, RotateCcw } from 'lucide-react';
import { addDaysWIBIso, daysDiffWIB, formatDateWIB, getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import type { LibraryBook } from '../../types/educore';

export function PerpustakaanPage() {
  const { session, libraryBooks, libraryLoans, students, profiles, createLibraryBook, updateLibraryBook, deleteLibraryBook, borrowLibraryBook, returnLibraryBook, notify } = useEduCore();
  const [activeTab, setActiveTab] = useState<'katalog' | 'sirkulasi'>('katalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [bookModal, setBookModal] = useState(false);
  const [editBook, setEditBook] = useState<LibraryBook | null>(null);
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookIsbn, setBookIsbn] = useState('');
  const [bookCategory, setBookCategory] = useState('Umum');
  const [bookCopies, setBookCopies] = useState(5);

  const [loanModal, setLoanModal] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [dueDays, setDueDays] = useState(7);
  const [submitting, setSubmitting] = useState(false);
  const [returningLoanId, setReturningLoanId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LibraryBook | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isAdmin = session?.role === 'super_admin';
  const categories = Array.from(new Set(libraryBooks.map((b) => b.category || 'Umum')));
  const todayWib = getTodayWIBIso();

  const filteredBooks = libraryBooks.filter((b) => {
    const matchSearch = (b.title + (b.author || '') + (b.isbn || '')).toLowerCase().includes(search.toLowerCase());
    const matchCat = categoryFilter === 'ALL' || b.category === categoryFilter;
    return matchSearch && matchCat;
  });

  const myLoans = session?.role === 'siswa' || session?.role === 'wali_murid'
    ? libraryLoans.filter((l) => {
        if (session.role === 'siswa') {
          const myStu = students.find((s) => s.profile_id === session.id);
          return myStu ? l.student_id === myStu.id : false;
        }
        const child = students.find((s) => s.guardian_id === session.id);
        return child ? l.student_id === child.id : false;
      })
    : libraryLoans;

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim()) return;
    setSubmitting(true);
    try {
      if (editBook) {
        await updateLibraryBook(editBook.id, {
          title: bookTitle.trim(),
          author: bookAuthor.trim(),
          isbn: bookIsbn.trim(),
          category: bookCategory.trim() || 'Umum',
          total_copies: bookCopies,
        });
      } else {
        await createLibraryBook({
          title: bookTitle.trim(),
          author: bookAuthor.trim(),
          isbn: bookIsbn.trim(),
          category: bookCategory.trim() || 'Umum',
          total_copies: bookCopies,
          available_copies: bookCopies,
        });
      }
      setBookModal(false);
      setEditBook(null);
      setBookTitle('');
      setBookAuthor('');
      setBookIsbn('');
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan buku.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBorrow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookId || !selectedStudentId) return;
    setSubmitting(true);
    try {
      const borrowedAt = getTodayWIBIso();
      const dueAt = addDaysWIBIso(borrowedAt, Math.max(1, Number(dueDays) || 7));
      await borrowLibraryBook({
        book_id: selectedBookId,
        student_id: selectedStudentId,
        borrowed_at: borrowedAt,
        due_at: dueAt,
      });
      setLoanModal(false);
      setSelectedBookId('');
      setSelectedStudentId('');
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal meminjamkan buku.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLibraryBook(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menghapus buku.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleReturnLoan = async (loanId: string) => {
    setReturningLoanId(loanId);
    try {
      await returnLibraryBook(loanId);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal memproses pengembalian buku.'), 'error');
    } finally {
      setReturningLoanId(null);
    }
  };

  return (
    <DashboardLayout
      title="Perpustakaan Digital"
      subtitle="Katalog buku perpustakaan sekolah, peminjaman fisik, dan perhitungan denda otomatis."
      backTo={useRoleDashboardPath()}
      actions={
        isAdmin ? (
          <div className="flex gap-2">
            <Button size="sm" iconLeft={<Plus className="h-4 w-4" />} onClick={() => { setEditBook(null); setBookTitle(''); setBookAuthor(''); setBookIsbn(''); setBookCopies(5); setBookModal(true); }}>
              Tambah Buku
            </Button>
            <Button size="sm" variant="outline" iconLeft={<UserCheck className="h-4 w-4" />} onClick={() => setLoanModal(true)}>
              Pinjamkan Buku
            </Button>
          </div>
        ) : null
      }
    >
      <Tabs
        active={activeTab}
        onChange={setActiveTab}
        items={[
          { value: 'katalog', label: 'Katalog Buku', count: libraryBooks.length },
          { value: 'sirkulasi', label: session?.role === 'siswa' || session?.role === 'wali_murid' ? 'Riwayat Pinjaman Saya' : 'Sirkulasi & Peminjaman', count: myLoans.length },
        ]}
      />

      {activeTab === 'katalog' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-card p-4 rounded-xl border border-border-subtle shadow-soft">
            <SearchInput value={search} onChange={setSearch} placeholder="Cari judul, penulis, atau ISBN..." className="w-full sm:w-72" />
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Kategori:</span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs text-neutral-800 dark:text-neutral-200"
              >
                <option value="ALL">Semua Kategori</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {filteredBooks.length === 0 ? (
            <EmptyState
              icon={Library}
              title="Tidak ada buku yang cocok"
              description="Ubah kata kunci pencarian atau pilih kategori lain."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredBooks.map((book) => (
                <Card key={book.id} interactive className="flex flex-col justify-between">
                  <CardBody className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-bold">
                        {book.title.slice(0, 2).toUpperCase()}
                      </span>
                      <Badge variant={book.available_copies > 0 ? 'success' : 'danger'}>
                        {book.available_copies > 0 ? `${book.available_copies} Tersedia` : 'Habis Dipinjam'}
                      </Badge>
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 line-clamp-2">{book.title}</h4>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{book.author || 'Penulis Tidak Diketahui'}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border-subtle text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span className="bg-surface-muted px-2 py-0.5 rounded font-medium">{book.category || 'Umum'}</span>
                      <span className="font-mono">Total: {book.total_copies}</span>
                    </div>
                  </CardBody>
                  {isAdmin && (
                    <div className="px-4 py-2.5 bg-surface-muted/60 border-t border-border-subtle flex items-center justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => { setEditBook(book); setBookTitle(book.title); setBookAuthor(book.author || ''); setBookIsbn(book.isbn || ''); setBookCategory(book.category || 'Umum'); setBookCopies(book.total_copies); setBookModal(true); }}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger-600 dark:text-danger-400" onClick={() => setDeleteTarget(book)}>
                        Hapus
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <Card>
          <CardHeader title="Daftar Sirkulasi Peminjaman" description="Status peminjaman aktif dan riwayat pengembalian buku perpustakaan." />
          <CardBody className="p-0">
            {myLoans.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Library}
                  title="Belum ada riwayat peminjaman"
                  description="Transaksi peminjaman dan pengembalian buku akan muncul di sini."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3">Buku</th>
                      <th className="px-4 py-3">Peminjam (Siswa)</th>
                      <th className="px-4 py-3">Tanggal Pinjam</th>
                      <th className="px-4 py-3">Jatuh Tempo</th>
                      <th className="px-4 py-3">Status / Denda</th>
                      {isAdmin && <th className="px-4 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {myLoans.map((loan) => {
                      const book = libraryBooks.find((b) => b.id === loan.book_id);
                      const stu = students.find((s) => s.id === loan.student_id);
                      const prof = stu ? profiles.find((p) => p.id === stu.profile_id) : null;
                      const daysLate = !loan.returned_at ? Math.max(0, daysDiffWIB(loan.due_at, todayWib)) : 0;
                      const isOverdue = !loan.returned_at && daysLate > 0;
                      const fine = daysLate * 1000;

                      return (
                        <tr key={loan.id} className="hover:bg-surface-muted/40">
                          <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">{book?.title || 'Buku #'}</td>
                          <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{prof ? `${prof.full_name} (${prof.nisn})` : 'Siswa #'}</td>
                          <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-300">{formatDateWIB(loan.borrowed_at)}</td>
                          <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-300">{formatDateWIB(loan.due_at)}</td>
                          <td className="px-4 py-3">
                            {loan.returned_at ? (
                              <Badge variant="success">Dikembalikan ({formatDateWIB(loan.returned_at)})</Badge>
                            ) : isOverdue ? (
                              <Badge variant="danger">Terlambat {daysLate} hari (Denda: Rp {fine.toLocaleString('id-ID')})</Badge>
                            ) : (
                              <Badge variant="warning">Dipinjam Aktif</Badge>
                            )}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3 text-right">
                              {!loan.returned_at && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  iconLeft={<RotateCcw className="h-3 w-3" />}
                                  loading={returningLoanId === loan.id}
                                  disabled={returningLoanId !== null}
                                  onClick={() => handleReturnLoan(loan.id)}
                                >
                                  Kembalikan
                                </Button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Modal Add/Edit Book */}
      <Modal open={bookModal} onClose={() => setBookModal(false)} title={editBook ? 'Edit Buku Perpustakaan' : 'Tambah Buku Baru'}>
        <form onSubmit={handleSaveBook} className="space-y-4">
          <Input label="Judul Buku" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} required placeholder="Mis. Matematika Peminatan Kelas XII" />
          <Input label="Penulis" value={bookAuthor} onChange={(e) => setBookAuthor(e.target.value)} placeholder="Nama Pengarang" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="ISBN" value={bookIsbn} onChange={(e) => setBookIsbn(e.target.value)} placeholder="978-602-..." />
            <Input label="Kategori" value={bookCategory} onChange={(e) => setBookCategory(e.target.value)} placeholder="Fiksi / Pelajaran / Referensi" />
          </div>
          <Input label="Jumlah Eksemplar Total" type="number" min={1} value={bookCopies} onChange={(e) => setBookCopies(Number(e.target.value))} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setBookModal(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan Buku</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Borrow Book */}
      <Modal open={loanModal} onClose={() => setLoanModal(false)} title="Peminjaman Buku Perpustakaan">
        <form onSubmit={handleBorrow} className="space-y-4">
          <Select label="Pilih Buku" value={selectedBookId} onChange={(e) => setSelectedBookId(e.target.value)} required>
            <option value="">-- Pilih Buku Tersedia --</option>
            {libraryBooks.filter((b) => b.available_copies > 0).map((b) => (
              <option key={b.id} value={b.id}>{b.title} (Stok: {b.available_copies})</option>
            ))}
          </Select>
          <Select label="Pilih Siswa Peminjam" value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)} required>
            <option value="">-- Pilih Siswa --</option>
            {students.map((s) => {
              const prof = profiles.find((p) => p.id === s.profile_id);
              return (
                <option key={s.id} value={s.id}>{prof ? `${prof.full_name} (${prof.nisn})` : s.id}</option>
              );
            })}
          </Select>
          <Input label="Durasi Pinjam (Hari)" type="number" min={1} max={30} value={dueDays} onChange={(e) => setDueDays(Number(e.target.value))} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setLoanModal(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Proses Peminjaman</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Hapus Buku Perpustakaan"
        message={
          <>
            Apakah Anda yakin ingin menghapus buku{' '}
            <strong className="text-neutral-900 dark:text-neutral-100">{deleteTarget?.title}</strong>{' '}
            dari katalog perpustakaan?
          </>
        }
        confirmText="Ya, Hapus"
      />
    </DashboardLayout>
  );
}
