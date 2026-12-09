import type { Attendance } from '../types/educore';

function escapeCsvCell(
  val: string | number | boolean | null | undefined
): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const SHORT_STATUS_CODE: Record<string, string> = {
  hadir: 'H',
  sakit: 'S',
  izin: 'I',
  alpha: 'A',
};

export function exportMonthlyAttendanceMatrixCsv(params: {
  className: string;
  month: number; // 1..12
  year: number;
  students: Array<{ id: string; full_name: string; nisn: string }>;
  attendances: Attendance[];
}): void {
  const { className, month, year, students, attendances } = params;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthStr = String(month).padStart(2, '0');
  const monthPrefix = `${year}-${monthStr}-`;

  const dayHeaders = Array.from({ length: daysInMonth }, (_, i) =>
    String(i + 1).padStart(2, '0')
  );

  const headers = [
    'NISN',
    'Nama Siswa',
    ...dayHeaders,
    'Hadir',
    'Sakit',
    'Izin',
    'Alpha',
    'Persentase Hadir (%)',
  ];

  const rows = students.map((stu) => {
    const stuAttMap = new Map<string, Attendance>();
    for (const att of attendances) {
      if (att.student_id === stu.id && att.date.startsWith(monthPrefix)) {
        stuAttMap.set(att.date, att);
      }
    }

    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpha = 0;

    const dayCells = dayHeaders.map((day) => {
      const dateStr = `${monthPrefix}${day}`;
      const record = stuAttMap.get(dateStr);
      if (!record) return '-';
      if (record.status === 'hadir') hadir += 1;
      else if (record.status === 'sakit') sakit += 1;
      else if (record.status === 'izin') izin += 1;
      else if (record.status === 'alpha') alpha += 1;
      return SHORT_STATUS_CODE[record.status] || '-';
    });

    const recordedCount = hadir + sakit + izin + alpha;
    const pct =
      recordedCount > 0 ? ((hadir / recordedCount) * 100).toFixed(1) : '0.0';

    return [stu.nisn, stu.full_name, ...dayCells, hadir, sakit, izin, alpha, `${pct}%`];
  });

  const safeClass = className.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadCsv(
    `rekap_presensi_${safeClass}_${year}_${monthStr}.csv`,
    headers,
    rows
  );
}
