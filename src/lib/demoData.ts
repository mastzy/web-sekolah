import type {
  AiBriefing,
  Attendance,
  AuditLog,
  CbtAnswer,
  CbtAttempt,
  CbtExam,
  CbtQuestion,
  Invoice,
  Profile,
  SarprasAssetItem,
  SchoolClass,
  ServiceTicket,
  Student,
  UserRole,
} from '../types/educore';

export function maskStudentName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 1) return `${part}***`;
      return `${part[0]}***`;
    })
    .join(' ');
}

export const DEMO_USERS: Record<UserRole, Profile> = {
  super_admin: {
    id: '11111111-1111-4111-8111-111111111101',
    role: 'super_admin',
    full_name: 'Ratna Dewi, S.E. (TU)',
    nisn: null,
    nip: '198403122010012004',
    phone: '081234560001',
    created_at: '2026-07-01T08:00:00Z',
  },
  guru: {
    id: '11111111-1111-4111-8111-111111111102',
    role: 'guru',
    full_name: 'Budi Santoso, S.Pd.',
    nisn: null,
    nip: '198709152014021002',
    phone: '081234560002',
    created_at: '2026-07-01T08:00:00Z',
  },
  guru_bk: {
    id: '11111111-1111-4111-8111-111111111103',
    role: 'guru_bk',
    full_name: 'Dra. Sari Rahmawati, M.Psi.',
    nisn: null,
    nip: '198205202009032007',
    phone: '081234560003',
    created_at: '2026-07-01T08:00:00Z',
  },
  siswa: {
    id: '11111111-1111-4111-8111-111111111104',
    role: 'siswa',
    full_name: 'Ahmad Fauzan Pratama',
    nisn: '0094812301',
    nip: null,
    phone: '081234560004',
    created_at: '2026-07-01T08:00:00Z',
  },
  wali_murid: {
    id: '11111111-1111-4111-8111-111111111105',
    role: 'wali_murid',
    full_name: 'Hendra Pratama (Wali)',
    nisn: null,
    nip: null,
    phone: '081234560005',
    created_at: '2026-07-01T08:00:00Z',
  },
  kepala_sekolah: {
    id: '11111111-1111-4111-8111-111111111106',
    role: 'kepala_sekolah',
    full_name: 'Drs. H. Wahyu Nugroho, M.Pd.',
    nisn: null,
    nip: '197501102000121001',
    phone: '081234560006',
    created_at: '2026-07-01T08:00:00Z',
  },
};

export const INITIAL_PROFILES: Profile[] = [
  ...Object.values(DEMO_USERS),
  {
    id: '11111111-1111-4111-8111-111111111107',
    role: 'siswa',
    full_name: 'Siti Aisyah Putri',
    nisn: '0094812302',
    nip: null,
    phone: '081234560007',
    created_at: '2026-07-01T08:00:00Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111108',
    role: 'siswa',
    full_name: 'Dimas Aditya Kusuma',
    nisn: '0094812303',
    nip: null,
    phone: '081234560008',
    created_at: '2026-07-01T08:00:00Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111109',
    role: 'siswa',
    full_name: 'Nadia Kartika Sari',
    nisn: '0094812304',
    nip: null,
    phone: '081234560009',
    created_at: '2026-07-01T08:00:00Z',
  },
  {
    id: '11111111-1111-4111-8111-111111111110',
    role: 'siswa',
    full_name: 'Rizky Ramadhan',
    nisn: '0094812305',
    nip: null,
    phone: '081234560010',
    created_at: '2026-07-01T08:00:00Z',
  },
];

export const INITIAL_CLASSES: SchoolClass[] = [
  {
    id: '22222222-2222-4222-8222-222222222201',
    name: 'X-IPA-1',
    grade_level: 10,
    homeroom_teacher_id: DEMO_USERS.guru.id,
    created_at: '2026-07-01T08:00:00Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222202',
    name: 'XI-IPA-2',
    grade_level: 11,
    homeroom_teacher_id: DEMO_USERS.guru.id,
    created_at: '2026-07-01T08:00:00Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222203',
    name: 'XII-IPS-1',
    grade_level: 12,
    homeroom_teacher_id: DEMO_USERS.guru_bk.id,
    created_at: '2026-07-01T08:00:00Z',
  },
];

