// ============================================================================
// NexusCampus SIM — Schema & Enum Registry (100% synchronized with PostgreSQL DDL)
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

export const GRADE_COMPONENTS = ['tugas', 'uts', 'uas'] as const;
export type GradeComponent = (typeof GRADE_COMPONENTS)[number];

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
  note?: string | null;
  recorded_by: string;
  created_at: string;
}

export interface GradeEntry {
  id: string;
  student_id: string;
  class_id: string;
  subject: string;
  component: GradeComponent;
  score: number;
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

export interface ServiceTicketReply {
  id: string;
  ticket_id: string;
  author_id: string | null;
  is_internal: boolean;
  message: string;
  created_at: string;
}

export interface GeneratedQuestionDraft {
  id: string;
  question_text: string;
  options: Record<CbtOptionKey, string>;
  correct_option: CbtOptionKey;
  explanation: string;
}

export interface Schedule {
  id: string;
  class_id: string;
  subject: string;
  day_of_week: number; // 1=Senin .. 6=Sabtu
  start_time: string; // HH:MM or HH:MM:SS
  end_time: string;
  teacher_id: string | null;
  room: string | null;
  created_at: string;
}

export interface Material {
  id: string;
  class_id: string;
  subject: string;
  title: string;
  description: string | null;
  link_url: string | null;
  file_key: string | null;
  created_by: string;
  created_at: string;
}

export interface Assignment {
  id: string;
  material_id: string | null;
  class_id: string;
  subject: string;
  title: string;
  instructions: string;
  due_date: string | null;
  created_by: string;
  created_at: string;
}

export interface AssignmentSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  status: 'pending' | 'submitted';
  submitted_at: string | null;
  note: string | null;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  target_roles: UserRole[];
  is_active: boolean;
  published_by: string;
  created_at: string;
}

export interface CbtQuestionAnalyticsRow {
  question_id: string;
  order_index: number;
  question_text: string;
  correct_option: CbtOptionKey;
  total_answers: number;
  correct_answers: number;
  correct_pct: number;
}

export type LibraryLoanStatus = 'borrowed' | 'returned' | 'overdue' | 'lost';

export interface LibraryBook {
  id: string;
  title: string;
  author: string | null;
  isbn: string | null;
  category: string | null;
  total_copies: number;
  available_copies: number;
  cover_key: string | null;
  created_at: string;
}

export interface LibraryLoan {
  id: string;
  book_id: string;
  student_id: string;
  borrowed_at: string; // YYYY-MM-DD
  due_at: string; // YYYY-MM-DD
  returned_at: string | null;
  fine_amount: number;
  status: LibraryLoanStatus;
  handled_by: string | null;
  created_at: string;
}

export interface Extracurricular {
  id: string;
  name: string;
  description: string | null;
  schedule_day: number | null; // 1..6
  schedule_time: string | null; // HH:MM
  coach_id: string | null;
  capacity: number | null;
  is_active: boolean;
  created_at: string;
}

export interface ExtracurricularMember {
  id: string;
  extracurricular_id: string;
  student_id: string;
  status: 'active' | 'inactive';
  joined_at: string;
}

export interface ExtracurricularAttendance {
  id: string;
  member_id: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  recorded_by: string | null;
}

export type AssetCondition = 'baik' | 'rusak_ringan' | 'rusak_berat';

export interface SchoolAsset {
  id: string;
  name: string;
  category: string | null;
  code: string | null;
  location: string | null;
  condition: AssetCondition;
  quantity: number;
  purchase_date: string | null;
  purchase_price: number | null;
  photo_key: string | null;
  notes: string | null;
  created_at: string;
}

export type StudentRecordType = 'pelanggaran' | 'prestasi';

export interface StudentRecord {
  id: string;
  student_id: string;
  record_type: StudentRecordType;
  title: string;
  description: string | null;
  points: number;
  recorded_by: string;
  occurred_at: string; // YYYY-MM-DD
  created_at: string;
}

export type AcademicEventType = 'umum' | 'ujian' | 'libur' | 'kegiatan';

export interface AcademicEvent {
  id: string;
  title: string;
  description: string | null;
  event_type: AcademicEventType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  target_roles: UserRole[];
  created_by: string;
  created_at: string;
}

export interface SchoolSettings {
  id: number;
  school_name: string;
  school_address: string | null;
  school_phone: string | null;
  school_email: string | null;
  headmaster_name: string | null;
  logo_key: string | null;
  motto: string | null;
  active_academic_year: string | null;
  developers_portal_published?: boolean;
  updated_at: string;
}

export type TeacherAttendanceStatus =
  | 'hadir'
  | 'sakit'
  | 'izin'
  | 'dinas_luar'
  | 'alpha';

export interface TeacherAttendance {
  id: string;
  teacher_id: string;
  date: string; // YYYY-MM-DD
  check_in: string | null;
  check_out: string | null;
  status: TeacherAttendanceStatus;
  note: string | null;
}

