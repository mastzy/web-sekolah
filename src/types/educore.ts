// ============================================================================
// EduCore SIM — Schema & Enum Registry (100% synchronized with PostgreSQL DDL)
// ============================================================================

export const USER_ROLES = [
  'super_admin',
  'guru',
  'guru_bk',
  'siswa',
  'wali_murid',
  'kepala_sekolah',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ATTENDANCE_STATUSES = ['hadir', 'sakit', 'izin', 'alpha'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const INVOICE_STATUSES = [
  'unpaid',
  'pending_verification',
  'paid',
  'rejected',
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const TICKET_TYPES = ['sarpras', 'peminjaman', 'konseling'] as const;
export type TicketType = (typeof TICKET_TYPES)[number];

export const TICKET_URGENCIES = ['normal', 'penting', 'darurat'] as const;
export type TicketUrgency = (typeof TICKET_URGENCIES)[number];

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'resolved',
  'rejected',
  'closed',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export type CbtOptionKey = 'A' | 'B' | 'C' | 'D';

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  nisn: string | null;
  nip: string | null;
  phone: string | null;
  created_at: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  grade_level: number; // 7..12
  homeroom_teacher_id: string | null;
  created_at: string;
}

export interface Student {
  id: string;
  profile_id: string;
  class_id: string;
  guardian_id: string | null;
  enrollment_year: number;
  is_active: boolean;
}

export interface Attendance {
  id: string;
  student_id: string;
  class_id: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  recorded_by: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  student_id: string;
  period_month: number; // 1..12
  period_year: number;
  amount: number;
  status: InvoiceStatus;
  receipt_code: string | null;
  proof_object_key: string | null;
  rejection_reason: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface CbtExam {
  id: string;
  class_id: string;
  created_by: string;
  title: string;
  duration_minutes: number;
  shuffle_questions: boolean;
  max_tab_switches: number;
  starts_at: string | null;
  ends_at: string | null;
  is_published: boolean;
}

export interface CbtQuestion {
  id: string;
  exam_id: string;
  question_text: string;
  options: Record<CbtOptionKey, string>;
  correct_option: CbtOptionKey;
  image_key: string | null;
  order_index: number;
}

export interface CbtAttempt {
  id: string;
  exam_id: string;
  student_id: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  score: number | null;
  tab_switch_count: number;
  is_terminated: boolean;
}

export interface CbtAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option: CbtOptionKey | null;
  is_correct: boolean | null;
}

export interface ServiceTicket {
  id: string;
  ticket_type: TicketType;
  submitted_by: string | null;
  is_anonymous: boolean;
  title: string;
  description: string;
  urgency: TicketUrgency;
  ai_summary: string | null;
  ai_fallback_used: boolean;
  status: TicketStatus;
  assigned_to: string | null;
  internal_note: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiBriefing {
  id: string;
  week_start: string; // YYYY-MM-DD
  week_end: string; // YYYY-MM-DD
  content: string;
  generated_by: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface SessionUser {
  id: string;
  role: UserRole;
  full_name: string;
  nisn?: string | null;
  nip?: string | null;
  isDemo: boolean;
  accessToken?: string;
}

export interface StudentView extends Student {
  full_name: string;
  nisn: string | null;
  class_name: string;
  guardian_name: string | null;
}

export interface SarprasAssetItem {
  id: string;
  code: string;
  name: string;
  category: string;
  location: string;
  condition: 'Baik' | 'Perlu Perbaikan' | 'Dipinjam';
  quantity: number;
}