export const INITIAL_STUDENTS: Student[] = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    profile_id: DEMO_USERS.siswa.id,
    class_id: INITIAL_CLASSES[0].id,
    guardian_id: DEMO_USERS.wali_murid.id,
    enrollment_year: 2026,
    is_active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    profile_id: '11111111-1111-4111-8111-111111111107',
    class_id: INITIAL_CLASSES[0].id,
    guardian_id: DEMO_USERS.wali_murid.id,
    enrollment_year: 2026,
    is_active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333303',
    profile_id: '11111111-1111-4111-8111-111111111108',
    class_id: INITIAL_CLASSES[0].id,
    guardian_id: null,
    enrollment_year: 2026,
    is_active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333304',
    profile_id: '11111111-1111-4111-8111-111111111109',
    class_id: INITIAL_CLASSES[1].id,
    guardian_id: null,
    enrollment_year: 2025,
    is_active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333305',
    profile_id: '11111111-1111-4111-8111-111111111110',
    class_id: INITIAL_CLASSES[1].id,
    guardian_id: null,
    enrollment_year: 2025,
    is_active: true,
  },
];

const todayIso = new Date().toISOString().slice(0, 10);
const yesterdayIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const twoDaysAgoIso = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

export const INITIAL_ATTENDANCES: Attendance[] = [
  {
    id: '44444444-4444-4444-8444-444444444401',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444402',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444403',
    student_id: INITIAL_STUDENTS[2].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'sakit',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444404',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444405',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'izin',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444406',
    student_id: INITIAL_STUDENTS[2].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'alpha',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444407',
    student_id: INITIAL_STUDENTS[3].id,
    class_id: INITIAL_CLASSES[1].id,
    date: todayIso,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-07T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444408',
    student_id: INITIAL_STUDENTS[4].id,
    class_id: INITIAL_CLASSES[1].id,
    date: todayIso,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-07T07:15:00Z',
  },
];

export const INITIAL_INVOICES: Invoice[] = [
  {
    id: '55555555-5555-4555-8555-555555555501',
    student_id: INITIAL_STUDENTS[0].id,
    period_month: 11,
    period_year: 2026,
    amount: 450000,
    status: 'paid',
    receipt_code: 'EC26NOV88X1Q',
    proof_object_key: 'demo/proof-nov-2026.png',
    rejection_reason: null,
    verified_by: DEMO_USERS.super_admin.id,
    verified_at: '2026-11-10T09:20:00Z',
    created_at: '2026-11-01T07:00:00Z',
  },
  {
    id: '55555555-5555-4555-8555-555555555502',
    student_id: INITIAL_STUDENTS[0].id,
    period_month: 12,
    period_year: 2026,
    amount: 450000,
    status: 'unpaid',
    receipt_code: null,
    proof_object_key: null,
    rejection_reason: null,
    verified_by: null,
    verified_at: null,
    created_at: '2026-12-01T07:00:00Z',
  },
  {
    id: '55555555-5555-4555-8555-555555555503',
    student_id: INITIAL_STUDENTS[1].id,
    period_month: 12,
    period_year: 2026,
    amount: 450000,
    status: 'pending_verification',
    receipt_code: null,
    proof_object_key: 'demo/proof-siti-des-2026.png',
    rejection_reason: null,
    verified_by: null,
    verified_at: null,
    created_at: '2026-12-01T07:00:00Z',
  },
  {
    id: '55555555-5555-4555-8555-555555555504',
    student_id: INITIAL_STUDENTS[2].id,
    period_month: 12,
    period_year: 2026,
    amount: 450000,
    status: 'rejected',
    receipt_code: null,
    proof_object_key: 'demo/proof-dimas-blur.png',
    rejection_reason: 'Foto struk transfer buram dan nominal tidak terbaca jelas.',
    verified_by: DEMO_USERS.super_admin.id,
    verified_at: '2026-12-04T11:00:00Z',
    created_at: '2026-12-01T07:00:00Z',
  },
];

