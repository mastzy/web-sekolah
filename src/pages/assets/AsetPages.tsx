import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { Button, Card, CardBody, CardHeader, Input, Select, Modal, ConfirmDialog, Badge, SearchInput, FileUpload } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { EmptyState } from '../../components/UiStates';
import { Package, Plus, FileSpreadsheet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import Papa from 'papaparse';
import { getErrorMessage, getTodayWIBIso } from '../../lib/datetime';
import type { SchoolAsset, AssetCondition } from '../../types/educore';

export function AdminAsetPage() {
  const { schoolAssets, createSchoolAsset, updateSchoolAsset, deleteSchoolAsset, notify } = useEduCore();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [conditionFilter, setConditionFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editAsset, setEditAsset] = useState<SchoolAsset | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Elektronik');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('Ruang Kelas');
  const [condition, setCondition] = useState<AssetCondition>('baik');
  const [quantity, setQuantity] = useState(1);
  const [purchasePrice, setPurchasePrice] = useState(0);
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SchoolAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const categories = Array.from(new Set(schoolAssets.map((a) => a.category || 'Umum')));

  // Summary counts
  const totalCount = schoolAssets.reduce((sum, a) => sum + a.quantity, 0);
  const baikCount = schoolAssets.filter((a) => a.condition === 'baik').reduce((sum, a) => sum + a.quantity, 0);
  const ringanCount = schoolAssets.filter((a) => a.condition === 'rusak_ringan').reduce((sum, a) => sum + a.quantity, 0);
  const beratCount = schoolAssets.filter((a) => a.condition === 'rusak_berat').reduce((sum, a) => sum + a.quantity, 0);

  const filteredAssets = schoolAssets.filter((a) => {
    const matchSearch = (a.name + (a.code || '') + (a.location || '')).toLowerCase().includes(search.toLowerCase());
    const matchCat = categoryFilter === 'ALL' || a.category === categoryFilter;
    const matchCond = conditionFilter === 'ALL' || a.condition === conditionFilter;
    return matchSearch && matchCat && matchCond;
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      if (editAsset) {
        await updateSchoolAsset(editAsset.id, {
          name: name.trim(),
          category: category.trim() || 'Umum',
          code: code.trim(),
          location: location.trim(),
          condition,
          quantity,
          purchase_price: purchasePrice,
          notes: notes.trim(),
          photoFile,
        });
      } else {
        await createSchoolAsset({
          name: name.trim(),
          category: category.trim() || 'Umum',
          code: code.trim(),
          location: location.trim(),
          condition,
          quantity,
          purchase_price: purchasePrice,
          notes: notes.trim(),
          photoFile,
        });
      }
      setModalOpen(false);
      setEditAsset(null);
      setName('');
      setCode('');
      setNotes('');
      setPhotoFile(null);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menyimpan aset.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSchoolAsset(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal menghapus aset.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const exportCsv = () => {
    const csv = Papa.unparse(
      schoolAssets.map((a) => ({
        Nama: a.name,
        Kode: a.code || '',
        Kategori: a.category || '',
        Lokasi: a.location || '',
        Kondisi: a.condition,
        Jumlah: a.quantity,
        HargaBeli: a.purchase_price || 0,
      }))
    );
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `rekap_aset_sarpras_${getTodayWIBIso()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`${schoolAssets.length} data aset sarpras diekspor ke CSV.`, 'success');
  };

  return (
    <DashboardLayout
      title="Manajemen Aset & Sarpras"
      subtitle="Inventaris sarana dan prasarana sekolah, pemantauan kondisi aset, serta pelaporan inventaris."
      backTo={useRoleDashboardPath()}
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" iconLeft={<FileSpreadsheet className="h-4 w-4" />} onClick={exportCsv}>
            Export CSV
          </Button>
          <Button size="sm" iconLeft={<Plus className="h-4 w-4" />} onClick={() => { setEditAsset(null); setName(''); setCode(''); setNotes(''); setPhotoFile(null); setModalOpen(true); }}>
            Tambah Aset
          </Button>
        </div>
      }
    >
      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Total Unit Aset</p>
            <h3 className="text-2xl font-bold font-mono text-neutral-900 dark:text-neutral-50 mt-1">{totalCount}</h3>
          </div>
          <span className="p-3 rounded-xl bg-primary-50 dark:bg-primary-950 text-primary-600 dark:text-primary-400">
            <Package className="h-6 w-6" />
          </span>
        </Card>
        <Card className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Kondisi Baik</p>
            <h3 className="text-2xl font-bold font-mono text-success-600 dark:text-success-400 mt-1">{baikCount}</h3>
          </div>
          <span className="p-3 rounded-xl bg-success-50 dark:bg-success-950 text-success-600 dark:text-success-400">
            <CheckCircle2 className="h-6 w-6" />
          </span>
        </Card>
        <Card className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Rusak Ringan</p>
            <h3 className="text-2xl font-bold font-mono text-warning-600 dark:text-warning-400 mt-1">{ringanCount}</h3>
          </div>
          <span className="p-3 rounded-xl bg-warning-50 dark:bg-warning-950 text-warning-600 dark:text-warning-400">
            <AlertTriangle className="h-6 w-6" />
          </span>
        </Card>
        <Card className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Rusak Berat</p>
            <h3 className="text-2xl font-bold font-mono text-danger-600 dark:text-danger-400 mt-1">{beratCount}</h3>
          </div>
          <span className="p-3 rounded-xl bg-danger-50 dark:bg-danger-950 text-danger-600 dark:text-danger-400">
            <AlertTriangle className="h-6 w-6" />
          </span>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Daftar Inventaris Sarpras"
          description="Filter dan kelola aset sekolah secara real-time."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput value={search} onChange={setSearch} placeholder="Cari aset, kode, lokasi..." className="w-64" />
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
              <select
                value={conditionFilter}
                onChange={(e) => setConditionFilter(e.target.value)}
                className="rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs text-neutral-800 dark:text-neutral-200"
              >
                <option value="ALL">Semua Kondisi</option>
                <option value="baik">Baik</option>
                <option value="rusak_ringan">Rusak Ringan</option>
                <option value="rusak_berat">Rusak Berat</option>
              </select>
            </div>
          }
        />
        <CardBody className="p-0">
          {filteredAssets.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Package}
                title="Tidak ada aset sarpras yang cocok"
                description="Sesuaikan filter kategori, kondisi, atau kata kunci pencarian."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">Nama Aset & Kode</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Lokasi</th>
                    <th className="px-4 py-3">Kondisi</th>
                    <th className="px-4 py-3 text-right">Jumlah</th>
                    <th className="px-4 py-3 text-right">Harga Beli</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {filteredAssets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">{asset.name}</div>
                        <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">{asset.code || 'Tanpa Kode'}</div>
                      </td>
                      <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">
                        <span className="bg-surface-muted px-2 py-0.5 rounded font-medium">{asset.category || 'Umum'}</span>
                      </td>
                      <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{asset.location || '-'}</td>
                      <td className="px-4 py-3">
                        <Badge variant={asset.condition === 'baik' ? 'success' : asset.condition === 'rusak_ringan' ? 'warning' : 'danger'}>
                          {asset.condition === 'baik' ? 'Baik' : asset.condition === 'rusak_ringan' ? 'Rusak Ringan' : 'Rusak Berat'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{asset.quantity}</td>
                      <td className="px-4 py-3 text-right font-mono text-neutral-600 dark:text-neutral-300">
                        {asset.purchase_price ? `Rp ${asset.purchase_price.toLocaleString('id-ID')}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => { setEditAsset(asset); setName(asset.name); setCategory(asset.category || 'Elektronik'); setCode(asset.code || ''); setLocation(asset.location || ''); setCondition(asset.condition); setQuantity(asset.quantity); setPurchasePrice(asset.purchase_price || 0); setNotes(asset.notes || ''); setPhotoFile(null); setModalOpen(true); }}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="text-danger-600 dark:text-danger-400" onClick={() => setDeleteTarget(asset)}>
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Modal Add/Edit */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editAsset ? 'Edit Aset Sarpras' : 'Tambah Aset Baru'}>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Nama Aset" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Mis. Proyektor Epson X400" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Kode Inventaris" value={code} onChange={(e) => setCode(e.target.value)} placeholder="AST-001" />
            <Input label="Kategori" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Elektronik / Mebel / Buku" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Lokasi Penyimpanan" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ruang Kelas X-A" />
            <Select label="Kondisi" value={condition} onChange={(e) => setCondition(e.target.value as AssetCondition)}>
              <option value="baik">Baik</option>
              <option value="rusak_ringan">Rusak Ringan</option>
              <option value="rusak_berat">Rusak Berat</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Jumlah Unit" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} required />
            <Input label="Harga Perolehan (Rp)" type="number" min={0} value={purchasePrice} onChange={(e) => setPurchasePrice(Number(e.target.value))} />
          </div>
          <Input label="Catatan Tambahan" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Keterangan kondisi atau sumber pengadaan" />
          <FileUpload label="Unggah Foto Kondisi Aset" file={photoFile} onFileSelect={setPhotoFile} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" type="button" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button size="sm" type="submit" loading={submitting}>Simpan Aset</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Hapus Aset Sarpras"
        message={
          <>
            Apakah Anda yakin ingin menghapus data aset{' '}
            <strong className="text-neutral-900 dark:text-neutral-100">{deleteTarget?.name}</strong>?
          </>
        }
        confirmText="Ya, Hapus"
      />
    </DashboardLayout>
  );
}
