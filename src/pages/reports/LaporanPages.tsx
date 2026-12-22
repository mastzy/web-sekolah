import { useMemo, useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { Button, Card, CardBody, CardHeader, Input, Select } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { Printer, Download } from 'lucide-react';
import Papa from 'papaparse';
import { getTodayWIBIso } from '../../lib/datetime';

type ReportCategory = 'ringkasan' | 'keuangan' | 'presensi' | 'sarpras';

export function LaporanTerpaduPage() {
  const { schoolSettings, students, classes, invoices, tickets, schoolAssets, libraryBooks, attendances, notify } = useEduCore();
  const [reportType, setReportType] = useState<ReportCategory>('ringkasan');
  const [dateFrom, setDateFrom] = useState('2026-01-01');
  const [dateTo, setDateTo] = useState(() => getTodayWIBIso());

  const filteredAttendances = useMemo(
    () =>
      attendances.filter(
        (att) => (!dateFrom || att.date >= dateFrom) && (!dateTo || att.date <= dateTo)
      ),
    [attendances, dateFrom, dateTo]
  );

  const filteredTickets = useMemo(
    () =>
      tickets.filter((t) => {
        const createdDay = t.created_at.slice(0, 10);
        return (!dateFrom || createdDay >= dateFrom) && (!dateTo || createdDay <= dateTo);
      }),
    [tickets, dateFrom, dateTo]
  );

  const totalInvoices = invoices.reduce((sum, i) => sum + i.amount, 0);
  const paidInvoices = invoices.filter((i) => i.status === 'paid').reduce((sum, i) => sum + i.amount, 0);

  const exportCsv = () => {
    let dataToExport: Array<Record<string, string | number>> = [];
    let filename = 'laporan_sakusekolah.csv';

    if (reportType === 'keuangan') {
      dataToExport = invoices.map((inv) => ({
        ID: inv.id,
        Nominal: inv.amount,
        Bulan: inv.period_month,
        Tahun: inv.period_year,
        Status: inv.status,
      }));
      filename = `laporan_keuangan_spp_${getTodayWIBIso()}.csv`;
    } else if (reportType === 'presensi') {
      dataToExport = filteredAttendances.map((att) => ({
        SiswaID: att.student_id,
        Tanggal: att.date,
        Status: att.status,
        Catatan: att.note || '',
      }));
      filename = `laporan_presensi_siswa_${dateFrom}_${dateTo}.csv`;
    } else if (reportType === 'sarpras') {
      dataToExport = schoolAssets.map((asst) => ({
        Nama: asst.name,
        Kategori: asst.category || 'Umum',
        Kondisi: asst.condition,
        Jumlah: asst.quantity,
      }));
      filename = `laporan_aset_sarpras_${getTodayWIBIso()}.csv`;
    } else {
      dataToExport = [
        { Kategori: 'Total Siswa', Jumlah: students.length },
        { Kategori: 'Total Kelas', Jumlah: classes.length },
        { Kategori: 'Catatan Presensi (Rentang Tanggal)', Jumlah: filteredAttendances.length },
        { Kategori: 'Total Tagihan SPP', Jumlah: `Rp ${totalInvoices.toLocaleString('id-ID')}` },
        { Kategori: 'Total Pendapatan Lunas', Jumlah: `Rp ${paidInvoices.toLocaleString('id-ID')}` },
        { Kategori: 'Total Aset Sarpras', Jumlah: schoolAssets.length },
        { Kategori: 'Total Buku Perpustakaan', Jumlah: libraryBooks.length },
        { Kategori: 'Total Tiket Layanan (Rentang Tanggal)', Jumlah: filteredTickets.length },
      ];
      filename = `ringkasan_eksekutif_sekolah_${getTodayWIBIso()}.csv`;
    }

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`${dataToExport.length} baris laporan (${reportType}) berhasil diekspor ke CSV.`, 'success');
  };

  return (
    <DashboardLayout
      title="Laporan Terpadu & Eksekutif"
      subtitle="Analisis komprehensif keuangan, presensi, sarpras, dan rekapitulasi data operasional sekolah."
      backTo={useRoleDashboardPath()}
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" iconLeft={<Download className="h-4 w-4" />} onClick={exportCsv}>
            Export CSV
          </Button>
          <Button size="sm" iconLeft={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            Cetak Laporan
          </Button>
        </div>
      }
    >

      <Card className="print:shadow-none print:border-none">
        <CardHeader
          title="Parameter & Filter Laporan"
          description="Pilih jenis laporan dan rentang tanggal yang ingin dianalisis."
          action={
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Select value={reportType} onChange={(e) => setReportType(e.target.value as ReportCategory)}>
                <option value="ringkasan">Ringkasan Eksekutif</option>
                <option value="keuangan">Keuangan SPP</option>
                <option value="presensi">Presensi Siswa</option>
                <option value="sarpras">Aset & Sarpras</option>
              </Select>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-36 py-1" />
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-36 py-1" />
            </div>
          }
        />
        <CardBody className="space-y-6">
          {/* Print Kop Surat Header */}
          <div className="hidden print:block text-center border-b-2 border-neutral-900 pb-4 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider">
              SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
            </p>
            <h2 className="text-xl font-bold uppercase">{schoolSettings.school_name || 'SakuSekolah'}</h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">{schoolSettings.school_address} · Telp: {schoolSettings.school_phone}</p>
            <h3 className="text-sm font-bold uppercase tracking-wider mt-3">LAPORAN TERPADU SEKOLAH ({reportType.toUpperCase()})</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Total Siswa Aktif</p>
              <h4 className="text-2xl font-bold font-mono mt-1">{students.length}</h4>
            </div>
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Pendapatan SPP Lunas</p>
              <h4 className="text-xl font-bold font-mono text-success-600 dark:text-success-400 mt-1">Rp {paidInvoices.toLocaleString('id-ID')}</h4>
            </div>
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Catatan Presensi (Filter)</p>
              <h4 className="text-2xl font-bold font-mono mt-1">{filteredAttendances.length}</h4>
            </div>
            <div className="p-4 rounded-xl bg-surface-muted/60 border border-border-subtle">
              <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Tiket Layanan (Filter)</p>
              <h4 className="text-2xl font-bold font-mono mt-1">{filteredTickets.length}</h4>
            </div>
          </div>

          <div className="space-y-3 pt-4">
            <h4 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">Rincian Data Komprehensif</h4>
            <div className="border border-border-subtle rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted border-b border-border-subtle text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">Indikator / Entitas</th>
                    <th className="px-4 py-3">Jumlah / Nilai</th>
                    <th className="px-4 py-3">Keterangan Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  <tr className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 font-semibold">Total Kelas Terdaftar</td>
                    <td className="px-4 py-3 font-mono">{classes.length} Kelas</td>
                    <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400">Tingkat X, XI, XII</td>
                  </tr>
                  <tr className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 font-semibold">Total Koleksi Buku Perpustakaan</td>
                    <td className="px-4 py-3 font-mono">{libraryBooks.length} Judul Buku</td>
                    <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400">Tersedia sirkulasi digital</td>
                  </tr>
                  <tr className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 font-semibold">Total Aset & Sarpras</td>
                    <td className="px-4 py-3 font-mono">{schoolAssets.length} Item Inventaris</td>
                    <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400">Pemantauan kondisi sarana sekolah</td>
                  </tr>
                  <tr className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 font-semibold">Total Tagihan SPP Periode</td>
                    <td className="px-4 py-3 font-mono">Rp {totalInvoices.toLocaleString('id-ID')}</td>
                    <td className="px-4 py-3 text-neutral-500 dark:text-neutral-400">Akumulasi seluruh siswa</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="hidden print:flex justify-between pt-16 text-xs">
            <div className="text-center">
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-16"></div>
              <p className="font-semibold border-b border-neutral-900 inline-block px-8">{schoolSettings.headmaster_name}</p>
            </div>
            <div className="text-center">
              <p>Administrator / TU</p>
              <div className="h-16"></div>
              <p className="font-semibold border-b border-neutral-900 inline-block px-8">Tim Administrasi SakuSekolah</p>
            </div>
          </div>
        </CardBody>
      </Card>
    </DashboardLayout>
  );
}