export const INITIAL_CBT_EXAMS: CbtExam[] = [
  {
    id: '66666666-6666-4666-8666-666666666601',
    class_id: INITIAL_CLASSES[0].id,
    created_by: DEMO_USERS.guru.id,
    title: 'Penilaian Akhir Semester — Matematika Wajib X',
    duration_minutes: 30,
    shuffle_questions: true,
    max_tab_switches: 2,
    starts_at: '2026-12-01T07:00:00Z',
    ends_at: '2026-12-30T17:00:00Z',
    is_published: true,
  },
  {
    id: '66666666-6666-4666-8666-666666666602',
    class_id: INITIAL_CLASSES[0].id,
    created_by: DEMO_USERS.guru.id,
    title: 'Kuis Harian — Persamaan Kuadrat & Fungsi',
    duration_minutes: 15,
    shuffle_questions: false,
    max_tab_switches: 3,
    starts_at: '2026-12-01T07:00:00Z',
    ends_at: '2026-12-30T17:00:00Z',
    is_published: true,
  },
];

export const INITIAL_CBT_QUESTIONS: CbtQuestion[] = [
  {
    id: '77777777-7777-4777-8777-777777777701',
    exam_id: INITIAL_CBT_EXAMS[0].id,
    question_text: 'Jika f(x) = 3x - 5 dan f(a) = 10, maka nilai a adalah...',
    options: { A: '3', B: '4', C: '5', D: '6' },
    correct_option: 'C',
    image_key: null,
    order_index: 1,
  },
  {
    id: '77777777-7777-4777-8777-777777777702',
    exam_id: INITIAL_CBT_EXAMS[0].id,
    question_text: 'Himpunan penyelesaian dari pertidaksamaan |2x - 4| ≤ 6 adalah...',
    options: {
      A: '-1 ≤ x ≤ 5',
      B: '-2 ≤ x ≤ 4',
      C: '1 ≤ x ≤ 5',
      D: 'x ≤ -1 atau x ≥ 5',
    },
    correct_option: 'A',
    image_key: null,
    order_index: 2,
  },
  {
    id: '77777777-7777-4777-8777-777777777703',
    exam_id: INITIAL_CBT_EXAMS[0].id,
    question_text: 'Diketahui sistem persamaan 2x + y = 9 dan x - y = 3. Nilai dari x + 2y adalah...',
    options: { A: '4', B: '6', C: '8', D: '10' },
    correct_option: 'B',
    image_key: null,
    order_index: 3,
  },
  {
    id: '77777777-7777-4777-8777-777777777704',
    exam_id: INITIAL_CBT_EXAMS[1].id,
    question_text: 'Akar-akar persamaan kuadrat x² - 7x + 12 = 0 adalah...',
    options: { A: '2 dan 6', B: '3 dan 4', C: '-3 dan -4', D: '1 dan 12' },
    correct_option: 'B',
    image_key: null,
    order_index: 1,
  },
];

export const INITIAL_CBT_ATTEMPTS: CbtAttempt[] = [];
export const INITIAL_CBT_ANSWERS: CbtAnswer[] = [];

