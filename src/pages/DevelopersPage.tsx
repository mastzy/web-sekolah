import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  GraduationCap,
  Lock,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { Alert, Badge, Button, Card, CardBody, CardHeader, ThemeToggle } from '../components/ui';

interface EndpointDoc {
  method: 'GET';
  path: string;
  scope: string;
  summary: string;
  queryParams: string;
  sampleResponse: string;
}

const ENDPOINTS: EndpointDoc[] = [
  {
    method: 'GET',
    path: '/api/v1/students',
    scope: 'read:students',
    summary: 'Mengambil daftar direktori siswa aktif beserta kelas dan tahun masuk (tanpa data kontak pribadi).',
    queryParams: '?limit=50 (maksimal 200)',
    sampleResponse: `{
  "data": {
    "count": 2,
    "items": [
      {
        "id": "uuid",
        "full_name": "Budi Santoso",
        "nisn": "0081234501",
        "class_name": "X-IPA-1",
        "enrollment_year": 2026,
        "is_active": true
      }
    ]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/classes',
    scope: 'read:classes',
    summary: 'Mengambil daftar rombongan belajar, tingkat kelas, dan nama wali kelas.',
    queryParams: 'Tanpa parameter wajib',
    sampleResponse: `{
  "data": {
    "count": 3,
    "items": [
      {
        "id": "uuid",
        "name": "X-IPA-1",
        "grade_level": 10,
        "homeroom_teacher_name": "Drs. Ahmad Hidayat"
      }
    ]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/invoices',
    scope: 'read:invoices',
    summary: 'Ringkasan agregat dan daftar status tagihan SPP (tanpa PII wali murid atau dokumen bukti transfer).',
    queryParams: '?period_month=12&period_year=2026&status=paid&limit=50',
    sampleResponse: `{
  "data": {
    "summary": {
      "total_count": 24,
      "total_amount": 12000000,
      "paid_count": 20,
      "unpaid_count": 3,
      "pending_count": 1
    },
    "items": [...]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/attendance',
    scope: 'read:attendance',
    summary: 'Rekap presensi harian siswa per kelas dan tanggal (YYYY-MM-DD).',
    queryParams: '?class_id=uuid&date=2026-12-09&limit=100',
    sampleResponse: `{
  "data": {
    "count": 32,
    "items": [
      {
        "id": "uuid",
        "student_id": "uuid",
        "class_id": "uuid",
        "date": "2026-12-09",
        "status": "hadir"
      }
    ]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/tickets',
    scope: 'read:tickets',
    summary: 'Daftar tiket layanan sarpras & peminjaman non-anonim. Tiket konseling BK dan laporan anonim dikecualikan secara ketat.',
    queryParams: '?status=open&limit=50',
    sampleResponse: `{
  "data": {
    "count": 4,
    "items": [
      {
        "id": "uuid",
        "ticket_type": "sarpras",
        "title": "Proyektor Ruang X-IPA-1 redup",
        "urgency": "penting",
        "status": "in_progress"
      }
    ]
  }
}`,
  },
];

export function DevelopersPage() {
  const [loading, setLoading] = useState(true);
  const [published, setPublished] = useState(false);
  const [schoolName, setSchoolName] = useState('SakuSekolah');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/developers/docs-config')
      .then((r) => r.json())
      .then((json) => {
        setPublished(Boolean(json?.data?.published));
        if (json?.data?.school_name) setSchoolName(json.data.school_name);
      })
      .catch(() => {
        setPublished(false);
      })
      .finally(() => setLoading(false));
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sekolah.toikzakiyudin.my.id';

  const copyCurl = async (ep: EndpointDoc) => {
    const cmd = `curl -X GET "${origin}${ep.path}" \\\n  -H "Authorization: Bearer ec_API_KEY_ANDA"`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedPath(ep.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface-card/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-bold text-base">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </span>
            <span>{schoolName} · Developer API</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle bg-surface-card text-xs font-medium hover:bg-surface-subtle"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Portal Masuk</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-10 space-y-6">
        {loading ? (
          <Card>
            <CardBody className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Memeriksa status publikasi dokumentasi API...
            </CardBody>
          </Card>
        ) : !published ? (
          <Card className="max-w-xl mx-auto">
            <CardBody className="py-10 text-center space-y-4">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400">
                <Lock className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-neutral-900 dark:text-white">
                  Dokumentasi Developer Belum Dipublikasikan
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Super Admin sekolah saat ini menonaktifkan akses publik untuk halaman dokumentasi API. Jika Anda mitra integrasi resmi, silakan hubungi Tata Usaha atau aktifkan melalui menu <strong>API Keys &amp; Developer</strong>.
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-2">
                <Link to="/">
                  <Button variant="outline" size="sm">
                    Kembali ke Beranda
                  </Button>
                </Link>
                <Link to="/login">
                  <Button size="sm">Masuk sebagai Admin</Button>
                </Link>
              </div>
            </CardBody>
          </Card>
        ) : (
          <>
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary-600 dark:text-primary-400">
                <Code2 className="h-4 w-4" />
                <span>REST API v1 · Read-Only</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
                Dokumentasi API Eksternal {schoolName}
              </h1>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-3xl">
                Integrasikan sistem eksternal sekolah dengan data akademik dan operasional secara aman menggunakan Bearer API Key ber-scope dan pembatasan kuota per jam.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader title="Autentikasi Bearer Key" />
                <CardBody className="space-y-2 text-xs text-neutral-600 dark:text-neutral-300">
                  <p>
                    Setiap permintaan ke <code className="font-mono">/api/v1/*</code> wajib menyertakan header:
                  </p>
                  <pre className="rounded-lg bg-neutral-950 text-neutral-100 p-3 font-mono text-[11px] overflow-x-auto">
                    Authorization: Bearer ec_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
                  </pre>
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Rate Limiting &amp; Privasi" />
                <CardBody className="space-y-2 text-xs text-neutral-600 dark:text-neutral-300">
                  <p className="flex items-center gap-1.5 font-medium text-success-700 dark:text-success-400">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>Tiket konseling BK, laporan anonim, dan kontak pribadi tidak pernah diekspos.</span>
                  </p>
                  <p>
                    Header respons menyertakan <code className="font-mono">X-RateLimit-Limit</code>,{' '}
                    <code className="font-mono">X-RateLimit-Remaining</code>, dan{' '}
                    <code className="font-mono">X-RateLimit-Reset</code>. Melebihi kuota mengembalikan{' '}
                    <code className="font-mono">429 Too Many Requests</code>.
                  </p>
                </CardBody>
              </Card>
            </div>

            <Alert variant="info" title="Kode Status Standar">
              <strong>200</strong> Berhasil · <strong>401</strong> API Key tidak ditemukan / tidak valid ·{' '}
              <strong>403</strong> Key nonaktif, kedaluwarsa, atau scope tidak mencukupi ·{' '}
              <strong>429</strong> Rate limit per jam terlampaui.
            </Alert>

            <div className="space-y-4">
              {ENDPOINTS.map((ep) => (
                <Card key={ep.path}>
                  <CardBody className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="success">{ep.method}</Badge>
                        <code className="text-sm font-mono font-semibold text-neutral-900 dark:text-white">
                          {ep.path}
                        </code>
                        <Badge variant="primary">scope: {ep.scope}</Badge>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void copyCurl(ep)}
                        iconLeft={
                          copiedPath === ep.path ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {copiedPath === ep.path ? 'cURL Disalin' : 'Salin cURL'}
                      </Button>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">{ep.summary}</p>
                    <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      Query params: {ep.queryParams}
                    </p>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                          <Terminal className="h-3 w-3" /> Contoh Request
                        </span>
                        <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 text-[11px] font-mono overflow-x-auto">
{`curl -X GET "${origin}${ep.path}" \\
  -H "Authorization: Bearer ec_API_KEY_ANDA"`}
                        </pre>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                          Contoh Response 200 OK
                        </span>
                        <pre className="rounded-xl bg-neutral-950 text-neutral-100 p-3 text-[11px] font-mono overflow-x-auto">
                          {ep.sampleResponse}
                        </pre>
                      </div>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