// ============================================================================
// Phase 9 — Search 2.0 & Developer API Types
// ============================================================================
export const SEARCH_ENTITY_TYPES = [
  'siswa',
  'guru',
  'berita',
  'materi',
  'buku',
  'aset',
  'tiket',
  'tagihan',
] as const;
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export interface GlobalSearchResultItem {
  id: string;
  rank: number;
  type: SearchEntityType;
  title: string;
  subtitle: string;
  url: string;
  icon: string;
}

export interface GlobalSearchResponseData {
  query: string;
  type: SearchEntityType | 'all';
  page: number;
  limit: number;
  total: number;
  countsByType: Record<SearchEntityType, number>;
  semanticEnabled: boolean;
  fallbackUsed: boolean;
  items: GlobalSearchResultItem[];
}

export const API_SCOPES = [
  'read:students',
  'read:classes',
  'read:invoices',
  'read:attendance',
  'read:tickets',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export interface ApiKeyRecord {
  id: string;
  name: string;
  key_prefix: string;
  scopes: ApiScope[];
  rate_limit_per_hour: number;
  is_active: boolean;
  last_used_at: string | null;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ApiRequestLogRecord {
  id: number;
  api_key_id: string | null;
  endpoint: string;
  method: string;
  status_code: number;
  duration_ms: number;
  ip: string | null;
  created_at: string;
}

// ============================================================================
// Phase 9 Part 2 — Webhooks, Backups & Observability Types
// ============================================================================
export const WEBHOOK_EVENTS = [
  'invoice.paid',
  'student.created',
  'ticket.created',
  'ppdb.accepted',
  'result.published',
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

export interface WebhookRecord {
  id: string;
  name: string;
  url: string;
  secret_masked: string;
  events: WebhookEventType[];
  is_active: boolean;
  created_by: string;
  created_at: string;
}

export interface WebhookDeliveryRecord {
  id: number;
  webhook_id: string;
  event: string;
  payload: Record<string, unknown>;
  delivery_status: 'pending' | 'delivered' | 'failed';
  status_code: number | null;
  response_body: string | null;
  attempts: number;
  delivered_at: string | null;
  created_at: string;
}

export interface BackupTableArtifact {
  table: string;
  row_count: number;
  object_key: string;
  filename: string;
  size_bytes: number;
  encrypted: boolean;
}

export interface BackupRecord {
  id: string;
  filename: string;
  size_bytes: number;
  tables: BackupTableArtifact[];
  zip_object_key?: string | null;
  zip_filename?: string | null;
  checksum: string;
  encrypted: boolean;
  storage_mode: 'r2' | 'preview_local';
  created_by: string | null;
  created_at: string;
  expires_at: string;
}

export interface BackupScheduleRecord {
  id: number;
  is_enabled: boolean;
  cron_expression: string;
  retention_days: number;
  last_run_at: string | null;
  updated_at: string;
}

// ============================================================================
// Phase 10 — Modul 7 (Gamification 2.0) & Modul 8 (Wellbeing Tracker)
// ============================================================================
export type GamificationCriterionType =
  | 'attendance_pct'
  | 'avg_grade'
  | 'books_read'
  | 'cbt_completed'
  | 'submit_assignments'
  | 'prestasi_count';

export interface GamificationCriteria {
  type: GamificationCriterionType;
  threshold?: number;
  count?: number;
  period?: 'week' | 'month' | 'semester' | string;
}

export interface GamificationBadge {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  criteria: GamificationCriteria;
  points: number;
  is_active: boolean;
  created_at: string;
}

export interface StudentBadgeRecord {
  id: string;
  student_id: string;
  badge_id: string;
  awarded_at: string;
}

export interface GamificationQuest {
  id: string;
  name: string;
  description: string | null;
  criteria: GamificationCriteria;
  reward_points: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface StudentQuestRecord {
  id: string;
  student_id: string;
  quest_id: string;
  progress: number;
  completed_at: string | null;
}

export interface PointTransactionRecord {
  id: string;
  student_id: string;
  delta: number;
  reason: string;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
}

export interface GamificationLeaderboardEntry {
  rank: number;
  student_id: string;
  student_name: string;
  class_name: string;
  total_points: number;
  badge_count: number;
  completed_quests_count: number;
}

export interface WellbeingCheckin {
  id: string;
  student_id: string;
  checkin_date: string;
  mood: number;
  stress: number;
  sleep_hours: number;
  notes: string | null;
  is_private: boolean;
  created_at: string;
}

export interface WellbeingClassAggregate {
  class_id: string;
  class_name: string;
  checkin_count: number;
  avg_mood: number;
  avg_stress: number;
  avg_sleep_hours: number;
}

export interface WellbeingDailyPoint {
  date: string;
  label: string;
  avg_mood: number;
  avg_stress: number;
  avg_sleep_hours: number;
  checkin_count: number;
}

export interface WellbeingAnomalyAlert {
  class_id: string;
  class_name: string;
  severity: 'warning' | 'high';
  title: string;
  detail: string;
  recommendation: string;
}

// ============================================================================
// Phase 10 Part 2 — Modul 9 (Budget & Expense) & Modul 10 (Collab Documents)
// ============================================================================
export interface BudgetCategoryRecord {
  id: string;
  name: string;
  parent_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BudgetRecord {
  id: string;
  category_id: string;
  fiscal_year: string;
  period_month: number | null;
  planned_amount: number;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export type ExpenseStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface ExpenseRecord {
  id: string;
  category_id: string;
  fiscal_year: string;
  expense_date: string;
  amount: number;
  description: string;
  vendor: string | null;
  receipt_key: string | null;
  transfer_proof_key?: string | null;
  procurement_request_id?: string | null;
  status: ExpenseStatus;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_by: string;
  created_at: string;
}

export interface ProcurementReceivedCandidate {
  id: string;
  item_name: string;
  vendor: string | null;
  total_amount: number;
  received_at: string;
  linked_expense_id: string | null;
}

export type CollabDocType = 'note' | 'minutes' | 'letter_draft' | 'material_draft';

export interface CollabDocumentRecord {
  id: string;
  title: string;
  content_markdown: string;
  doc_type: CollabDocType;
  collaborators: string[];
  is_readonly: boolean;
  last_edited_by?: string | null;
  created_by: string;
  updated_at: string;
  created_at: string;
}

export interface CollabPresenceRecord {
  id: string;
  document_id: string;
  user_id: string;
  user_name?: string;
  user_role?: UserRole;
  last_seen: string;
}

// ============================================================================
// Phase 10 Part 3 — Modul 11 (Risk Alerts), Modul 12 (Compliance), Modul 13 (Certs & PD)
// ============================================================================
export type RiskType = 'attendance' | 'academic' | 'financial' | 'wellbeing' | 'discipline';
export type RiskSeverity = 'low' | 'medium' | 'high';
export type RiskAlertStatus = 'open' | 'acknowledged' | 'resolved' | 'dismissed';

export interface RiskAlertRecord {
  id: string;
  student_id: string;
  risk_type: RiskType;
  severity: RiskSeverity;
  reason: string;
  indicators: Record<string, unknown>;
  status: RiskAlertStatus;
  assigned_to: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_notes: string | null;
  created_at: string;
}

export type DataRequestType = 'access' | 'delete' | 'rectify' | 'portability';
export type DataSubjectType = 'siswa' | 'wali_murid' | 'guru' | 'guru_bk' | 'staff';
export type DataRequestStatus = 'pending' | 'processing' | 'fulfilled' | 'rejected';

export interface DataRequestRecord {
  id: string;
  request_type: DataRequestType;
  subject_type: DataSubjectType;
  subject_id: string;
  requested_by: string;
  reason: string | null;
  status: DataRequestStatus;
  response_notes: string | null;
  export_object_key?: string | null;
  fulfilled_at: string | null;
  rejection_reason: string | null;
  handled_by: string | null;
  created_at: string;
}

export interface RetentionPolicyRecord {
  id: string;
  table_name: string;
  retention_days: number;
  action: 'delete' | 'anonymize';
  is_active: boolean;
  last_run_at: string | null;
  created_at: string;
}

export type CertificationStatus = 'active' | 'expired' | 'revoked';
export type TeacherApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface CertificationRecord {
  id: string;
  teacher_id: string;
  name: string;
  issuer: string;
  issued_date: string;
  expires_at: string | null;
  document_key: string | null;
  status: CertificationStatus;
  approval_status?: TeacherApprovalStatus;
  created_at: string;
}

export interface ProfessionalDevelopmentRecord {
  id: string;
  teacher_id: string;
  title: string;
  provider: string | null;
  hours: number | null;
  completed_at: string | null;
  document_key: string | null;
  notes: string | null;
  approval_status?: TeacherApprovalStatus;
  created_at: string;
}

// ============================================================================
// Phase 10 Part 4 — Modul 14 (Multi-Language Content) & Modul 15C (Consents)
// ============================================================================
export type LocaleCode = 'id' | 'en';
export type TranslationEntityType =
  | 'news_article'
  | 'announcement'
  | 'course'
  | 'lesson'
  | 'career_resource'
  | 'survey'
  | 'material';
export type TranslationStatus = 'draft' | 'published';

export interface ContentTranslationRecord {
  id: string;
  entity_type: TranslationEntityType;
  entity_id: string;
  locale: LocaleCode;
  title: string | null;
  content: string | null;
  status: TranslationStatus;
  translated_by: string | null;
  created_at: string;
  updated_at?: string;
}

export type ConsentType =
  | 'privacy_terms'
  | 'wellbeing_tracker'
  | 'ai_processing'
  | 'data_export';

export interface UserConsentRecord {
  id: string;
  user_id: string;
  consent_type: ConsentType;
  consented: boolean;
  policy_version: string;
  consented_at: string;
}