export const INITIAL_TICKETS: ServiceTicket[] = [
  {
    id: '88888888-8888-4888-8888-888888888801',
    ticket_type: 'konseling',
    submitted_by: null,
    is_anonymous: true,
    title: 'Tekanan & Perundungan di Lingkungan Kelas',
    description:
      'Saya merasa sering mengalami bullying verbal dari beberapa teman sejak bulan lalu sampai sulit tidur dan cemas setiap berangkat sekolah.',
    urgency: 'penting',
    ai_summary:
      'Pelapor anonim menyampaikan dugaan perundungan verbal berkelanjutan yang berdampak pada kecemasan dan gangguan tidur.',
    ai_fallback_used: false,
    status: 'open',
    assigned_to: DEMO_USERS.guru_bk.id,
    internal_note: 'Jadwalkan sesi observasi kelas X-IPA secara diskret tanpa mengungkap pelapor.',
    rejection_reason: null,
    created_at: '2026-12-06T09:30:00Z',
    updated_at: '2026-12-06T09:30:00Z',
  },
  {
    id: '88888888-8888-4888-8888-888888888802',
    ticket_type: 'sarpras',
    submitted_by: DEMO_USERS.guru.id,
    is_anonymous: false,
    title: 'Proyektor LCD Ruang X-IPA-1 Tidak Menyala',
    description:
      'Lampu indikator proyektor berkedip merah dan tidak menampilkan gambar sejak jam pelajaran pertama.',
    urgency: 'penting',
    ai_summary:
      'Kerusakan proyektor ruang X-IPA-1 mengganggu kegiatan belajar mengajar dan membutuhkan pemeriksaan unit cadangan.',
    ai_fallback_used: false,
    status: 'in_progress',
    assigned_to: DEMO_USERS.super_admin.id,
    internal_note: null,
    rejection_reason: null,
    created_at: '2026-12-05T08:15:00Z',
    updated_at: '2026-12-06T10:00:00Z',
  },
  {
    id: '88888888-8888-4888-8888-888888888803',
    ticket_type: 'peminjaman',
    submitted_by: DEMO_USERS.siswa.id,
    is_anonymous: false,
    title: 'Peminjaman Sound System Aula untuk Latihan Upacara',
    description:
      'Mengajukan peminjaman 2 mikrofon nirkabel dan speaker portabel untuk latihan petugas upacara Jumat.',
    urgency: 'normal',
    ai_summary:
      'Permohonan peminjaman perlengkapan audio aula untuk kegiatan latihan upacara rutin.',
    ai_fallback_used: false,
    status: 'resolved',
    assigned_to: DEMO_USERS.super_admin.id,
    internal_note: null,
    rejection_reason: null,
    created_at: '2026-12-04T13:00:00Z',
    updated_at: '2026-12-05T07:30:00Z',
  },
];

export const INITIAL_BRIEFINGS: AiBriefing[] = [
  {
    id: '99999999-9999-4999-8999-999999999901',
    week_start: '2026-11-30',
    week_end: '2026-12-06',
    content:
      'Tingkat kehadiran siswa minggu ini stabil dengan mayoritas catatan hadir, namun perhatian prioritas diperlukan pada penyelesaian verifikasi pembayaran SPP yang masih menunggu pemeriksaan TU serta tindak lanjut cepat atas satu tiket konseling berstatus penting dan satu laporan sarpras proyektor kelas agar aktivitas pembelajaran tetap optimal.',
    generated_by: DEMO_USERS.kepala_sekolah.id,
    created_at: '2026-12-06T16:00:00Z',
  },
];

export const INITIAL_ASSETS: SarprasAssetItem[] = [
  {
    id: 'ast-01',
    code: 'INV-PRJ-014',
    name: 'Proyektor Epson EB-X500',
    category: 'Elektronik Kelas',
    location: 'Ruang X-IPA-1',
    condition: 'Perlu Perbaikan',
    quantity: 1,
  },
  {
    id: 'ast-02',
    code: 'INV-SND-003',
    name: 'Speaker Portable & 2 Mic Wireless',
    category: 'Audio Aula',
    location: 'Gudang Sarpras',
    condition: 'Dipinjam',
    quantity: 2,
  },
  {
    id: 'ast-03',
    code: 'INV-LAB-022',
    name: 'Mikroskop Binokuler Olympus',
    category: 'Laboratorium Biologi',
    location: 'Lab IPA Terpadu',
    condition: 'Baik',
    quantity: 15,
  },
  {
    id: 'ast-04',
    code: 'INV-ICT-040',
    name: 'Unit PC Ujian CBT Lab Komputer',
    category: 'Komputer & Jaringan',
    location: 'Lab Komputer 1',
    condition: 'Baik',
    quantity: 36,
  },
];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: 1,
    actor_id: DEMO_USERS.super_admin.id,
    action: 'VERIFY_INVOICE_PAID',
    entity: 'invoices',
    entity_id: INITIAL_INVOICES[0].id,
    payload: { receipt_code: 'EC26NOV88X1Q', amount: 450000 },
    created_at: '2026-11-10T09:20:00Z',
  },
  {
    id: 2,
    actor_id: DEMO_USERS.guru.id,
    action: 'PUBLISH_CBT_EXAM',
    entity: 'cbt_exams',
    entity_id: INITIAL_CBT_EXAMS[0].id,
    payload: { title: 'Penilaian Akhir Semester — Matematika Wajib X' },
    created_at: '2026-12-01T06:50:00Z',
  },
];
