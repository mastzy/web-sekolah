import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useEduCore } from '../../context/EduCoreContext';
import { QrCodeSvg } from '../../components/QrCodeSvg';
import { Button } from '../../components/ui';
import { Card, CardHeader, CardBody } from '../../components/ui';

interface SiswaData {
  id: string;
  nisn: string | null;
  nama_lengkap: string | null;
  inisial: string | null;
  kelas: string | null;
  thn_ajaran: string | null;
  foto_url: string | null;
}

export function KartuPelajarPage() {
  const navigate = useNavigate();
  const { session } = useEduCore();
  const [siswa, setSiswa] = useState<SiswaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const { siswa_id } = useParams();
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    const loadSiswa = async () => {
      // Gunakan data demo untuk menghindari error type client
      if (session?.isDemo) {
        setSiswa({
          id: 'demo-siswa-001',
          nisn: '12345678',
          nama_lengkap: 'Ahmad Salsabila',
          inisial: 'AS',
          kelas: 'X IPA 1',
          thn_ajaran: '2025/2026',
          foto_url: null,
        });
        setQrCode('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgdmlld0JveD0iMCAwIDEyMCAxMjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9uZy8yMDAwL3N2ZyIgd2lkdGg9IjEyMCIgdmlld0VuZD0ibmljZSI+PCFib2R5PSJtcCAwOjEyMCIgZmlsbD0icmVkIiBzdHJva2U9IiNGMUJDMkQiIHN0cm9rZS13aWR0aD0iMSIgcGF0aD0iL2ZzL2NyYzMxNTYuYXNwIjwvc3ZnPg==');
      } else {
        // Mode live - placeholder, akan ditambahkan di iterasi berikutnya
        setSiswa({
          id: 'live-siswa-' + Date.now(),
          nisn: '—',
          nama_lengkap: 'Siswa',
          inisial: '—S',
          kelas: '—',
          thn_ajaran: '2025/2026',
          foto_url: null,
        });
        setQrCode(null);
      }

      if (active) setLoading(false);
    };

    loadSiswa();
  }, [session?.isDemo]);

  // Fungsionalitas print menggunakan window.print() dengan CSS @media print
  function handlePrint() {
    if (!siswa) return;

    // Gunakan window.print() langsung, CSS @media print akan menyembunyikan sidebar/header
    window.print();
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <span className="text-neutral-500 dark:text-neutral-400">Memuat kartu pelajar...</span>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader title="Kartu Pelajar Digital" />
      <CardBody className="p-6">
        {siswa ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
            <div>
              {siswa.foto_url ? (
                <img
                  src={siswa.foto_url}
                  alt={siswa.nama_lengkap}
                  style={{ width: 80, height: 80, borderRadius: 8, objectFit: 'cover' }}
                />
              ) : (
                <div className="flex-shrink-0 w-16 h-16 rounded-xl bg-primary-600 text-white flex items-center justify-center text-lg font-bold">
                  {siswa.inisial ? siswa.inisial : 'AS'}
                </div>
              )}
              <p className="font-medium text-neutral-900 dark:text-neutral-100 mt-2">
                {siswa.nama_lengkap || 'Nama Siswa'}
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                NISN: {siswa.nisn || '—'}
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Kelas: {siswa.kelas || '—'}
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                TA: {siswa.thn_ajaran || '—'}
              </p>
            </div>

            <div>
              <QrCodeSvg value={`siswa:${siswa.id}`} size={140} />
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2 text-center">Scan untuk verifikasi</p>
              <Button
                onClick={handlePrint}
                variant="outline"
                size="sm"
                className="w-full mt-3"
              >
                Cetak ke PDF
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-neutral-600 dark:text-neutral-400">Memuat data siswa...</p>
        )}
      </CardBody>
    </Card>
  );
}