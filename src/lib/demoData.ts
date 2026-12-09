import type {
  AcademicEvent,
  AiBriefing,
  Announcement,
  Assignment,
  AssignmentSubmission,
  Attendance,
  AuditLog,
  CbtAnswer,
  CbtAttempt,
  CbtExam,
  CbtQuestion,
  Extracurricular,
  ExtracurricularAttendance,
  ExtracurricularMember,
  GradeEntry,
  Invoice,
  LibraryBook,
  LibraryLoan,
  Material,
  Profile,
  SarprasAssetItem,
  Schedule,
  SchoolAsset,
  SchoolClass,
  SchoolSettings,
  ServiceTicket,
  ServiceTicketReply,
  Student,
  StudentRecord,
  TeacherAttendance,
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

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

export const INITIAL_ATTENDANCES: Attendance[] = [
  {
    id: '44444444-4444-4444-8444-444444444401',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444402',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444403',
    student_id: INITIAL_STUDENTS[2].id,
    class_id: INITIAL_CLASSES[0].id,
    date: twoDaysAgoIso,
    status: 'sakit',
    note: 'Demam, surat izin orang tua terlampir',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444404',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444405',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'izin',
    note: 'Izin keperluan keluarga di luar kota',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444406',
    student_id: INITIAL_STUDENTS[2].id,
    class_id: INITIAL_CLASSES[0].id,
    date: yesterdayIso,
    status: 'alpha',
    note: 'Tanpa keterangan hingga pukul 10.00 WIB',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-06T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444407',
    student_id: INITIAL_STUDENTS[3].id,
    class_id: INITIAL_CLASSES[1].id,
    date: todayIso,
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-07T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444408',
    student_id: INITIAL_STUDENTS[4].id,
    class_id: INITIAL_CLASSES[1].id,
    date: todayIso,
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-07T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444409',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: daysAgoIso(32),
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-05T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444410',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: daysAgoIso(34),
    status: 'sakit',
    note: 'Flu ringan',
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-03T07:15:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444411',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    date: daysAgoIso(63),
    status: 'hadir',
    note: null,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-10-05T07:15:00Z',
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

export const INITIAL_GRADE_ENTRIES: GradeEntry[] = [
  {
    id: 'aaaa1111-1111-4111-8111-111111111101',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'tugas',
    score: 88,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-18T09:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111102',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'uts',
    score: 85,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-25T09:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111103',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'uas',
    score: 91,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-12-04T09:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111104',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Fisika',
    component: 'tugas',
    score: 84,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-20T10:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111105',
    student_id: INITIAL_STUDENTS[0].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Fisika',
    component: 'uts',
    score: 82,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-26T10:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111106',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'tugas',
    score: 92,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-18T09:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111107',
    student_id: INITIAL_STUDENTS[1].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'uts',
    score: 90,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-25T09:00:00Z',
  },
  {
    id: 'aaaa1111-1111-4111-8111-111111111108',
    student_id: INITIAL_STUDENTS[2].id,
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    component: 'tugas',
    score: 79,
    recorded_by: DEMO_USERS.guru.id,
    created_at: '2026-11-18T09:00:00Z',
  },
];

export const INITIAL_TICKET_REPLIES: ServiceTicketReply[] = [
  {
    id: 'bbbb1111-1111-4111-8111-111111111101',
    ticket_id: '88888888-8888-4888-8888-888888888801',
    author_id: DEMO_USERS.guru_bk.id,
    is_internal: true,
    message:
      'Sudah dijadwalkan asesmen kelas X-IPA-1 bersama wali kelas tanpa menyebut identitas pelapor.',
    created_at: '2026-12-06T10:15:00Z',
  },
  {
    id: 'bbbb1111-1111-4111-8111-111111111102',
    ticket_id: '88888888-8888-4888-8888-888888888802',
    author_id: DEMO_USERS.super_admin.id,
    is_internal: false,
    message:
      'Teknisi sarpras telah memeriksa unit proyektor dan menyiapkan unit cadangan untuk sementara.',
    created_at: '2026-12-06T10:05:00Z',
  },
];

export const INITIAL_SCHEDULES: Schedule[] = [
  {
    id: 'cccc1111-1111-4111-8111-111111111101',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    day_of_week: 1,
    start_time: '07:00',
    end_time: '08:30',
    teacher_id: DEMO_USERS.guru.id,
    room: 'Ruang X-IPA-1',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111102',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Fisika',
    day_of_week: 1,
    start_time: '08:45',
    end_time: '10:15',
    teacher_id: DEMO_USERS.guru.id,
    room: 'Lab Fisika',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111103',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Bahasa Indonesia',
    day_of_week: 2,
    start_time: '07:00',
    end_time: '08:30',
    teacher_id: DEMO_USERS.guru_bk.id,
    room: 'Ruang X-IPA-1',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111104',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Informatika',
    day_of_week: 3,
    start_time: '09:00',
    end_time: '10:30',
    teacher_id: DEMO_USERS.guru.id,
    room: 'Lab Komputer 1',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111105',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Bahasa Inggris',
    day_of_week: 4,
    start_time: '07:00',
    end_time: '08:30',
    teacher_id: null,
    room: 'Ruang X-IPA-1',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111106',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Bimbingan Konseling',
    day_of_week: 5,
    start_time: '08:00',
    end_time: '09:00',
    teacher_id: DEMO_USERS.guru_bk.id,
    room: 'Ruang X-IPA-1',
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'cccc1111-1111-4111-8111-111111111107',
    class_id: INITIAL_CLASSES[1].id,
    subject: 'Matematika Wajib',
    day_of_week: 2,
    start_time: '09:00',
    end_time: '10:30',
    teacher_id: DEMO_USERS.guru.id,
    room: 'Ruang XI-IPA-2',
    created_at: '2026-07-15T07:00:00Z',
  },
];

export const INITIAL_MATERIALS: Material[] = [
  {
    id: 'dddd1111-1111-4111-8111-111111111101',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    title: 'Modul Bab 3: Sistem Persamaan Linear Dua Variabel (SPLDV)',
    description:
      'Ringkasan metode substitusi, eliminasi, dan grafik beserta 10 contoh soal kontekstual.',
    link_url: 'https://buku.kemdikbud.go.id/',
    file_key: null,
    created_by: DEMO_USERS.guru.id,
    created_at: '2026-12-01T08:00:00Z',
  },
  {
    id: 'dddd1111-1111-4111-8111-111111111102',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Fisika',
    title: 'Panduan Praktikum Hukum Newton & Dinamika Gerak',
    description:
      'Lembar kerja praktikum laboratorium fisika untuk pengamatan percepatan pada bidang miring.',
    link_url: null,
    file_key: null,
    created_by: DEMO_USERS.guru.id,
    created_at: '2026-12-03T10:00:00Z',
  },
];

const threeDaysFromNow = new Date(Date.now() + 3 * 86400000).toISOString();
const twoDaysAgoDue = new Date(Date.now() - 2 * 86400000).toISOString();

export const INITIAL_ASSIGNMENTS: Assignment[] = [
  {
    id: 'eeee1111-1111-4111-8111-111111111101',
    material_id: 'dddd1111-1111-4111-8111-111111111101',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Matematika Wajib',
    title: 'Latihan Soal SPLDV Pertemuan 3',
    instructions:
      'Kerjakan soal nomor 1–5 di buku tugas lalu tandai pengumpulan di portal ini beserta catatan singkat kendala (jika ada).',
    due_date: threeDaysFromNow,
    created_by: DEMO_USERS.guru.id,
    created_at: '2026-12-04T09:00:00Z',
  },
  {
    id: 'eeee1111-1111-4111-8111-111111111102',
    material_id: 'dddd1111-1111-4111-8111-111111111102',
    class_id: INITIAL_CLASSES[0].id,
    subject: 'Fisika',
    title: 'Laporan Awal Praktikum Bidang Miring',
    instructions:
      'Susun hipotesis dan tabel pengamatan percobaan Hukum II Newton sebelum sesi laboratorium berikutnya.',
    due_date: twoDaysAgoDue,
    created_by: DEMO_USERS.guru.id,
    created_at: '2026-12-02T09:00:00Z',
  },
];

export const INITIAL_ASSIGNMENT_SUBMISSIONS: AssignmentSubmission[] = [
  {
    id: 'ffff1111-1111-4111-8111-111111111101',
    assignment_id: 'eeee1111-1111-4111-8111-111111111101',
    student_id: INITIAL_STUDENTS[1].id,
    status: 'submitted',
    submitted_at: '2026-12-06T14:20:00Z',
    note: 'Sudah dikumpulkan ke loker kelas dan di foto.',
  },
];

export const INITIAL_ANNOUNCEMENTS: Announcement[] = [
  {
    id: '99991111-1111-4111-8111-111111111101',
    title: 'Pelaksanaan Penilaian Akhir Semester & Ujian CBT',
    content:
      'Seluruh siswa kelas X–XII dimohon memeriksa jadwal ujian CBT serta melengkapi kewajiban tugas mata pelajaran sebelum pekan evaluasi dimulai.',
    target_roles: ['super_admin', 'guru', 'guru_bk', 'siswa', 'wali_murid', 'kepala_sekolah'],
    is_active: true,
    published_by: DEMO_USERS.kepala_sekolah.id,
    created_at: '2026-12-07T07:30:00Z',
  },
  {
    id: '99991111-1111-4111-8111-111111111102',
    title: 'Batas Akhir Pembayaran SPP Bulan Desember',
    content:
      'Wali murid dapat mengunggah bukti transfer SPP melalui portal EduCore untuk mendapatkan kuitansi digital ber-QR otomatis setelah verifikasi Tata Usaha.',
    target_roles: ['super_admin', 'wali_murid', 'kepala_sekolah'],
    is_active: true,
    published_by: DEMO_USERS.super_admin.id,
    created_at: '2026-12-06T08:00:00Z',
  },
];

// ============================================================================
// Phase 3 Demo Datasets
// ============================================================================
export const INITIAL_LIBRARY_BOOKS: LibraryBook[] = [
  {
    id: 'b0001111-1111-4111-8111-111111111101',
    title: 'Matematika SMA/MA Kelas X Kurikulum Merdeka',
    author: 'Dicky Susanto, dkk.',
    isbn: '978-602-244-526-5',
    category: 'Sains & Matematika',
    total_copies: 12,
    available_copies: 10,
    cover_key: null,
    created_at: '2026-07-10T07:00:00Z',
  },
  {
    id: 'b0001111-1111-4111-8111-111111111102',
    title: 'Fisika Dasar: Mekanika & Termodinamika',
    author: 'Prof. Mikrajuddin Abdullah',
    isbn: '978-602-787-102-1',
    category: 'Sains & Matematika',
    total_copies: 8,
    available_copies: 7,
    cover_key: null,
    created_at: '2026-07-11T07:00:00Z',
  },
  {
    id: 'b0001111-1111-4111-8111-111111111103',
    title: 'Laskar Pelangi (Edisi Pendidikan)',
    author: 'Andrea Hirata',
    isbn: '978-979-306-279-2',
    category: 'Sastra & Bahasa',
    total_copies: 6,
    available_copies: 6,
    cover_key: null,
    created_at: '2026-07-12T07:00:00Z',
  },
  {
    id: 'b0001111-1111-4111-8111-111111111104',
    title: 'Algoritma & Pemrograman Python untuk Pelajar',
    author: 'Rinaldi Munir',
    isbn: '978-602-623-299-1',
    category: 'Teknologi',
    total_copies: 5,
    available_copies: 4,
    cover_key: null,
    created_at: '2026-07-14T07:00:00Z',
  },
];

const fiveDaysAgoDate = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
const twoDaysAgoDate = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
const fourDaysAheadDate = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);

export const INITIAL_LIBRARY_LOANS: LibraryLoan[] = [
  {
    id: 'b1001111-1111-4111-8111-111111111101',
    book_id: 'b0001111-1111-4111-8111-111111111101',
    student_id: INITIAL_STUDENTS[0].id,
    borrowed_at: fiveDaysAgoDate,
    due_at: fourDaysAheadDate,
    returned_at: null,
    fine_amount: 0,
    status: 'borrowed',
    handled_by: DEMO_USERS.super_admin.id,
    created_at: `${fiveDaysAgoDate}T09:00:00Z`,
  },
  {
    id: 'b1001111-1111-4111-8111-111111111102',
    book_id: 'b0001111-1111-4111-8111-111111111104',
    student_id: INITIAL_STUDENTS[1].id,
    borrowed_at: '2026-11-20',
    due_at: twoDaysAgoDate,
    returned_at: null,
    fine_amount: 2000,
    status: 'overdue',
    handled_by: DEMO_USERS.super_admin.id,
    created_at: '2026-11-20T09:00:00Z',
  },
];

export const INITIAL_EXTRACURRICULARS: Extracurricular[] = [
  {
    id: 'e0001111-1111-4111-8111-111111111101',
    name: 'Klub Robotika & Otomasi',
    description: 'Merancang mikrokontroler, sensor garis, dan persiapan lomba karya ilmiah remaja.',
    schedule_day: 5,
    schedule_time: '15:00',
    coach_id: DEMO_USERS.guru.id,
    capacity: 24,
    is_active: true,
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'e0001111-1111-4111-8111-111111111102',
    name: 'Pramuka Penegak',
    description: 'Pembinaan karakter, kepanduan, kepemimpinan regu, dan keterampilan alam terbuka.',
    schedule_day: 6,
    schedule_time: '08:00',
    coach_id: DEMO_USERS.guru_bk.id,
    capacity: 60,
    is_active: true,
    created_at: '2026-07-15T07:00:00Z',
  },
  {
    id: 'e0001111-1111-4111-8111-111111111103',
    name: 'Basket Putra & Putri',
    description: 'Latihan teknik dasar, strategi tim, dan turnamen antar pelajar tingkat kota.',
    schedule_day: 3,
    schedule_time: '15:30',
    coach_id: DEMO_USERS.guru.id,
    capacity: 30,
    is_active: true,
    created_at: '2026-07-15T07:00:00Z',
  },
];

export const INITIAL_EXTRACURRICULAR_MEMBERS: ExtracurricularMember[] = [
  {
    id: 'e1001111-1111-4111-8111-111111111101',
    extracurricular_id: 'e0001111-1111-4111-8111-111111111101',
    student_id: INITIAL_STUDENTS[0].id,
    status: 'active',
    joined_at: '2026-08-01T08:00:00Z',
  },
  {
    id: 'e1001111-1111-4111-8111-111111111102',
    extracurricular_id: 'e0001111-1111-4111-8111-111111111102',
    student_id: INITIAL_STUDENTS[1].id,
    status: 'active',
    joined_at: '2026-08-02T08:00:00Z',
  },
];

export const INITIAL_EXTRACURRICULAR_ATTENDANCE: ExtracurricularAttendance[] = [
  {
    id: 'e2001111-1111-4111-8111-111111111101',
    member_id: 'e1001111-1111-4111-8111-111111111101',
    date: fiveDaysAgoDate,
    status: 'hadir',
    recorded_by: DEMO_USERS.guru.id,
  },
];

export const INITIAL_SCHOOL_ASSETS: SchoolAsset[] = [
  {
    id: 'a1001111-1111-4111-8111-111111111101',
    name: 'Proyektor Epson EB-X500',
    category: 'Elektronik Kelas',
    code: 'AST-ELK-001',
    location: 'Ruang X-IPA-1',
    condition: 'baik',
    quantity: 6,
    purchase_date: '2025-02-14',
    purchase_price: 6800000,
    photo_key: null,
    notes: 'Perawatan filter rutin per semester',
    created_at: '2025-02-14T08:00:00Z',
  },
  {
    id: 'a1001111-1111-4111-8111-111111111102',
    name: 'Komputer Lab All-in-One',
    category: 'Laboratorium TIK',
    code: 'AST-TIK-012',
    location: 'Lab Komputer 1',
    condition: 'baik',
    quantity: 32,
    purchase_date: '2024-08-10',
    purchase_price: 8500000,
    photo_key: null,
    notes: 'Siap untuk sesi ujian CBT',
    created_at: '2024-08-10T08:00:00Z',
  },
  {
    id: 'a1001111-1111-4111-8111-111111111103',
    name: 'Mikroskop Binokuler Praktikum',
    category: 'Alat Laboratorium',
    code: 'AST-BIO-004',
    location: 'Lab Biologi',
    condition: 'rusak_ringan',
    quantity: 3,
    purchase_date: '2023-11-05',
    purchase_price: 3200000,
    photo_key: null,
    notes: '1 unit perlu kalibrasi lensa okuler',
    created_at: '2023-11-05T08:00:00Z',
  },
  {
    id: 'a1001111-1111-4111-8111-111111111104',
    name: 'AC Split Ruang Guru',
    category: 'Fasilitas Ruangan',
    code: 'AST-FAC-009',
    location: 'Ruang Guru Lantai 2',
    condition: 'rusak_berat',
    quantity: 1,
    purchase_date: '2021-05-19',
    purchase_price: 4900000,
    photo_key: null,
    notes: 'Kompresor mati, menunggu penggantian unit',
    created_at: '2021-05-19T08:00:00Z',
  },
];

export const INITIAL_STUDENT_RECORDS: StudentRecord[] = [
  {
    id: 'r1001111-1111-4111-8111-111111111101',
    student_id: INITIAL_STUDENTS[0].id,
    record_type: 'prestasi',
    title: 'Juara 2 Olimpiade Sains Nasional (OSN) Matematika Tingkat Kota',
    description: 'Mewakili sekolah dalam seleksi OSN bidang Matematika dan meraih medali perak kota.',
    points: 40,
    recorded_by: DEMO_USERS.guru_bk.id,
    occurred_at: '2026-11-18',
    created_at: '2026-11-18T10:00:00Z',
  },
  {
    id: 'r1001111-1111-4111-8111-111111111102',
    student_id: INITIAL_STUDENTS[0].id,
    record_type: 'pelanggaran',
    title: 'Terlambat hadir apel pagi',
    description: 'Hadir pukul 07:18 WIB tanpa surat keterangan dari wali murid.',
    points: 10,
    recorded_by: DEMO_USERS.guru_bk.id,
    occurred_at: fiveDaysAgoDate,
    created_at: `${fiveDaysAgoDate}T07:30:00Z`,
  },
  {
    id: 'r1001111-1111-4111-8111-111111111103',
    student_id: INITIAL_STUDENTS[1].id,
    record_type: 'pelanggaran',
    title: 'Atribut seragam tidak lengkap saat upacara',
    description: 'Tidak mengenakan dasi dan topi upacara Senin.',
    points: 15,
    recorded_by: DEMO_USERS.super_admin.id,
    occurred_at: '2026-11-24',
    created_at: '2026-11-24T08:15:00Z',
  },
];

const todayIsoDate = new Date().toISOString().slice(0, 10);
const currentMonthPrefix = todayIsoDate.slice(0, 7);

export const INITIAL_ACADEMIC_EVENTS: AcademicEvent[] = [
  {
    id: 'ev001111-1111-4111-8111-111111111101',
    title: 'Penilaian Akhir Semester (PAS) Ganjil',
    description: 'Pelaksanaan ujian CBT dan tulis serentak kelas X–XII.',
    event_type: 'ujian',
    start_date: `${currentMonthPrefix}-10`,
    end_date: `${currentMonthPrefix}-15`,
    target_roles: ['super_admin', 'guru', 'guru_bk', 'siswa', 'wali_murid', 'kepala_sekolah'],
    created_by: DEMO_USERS.kepala_sekolah.id,
    created_at: '2026-11-25T07:00:00Z',
  },
  {
    id: 'ev001111-1111-4111-8111-111111111102',
    title: 'Class Meeting & Pentas Ekstrakurikuler',
    description: 'Kompetisi olahraga dan pameran karya klub robotika.',
    event_type: 'kegiatan',
    start_date: `${currentMonthPrefix}-18`,
    end_date: `${currentMonthPrefix}-19`,
    target_roles: ['super_admin', 'guru', 'siswa', 'wali_murid', 'kepala_sekolah'],
    created_by: DEMO_USERS.super_admin.id,
    created_at: '2026-11-26T08:00:00Z',
  },
  {
    id: 'ev001111-1111-4111-8111-111111111103',
    title: 'Libur Semester Ganjil',
    description: 'Libur resmi pergantian semester sebelum awal semester genap.',
    event_type: 'libur',
    start_date: `${currentMonthPrefix}-24`,
    end_date: `${currentMonthPrefix}-28`,
    target_roles: ['super_admin', 'guru', 'guru_bk', 'siswa', 'wali_murid', 'kepala_sekolah'],
    created_by: DEMO_USERS.kepala_sekolah.id,
    created_at: '2026-11-27T08:00:00Z',
  },
];

export const INITIAL_SCHOOL_SETTINGS: SchoolSettings = {
  id: 1,
  school_name: 'SMA Negeri EduCore Nusantara',
  school_address: 'Jl. Pendidikan Terpadu No. 45, Kota Bandung, Jawa Barat',
  school_phone: '(022) 720-4588',
  school_email: 'tatausaha@sekolah.toikzakiyudin.my.id',
  headmaster_name: DEMO_USERS.kepala_sekolah.full_name,
  logo_key: null,
  motto: 'Berintegritas, Inovatif, dan Berdaya Saing Global',
  active_academic_year: '2026/2027',
  updated_at: '2026-12-01T07:00:00Z',
};

export const INITIAL_TEACHER_ATTENDANCES: TeacherAttendance[] = [
  {
    id: 'ta001111-1111-4111-8111-111111111101',
    teacher_id: DEMO_USERS.guru.id,
    date: fiveDaysAgoDate,
    check_in: `${fiveDaysAgoDate}T06:48:00Z`,
    check_out: `${fiveDaysAgoDate}T14:35:00Z`,
    status: 'hadir',
    note: 'Hadir tepat waktu',
  },
  {
    id: 'ta001111-1111-4111-8111-111111111102',
    teacher_id: DEMO_USERS.guru_bk.id,
    date: todayIsoDate,
    check_in: `${todayIsoDate}T06:52:00Z`,
    check_out: null,
    status: 'hadir',
    note: null,
  },
];


