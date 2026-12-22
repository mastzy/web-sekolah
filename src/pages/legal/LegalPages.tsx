import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, GraduationCap, Lock, ShieldCheck } from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui';
import { ThemeToggle } from '../../components/ui';

function LegalShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100">
      <header className="bg-surface-card border-b border-border-subtle px-4 sm:px-8">
        <div className="max-w-4xl mx-auto h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-neutral-900 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </span>
            <span className="flex flex-col leading-tight">
              <span>SakuSekolah</span>
              <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                Satu Pintu Informasi &amp; Layanan Sekolah
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Portal Login</span>
            </Link>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">{subtitle}</p>
        </div>
        {children}
      </main>
    </div>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell
      title="Kebijakan Privasi & Perlindungan Data"
      subtitle="Berlaku sejak 10 Desember 2026 (Versi 2026-12-10) — Selaras dengan prinsip UU PDP RI dan GDPR-lite."
    >
      <Card>
        <CardHeader
          title="1. Ruang Lingkup Data yang Dikelola"
          description="SakuSekolah memproses data sekolah secara ketat berbasis izin role (RBAC & PostgreSQL RLS)."
        />
        <CardBody className="space-y-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          <p>
            Platform menyimpan data identitas akademik (nama, NISN/NIP, kelas), presensi, nilai
            akademik, hasil CBT, tagihan SPP, sertifikasi pendidik, serta log aktivitas audit untuk
            keperluan operasional sekolah yang sah.
          </p>
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-4 space-y-1.5 text-xs">
            <p className="font-semibold flex items-center gap-1.5 text-neutral-900 dark:text-neutral-100">
              <Lock className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
              <span>Isolasi Data Sensitif (Wellbeing & Konseling Anonim)</span>
            </p>
            <p>
              Check-in <strong>Wellbeing Tracker</strong> siswa selalu tersimpan{' '}
              <em>pribadi secara default</em> (<code className="font-mono">is_private = true</code>
              ). Catatan pribadi tidak pernah dibuka kepada Super Admin atau Kepala Sekolah, dan hanya
              dapat dibaca oleh Guru BK apabila siswa memberikan persetujuan berbagi secara eksplisit.
              Tiket konseling anonim juga dikecualikan dari Search Semantic (<code className="font-mono">pgvector</code>),
              Developer API, dan payload eksternal Webhook.
            </p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="2. Pemrosesan AI, Redaksi PII & Keamanan Transport"
          description="Perlindungan privasi sebelum data dikirim ke model generatif maupun sistem eksternal."
        />
        <CardBody className="space-y-2.5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          <p>
            Pemanggilan Google Gemini API (triase tiket, briefing eksekutif, generator soal CBT,
            wawasan wellbeing agregat, dan draft terjemahan) dijalankan sepenuhnya di server. Sebelum
            teks dikirim ke penyedia AI, fungsi redaksi (<code className="font-mono">maskPii</code>)
            menyensor nomor telepon, alamat email, dan NIK/NISN/NIP.
          </p>
          <p>
            Seluruh API key eksternal disimpan sebagai hash SHA-256, webhook divalidasi anti-SSRF serta
            ditandatangani HMAC SHA-256, dan arsip backup dapat dienkripsi AES-256-GCM sebelum
            disimpan ke Cloudflare R2.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="3. Retensi Data & Hak Subjek Data"
          description="Hak akses, portabilitas JSON, perbaikan data, serta anonimisasi PII."
        />
        <CardBody className="space-y-2.5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Retensi Otomatis</strong>: Log audit (365 hari), riwayat percakapan AI (90 hari),
              penanda notifikasi (90 hari), jawaban kuis interaktif (365 hari), dan anonimisasi
              komentar (730 hari).
            </li>
            <li>
              <strong>Akses & Portabilitas</strong>: Siswa, wali murid sah, dan staf dapat meminta
              salinan data terstruktur (<code className="font-mono">.json</code>) melalui Tata Usaha /
              menu Compliance.
            </li>
            <li>
              <strong>Perbaikan & Anonimisasi</strong>: Permintaan pembaruan identitas atau penghapusan
              PII diproses paling lambat 14 hari kerja oleh Tata Usaha & Petugas Perlindungan Data (DPO).
            </li>
          </ul>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-2 border-t border-border-subtle">
            Kontak Data Protection Officer (DPO):{' '}
            <span className="font-mono">dpo@sekolah.toikzakiyudin.my.id</span> ·{' '}
            <Link to="/syarat" className="text-primary-600 dark:text-primary-400 hover:underline">
              Baca Syarat & Ketentuan →
            </Link>
          </p>
        </CardBody>
      </Card>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell
      title="Syarat & Ketentuan Penggunaan Layanan"
      subtitle="Berlaku sejak 10 Desember 2026 — Ketentuan akses portal sekolah SakuSekolah."
    >
      <Card>
        <CardHeader
          title="1. Ketentuan Akses & Tanggung Jawab Akun"
          description="Penggunaan portal bagi Staf Tata Usaha, Guru, Guru BK, Siswa, Wali Murid, dan Kepala Sekolah."
        />
        <CardBody className="space-y-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          <p>
            Pengguna wajib menjaga kerahasiaan kredensial akun, PIN Wali Murid, serta API key atau
            webhook secret institusi. Aktivitas kritikal seperti verifikasi SPP, persetujuan anggaran,
            pengelolaan nilai, dan ekspor data kepatuhan dicatat dalam jejak audit (<code className="font-mono">audit_logs</code>).
          </p>
          <p>
            Selama pelaksanaan <strong>Ujian CBT</strong>, peserta dilarang berpindah tab/aplikasi atau
            memanfaatkan otomasi eksternal; sistem mencatat pelanggaran fokus layar secara otomatis
            sesuai aturan ujian sekolah.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="2. Fitur AI, Kolaborasi & Integrasi API"
          description="Kewajiban verifikasi manusia (human-in-the-loop) dan batasan teknis."
        />
        <CardBody className="space-y-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          <div className="flex items-start gap-2.5">
            <FileText className="h-4 w-4 text-primary-600 dark:text-primary-400 shrink-0 mt-1" />
            <p>
              Hasil generator soal CBT dan draft terjemahan multi-bahasa AI bersifat draf awal yang
              wajib ditinjau dan disetujui oleh Guru atau Admin sebelum dipublikasikan kepada siswa.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-success-600 dark:text-success-400 shrink-0 mt-1" />
            <p>
              <strong>Dokumen Kolaboratif Staf</strong> menggunakan mekanisme sinkronisasi{' '}
              <em>Last-Write-Wins (LWW)</em> dengan deteksi pembaruan bersamaan. Pengguna diimbau
              meninjau peringatan konflik sebelum menyimpan revisi dokumen penting.
            </p>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-2 border-t border-border-subtle">
            Lihat juga:{' '}
            <Link to="/privasi" className="text-primary-600 dark:text-primary-400 hover:underline">
              Kebijakan Privasi & Perlindungan Data →
            </Link>
          </p>
        </CardBody>
      </Card>
    </LegalShell>
  );
}
