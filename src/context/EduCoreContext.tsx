import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEMO_USERS,
  INITIAL_ACADEMIC_EVENTS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSETS,
  INITIAL_ASSIGNMENTS,
  INITIAL_ASSIGNMENT_SUBMISSIONS,
  INITIAL_ATTENDANCES,
  INITIAL_AUDIT_LOGS,
  INITIAL_BRIEFINGS,
  INITIAL_CBT_ANSWERS,
  INITIAL_CBT_ATTEMPTS,
  INITIAL_CBT_EXAMS,
  INITIAL_CBT_QUESTIONS,
  INITIAL_CLASSES,
  INITIAL_CONTENT_TRANSLATIONS,
  INITIAL_EXTRACURRICULAR_ATTENDANCE,
  INITIAL_EXTRACURRICULAR_MEMBERS,
  INITIAL_EXTRACURRICULARS,
  INITIAL_GRADE_ENTRIES,
  INITIAL_INVOICES,
  INITIAL_LIBRARY_BOOKS,
  INITIAL_LIBRARY_LOANS,
  INITIAL_MATERIALS,
  INITIAL_PROFILES,
  INITIAL_SCHEDULES,
  INITIAL_SCHOOL_ASSETS,
  INITIAL_SCHOOL_SETTINGS,
  INITIAL_STUDENT_RECORDS,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_ATTENDANCES,
  INITIAL_TICKET_REPLIES,
  INITIAL_TICKETS,
} from '../lib/demoData';
import { createBrowserClient, isSupabaseConfigured } from '../lib/supabase/client';
import { normalizeLegacyBrandText, normalizeLegacySchoolName } from '../lib/brand';
import { getTodayWIBIso } from '../lib/datetime';
import { useToast } from './ToastContext';
import type {
  AcademicEvent,
  AcademicEventType,
  AiBriefing,
  Announcement,
  AssetCondition,
  Assignment,
  AssignmentSubmission,
  Attendance,
  AttendanceStatus,
  AuditLog,
  CbtAnswer,
  CbtAttempt,
  CbtExam,
  CbtOptionKey,
  CbtQuestion,
  ContentTranslationRecord,
  Extracurricular,
  ExtracurricularAttendance,
  ExtracurricularMember,
  GeneratedQuestionDraft,
  GradeComponent,
  GradeEntry,
  Invoice,
  LibraryBook,
  LibraryLoan,
  LocaleCode,
  Material,
  Profile,
  SarprasAssetItem,
  Schedule,
  SchoolAsset,
  SchoolClass,
  SchoolSettings,
  ServiceTicket,
  ServiceTicketReply,
  SessionUser,
  Student,
  StudentRecord,
  StudentRecordType,
  TeacherAttendance,
  TeacherAttendanceStatus,
  TicketStatus,
  TicketType,
  TicketUrgency,
  TranslationEntityType,
  TranslationStatus,
  UserRole,
} from '../types/educore';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface EduCoreContextValue {
  session: SessionUser | null;
  authReady: boolean;
  supabaseAvailable: boolean;
  dataLoading: boolean;
  dataError: string | null;
  profiles: Profile[];
  classes: SchoolClass[];
  students: Student[];
  attendances: Attendance[];
  gradeEntries: GradeEntry[];
  invoices: Invoice[];
  cbtExams: CbtExam[];
  cbtQuestions: CbtQuestion[];
  cbtAttempts: CbtAttempt[];
  cbtAnswers: CbtAnswer[];
  tickets: ServiceTicket[];
  ticketReplies: ServiceTicketReply[];
  ticketAttachments: Record<string, string>;
  briefings: AiBriefing[];
  auditLogs: AuditLog[];
  assets: SarprasAssetItem[];
  schedules: Schedule[];
  materials: Material[];
  assignments: Assignment[];
  assignmentSubmissions: AssignmentSubmission[];
  announcements: Announcement[];
  // Phase 3 states
  libraryBooks: LibraryBook[];
  libraryLoans: LibraryLoan[];
  extracurriculars: Extracurricular[];
  extracurricularMembers: ExtracurricularMember[];
  extracurricularAttendances: ExtracurricularAttendance[];
  schoolAssets: SchoolAsset[];
  studentRecords: StudentRecord[];
  academicEvents: AcademicEvent[];
  schoolSettings: SchoolSettings;
  teacherAttendances: TeacherAttendance[];
  locale: LocaleCode;
  setLocale: (next: LocaleCode) => void;
  contentTranslations: ContentTranslationRecord[];
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
  getAuthHeaders: () => Record<string, string>;
  loginDemo: (role: UserRole) => SessionUser;
  loginWithEmail: (email: string, password: string) => Promise<SessionUser>;
  loginAsParent: (params: {
    nisn: string;
    pin: string;
    turnstile_token: string;
  }) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshLiveData: () => Promise<void>;
  // Master data actions (TU)
  addClass: (input: {
    name: string;
    grade_level: number;
    homeroom_teacher_id: string | null;
  }) => Promise<void>;
  updateClass: (
    classId: string,
    input: {
      name?: string;
      grade_level?: number;
      homeroom_teacher_id?: string | null;
    }
  ) => Promise<void>;
  deleteClass: (classId: string) => Promise<void>;
  addStudent: (input: {
    full_name: string;
    nisn: string;
    class_id: string;
    guardian_id: string | null;
    enrollment_year: number;
    email?: string;
    password?: string;
  }) => Promise<void>;
  linkExistingStudentProfile: (input: {
    profile_id: string;
    class_id: string;
    guardian_id: string | null;
    enrollment_year: number;
  }) => Promise<void>;
  updateStudent: (
    studentId: string,
    input: {
      class_id?: string;
      guardian_id?: string | null;
      is_active?: boolean;
      enrollment_year?: number;
      full_name?: string;
      nisn?: string;
    }
  ) => Promise<void>;
  updateProfileByAdmin: (
    profileId: string,
    input: {
      full_name?: string;
      nip?: string | null;
      phone?: string | null;
      role?: UserRole;
    }
  ) => Promise<void>;
  importStudentsBatch: (
    rows: Array<{
      full_name: string;
      nisn: string;
      class_name: string;
      enrollment_year: number;
      email?: string;
      password?: string;
    }>
  ) => Promise<{
    inserted: number;
    skipped: number;
    errors: Array<{ row: number; nisn: string; reason: string }>;
  }>;
  createAdminUser: (input: {
    role: 'super_admin' | 'guru' | 'guru_bk' | 'kepala_sekolah' | 'siswa' | 'wali_murid';
    email: string;
    password: string;
    full_name: string;
    nisn?: string | null;
    nip?: string | null;
    phone?: string | null;
    class_id?: string;
    guardian_id?: string | null;
    enrollment_year?: number;
    guardian_pin?: string;
  }) => Promise<void>;
  addAsset: (input: Omit<SarprasAssetItem, 'id'>) => void;
  // Attendance actions
  upsertAttendances: (
    records: Array<{
      student_id: string;
      class_id: string;
      date: string;
      status: AttendanceStatus;
      note?: string | null;
    }>
  ) => Promise<void>;
  // Grade entries actions
  upsertGradeEntries: (
    records: Array<{
      student_id: string;
      class_id: string;
      subject: string;
      component: GradeComponent;
      score: number;
    }>
  ) => Promise<void>;
  // Invoice & QR verification actions
  generateBulkInvoices: (input: {
    class_id: string;
    period_month: number;
    period_year: number;
    amount: number;
  }) => Promise<{ createdCount: number; skippedCount: number }>;
  uploadAndLinkFile: (params: {
    file: File;
    purpose:
      | 'invoice_proof'
      | 'question_image'
      | 'ticket_attachment'
      | 'material_file'
      | 'asset_photo'
      | 'school_logo';
    entity_id: string;
  }) => Promise<string>;
  verifyInvoice: (params: {
    invoiceId: string;
    decision: 'approve' | 'reject';
    rejection_reason?: string;
  }) => Promise<void>;
  // CBT actions
  createCbtExam: (input: {
    title: string;
    class_id: string;
    duration_minutes: number;
    shuffle_questions: boolean;
    max_tab_switches: number;
    starts_at: string | null;
    ends_at: string | null;
  }) => Promise<CbtExam>;
  updateCbtExam: (
    examId: string,
    input: {
      title: string;
      class_id: string;
      duration_minutes: number;
      shuffle_questions: boolean;
      max_tab_switches: number;
      starts_at: string | null;
      ends_at: string | null;
    }
  ) => Promise<void>;
  togglePublishExam: (examId: string, is_published: boolean) => Promise<void>;
  addCbtQuestion: (input: {
    exam_id: string;
    question_text: string;
    options: Record<CbtOptionKey, string>;
    correct_option: CbtOptionKey;
    image_key?: string | null;
    imageFile?: File | null;
  }) => Promise<void>;
  addBatchCbtQuestions: (input: {
    exam_id: string;
    questions: Array<{
      question_text: string;
      options: Record<CbtOptionKey, string>;
      correct_option: CbtOptionKey;
    }>;
  }) => Promise<void>;
  editCbtQuestion: (
    questionId: string,
    input: {
      question_text: string;
      options: Record<CbtOptionKey, string>;
      correct_option: CbtOptionKey;
      image_key?: string | null;
      imageFile?: File | null;
    }
  ) => Promise<void>;
  deleteCbtQuestion: (questionId: string) => Promise<void>;
  reorderCbtQuestions: (examId: string, orderedQuestionIds: string[]) => Promise<void>;
  generateAiQuestions: (input: {
    subject: string;
    grade_level: string;
    topic: string;
    source_material?: string;
    question_count: number;
    difficulty: 'mudah' | 'sedang' | 'sulit' | 'campuran';
  }) => Promise<{ questions: GeneratedQuestionDraft[]; remaining_quota: number }>;
  resetCbtAttempt: (examId: string, attemptId: string) => Promise<void>;
  startCbtAttempt: (exam: CbtExam, studentId: string) => Promise<CbtAttempt>;
  saveCbtAnswer: (params: {
    attemptId: string;
    questionId: string;
    selected_option: CbtOptionKey;
  }) => Promise<void>;
  recordTabSwitch: (attempt: CbtAttempt, maxTabSwitches: number) => Promise<CbtAttempt>;
  submitCbtAttempt: (attempt: CbtAttempt) => Promise<CbtAttempt>;
  // Ticket & Gemini AI actions
  submitServiceTicket: (input: {
    ticket_type: TicketType;
    title: string;
    description: string;
    is_anonymous: boolean;
    turnstile_token?: string;
    attachmentFile?: File | null;
  }) => Promise<ServiceTicket>;
  updateTicketByStaff: (input: {
    ticketId: string;
    status: TicketStatus;
    urgency?: TicketUrgency;
    internal_note?: string | null;
    rejection_reason?: string | null;
  }) => Promise<void>;
  addTicketReply: (input: {
    ticketId: string;
    message: string;
    is_internal: boolean;
  }) => Promise<ServiceTicketReply>;
  // Executive Briefing
  generateWeeklyBriefing: (weekStart: string, weekEnd: string) => Promise<AiBriefing>;
  // Schedules (Modul 2B)
  createSchedule: (input: {
    class_id: string;
    subject: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    teacher_id: string | null;
    room: string | null;
  }) => Promise<Schedule>;
  updateSchedule: (
    scheduleId: string,
    input: {
      class_id: string;
      subject: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
      teacher_id: string | null;
      room: string | null;
    }
  ) => Promise<Schedule>;
  deleteSchedule: (scheduleId: string) => Promise<void>;
  // Materials & Assignments (Modul 2D)
  createMaterial: (input: {
    class_id: string;
    subject: string;
    title: string;
    description?: string | null;
    link_url?: string | null;
    file?: File | null;
  }) => Promise<Material>;
  updateMaterial: (
    materialId: string,
    input: {
      class_id: string;
      subject: string;
      title: string;
      description?: string | null;
      link_url?: string | null;
      file?: File | null;
    }
  ) => Promise<Material>;
  deleteMaterial: (materialId: string) => Promise<void>;
  createAssignment: (input: {
    material_id?: string | null;
    class_id: string;
    subject: string;
    title: string;
    instructions: string;
    due_date?: string | null;
  }) => Promise<Assignment>;
  deleteAssignment: (assignmentId: string) => Promise<void>;
  submitAssignment: (assignmentId: string, note?: string) => Promise<AssignmentSubmission>;
  // Announcements (Modul 5C)
  createAnnouncement: (input: {
    title: string;
    content: string;
    target_roles: UserRole[];
    is_active: boolean;
  }) => Promise<Announcement>;
  updateAnnouncement: (
    announcementId: string,
    input: {
      title?: string;
      content?: string;
      target_roles?: UserRole[];
      is_active?: boolean;
    }
  ) => Promise<Announcement>;
  deleteAnnouncement: (announcementId: string) => Promise<void>;
  // Multi-language Content (Modul 14)
  saveContentTranslation: (input: {
    entity_type: TranslationEntityType;
    entity_id: string;
    locale?: LocaleCode;
    title: string;
    content: string;
    status: TranslationStatus;
  }) => Promise<ContentTranslationRecord>;
  generateAiTranslationDraft: (input: {
    entity_type: TranslationEntityType;
    entity_id?: string;
    title: string;
    content: string;
    target_locale?: LocaleCode;
    save_draft?: boolean;
  }) => Promise<ContentTranslationRecord>;
  getLocalizedText: (
    entityType: TranslationEntityType,
    entityId: string,
    fallbackTitle: string,
    fallbackContent?: string | null
  ) => { title: string; content: string; isTranslated: boolean };
  // Phase 3 Modul 3 — Perpustakaan Digital
  createLibraryBook: (input: {
    title: string;
    author?: string | null;
    isbn?: string | null;
    category?: string | null;
    total_copies: number;
    available_copies?: number;
  }) => Promise<LibraryBook>;
  updateLibraryBook: (
    bookId: string,
    input: Partial<{
      title: string;
      author: string | null;
      isbn: string | null;
      category: string | null;
      total_copies: number;
      available_copies: number;
    }>
  ) => Promise<void>;
  deleteLibraryBook: (bookId: string) => Promise<void>;
  borrowLibraryBook: (input: {
    book_id: string;
    student_id: string;
    due_at: string;
    borrowed_at?: string;
  }) => Promise<LibraryLoan>;
  returnLibraryBook: (loanId: string, returnedAt?: string) => Promise<LibraryLoan>;
  // Phase 3 Modul 4 — Ekstrakurikuler
  createExtracurricular: (input: {
    name: string;
    description?: string | null;
    schedule_day?: number | null;
    schedule_time?: string | null;
    coach_id?: string | null;
    capacity?: number | null;
    is_active?: boolean;
  }) => Promise<Extracurricular>;
  updateExtracurricular: (
    id: string,
    input: Partial<{
      name: string;
      description: string | null;
      schedule_day: number | null;
      schedule_time: string | null;
      coach_id: string | null;
      capacity: number | null;
      is_active: boolean;
    }>
  ) => Promise<void>;
  deleteExtracurricular: (id: string) => Promise<void>;
  joinExtracurricular: (extracurricularId: string) => Promise<ExtracurricularMember>;
  leaveExtracurricular: (extracurricularId: string) => Promise<void>;
  upsertExtracurricularAttendance: (
    extracurricularId: string,
    date: string,
    records: Array<{ member_id: string; status: AttendanceStatus }>
  ) => Promise<void>;
  // Phase 3 Modul 5 — Aset Sarpras
  createSchoolAsset: (input: {
    name: string;
    category?: string | null;
    code?: string | null;
    location?: string | null;
    condition: AssetCondition;
    quantity: number;
    purchase_date?: string | null;
    purchase_price?: number | null;
    notes?: string | null;
    photoFile?: File | null;
  }) => Promise<SchoolAsset>;
  updateSchoolAsset: (
    assetId: string,
    input: Partial<{
      name: string;
      category: string | null;
      code: string | null;
      location: string | null;
      condition: AssetCondition;
      quantity: number;
      purchase_date: string | null;
      purchase_price: number | null;
      notes: string | null;
    }> & { photoFile?: File | null }
  ) => Promise<void>;
  deleteSchoolAsset: (assetId: string) => Promise<void>;
  // Phase 3 Modul 6 — Disiplin & Prestasi
  createStudentRecord: (input: {
    student_id: string;
    record_type: StudentRecordType;
    title: string;
    description?: string | null;
    points: number;
    occurred_at: string;
  }) => Promise<StudentRecord>;
  deleteStudentRecord: (recordId: string) => Promise<void>;
  // Phase 3 Modul 7 — Kalender Akademik & Pengaturan Sekolah
  createAcademicEvent: (input: {
    title: string;
    description?: string | null;
    event_type: AcademicEventType;
    start_date: string;
    end_date: string;
    target_roles: UserRole[];
  }) => Promise<AcademicEvent>;
  updateAcademicEvent: (
    eventId: string,
    input: Partial<{
      title: string;
      description: string | null;
      event_type: AcademicEventType;
      start_date: string;
      end_date: string;
      target_roles: UserRole[];
    }>
  ) => Promise<void>;
  deleteAcademicEvent: (eventId: string) => Promise<void>;
  updateSchoolSettings: (
    input: {
      school_name: string;
      school_address?: string | null;
      school_phone?: string | null;
      school_email?: string | null;
      headmaster_name?: string | null;
      motto?: string | null;
      active_academic_year?: string | null;
      logoFile?: File | null;
    }
  ) => Promise<SchoolSettings>;
  // Phase 3 Modul 8 — Kehadiran Guru
  checkInTeacher: (note?: string) => Promise<TeacherAttendance>;
  checkOutTeacher: () => Promise<TeacherAttendance>;
  upsertTeacherAttendance: (input: {
    teacher_id: string;
    date: string;
    status: TeacherAttendanceStatus;
    note?: string | null;
  }) => Promise<void>;
}

const EduCoreContext = createContext<EduCoreContextValue | null>(null);

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function EduCoreProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<Profile[]>(INITIAL_PROFILES);
  const [classes, setClasses] = useState<SchoolClass[]>(INITIAL_CLASSES);
  const [students, setStudents] = useState<Student[]>(INITIAL_STUDENTS);
  const [attendances, setAttendances] = useState<Attendance[]>(INITIAL_ATTENDANCES);
  const [gradeEntries, setGradeEntries] = useState<GradeEntry[]>(INITIAL_GRADE_ENTRIES);
  const [invoices, setInvoices] = useState<Invoice[]>(INITIAL_INVOICES);
  const [cbtExams, setCbtExams] = useState<CbtExam[]>(INITIAL_CBT_EXAMS);
  const [cbtQuestions, setCbtQuestions] = useState<CbtQuestion[]>(INITIAL_CBT_QUESTIONS);
  const [cbtAttempts, setCbtAttempts] = useState<CbtAttempt[]>(INITIAL_CBT_ATTEMPTS);
  const [cbtAnswers, setCbtAnswers] = useState<CbtAnswer[]>(INITIAL_CBT_ANSWERS);
  const [tickets, setTickets] = useState<ServiceTicket[]>(INITIAL_TICKETS);
  const [ticketReplies, setTicketReplies] = useState<ServiceTicketReply[]>(INITIAL_TICKET_REPLIES);
  const [ticketAttachments, setTicketAttachments] = useState<Record<string, string>>({});
  const [briefings, setBriefings] = useState<AiBriefing[]>(INITIAL_BRIEFINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(INITIAL_AUDIT_LOGS);
  const [assets, setAssets] = useState<SarprasAssetItem[]>(INITIAL_ASSETS);
  const [schedules, setSchedules] = useState<Schedule[]>(INITIAL_SCHEDULES);
  const [materials, setMaterials] = useState<Material[]>(INITIAL_MATERIALS);
  const [assignments, setAssignments] = useState<Assignment[]>(INITIAL_ASSIGNMENTS);
  const [assignmentSubmissions, setAssignmentSubmissions] = useState<AssignmentSubmission[]>(
    INITIAL_ASSIGNMENT_SUBMISSIONS
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(INITIAL_ANNOUNCEMENTS);
  const [libraryBooks, setLibraryBooks] = useState<LibraryBook[]>(INITIAL_LIBRARY_BOOKS);
  const [libraryLoans, setLibraryLoans] = useState<LibraryLoan[]>(INITIAL_LIBRARY_LOANS);
  const [extracurriculars, setExtracurriculars] = useState<Extracurricular[]>(
    INITIAL_EXTRACURRICULARS
  );
  const [extracurricularMembers, setExtracurricularMembers] = useState<ExtracurricularMember[]>(
    INITIAL_EXTRACURRICULAR_MEMBERS
  );
  const [extracurricularAttendances, setExtracurricularAttendances] = useState<
    ExtracurricularAttendance[]
  >(INITIAL_EXTRACURRICULAR_ATTENDANCE);
  const [schoolAssets, setSchoolAssets] = useState<SchoolAsset[]>(INITIAL_SCHOOL_ASSETS);
  const [studentRecords, setStudentRecords] = useState<StudentRecord[]>(INITIAL_STUDENT_RECORDS);
  const [academicEvents, setAcademicEvents] = useState<AcademicEvent[]>(INITIAL_ACADEMIC_EVENTS);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>(INITIAL_SCHOOL_SETTINGS);
  const [teacherAttendances, setTeacherAttendances] = useState<TeacherAttendance[]>(
    INITIAL_TEACHER_ATTENDANCES
  );
  const [locale, setLocaleState] = useState<LocaleCode>(() => {
    try {
      return localStorage.getItem('educore-locale') === 'en' ? 'en' : 'id';
    } catch {
      return 'id';
    }
  });
  const [contentTranslations, setContentTranslations] = useState<ContentTranslationRecord[]>(
    INITIAL_CONTENT_TRANSLATIONS
  );
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastApi = useToast();

  const setLocale = useCallback((next: LocaleCode) => {
    setLocaleState(next);
    try {
      localStorage.setItem('educore-locale', next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const supabaseAvailable = isSupabaseConfigured();

  const notify = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'info') => {
      toastApi.push(message, tone);
    },
    [toastApi]
  );

  const dismissToast = useCallback(
    (id: string) => {
      toastApi.dismiss(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [toastApi]
  );

  const appendDemoAuditLog = useCallback(
    (action: string, entity: string, entityId: string | null, payload: Record<string, unknown> | null) => {
      setAuditLogs((prev) => [
        {
          id: (prev[0]?.id ?? 0) + 1,
          actor_id: session?.id ?? null,
          action,
          entity,
          entity_id: entityId,
          payload,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    [session?.id]
  );

  const getAuthHeaders = useCallback((): Record<string, string> => {
    if (!session) return {};
    if (session.isDemo) {
      return {
        Authorization: `Bearer demo:${session.role}`,
        'x-demo-user-id': session.id,
        'x-demo-user-name': session.full_name,
      };
    }
    return session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {};
  }, [session]);

  const refreshLiveData = useCallback(async () => {
    if (!session || session.isDemo) return;
    const client = createBrowserClient();
    if (!client) return;

    setDataLoading(true);
    setDataError(null);
    try {
      const [
        profRes,
        clsRes,
        stuRes,
        attRes,
        invRes,
        examRes,
        qRes,
        attmpRes,
        ansRes,
        tktRes,
        brfRes,
        logRes,
        gradeRes,
        replyRes,
        schedRes,
        matRes,
        asgRes,
        subRes,
        annRes,
        bookRes,
        loanRes,
        ekskulRes,
        ekMemRes,
        ekAttRes,
        assetRes,
        recRes,
        evRes,
        setRes,
        tAttRes,
      ] = await Promise.all([
        client.from('profiles').select('*'),
        client.from('classes').select('*'),
        client.from('students').select('*'),
        client.from('attendances').select('*').order('date', { ascending: false }),
        client.from('invoices').select('*').order('created_at', { ascending: false }),
        client.from('cbt_exams').select('*'),
        client.from('cbt_questions').select('*').order('order_index', { ascending: true }),
        client.from('cbt_attempts').select('*'),
        client.from('cbt_answers').select('*'),
        client.from('service_tickets').select('*').order('created_at', { ascending: false }),
        client.from('ai_briefings').select('*').order('created_at', { ascending: false }),
        client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50),
        client.from('grade_entries').select('*').order('created_at', { ascending: false }),
        client.from('service_ticket_replies').select('*').order('created_at', { ascending: true }),
        client
          .from('schedules')
          .select('*')
          .order('day_of_week', { ascending: true })
          .order('start_time', { ascending: true }),
        client.from('materials').select('*').order('created_at', { ascending: false }),
        client.from('assignments').select('*').order('created_at', { ascending: false }),
        client.from('assignment_submissions').select('*'),
        client.from('announcements').select('*').order('created_at', { ascending: false }),
        client.from('library_books').select('*').order('created_at', { ascending: false }),
        client.from('library_loans').select('*').order('created_at', { ascending: false }),
        client.from('extracurriculars').select('*').order('name', { ascending: true }),
        client.from('extracurricular_members').select('*'),
        client.from('extracurricular_attendance').select('*').order('date', { ascending: false }),
        client.from('assets').select('*').order('created_at', { ascending: false }),
        client.from('student_records').select('*').order('occurred_at', { ascending: false }),
        client.from('academic_events').select('*').order('start_date', { ascending: true }),
        client.from('school_settings').select('*').eq('id', 1).maybeSingle(),
        client.from('teacher_attendances').select('*').order('date', { ascending: false }),
      ]);

      const firstErr = [
        profRes.error,
        clsRes.error,
        stuRes.error,
        attRes.error,
        invRes.error,
        examRes.error,
        qRes.error,
        attmpRes.error,
        ansRes.error,
        tktRes.error,
        brfRes.error,
      ].find(Boolean);

      if (firstErr) {
        setDataError(firstErr.message);
      }

      if (profRes.data) setProfiles(profRes.data as Profile[]);
      if (clsRes.data) setClasses(clsRes.data as SchoolClass[]);
      if (stuRes.data) setStudents(stuRes.data as Student[]);
      if (attRes.data) setAttendances(attRes.data as Attendance[]);
      if (invRes.data) setInvoices(invRes.data as Invoice[]);
      if (examRes.data) setCbtExams(examRes.data as CbtExam[]);
      if (qRes.data) setCbtQuestions(qRes.data as CbtQuestion[]);
      if (attmpRes.data) setCbtAttempts(attmpRes.data as CbtAttempt[]);
      if (ansRes.data) setCbtAnswers(ansRes.data as CbtAnswer[]);
      if (tktRes.data) setTickets(tktRes.data as ServiceTicket[]);
      if (brfRes.data) setBriefings(brfRes.data as AiBriefing[]);
      if (logRes.data) setAuditLogs(logRes.data as AuditLog[]);
      if (gradeRes.data) setGradeEntries(gradeRes.data as GradeEntry[]);
      if (replyRes.data) setTicketReplies(replyRes.data as ServiceTicketReply[]);
      if (schedRes.data) setSchedules(schedRes.data as Schedule[]);
      if (matRes.data) setMaterials(matRes.data as Material[]);
      if (asgRes.data) setAssignments(asgRes.data as Assignment[]);
      if (subRes.data) setAssignmentSubmissions(subRes.data as AssignmentSubmission[]);
      if (annRes.data) setAnnouncements(annRes.data as Announcement[]);
      if (bookRes.data) setLibraryBooks(bookRes.data as LibraryBook[]);
      if (loanRes.data) setLibraryLoans(loanRes.data as LibraryLoan[]);
      if (ekskulRes.data) setExtracurriculars(ekskulRes.data as Extracurricular[]);
      if (ekMemRes.data) setExtracurricularMembers(ekMemRes.data as ExtracurricularMember[]);
      if (ekAttRes.data) setExtracurricularAttendances(ekAttRes.data as ExtracurricularAttendance[]);
      if (assetRes.data) setSchoolAssets(assetRes.data as SchoolAsset[]);
      if (recRes.data) setStudentRecords(recRes.data as StudentRecord[]);
      if (evRes.data) setAcademicEvents(evRes.data as AcademicEvent[]);
      if (setRes.data) {
        const loadedSettings = setRes.data as SchoolSettings;
        setSchoolSettings({
          ...loadedSettings,
          school_name: normalizeLegacySchoolName(loadedSettings.school_name),
          motto: loadedSettings.motto
            ? normalizeLegacyBrandText(loadedSettings.motto)
            : loadedSettings.motto,
        });
      }
      if (tAttRes.data) setTeacherAttendances(tAttRes.data as TeacherAttendance[]);
      try {
        const transRes = await client.from('content_translations').select('*');
        if (!transRes.error && Array.isArray(transRes.data)) {
          setContentTranslations(transRes.data as ContentTranslationRecord[]);
        }
      } catch {
        // Non-fatal if migration hasn't run yet
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat data dari Supabase.';
      setDataError(msg);
      notify(msg, 'error');
    } finally {
      setDataLoading(false);
    }
  }, [session, notify]);

  useEffect(() => {
    let active = true;
    const client = createBrowserClient();

    async function restoreSession() {
      if (!client) {
        if (active) setAuthReady(true);
        return;
      }
      try {
        const { data } = await client.auth.getSession();
        const supaSession = data.session;
        if (supaSession?.user) {
          const { data: profile } = await client
            .from('profiles')
            .select('id, role, full_name, nisn, nip')
            .eq('id', supaSession.user.id)
            .single();
          if (profile && active) {
            setSession({
              id: profile.id,
              role: profile.role as UserRole,
              full_name: profile.full_name,
              nisn: profile.nisn,
              nip: profile.nip,
              isDemo: false,
              accessToken: supaSession.access_token,
            });
          }
        }
      } catch {
        // Leave unauthenticated cleanly on storage/network error
      } finally {
        if (active) setAuthReady(true);
      }
    }

    restoreSession();

    if (!client) {
      return () => {
        active = false;
      };
    }

    const { data: authSub } = client.auth.onAuthStateChange((_event, nextSupaSession) => {
      if (!active) return;
      if (nextSupaSession?.access_token) {
        setSession((prev) =>
          prev && !prev.isDemo
            ? { ...prev, accessToken: nextSupaSession.access_token }
            : prev
        );
      }
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session && !session.isDemo) {
      refreshLiveData();
    }
  }, [session, refreshLiveData]);

  const loginDemo = useCallback(
    (role: UserRole): SessionUser => {
      const p = DEMO_USERS[role];
      const nextSession: SessionUser = {
        id: p.id,
        role: p.role,
        full_name: p.full_name,
        nisn: p.nisn,
        nip: p.nip,
        isDemo: true,
      };
      // Reset demo store cleanly on fresh demo login
      setProfiles(INITIAL_PROFILES);
      setClasses(INITIAL_CLASSES);
      setStudents(INITIAL_STUDENTS);
      setAttendances(INITIAL_ATTENDANCES);
      setGradeEntries(INITIAL_GRADE_ENTRIES);
      setInvoices(INITIAL_INVOICES);
      setCbtExams(INITIAL_CBT_EXAMS);
      setCbtQuestions(INITIAL_CBT_QUESTIONS);
      setCbtAttempts(INITIAL_CBT_ATTEMPTS);
      setCbtAnswers(INITIAL_CBT_ANSWERS);
      setTickets(INITIAL_TICKETS);
      setTicketReplies(INITIAL_TICKET_REPLIES);
      setTicketAttachments({});
      setBriefings(INITIAL_BRIEFINGS);
      setAuditLogs(INITIAL_AUDIT_LOGS);
      setAssets(INITIAL_ASSETS);
      setSchedules(INITIAL_SCHEDULES);
      setMaterials(INITIAL_MATERIALS);
      setAssignments(INITIAL_ASSIGNMENTS);
      setAssignmentSubmissions(INITIAL_ASSIGNMENT_SUBMISSIONS);
      setAnnouncements(INITIAL_ANNOUNCEMENTS);
      setLibraryBooks(INITIAL_LIBRARY_BOOKS);
      setLibraryLoans(INITIAL_LIBRARY_LOANS);
      setExtracurriculars(INITIAL_EXTRACURRICULARS);
      setExtracurricularMembers(INITIAL_EXTRACURRICULAR_MEMBERS);
      setExtracurricularAttendances(INITIAL_EXTRACURRICULAR_ATTENDANCE);
      setSchoolAssets(INITIAL_SCHOOL_ASSETS);
      setStudentRecords(INITIAL_STUDENT_RECORDS);
      setAcademicEvents(INITIAL_ACADEMIC_EVENTS);
      setSchoolSettings(INITIAL_SCHOOL_SETTINGS);
      setTeacherAttendances(INITIAL_TEACHER_ATTENDANCES);
      setContentTranslations(INITIAL_CONTENT_TRANSLATIONS);
      setSession(nextSession);
      return nextSession;
    },
    []
  );

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<SessionUser> => {
    const client = createBrowserClient();
    if (!client) {
      throw new Error(
        'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di environment, lalu reload. Sementara itu, gunakan tombol Masuk Mode Demo di samping untuk mencoba seluruh fitur.'
      );
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      const rawMsg = error?.message || '';
      if (rawMsg.toLowerCase().includes('email not confirmed')) {
        throw new Error('Email akun belum dikonfirmasi di Supabase Auth.');
      }
      if (rawMsg.toLowerCase().includes('invalid login credentials')) {
        throw new Error('Email atau kata sandi tidak cocok.');
      }
      throw new Error(rawMsg || 'Email atau kata sandi tidak valid.');
    }

    const { data: profile, error: profErr } = await client
      .from('profiles')
      .select('id, role, full_name, nisn, nip')
      .eq('id', data.user.id)
      .single();

    if (profErr || !profile) {
      await client.auth.signOut();
      throw new Error('Profil pengguna tidak ditemukan di tabel profiles.');
    }

    const nextSession: SessionUser = {
      id: profile.id,
      role: profile.role as UserRole,
      full_name: profile.full_name,
      nisn: profile.nisn,
      nip: profile.nip,
      isDemo: false,
      accessToken: data.session.access_token,
    };
    setSession(nextSession);
    return nextSession;
  }, []);

  const loginAsParent = useCallback(
    async (params: { nisn: string; pin: string; turnstile_token: string }): Promise<SessionUser> => {
      const resp = await fetch('/api/auth/parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal masuk sebagai wali murid.');
      }

      if (!data.isDemo && data.access_token && data.refresh_token) {
        const client = createBrowserClient();
        if (client) {
          await client.auth.setSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token,
          });
        }
      }

      const nextSession: SessionUser = {
        id: data.profile.id,
        role: 'wali_murid',
        full_name: data.profile.full_name,
        isDemo: Boolean(data.isDemo),
        accessToken: data.isDemo ? undefined : data.access_token,
      };
      setSession(nextSession);
      return nextSession;
    },
    []
  );

  const logout = useCallback(async () => {
    if (session && !session.isDemo) {
      const client = createBrowserClient();
      if (client) {
        await client.auth.signOut();
      }
    }
    setProfiles(INITIAL_PROFILES);
    setClasses(INITIAL_CLASSES);
    setStudents(INITIAL_STUDENTS);
    setAttendances(INITIAL_ATTENDANCES);
    setGradeEntries(INITIAL_GRADE_ENTRIES);
    setInvoices(INITIAL_INVOICES);
    setCbtExams(INITIAL_CBT_EXAMS);
    setCbtQuestions(INITIAL_CBT_QUESTIONS);
    setCbtAttempts(INITIAL_CBT_ATTEMPTS);
    setCbtAnswers(INITIAL_CBT_ANSWERS);
    setTickets(INITIAL_TICKETS);
    setTicketReplies(INITIAL_TICKET_REPLIES);
    setTicketAttachments({});
    setBriefings(INITIAL_BRIEFINGS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setAssets(INITIAL_ASSETS);
    setSchedules(INITIAL_SCHEDULES);
    setMaterials(INITIAL_MATERIALS);
    setAssignments(INITIAL_ASSIGNMENTS);
    setAssignmentSubmissions(INITIAL_ASSIGNMENT_SUBMISSIONS);
    setAnnouncements(INITIAL_ANNOUNCEMENTS);
    setLibraryBooks(INITIAL_LIBRARY_BOOKS);
    setLibraryLoans(INITIAL_LIBRARY_LOANS);
    setExtracurriculars(INITIAL_EXTRACURRICULARS);
    setExtracurricularMembers(INITIAL_EXTRACURRICULAR_MEMBERS);
    setExtracurricularAttendances(INITIAL_EXTRACURRICULAR_ATTENDANCE);
    setSchoolAssets(INITIAL_SCHOOL_ASSETS);
    setStudentRecords(INITIAL_STUDENT_RECORDS);
    setAcademicEvents(INITIAL_ACADEMIC_EVENTS);
    setSchoolSettings(INITIAL_SCHOOL_SETTINGS);
    setTeacherAttendances(INITIAL_TEACHER_ATTENDANCES);
    setDataError(null);
    setSession(null);
  }, [session]);

  const addClass = useCallback(
    async (input: { name: string; grade_level: number; homeroom_teacher_id: string | null }) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch('/api/admin/classes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal menambahkan kelas.');
        }
        setClasses((prev) => [...prev, json.data as SchoolClass]);
        notify('Kelas berhasil ditambahkan.', 'success');
        return;
      }
      const created: SchoolClass = {
        id: makeUuid(),
        name: input.name,
        grade_level: input.grade_level,
        homeroom_teacher_id: input.homeroom_teacher_id,
        created_at: new Date().toISOString(),
      };
      setClasses((prev) => [...prev, created]);
      appendDemoAuditLog('CREATE_CLASS', 'classes', created.id, { name: created.name });
      notify('Mode Demo: kelas ditambahkan ke state sementara.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const updateClass = useCallback(
    async (
      classId: string,
      input: { name?: string; grade_level?: number; homeroom_teacher_id?: string | null }
    ) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal memperbarui kelas.');
        }
        setClasses((prev) =>
          prev.map((c) => (c.id === classId ? (json.data as SchoolClass) : c))
        );
        notify('Data kelas berhasil diperbarui.', 'success');
        return;
      }
      setClasses((prev) =>
        prev.map((c) => (c.id === classId ? { ...c, ...input } : c))
      );
      appendDemoAuditLog('UPDATE_CLASS', 'classes', classId, input);
      notify('Mode Demo: data kelas diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const deleteClass = useCallback(
    async (classId: string) => {
      if (!session) return;
      const hasStudents = students.some((s) => s.class_id === classId);
      if (hasStudents) {
        throw new Error('Kelas masih memiliki siswa aktif dan tidak dapat dihapus.');
      }
      if (!session.isDemo) {
        const resp = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal menghapus kelas.');
        }
      }
      setClasses((prev) => prev.filter((c) => c.id !== classId));
      if (session.isDemo) {
        appendDemoAuditLog('DELETE_CLASS', 'classes', classId, null);
      }
      notify('Kelas berhasil dihapus.', 'success');
    },
    [session, students, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const createAdminUser = useCallback(
    async (input: {
      role: 'super_admin' | 'guru' | 'guru_bk' | 'kepala_sekolah' | 'siswa' | 'wali_murid';
      email: string;
      password: string;
      full_name: string;
      nisn?: string | null;
      nip?: string | null;
      phone?: string | null;
      class_id?: string;
      guardian_id?: string | null;
      enrollment_year?: number;
      guardian_pin?: string;
    }) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch('/api/admin/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal membuat akun pengguna.');
        }
        if (json.data?.profile) {
          setProfiles((prev) => [...prev, json.data.profile as Profile]);
        }
        if (json.data?.student) {
          setStudents((prev) => [...prev, json.data.student as Student]);
        }
        notify('Akun pengguna baru berhasil dibuat di Supabase Auth.', 'success');
        return;
      }

      const profileId = makeUuid();
      const newProfile: Profile = {
        id: profileId,
        role: input.role,
        full_name: input.full_name,
        nisn: input.nisn ?? null,
        nip: input.nip ?? null,
        phone: input.phone ?? null,
        created_at: new Date().toISOString(),
      };
      setProfiles((prev) => [...prev, newProfile]);

      if (input.role === 'siswa' && input.class_id) {
        const newStudent: Student = {
          id: makeUuid(),
          profile_id: profileId,
          class_id: input.class_id,
          guardian_id: input.guardian_id ?? null,
          enrollment_year: input.enrollment_year ?? new Date().getFullYear(),
          is_active: true,
        };
        setStudents((prev) => [...prev, newStudent]);
      }

      appendDemoAuditLog('CREATE_USER_PROFILE', 'profiles', profileId, {
        role: input.role,
        full_name: input.full_name,
      });
      notify('Mode Demo: akun pengguna ditambahkan ke state sementara.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const addStudent = useCallback(
    async (input: {
      full_name: string;
      nisn: string;
      class_id: string;
      guardian_id: string | null;
      enrollment_year: number;
      email?: string;
      password?: string;
    }) => {
      if (!session) return;
      if (!session.isDemo) {
        if (!input.email || !input.password) {
          throw new Error(
            'Pada mode Supabase live, email dan kata sandi akun siswa wajib diisi.'
          );
        }
        await createAdminUser({
          role: 'siswa',
          email: input.email,
          password: input.password,
          full_name: input.full_name,
          nisn: input.nisn,
          class_id: input.class_id,
          guardian_id: input.guardian_id,
          enrollment_year: input.enrollment_year,
        });
        return;
      }
      const profileId = makeUuid();
      const newProfile: Profile = {
        id: profileId,
        role: 'siswa',
        full_name: input.full_name,
        nisn: input.nisn,
        nip: null,
        phone: null,
        created_at: new Date().toISOString(),
      };
      const newStudent: Student = {
        id: makeUuid(),
        profile_id: profileId,
        class_id: input.class_id,
        guardian_id: input.guardian_id,
        enrollment_year: input.enrollment_year,
        is_active: true,
      };
      setProfiles((prev) => [...prev, newProfile]);
      setStudents((prev) => [...prev, newStudent]);
      appendDemoAuditLog('CREATE_STUDENT', 'students', newStudent.id, {
        full_name: input.full_name,
        nisn: input.nisn,
      });
      notify('Mode Demo: siswa ditambahkan ke state sementara.', 'success');
    },
    [session, createAdminUser, notify, appendDemoAuditLog]
  );

  const linkExistingStudentProfile = useCallback(
    async (input: {
      profile_id: string;
      class_id: string;
      guardian_id: string | null;
      enrollment_year: number;
    }) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch('/api/admin/students/link', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal menautkan profil siswa.');
        }
        setStudents((prev) => [...prev, json.data as Student]);
        notify('Profil siswa berhasil ditautkan ke kelas.', 'success');
        return;
      }

      if (students.some((s) => s.profile_id === input.profile_id)) {
        throw new Error('Profil siswa ini sudah terdaftar di kelas.');
      }
      const linked: Student = {
        id: makeUuid(),
        profile_id: input.profile_id,
        class_id: input.class_id,
        guardian_id: input.guardian_id,
        enrollment_year: input.enrollment_year,
        is_active: true,
      };
      setStudents((prev) => [...prev, linked]);
      appendDemoAuditLog('LINK_STUDENT_PROFILE', 'students', linked.id, input);
      notify('Mode Demo: profil siswa ditautkan ke kelas.', 'success');
    },
    [session, students, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const updateStudent = useCallback(
    async (
      studentId: string,
      input: {
        class_id?: string;
        guardian_id?: string | null;
        is_active?: boolean;
        enrollment_year?: number;
        full_name?: string;
        nisn?: string;
      }
    ) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal memperbarui data siswa.');
        }
        const updatedStu = (json.student || json.data) as Student;
        setStudents((prev) =>
          prev.map((s) => (s.id === studentId ? updatedStu : s))
        );
        if (json.profile) {
          const updatedProf = json.profile as Profile;
          setProfiles((prev) =>
            prev.map((p) => (p.id === updatedProf.id ? updatedProf : p))
          );
        }
        notify('Data siswa berhasil diperbarui.', 'success');
        return;
      }

      const targetStu = students.find((s) => s.id === studentId);
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                ...(input.class_id !== undefined ? { class_id: input.class_id } : {}),
                ...(input.guardian_id !== undefined ? { guardian_id: input.guardian_id } : {}),
                ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
                ...(input.enrollment_year !== undefined
                  ? { enrollment_year: input.enrollment_year }
                  : {}),
              }
            : s
        )
      );
      if (targetStu && (input.full_name !== undefined || input.nisn !== undefined)) {
        setProfiles((prev) =>
          prev.map((p) =>
            p.id === targetStu.profile_id
              ? {
                  ...p,
                  ...(input.full_name !== undefined ? { full_name: input.full_name } : {}),
                  ...(input.nisn !== undefined ? { nisn: input.nisn } : {}),
                }
              : p
          )
        );
      }
      appendDemoAuditLog('UPDATE_STUDENT', 'students', studentId, input);
      notify('Mode Demo: data siswa diperbarui.', 'success');
    },
    [session, students, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const updateProfileByAdmin = useCallback(
    async (
      profileId: string,
      input: {
        full_name?: string;
        nip?: string | null;
        phone?: string | null;
        role?: UserRole;
      }
    ) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/admin/profiles/${encodeURIComponent(profileId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal memperbarui profil pengguna.');
        }
        setProfiles((prev) =>
          prev.map((p) => (p.id === profileId ? (json.data as Profile) : p))
        );
        notify('Profil staf/pengguna berhasil diperbarui.', 'success');
        return;
      }
      setProfiles((prev) =>
        prev.map((p) => (p.id === profileId ? { ...p, ...input } : p))
      );
      appendDemoAuditLog('UPDATE_PROFILE', 'profiles', profileId, input);
      notify('Mode Demo: profil pengguna diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const importStudentsBatch = useCallback(
    async (
      rows: Array<{
        full_name: string;
        nisn: string;
        class_name: string;
        enrollment_year: number;
        email?: string;
        password?: string;
      }>
    ): Promise<{
      inserted: number;
      skipped: number;
      errors: Array<{ row: number; nisn: string; reason: string }>;
    }> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');

      if (!session.isDemo) {
        const resp = await fetch('/api/admin/students/import', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ rows }),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal memproses impor CSV siswa.');
        }
        await refreshLiveData();
        const result = json.data as {
          inserted: number;
          skipped: number;
          errors: Array<{ row: number; nisn: string; reason: string }>;
        };
        notify(
          `Impor selesai: ${result.inserted} siswa ditambahkan, ${result.skipped} dilewati.`,
          result.inserted > 0 ? 'success' : 'info'
        );
        return result;
      }

      // Demo mode: validate against current demo classes & profiles and verify via endpoint schema
      const classByName = new Map(
        classes.map((c) => [c.name.trim().toLowerCase(), c.id])
      );
      const seenNisn = new Set(
        profiles.map((p) => (p.nisn ? p.nisn.trim() : '')).filter(Boolean)
      );

      let inserted = 0;
      let skipped = 0;
      const errors: Array<{ row: number; nisn: string; reason: string }> = [];
      const newProfiles: Profile[] = [];
      const newStudents: Student[] = [];

      rows.forEach((row, idx) => {
        const cleanNisn = row.nisn.trim();
        const classId = classByName.get(row.class_name.trim().toLowerCase());
        if (seenNisn.has(cleanNisn)) {
          skipped += 1;
          errors.push({
            row: idx + 1,
            nisn: cleanNisn,
            reason: 'NISN sudah terdaftar (duplikat).',
          });
          return;
        }
        if (!classId) {
          skipped += 1;
          errors.push({
            row: idx + 1,
            nisn: cleanNisn,
            reason: `Kelas "${row.class_name}" tidak ditemukan.`,
          });
          return;
        }
        seenNisn.add(cleanNisn);
        const profileId = makeUuid();
        newProfiles.push({
          id: profileId,
          role: 'siswa',
          full_name: row.full_name.trim(),
          nisn: cleanNisn,
          nip: null,
          phone: null,
          created_at: new Date().toISOString(),
        });
        newStudents.push({
          id: makeUuid(),
          profile_id: profileId,
          class_id: classId,
          guardian_id: null,
          enrollment_year: row.enrollment_year,
          is_active: true,
        });
        inserted += 1;
      });

      if (newProfiles.length > 0) {
        setProfiles((prev) => [...prev, ...newProfiles]);
        setStudents((prev) => [...prev, ...newStudents]);
        appendDemoAuditLog('IMPORT_STUDENTS_CSV', 'students', null, {
          total_rows: rows.length,
          inserted,
          skipped,
        });
      }
      notify(
        `Mode Demo: ${inserted} siswa diimpor, ${skipped} dilewati.`,
        inserted > 0 ? 'success' : 'info'
      );
      return { inserted, skipped, errors };
    },
    [session, classes, profiles, getAuthHeaders, refreshLiveData, notify, appendDemoAuditLog]
  );

  const addAsset = useCallback(
    (input: Omit<SarprasAssetItem, 'id'>) => {
      setAssets((prev) => [{ id: makeUuid(), ...input }, ...prev]);
      notify('Data aset sarpras ditambahkan.', 'success');
    },
    [notify]
  );

  const upsertAttendances = useCallback(
    async (
      records: Array<{
        student_id: string;
        class_id: string;
        date: string;
        status: AttendanceStatus;
        note?: string | null;
      }>
    ) => {
      if (!session || records.length === 0) return;

      if (!session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const rows = records.map((r) => ({
            student_id: r.student_id,
            class_id: r.class_id,
            date: r.date,
            status: r.status,
            note: r.note?.trim() || null,
            recorded_by: session.id,
          }));
          const { data, error } = await client
            .from('attendances')
            .upsert(rows, { onConflict: 'student_id,date' })
            .select();
          if (error) throw new Error(error.message);
          if (data) {
            await refreshLiveData();
          }
          notify('Presensi kelas dan catatan berhasil disimpan.', 'success');
          return;
        }
      }

      setAttendances((prev) => {
        const next = [...prev];
        for (const rec of records) {
          const cleanNote = rec.note?.trim() || null;
          const existingIdx = next.findIndex(
            (a) => a.student_id === rec.student_id && a.date === rec.date
          );
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              status: rec.status,
              note: cleanNote,
              recorded_by: session.id,
            };
          } else {
            next.unshift({
              id: makeUuid(),
              student_id: rec.student_id,
              class_id: rec.class_id,
              date: rec.date,
              status: rec.status,
              note: cleanNote,
              recorded_by: session.id,
              created_at: new Date().toISOString(),
            });
          }
        }
        return next;
      });
      appendDemoAuditLog('UPSERT_ATTENDANCES', 'attendances', records[0].class_id, {
        date: records[0].date,
        count: records.length,
      });
      notify('Mode Demo: presensi kelas dan catatan diperbarui.', 'success');
    },
    [session, refreshLiveData, notify, appendDemoAuditLog]
  );

  const upsertGradeEntries = useCallback(
    async (
      records: Array<{
        student_id: string;
        class_id: string;
        subject: string;
        component: GradeComponent;
        score: number;
      }>
    ) => {
      if (!session || records.length === 0) return;

      if (!session.isDemo) {
        const resp = await fetch('/api/grades/upsert', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ records }),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal menyimpan nilai ke server.');
        }
        const saved = (json.data || []) as GradeEntry[];
        setGradeEntries((prev) => {
          const next = [...prev];
          for (const row of saved) {
            const idx = next.findIndex(
              (g) =>
                g.student_id === row.student_id &&
                g.subject === row.subject &&
                g.component === row.component
            );
            if (idx >= 0) next[idx] = row;
            else next.unshift(row);
          }
          return next;
        });
        notify('Nilai siswa berhasil disimpan.', 'success');
        return;
      }

      const nowIso = new Date().toISOString();
      setGradeEntries((prev) => {
        const next = [...prev];
        for (const rec of records) {
          const idx = next.findIndex(
            (g) =>
              g.student_id === rec.student_id &&
              g.subject === rec.subject &&
              g.component === rec.component
          );
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              score: rec.score,
              recorded_by: session.id,
            };
          } else {
            next.unshift({
              id: makeUuid(),
              student_id: rec.student_id,
              class_id: rec.class_id,
              subject: rec.subject,
              component: rec.component,
              score: rec.score,
              recorded_by: session.id,
              created_at: nowIso,
            });
          }
        }
        return next;
      });
      appendDemoAuditLog('UPSERT_GRADES', 'grade_entries', records[0].class_id, {
        subject: records[0].subject,
        component: records[0].component,
        count: records.length,
      });
      notify('Mode Demo: nilai siswa berhasil disimpan.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
  );

  const generateBulkInvoices = useCallback(
    async (input: {
      class_id: string;
      period_month: number;
      period_year: number;
      amount: number;
    }): Promise<{ createdCount: number; skippedCount: number }> => {
      if (!session) return { createdCount: 0, skippedCount: 0 };

      if (!session.isDemo) {
        const resp = await fetch('/api/invoices/bulk-generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal menerbitkan tagihan massal.');
        }
        const createdCount = Number(json.inserted ?? json.data?.inserted ?? 0);
        const skippedCount = Number(json.skipped ?? json.data?.skipped ?? 0);
        await refreshLiveData();
        notify(
          `Tagihan dibuat: ${createdCount} siswa (${skippedCount} duplikat dilewati).`,
          createdCount > 0 ? 'success' : 'info'
        );
        return { createdCount, skippedCount };
      }

      const classStudents = students.filter(
        (s) => s.class_id === input.class_id && s.is_active
      );

      let createdCount = 0;
      let skippedCount = 0;
      const toCreate: Invoice[] = [];

      for (const stu of classStudents) {
        const exists = invoices.some(
          (inv) =>
            inv.student_id === stu.id &&
            inv.period_month === input.period_month &&
            inv.period_year === input.period_year
        );
        if (exists) {
          skippedCount += 1;
        } else {
          createdCount += 1;
          toCreate.push({
            id: makeUuid(),
            student_id: stu.id,
            period_month: input.period_month,
            period_year: input.period_year,
            amount: input.amount,
            status: 'unpaid',
            receipt_code: null,
            proof_object_key: null,
            rejection_reason: null,
            verified_by: null,
            verified_at: null,
            created_at: new Date().toISOString(),
          });
        }
      }

      if (toCreate.length > 0) {
        setInvoices((prev) => [...toCreate, ...prev]);
        appendDemoAuditLog('GENERATE_BULK_INVOICES', 'invoices', input.class_id, {
          period_month: input.period_month,
          period_year: input.period_year,
          createdCount,
        });
      }
      notify(
        `Tagihan diproses: ${createdCount} baru, ${skippedCount} sudah ada.`,
        createdCount > 0 ? 'success' : 'info'
      );
      return { createdCount, skippedCount };
    },
    [session, students, invoices, getAuthHeaders, refreshLiveData, notify, appendDemoAuditLog]
  );

  const uploadAndLinkFile = useCallback(
    async (params: {
      file: File;
      purpose:
        | 'invoice_proof'
        | 'question_image'
        | 'ticket_attachment'
        | 'material_file'
        | 'asset_photo'
        | 'school_logo';
      entity_id: string;
    }): Promise<string> => {
      const allowed =
        params.purpose === 'material_file'
          ? ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
          : ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowed.includes(params.file.type)) {
        throw new Error(
          params.purpose === 'material_file'
            ? 'Format berkas harus PDF, JPEG, PNG, atau WEBP.'
            : 'Format file harus JPEG, PNG, atau WEBP.'
        );
      }
      if (params.file.size > 2 * 1024 * 1024) {
        throw new Error('Ukuran file maksimum adalah 2 MB.');
      }

      const headers = {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      };

      const signRes = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          purpose: params.purpose,
          entity_id: params.entity_id,
          content_type: params.file.type,
          file_size_bytes: params.file.size,
        }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) {
        throw new Error(signData.error || 'Gagal meminta izin unggah ke R2.');
      }

      const putRes = await fetch(signData.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': params.file.type },
        body: params.file,
      });
      if (!putRes.ok) {
        throw new Error('Gagal mengunggah berkas ke penyimpanan objek.');
      }

      const linkRes = await fetch('/api/upload/link', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          purpose: params.purpose,
          entity_id: params.entity_id,
          object_key: signData.objectKey,
        }),
      });
      const linkData = await linkRes.json();
      if (!linkRes.ok) {
        throw new Error(linkData.error || 'Gagal menautkan lampiran pada server.');
      }

      if (params.purpose === 'invoice_proof') {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === params.entity_id
              ? {
                  ...inv,
                  proof_object_key: signData.objectKey,
                  status: 'pending_verification',
                  rejection_reason: null,
                }
              : inv
          )
        );
      } else if (params.purpose === 'question_image') {
        setCbtQuestions((prev) =>
          prev.map((q) =>
            q.id === params.entity_id ? { ...q, image_key: signData.objectKey } : q
          )
        );
      } else if (params.purpose === 'ticket_attachment') {
        setTicketAttachments((prev) => ({
          ...prev,
          [params.entity_id]: signData.objectKey,
        }));
      } else if (params.purpose === 'material_file') {
        setMaterials((prev) =>
          prev.map((m) =>
            m.id === params.entity_id ? { ...m, file_key: signData.objectKey } : m
          )
        );
      } else if (params.purpose === 'asset_photo') {
        setSchoolAssets((prev) =>
          prev.map((a) =>
            a.id === params.entity_id ? { ...a, photo_key: signData.objectKey } : a
          )
        );
      } else if (params.purpose === 'school_logo') {
        setSchoolSettings((prev) => ({
          ...prev,
          logo_key: signData.objectKey,
          updated_at: new Date().toISOString(),
        }));
      }

      return signData.objectKey as string;
    },
    [getAuthHeaders]
  );

  const verifyInvoice = useCallback(
    async (params: {
      invoiceId: string;
      decision: 'approve' | 'reject';
      rejection_reason?: string;
    }) => {
      const resp = await fetch(`/api/invoices/${params.invoiceId}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          decision: params.decision,
          rejection_reason: params.rejection_reason,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal memverifikasi tagihan.');
      }

      if (data.invoice) {
        setInvoices((prev) =>
          prev.map((inv) => (inv.id === params.invoiceId ? (data.invoice as Invoice) : inv))
        );
      } else {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === params.invoiceId
              ? {
                  ...inv,
                  status: data.status,
                  receipt_code: data.receipt_code,
                  rejection_reason: data.rejection_reason,
                  verified_by: data.verified_by,
                  verified_at: data.verified_at,
                }
              : inv
          )
        );
        appendDemoAuditLog(
          params.decision === 'approve' ? 'VERIFY_INVOICE_PAID' : 'REJECT_INVOICE_PROOF',
          'invoices',
          params.invoiceId,
          { receipt_code: data.receipt_code, rejection_reason: data.rejection_reason }
        );
      }
      notify(
        params.decision === 'approve'
          ? `Pembayaran disetujui. Kode kuitansi: ${data.receipt_code || data.invoice?.receipt_code}`
          : 'Bukti pembayaran ditolak dan dikembalikan ke wali murid.',
        params.decision === 'approve' ? 'success' : 'info'
      );
    },
    [getAuthHeaders, appendDemoAuditLog, notify]
  );

  const createCbtExam = useCallback(
    async (input: {
      title: string;
      class_id: string;
      duration_minutes: number;
      shuffle_questions: boolean;
      max_tab_switches: number;
      starts_at: string | null;
      ends_at: string | null;
    }): Promise<CbtExam> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const { data, error } = await client
            .from('cbt_exams')
            .insert({
              ...input,
              created_by: session.id,
              is_published: false,
            })
            .select()
            .single();
          if (error) throw new Error(error.message);
          const exam = data as CbtExam;
          setCbtExams((prev) => [exam, ...prev]);
          notify('Paket ujian CBT dibuat.', 'success');
          return exam;
        }
      }

      const exam: CbtExam = {
        id: makeUuid(),
        ...input,
        created_by: session.id,
        is_published: false,
      };
      setCbtExams((prev) => [exam, ...prev]);
      appendDemoAuditLog('CREATE_CBT_EXAM', 'cbt_exams', exam.id, { title: exam.title });
      notify('Mode Demo: paket ujian CBT dibuat.', 'success');
      return exam;
    },
    [session, notify, appendDemoAuditLog]
  );

  const updateCbtExam = useCallback(
    async (
      examId: string,
      input: {
        title: string;
        class_id: string;
        duration_minutes: number;
        shuffle_questions: boolean;
        max_tab_switches: number;
        starts_at: string | null;
        ends_at: string | null;
      }
    ) => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch(`/api/cbt/exams/${encodeURIComponent(examId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui paket ujian.');
      }
      setCbtExams((prev) =>
        prev.map((e) => (e.id === examId ? { ...e, ...input } : e))
      );
      if (session.isDemo) {
        appendDemoAuditLog('UPDATE_CBT_EXAM', 'cbt_exams', examId, { title: input.title });
      }
      notify('Paket ujian CBT berhasil diperbarui.', 'success');
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const togglePublishExam = useCallback(
    async (examId: string, is_published: boolean) => {
      if (is_published) {
        const qCount = cbtQuestions.filter((q) => q.exam_id === examId).length;
        if (qCount < 1) {
          throw new Error('Ujian harus memiliki minimal 1 soal sebelum dipublikasikan.');
        }
      }
      if (session && !session.isDemo) {
        const resp = await fetch(`/api/cbt/exams/${encodeURIComponent(examId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ is_published }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui status ujian.');
      }
      setCbtExams((prev) =>
        prev.map((e) => (e.id === examId ? { ...e, is_published } : e))
      );
      notify(
        is_published ? 'Ujian dipublikasikan ke siswa kelas.' : 'Ujian ditarik ke draf.',
        'success'
      );
    },
    [session, cbtQuestions, getAuthHeaders, notify]
  );

  const addCbtQuestion = useCallback(
    async (input: {
      exam_id: string;
      question_text: string;
      options: Record<CbtOptionKey, string>;
      correct_option: CbtOptionKey;
      image_key?: string | null;
      imageFile?: File | null;
    }) => {
      const existingCount = cbtQuestions.filter((q) => q.exam_id === input.exam_id).length;
      let questionId = makeUuid();
      let imageKey: string | null = input.image_key?.trim() || null;

      if (session && !session.isDemo) {
        const resp = await fetch('/api/cbt/questions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            exam_id: input.exam_id,
            question_text: input.question_text,
            options: input.options,
            correct_option: input.correct_option,
            image_key: imageKey,
          }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah soal CBT.');
        questionId = json.data.id;
      }

      if (input.imageFile) {
        imageKey = await uploadAndLinkFile({
          file: input.imageFile,
          purpose: 'question_image',
          entity_id: questionId,
        });
      }

      const created: CbtQuestion = {
        id: questionId,
        exam_id: input.exam_id,
        question_text: input.question_text,
        options: input.options,
        correct_option: input.correct_option,
        image_key: imageKey,
        order_index: existingCount + 1,
      };
      setCbtQuestions((prev) => [...prev, created]);
      notify('Soal CBT ditambahkan.', 'success');
    },
    [session, cbtQuestions, getAuthHeaders, uploadAndLinkFile, notify]
  );

  const addBatchCbtQuestions = useCallback(
    async (input: {
      exam_id: string;
      questions: Array<{
        question_text: string;
        options: Record<CbtOptionKey, string>;
        correct_option: CbtOptionKey;
      }>;
    }) => {
      if (!session || input.questions.length === 0) return;
      const existingCount = cbtQuestions.filter((q) => q.exam_id === input.exam_id).length;

      if (!session.isDemo) {
        const resp = await fetch('/api/cbt/questions/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan draf soal AI ke bank soal.');
        const inserted = (json.data || []) as CbtQuestion[];
        setCbtQuestions((prev) => [...prev, ...inserted]);
        notify(`${inserted.length} soal AI disimpan ke bank soal.`, 'success');
        return;
      }

      const demoInserted: CbtQuestion[] = input.questions.map((q, idx) => ({
        id: makeUuid(),
        exam_id: input.exam_id,
        question_text: q.question_text,
        options: q.options,
        correct_option: q.correct_option,
        image_key: null,
        order_index: existingCount + idx + 1,
      }));
      setCbtQuestions((prev) => [...prev, ...demoInserted]);
      notify(`Mode Demo: ${demoInserted.length} soal AI disimpan ke bank soal.`, 'success');
    },
    [session, cbtQuestions, getAuthHeaders, notify]
  );

  const editCbtQuestion = useCallback(
    async (
      questionId: string,
      input: {
        question_text: string;
        options: Record<CbtOptionKey, string>;
        correct_option: CbtOptionKey;
        image_key?: string | null;
        imageFile?: File | null;
      }
    ) => {
      let imageKey: string | null | undefined =
        input.image_key !== undefined ? input.image_key?.trim() || null : undefined;
      if (session && !session.isDemo) {
        const resp = await fetch(`/api/cbt/questions/${encodeURIComponent(questionId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            question_text: input.question_text,
            options: input.options,
            correct_option: input.correct_option,
            ...(imageKey !== undefined ? { image_key: imageKey } : {}),
          }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui soal CBT.');
      }

      if (input.imageFile) {
        imageKey = await uploadAndLinkFile({
          file: input.imageFile,
          purpose: 'question_image',
          entity_id: questionId,
        });
      }

      setCbtQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId
            ? {
                ...q,
                question_text: input.question_text,
                options: input.options,
                correct_option: input.correct_option,
                ...(imageKey !== undefined ? { image_key: imageKey } : {}),
              }
            : q
        )
      );
      notify('Soal CBT berhasil diperbarui.', 'success');
    },
    [session, getAuthHeaders, uploadAndLinkFile, notify]
  );

  const deleteCbtQuestion = useCallback(
    async (questionId: string) => {
      if (session && !session.isDemo) {
        const resp = await fetch(`/api/cbt/questions/${encodeURIComponent(questionId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus soal CBT.');
      }
      setCbtQuestions((prev) => prev.filter((q) => q.id !== questionId));
      notify('Soal CBT dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const reorderCbtQuestions = useCallback(
    async (examId: string, orderedQuestionIds: string[]) => {
      if (session && !session.isDemo) {
        const resp = await fetch('/api/cbt/questions/reorder', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ exam_id: examId, ordered_question_ids: orderedQuestionIds }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal mengubah urutan soal.');
      }
      const orderMap = new Map<string, number>();
      orderedQuestionIds.forEach((id, idx) => orderMap.set(id, idx + 1));
      setCbtQuestions((prev) =>
        prev.map((q) =>
          q.exam_id === examId && orderMap.has(q.id)
            ? { ...q, order_index: orderMap.get(q.id)! }
            : q
        )
      );
    },
    [session, getAuthHeaders]
  );

  const generateAiQuestions = useCallback(
    async (input: {
      subject: string;
      grade_level: string;
      topic: string;
      source_material?: string;
      question_count: number;
      difficulty: 'mudah' | 'sedang' | 'sulit' | 'campuran';
    }): Promise<{ questions: GeneratedQuestionDraft[]; remaining_quota: number; usedDemoFallback?: boolean }> => {
      try {
        const resp = await fetch('/api/ai/generate-questions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) {
          throw new Error(json.error || 'Gagal membuat draf soal dengan Gemini AI.');
        }
        const rawQuestions = (json.questions || json.data?.questions || []) as Array<{
          question_text: string;
          options: Record<CbtOptionKey, string>;
          correct_option: CbtOptionKey;
          explanation?: string;
        }>;
        const drafts: GeneratedQuestionDraft[] = rawQuestions.map((q) => ({
          id: makeUuid(),
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation || '',
        }));
        return {
          questions: drafts,
          remaining_quota: Number(json.remaining_quota ?? json.data?.remaining_quota ?? 0),
        };
      } catch (err) {
        if (session?.isDemo) {
          const sampleCount = Math.min(Math.max(input.question_count, 3), 5);
          const fallbackDrafts: GeneratedQuestionDraft[] = Array.from(
            { length: sampleCount },
            (_, idx) => ({
              id: makeUuid(),
              question_text: `[Contoh Demo #${idx + 1}] Pada materi ${input.topic} (${input.subject} ${input.grade_level}), manakah konsep yang paling tepat sesuai tingkat kesulitan ${input.difficulty}?`,
              options: {
                A: `Prinsip dasar ${input.topic} bagian ke-${idx + 1}`,
                B: `Penerapan alternatif tanpa syarat batas`,
                C: `Kesimpulan terbalik dari rumus ${input.topic}`,
                D: `Asumsi umum di luar konteks ${input.subject}`,
              },
              correct_option: (['A', 'B', 'C', 'D'] as CbtOptionKey[])[idx % 4],
              explanation: `Contoh draf statis Mode Demo untuk topik ${input.topic}. Silakan sunting pertanyaan & opsi sebelum menyimpan.`,
            })
          );
          notify(
            'Mode Demo: Gemini AI tidak aktif di env preview, menampilkan contoh draf soal statis untuk pengujian.',
            'info'
          );
          return {
            questions: fallbackDrafts,
            remaining_quota: 2,
            usedDemoFallback: true,
          };
        }
        throw err;
      }
    },
    [session?.isDemo, getAuthHeaders, notify]
  );

  const resetCbtAttempt = useCallback(
    async (examId: string, attemptId: string) => {
      const resp = await fetch(
        `/api/cbt/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/reset`,
        {
          method: 'POST',
          headers: getAuthHeaders(),
        }
      );
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal mereset pengerjaan CBT siswa.');
      }
      setCbtAnswers((prev) => prev.filter((a) => a.attempt_id !== attemptId));
      const exam = cbtExams.find((e) => e.id === examId);
      const now = new Date();
      const freshDeadline = new Date(
        now.getTime() + (exam?.duration_minutes || 30) * 60 * 1000
      );
      const serverAttempt = (json.data?.attempt || json.attempt) as CbtAttempt | undefined;

      setCbtAttempts((prev) =>
        prev.map((a) =>
          a.id === attemptId
            ? serverAttempt ?? {
                ...a,
                started_at: now.toISOString(),
                deadline_at: freshDeadline.toISOString(),
                submitted_at: null,
                score: null,
                tab_switch_count: 0,
                is_terminated: false,
              }
            : a
        )
      );
      appendDemoAuditLog('RESET_CBT_ATTEMPT', 'cbt_attempts', attemptId, { exam_id: examId });
      notify('Pengerjaan CBT siswa direset. Siswa dapat mengulang ujian dari awal.', 'success');
    },
    [cbtExams, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const startCbtAttempt = useCallback(
    async (exam: CbtExam, studentId: string): Promise<CbtAttempt> => {
      const existing = cbtAttempts.find(
        (a) => a.exam_id === exam.id && a.student_id === studentId
      );
      if (existing) return existing;

      const resp = await fetch('/api/cbt/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          exam_id: exam.id,
          duration_minutes: exam.duration_minutes,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal memulai ujian.');
      }

      const created: CbtAttempt = data.attempt || {
        id: makeUuid(),
        exam_id: exam.id,
        student_id: studentId,
        started_at: data.started_at,
        deadline_at: data.deadline_at,
        submitted_at: null,
        score: null,
        tab_switch_count: 0,
        is_terminated: false,
      };

      setCbtAttempts((prev) => [...prev, created]);
      return created;
    },
    [cbtAttempts, getAuthHeaders]
  );

  const saveCbtAnswer = useCallback(
    async (params: {
      attemptId: string;
      questionId: string;
      selected_option: CbtOptionKey;
    }) => {
      if (session && !session.isDemo) {
        try {
          const client = createBrowserClient();
          if (client) {
            const { error } = await client.from('cbt_answers').upsert(
              {
                attempt_id: params.attemptId,
                question_id: params.questionId,
                selected_option: params.selected_option,
              },
              { onConflict: 'attempt_id,question_id' }
            );
            if (error) {
              notify(`Gagal menyimpan jawaban ke server: ${error.message}`, 'error');
            }
          }
        } catch (err) {
          notify(
            err instanceof Error ? err.message : 'Koneksi gagal saat menyimpan jawaban.',
            'error'
          );
        }
      }

      setCbtAnswers((prev) => {
        const idx = prev.findIndex(
          (a) => a.attempt_id === params.attemptId && a.question_id === params.questionId
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], selected_option: params.selected_option };
          return next;
        }
        return [
          ...prev,
          {
            id: makeUuid(),
            attempt_id: params.attemptId,
            question_id: params.questionId,
            selected_option: params.selected_option,
            is_correct: null,
          },
        ];
      });
    },
    [session, notify]
  );

  const recordTabSwitch = useCallback(
    async (attempt: CbtAttempt, maxTabSwitches: number): Promise<CbtAttempt> => {
      try {
        const resp = await fetch(`/api/cbt/${attempt.id}/event`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            event: 'TAB_SWITCH',
            current_count: attempt.tab_switch_count,
            max_tab_switches: maxTabSwitches,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          return attempt;
        }

        const updated: CbtAttempt = {
          ...attempt,
          tab_switch_count: data.tab_switch_count,
          is_terminated: data.is_terminated,
          submitted_at: data.submitted_at || attempt.submitted_at,
        };
        setCbtAttempts((prev) =>
          prev.map((a) => (a.id === attempt.id ? updated : a))
        );
        return updated;
      } catch {
        return attempt;
      }
    },
    [getAuthHeaders]
  );

  const submitCbtAttempt = useCallback(
    async (attempt: CbtAttempt): Promise<CbtAttempt> => {
      const resp = await fetch(`/api/cbt/${attempt.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          deadline_at: attempt.deadline_at,
          is_terminated: attempt.is_terminated,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal mengumpulkan ujian.');
      }

      if (data.attempt) {
        setCbtAttempts((prev) =>
          prev.map((a) => (a.id === attempt.id ? (data.attempt as CbtAttempt) : a))
        );
        return data.attempt as CbtAttempt;
      }

      // Compute auto-grading in demo state using exam questions & answers
      const examQuestions = cbtQuestions.filter((q) => q.exam_id === attempt.exam_id);
      const attemptAnswers = cbtAnswers.filter((a) => a.attempt_id === attempt.id);
      let correctCount = 0;

      const updatedAnswers = cbtAnswers.map((ans) => {
        if (ans.attempt_id !== attempt.id) return ans;
        const q = examQuestions.find((item) => item.id === ans.question_id);
        const isCorrect = Boolean(q && ans.selected_option === q.correct_option);
        if (isCorrect) correctCount += 1;
        return { ...ans, is_correct: isCorrect };
      });
      setCbtAnswers(updatedAnswers);

      // Handle edge case where answer wasn't clicked
      if (attemptAnswers.length === 0) correctCount = 0;
      const score =
        examQuestions.length > 0
          ? Number(((correctCount / examQuestions.length) * 100).toFixed(2))
          : 0;

      const gradedAttempt: CbtAttempt = {
        ...attempt,
        submitted_at: data.submitted_at,
        score,
      };
      setCbtAttempts((prev) =>
        prev.map((a) => (a.id === attempt.id ? gradedAttempt : a))
      );
      notify(`Ujian selesai dikumpulkan. Skor Anda: ${score}`, 'success');
      return gradedAttempt;
    },
    [getAuthHeaders, cbtQuestions, cbtAnswers, notify]
  );

  const submitServiceTicket = useCallback(
    async (input: {
      ticket_type: TicketType;
      title: string;
      description: string;
      is_anonymous: boolean;
      turnstile_token?: string;
      attachmentFile?: File | null;
    }): Promise<ServiceTicket> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');

      let createdTicket: ServiceTicket;

      if (input.ticket_type === 'konseling' && input.is_anonymous) {
        const resp = await fetch('/api/tickets/anonymous', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            title: input.title,
            description: input.description,
            turnstile_token: input.turnstile_token || '',
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Gagal mengirim tiket konseling anonim.');
        }
        createdTicket = data.ticket as ServiceTicket;
      } else {
        const ticketId = makeUuid();
        if (!session.isDemo) {
          const client = createBrowserClient();
          if (client) {
            const { data, error } = await client
              .from('service_tickets')
              .insert({
                ticket_type: input.ticket_type,
                submitted_by: session.id,
                is_anonymous: false,
                title: input.title,
                description: input.description,
                status: 'open',
              })
              .select()
              .single();
            if (error) throw new Error(error.message);
            createdTicket = data as ServiceTicket;
          } else {
            throw new Error('Koneksi database tidak tersedia.');
          }
        } else {
          createdTicket = {
            id: ticketId,
            ticket_type: input.ticket_type,
            submitted_by: session.id,
            is_anonymous: false,
            title: input.title,
            description: input.description,
            urgency: 'normal',
            ai_summary: null,
            ai_fallback_used: false,
            status: 'open',
            assigned_to: null,
            internal_note: null,
            rejection_reason: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
        }

        // Trigger server-side Gemini triage (with rule-based fallback)
        const triageResp = await fetch('/api/tickets/triage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            ticket_id: createdTicket.id,
            title: createdTicket.title,
            description: createdTicket.description,
            ticket_type: createdTicket.ticket_type,
          }),
        });
        if (triageResp.ok) {
          const triageData = await triageResp.json();
          createdTicket = {
            ...createdTicket,
            urgency: triageData.urgency,
            ai_summary: triageData.ai_summary,
            ai_fallback_used: Boolean(triageData.ai_fallback_used),
          };
        }
      }

      if (input.attachmentFile) {
        await uploadAndLinkFile({
          file: input.attachmentFile,
          purpose: 'ticket_attachment',
          entity_id: createdTicket.id,
        });
      }

      setTickets((prev) => [createdTicket, ...prev]);
      notify(
        `Tiket dikirim & diklasifikasikan sebagai ${createdTicket.urgency.toUpperCase()}.`,
        'success'
      );
      return createdTicket;
    },
    [session, getAuthHeaders, uploadAndLinkFile, notify]
  );

  const updateTicketByStaff = useCallback(
    async (input: {
      ticketId: string;
      status: TicketStatus;
      urgency?: TicketUrgency;
      internal_note?: string | null;
      rejection_reason?: string | null;
    }) => {
      if (input.status === 'rejected' && (!input.rejection_reason || !input.rejection_reason.trim())) {
        throw new Error('Alasan penolakan wajib diisi.');
      }

      const nowIso = new Date().toISOString();
      if (session && !session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const patch: Record<string, unknown> = {
            status: input.status,
            assigned_to: session.id,
            updated_at: nowIso,
          };
          if (input.urgency) patch.urgency = input.urgency;
          if (input.internal_note !== undefined) patch.internal_note = input.internal_note;
          if (input.rejection_reason !== undefined) {
            patch.rejection_reason = input.rejection_reason;
          }
          const { error } = await client
            .from('service_tickets')
            .update(patch)
            .eq('id', input.ticketId);
          if (error) throw new Error(error.message);
        }
      }

      setTickets((prev) =>
        prev.map((t) =>
          t.id === input.ticketId
            ? {
                ...t,
                status: input.status,
                urgency: input.urgency ?? t.urgency,
                internal_note:
                  input.internal_note !== undefined ? input.internal_note : t.internal_note,
                rejection_reason:
                  input.rejection_reason !== undefined
                    ? input.rejection_reason
                    : t.rejection_reason,
                assigned_to: session?.id ?? t.assigned_to,
                updated_at: nowIso,
              }
            : t
        )
      );
      appendDemoAuditLog('UPDATE_TICKET', 'service_tickets', input.ticketId, {
        status: input.status,
        urgency: input.urgency,
      });
      notify('Status tiket berhasil diperbarui.', 'success');
    },
    [session, appendDemoAuditLog, notify]
  );

  const addTicketReply = useCallback(
    async (input: {
      ticketId: string;
      message: string;
      is_internal: boolean;
    }): Promise<ServiceTicketReply> => {
      const resp = await fetch(`/api/tickets/${encodeURIComponent(input.ticketId)}/replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          message: input.message,
          is_internal: input.is_internal,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal mengirim balasan tiket.');
      }
      const created = json.data as ServiceTicketReply;
      setTicketReplies((prev) => [...prev, created]);
      notify(
        created.is_internal ? 'Catatan internal ditambahkan.' : 'Balasan tiket dikirim.',
        'success'
      );
      return created;
    },
    [getAuthHeaders, notify]
  );

  const generateWeeklyBriefing = useCallback(
    async (weekStart: string, weekEnd: string): Promise<AiBriefing> => {
      const weekAtt = attendances.filter(
        (a) => a.date >= weekStart && a.date <= weekEnd
      );
      const sourceAtt = weekAtt.length > 0 ? weekAtt : attendances;
      const hadirCount = sourceAtt.filter((a) => a.status === 'hadir').length;
      const attendanceRate =
        sourceAtt.length > 0 ? Math.round((hadirCount / sourceAtt.length) * 100) : 0;

      const openTickets = tickets.filter(
        (t) => t.status === 'open' || t.status === 'in_progress'
      );

      const resp = await fetch('/api/ai/briefing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          week_start: weekStart,
          week_end: weekEnd,
          metrics: {
            attendance_rate_pct: attendanceRate,
            total_attendance_records: sourceAtt.length,
            invoices_paid: invoices.filter((i) => i.status === 'paid').length,
            invoices_unpaid: invoices.filter(
              (i) => i.status === 'unpaid' || i.status === 'rejected'
            ).length,
            invoices_pending: invoices.filter(
              (i) => i.status === 'pending_verification'
            ).length,
            tickets_darurat: openTickets.filter((t) => t.urgency === 'darurat').length,
            tickets_penting: openTickets.filter((t) => t.urgency === 'penting').length,
            tickets_normal: openTickets.filter((t) => t.urgency === 'normal').length,
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal menghasilkan AI Weekly Briefing.');
      }

      const briefing = data.briefing as AiBriefing;
      setBriefings((prev) => [briefing, ...prev]);
      notify('AI Weekly Briefing berhasil dibuat.', 'success');
      return briefing;
    },
    [attendances, tickets, invoices, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Modul 2B — Jadwal Pelajaran CRUD (with Demo Overlap Check)
  // --------------------------------------------------------------------------
  const toScheduleMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map((n) => Number(n));
    return (h || 0) * 60 + (m || 0);
  };

  const checkScheduleOverlapDemo = useCallback(
    (
      input: {
        class_id: string;
        day_of_week: number;
        start_time: string;
        end_time: string;
        teacher_id: string | null;
      },
      ignoreId?: string
    ) => {
      const sMin = toScheduleMinutes(input.start_time);
      const eMin = toScheduleMinutes(input.end_time);
      if (eMin <= sMin) {
        throw new Error('Jam selesai harus lebih besar dari jam mulai.');
      }
      for (const row of schedules) {
        if (ignoreId && row.id === ignoreId) continue;
        if (row.day_of_week !== input.day_of_week) continue;
        const rStart = toScheduleMinutes(row.start_time);
        const rEnd = toScheduleMinutes(row.end_time);
        if (!(sMin < rEnd && eMin > rStart)) continue;
        if (row.class_id === input.class_id) {
          throw new Error(
            `Bentrok jadwal kelas: sudah ada ${row.subject} (${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}).`
          );
        }
        if (input.teacher_id && row.teacher_id === input.teacher_id) {
          throw new Error(
            `Bentrok jadwal guru: guru pengampu sudah mengajar ${row.subject} (${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}).`
          );
        }
      }
    },
    [schedules]
  );

  const createSchedule = useCallback(
    async (input: {
      class_id: string;
      subject: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
      teacher_id: string | null;
      room: string | null;
    }): Promise<Schedule> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/schedules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah jadwal pelajaran.');
        const created = json.data as Schedule;
        setSchedules((prev) => [...prev, created]);
        notify('Jadwal pelajaran berhasil ditambahkan.', 'success');
        return created;
      }
      checkScheduleOverlapDemo(input);
      const created: Schedule = {
        id: makeUuid(),
        ...input,
        start_time: input.start_time.slice(0, 5),
        end_time: input.end_time.slice(0, 5),
        created_at: new Date().toISOString(),
      };
      setSchedules((prev) => [...prev, created]);
      appendDemoAuditLog('CREATE_SCHEDULE', 'schedules', created.id, { subject: created.subject });
      notify('Mode Demo: jadwal pelajaran ditambahkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, checkScheduleOverlapDemo, appendDemoAuditLog, notify]
  );

  const updateSchedule = useCallback(
    async (
      scheduleId: string,
      input: {
        class_id: string;
        subject: string;
        day_of_week: number;
        start_time: string;
        end_time: string;
        teacher_id: string | null;
        room: string | null;
      }
    ): Promise<Schedule> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch(`/api/schedules/${encodeURIComponent(scheduleId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui jadwal pelajaran.');
        const updated = json.data as Schedule;
        setSchedules((prev) => prev.map((s) => (s.id === scheduleId ? updated : s)));
        notify('Jadwal pelajaran diperbarui.', 'success');
        return updated;
      }
      checkScheduleOverlapDemo(input, scheduleId);
      let updatedRow: Schedule | null = null;
      setSchedules((prev) =>
        prev.map((s) => {
          if (s.id !== scheduleId) return s;
          updatedRow = {
            ...s,
            ...input,
            start_time: input.start_time.slice(0, 5),
            end_time: input.end_time.slice(0, 5),
          };
          return updatedRow;
        })
      );
      appendDemoAuditLog('UPDATE_SCHEDULE', 'schedules', scheduleId, { subject: input.subject });
      notify('Mode Demo: jadwal pelajaran diperbarui.', 'success');
      return (
        updatedRow ?? {
          id: scheduleId,
          ...input,
          created_at: new Date().toISOString(),
        }
      );
    },
    [session, getAuthHeaders, checkScheduleOverlapDemo, appendDemoAuditLog, notify]
  );

  const deleteSchedule = useCallback(
    async (scheduleId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/schedules/${encodeURIComponent(scheduleId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus jadwal.');
      }
      setSchedules((prev) => prev.filter((s) => s.id !== scheduleId));
      if (session.isDemo) {
        appendDemoAuditLog('DELETE_SCHEDULE', 'schedules', scheduleId, null);
      }
      notify('Slot jadwal dihapus.', 'info');
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  // --------------------------------------------------------------------------
  // Modul 2D — E-Materi & Tugas Kelas CRUD
  // --------------------------------------------------------------------------
  const createMaterial = useCallback(
    async (input: {
      class_id: string;
      subject: string;
      title: string;
      description?: string | null;
      link_url?: string | null;
      file?: File | null;
    }): Promise<Material> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      let created: Material;
      if (!session.isDemo) {
        const resp = await fetch('/api/materials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            class_id: input.class_id,
            subject: input.subject,
            title: input.title,
            description: input.description ?? null,
            link_url: input.link_url || null,
          }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan materi.');
        created = json.data as Material;
      } else {
        created = {
          id: makeUuid(),
          class_id: input.class_id,
          subject: input.subject,
          title: input.title,
          description: input.description ?? null,
          link_url: input.link_url || null,
          file_key: null,
          created_by: session.id,
          created_at: new Date().toISOString(),
        };
      }

      setMaterials((prev) => [created, ...prev]);

      if (input.file) {
        const fileKey = await uploadAndLinkFile({
          file: input.file,
          purpose: 'material_file',
          entity_id: created.id,
        });
        created = { ...created, file_key: fileKey };
      }

      if (session.isDemo) {
        appendDemoAuditLog('CREATE_MATERIAL', 'materials', created.id, { title: created.title });
      }
      notify('Materi ajar berhasil ditambahkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, uploadAndLinkFile, appendDemoAuditLog, notify]
  );

  const updateMaterial = useCallback(
    async (
      materialId: string,
      input: {
        class_id: string;
        subject: string;
        title: string;
        description?: string | null;
        link_url?: string | null;
        file?: File | null;
      }
    ): Promise<Material> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      let updated: Material | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/materials/${encodeURIComponent(materialId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            class_id: input.class_id,
            subject: input.subject,
            title: input.title,
            description: input.description ?? null,
            link_url: input.link_url || null,
          }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui materi.');
        updated = json.data as Material;
      }

      setMaterials((prev) =>
        prev.map((m) =>
          m.id === materialId
            ? updated ?? {
                ...m,
                class_id: input.class_id,
                subject: input.subject,
                title: input.title,
                description: input.description ?? null,
                link_url: input.link_url || null,
              }
            : m
        )
      );

      if (input.file) {
        const fileKey = await uploadAndLinkFile({
          file: input.file,
          purpose: 'material_file',
          entity_id: materialId,
        });
        if (updated) updated = { ...updated, file_key: fileKey };
      }

      notify('Materi ajar berhasil diperbarui.', 'success');
      return (
        updated ??
        materials.find((m) => m.id === materialId) ?? {
          id: materialId,
          class_id: input.class_id,
          subject: input.subject,
          title: input.title,
          description: input.description ?? null,
          link_url: input.link_url || null,
          file_key: null,
          created_by: session.id,
          created_at: new Date().toISOString(),
        }
      );
    },
    [session, getAuthHeaders, uploadAndLinkFile, materials, notify]
  );

  const deleteMaterial = useCallback(
    async (materialId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/materials/${encodeURIComponent(materialId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus materi.');
      }
      setMaterials((prev) => prev.filter((m) => m.id !== materialId));
      setAssignments((prev) => prev.filter((a) => a.material_id !== materialId));
      notify('Materi ajar dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const createAssignment = useCallback(
    async (input: {
      material_id?: string | null;
      class_id: string;
      subject: string;
      title: string;
      instructions: string;
      due_date?: string | null;
    }): Promise<Assignment> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/assignments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal membuat tugas kelas.');
        const created = json.data as Assignment;
        setAssignments((prev) => [created, ...prev]);
        notify('Tugas kelas berhasil dipublikasikan.', 'success');
        return created;
      }
      const created: Assignment = {
        id: makeUuid(),
        material_id: input.material_id ?? null,
        class_id: input.class_id,
        subject: input.subject,
        title: input.title,
        instructions: input.instructions,
        due_date: input.due_date ?? null,
        created_by: session.id,
        created_at: new Date().toISOString(),
      };
      setAssignments((prev) => [created, ...prev]);
      appendDemoAuditLog('CREATE_ASSIGNMENT', 'assignments', created.id, { title: created.title });
      notify('Mode Demo: tugas kelas dipublikasikan.', 'success');
      return created;
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const deleteAssignment = useCallback(
    async (assignmentId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/assignments/${encodeURIComponent(assignmentId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus tugas.');
      }
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      setAssignmentSubmissions((prev) => prev.filter((s) => s.assignment_id !== assignmentId));
      notify('Tugas kelas dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const submitAssignment = useCallback(
    async (assignmentId: string, note?: string): Promise<AssignmentSubmission> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const resp = await fetch(`/api/assignments/${encodeURIComponent(assignmentId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ note: note?.trim() || undefined }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menandai pengumpulan tugas.');
      const saved = json.data as AssignmentSubmission;
      setAssignmentSubmissions((prev) => {
        const idx = prev.findIndex(
          (s) => s.assignment_id === saved.assignment_id && s.student_id === saved.student_id
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      notify('Tugas berhasil ditandai selesai dikumpulkan.', 'success');
      return saved;
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Modul 5C — Pengumuman Sekolah CRUD
  // --------------------------------------------------------------------------
  const createAnnouncement = useCallback(
    async (input: {
      title: string;
      content: string;
      target_roles: UserRole[];
      is_active: boolean;
    }): Promise<Announcement> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/announcements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menerbitkan pengumuman.');
        const created = json.data as Announcement;
        setAnnouncements((prev) => [created, ...prev]);
        notify('Pengumuman sekolah berhasil diterbitkan.', 'success');
        return created;
      }
      const created: Announcement = {
        id: makeUuid(),
        ...input,
        published_by: session.id,
        created_at: new Date().toISOString(),
      };
      setAnnouncements((prev) => [created, ...prev]);
      appendDemoAuditLog('CREATE_ANNOUNCEMENT', 'announcements', created.id, { title: created.title });
      notify('Mode Demo: pengumuman sekolah diterbitkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const updateAnnouncement = useCallback(
    async (
      announcementId: string,
      input: {
        title?: string;
        content?: string;
        target_roles?: UserRole[];
        is_active?: boolean;
      }
    ): Promise<Announcement> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      let updated: Announcement | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui pengumuman.');
        updated = json.data as Announcement;
      }
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === announcementId ? updated ?? { ...a, ...input } : a))
      );
      notify('Pengumuman diperbarui.', 'success');
      return (
        updated ??
        announcements.find((a) => a.id === announcementId) ?? {
          id: announcementId,
          title: input.title || '',
          content: input.content || '',
          target_roles: input.target_roles || [],
          is_active: input.is_active ?? true,
          published_by: session.id,
          created_at: new Date().toISOString(),
        }
      );
    },
    [session, getAuthHeaders, announcements, notify]
  );

  const deleteAnnouncement = useCallback(
    async (announcementId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus pengumuman.');
      }
      setAnnouncements((prev) => prev.filter((a) => a.id !== announcementId));
      notify('Pengumuman dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 3 — Perpustakaan Digital
  // --------------------------------------------------------------------------
  const createLibraryBook = useCallback(
    async (input: {
      title: string;
      author?: string | null;
      isbn?: string | null;
      category?: string | null;
      total_copies: number;
      available_copies?: number;
    }): Promise<LibraryBook> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const available =
        input.available_copies !== undefined
          ? Math.min(input.available_copies, input.total_copies)
          : input.total_copies;
      if (!session.isDemo) {
        const resp = await fetch('/api/library/books', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ ...input, available_copies: available }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah buku.');
        const created = json.data as LibraryBook;
        setLibraryBooks((prev) => [created, ...prev]);
        notify('Judul buku baru ditambahkan ke katalog.', 'success');
        return created;
      }
      const created: LibraryBook = {
        id: makeUuid(),
        title: input.title,
        author: input.author ?? null,
        isbn: input.isbn ?? null,
        category: input.category ?? null,
        total_copies: input.total_copies,
        available_copies: available,
        cover_key: null,
        created_at: new Date().toISOString(),
      };
      setLibraryBooks((prev) => [created, ...prev]);
      appendDemoAuditLog('CREATE_BOOK', 'library_books', created.id, { title: created.title });
      notify('Mode Demo: buku ditambahkan ke katalog.', 'success');
      return created;
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const updateLibraryBook = useCallback(
    async (
      bookId: string,
      input: Partial<{
        title: string;
        author: string | null;
        isbn: string | null;
        category: string | null;
        total_copies: number;
        available_copies: number;
      }>
    ) => {
      if (!session) return;
      let updated: LibraryBook | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui data buku.');
        updated = json.data as LibraryBook;
      }
      setLibraryBooks((prev) =>
        prev.map((b) => (b.id === bookId ? updated ?? { ...b, ...input } : b))
      );
      notify('Data buku diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify]
  );

  const deleteLibraryBook = useCallback(
    async (bookId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/library/books/${encodeURIComponent(bookId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus buku.');
      }
      setLibraryBooks((prev) => prev.filter((b) => b.id !== bookId));
      notify('Buku dihapus dari katalog.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const borrowLibraryBook = useCallback(
    async (input: {
      book_id: string;
      student_id: string;
      due_at: string;
      borrowed_at?: string;
    }): Promise<LibraryLoan> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const book = libraryBooks.find((b) => b.id === input.book_id);
      if (!book || book.available_copies < 1) {
        throw new Error('Stok buku tersedia sedang habis.');
      }
      if (!session.isDemo) {
        const resp = await fetch('/api/library/loans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal mencatat peminjaman buku.');
        const loan = json.data as LibraryLoan;
        setLibraryLoans((prev) => [loan, ...prev]);
        setLibraryBooks((prev) =>
          prev.map((b) =>
            b.id === input.book_id
              ? { ...b, available_copies: Math.max(0, b.available_copies - 1) }
              : b
          )
        );
        notify('Peminjaman buku berhasil dicatat.', 'success');
        return loan;
      }
      const loan: LibraryLoan = {
        id: makeUuid(),
        book_id: input.book_id,
        student_id: input.student_id,
        borrowed_at: input.borrowed_at || getTodayWIBIso(),
        due_at: input.due_at,
        returned_at: null,
        fine_amount: 0,
        status: 'borrowed',
        handled_by: session.id,
        created_at: new Date().toISOString(),
      };
      setLibraryLoans((prev) => [loan, ...prev]);
      setLibraryBooks((prev) =>
        prev.map((b) =>
          b.id === input.book_id
            ? { ...b, available_copies: Math.max(0, b.available_copies - 1) }
            : b
        )
      );
      appendDemoAuditLog('BORROW_BOOK', 'library_loans', loan.id, input);
      notify('Mode Demo: peminjaman buku berhasil dicatat.', 'success');
      return loan;
    },
    [session, libraryBooks, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const returnLibraryBook = useCallback(
    async (loanId: string, returnedAt?: string): Promise<LibraryLoan> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const targetLoan = libraryLoans.find((l) => l.id === loanId);
      if (!targetLoan) throw new Error('Data peminjaman tidak ditemukan.');
      const retDate = returnedAt || getTodayWIBIso();

      if (!session.isDemo) {
        const resp = await fetch(`/api/library/loans/${encodeURIComponent(loanId)}/return`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ returned_at: retDate }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memproses pengembalian.');
        const updated = json.data as LibraryLoan;
        setLibraryLoans((prev) => prev.map((l) => (l.id === loanId ? updated : l)));
        setLibraryBooks((prev) =>
          prev.map((b) =>
            b.id === updated.book_id
              ? { ...b, available_copies: Math.min(b.total_copies, b.available_copies + 1) }
              : b
          )
        );
        notify(
          updated.fine_amount > 0
            ? `Buku dikembalikan. Denda keterlambatan: Rp${updated.fine_amount.toLocaleString('id-ID')}.`
            : 'Buku berhasil dikembalikan tepat waktu.',
          'success'
        );
        return updated;
      }

      const lateDays = Math.max(
        0,
        Math.floor(
          (new Date(`${retDate}T00:00:00Z`).getTime() -
            new Date(`${targetLoan.due_at}T00:00:00Z`).getTime()) /
            86400000
        )
      );
      const fine = lateDays * 1000;
      const updated: LibraryLoan = {
        ...targetLoan,
        returned_at: retDate,
        fine_amount: fine,
        status: 'returned',
        handled_by: session.id,
      };
      setLibraryLoans((prev) => prev.map((l) => (l.id === loanId ? updated : l)));
      setLibraryBooks((prev) =>
        prev.map((b) =>
          b.id === targetLoan.book_id
            ? { ...b, available_copies: Math.min(b.total_copies, b.available_copies + 1) }
            : b
        )
      );
      appendDemoAuditLog('RETURN_BOOK', 'library_loans', loanId, { fine_amount: fine });
      notify(
        fine > 0
          ? `Mode Demo: buku dikembalikan. Denda keterlambatan Rp${fine.toLocaleString('id-ID')}.`
          : 'Mode Demo: buku berhasil dikembalikan.',
        'success'
      );
      return updated;
    },
    [session, libraryLoans, getAuthHeaders, appendDemoAuditLog, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 4 — Ekstrakurikuler
  // --------------------------------------------------------------------------
  const createExtracurricular = useCallback(
    async (input: {
      name: string;
      description?: string | null;
      schedule_day?: number | null;
      schedule_time?: string | null;
      coach_id?: string | null;
      capacity?: number | null;
      is_active?: boolean;
    }): Promise<Extracurricular> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/extracurriculars', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah ekstrakurikuler.');
        const created = json.data as Extracurricular;
        setExtracurriculars((prev) => [...prev, created]);
        notify('Ekstrakurikuler baru ditambahkan.', 'success');
        return created;
      }
      const created: Extracurricular = {
        id: makeUuid(),
        name: input.name,
        description: input.description ?? null,
        schedule_day: input.schedule_day ?? null,
        schedule_time: input.schedule_time ?? null,
        coach_id: input.coach_id ?? null,
        capacity: input.capacity ?? null,
        is_active: input.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      setExtracurriculars((prev) => [...prev, created]);
      notify('Mode Demo: ekstrakurikuler ditambahkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, notify]
  );

  const updateExtracurricular = useCallback(
    async (
      id: string,
      input: Partial<{
        name: string;
        description: string | null;
        schedule_day: number | null;
        schedule_time: string | null;
        coach_id: string | null;
        capacity: number | null;
        is_active: boolean;
      }>
    ) => {
      if (!session) return;
      let updated: Extracurricular | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/extracurriculars/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui ekstrakurikuler.');
        updated = json.data as Extracurricular;
      }
      setExtracurriculars((prev) =>
        prev.map((e) => (e.id === id ? updated ?? { ...e, ...input } : e))
      );
      notify('Data ekstrakurikuler diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify]
  );

  const deleteExtracurricular = useCallback(
    async (id: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/extracurriculars/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus ekstrakurikuler.');
      }
      setExtracurriculars((prev) => prev.filter((e) => e.id !== id));
      setExtracurricularMembers((prev) => prev.filter((m) => m.extracurricular_id !== id));
      notify('Ekstrakurikuler dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const joinExtracurricular = useCallback(
    async (extracurricularId: string): Promise<ExtracurricularMember> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const targetEkskul = extracurriculars.find((e) => e.id === extracurricularId);
      const activeCount = extracurricularMembers.filter(
        (m) => m.extracurricular_id === extracurricularId && m.status === 'active'
      ).length;
      if (targetEkskul?.capacity && activeCount >= targetEkskul.capacity) {
        throw new Error('Kuota peserta ekstrakurikuler sudah penuh.');
      }
      if (!session.isDemo) {
        const resp = await fetch(
          `/api/extracurriculars/${encodeURIComponent(extracurricularId)}/join`,
          {
            method: 'POST',
            headers: getAuthHeaders(),
          }
        );
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal mendaftar ekstrakurikuler.');
        const member = json.data as ExtracurricularMember;
        setExtracurricularMembers((prev) => [
          ...prev.filter(
            (m) =>
              !(m.extracurricular_id === member.extracurricular_id && m.student_id === member.student_id)
          ),
          member,
        ]);
        notify(`Berhasil mendaftar ${targetEkskul?.name || 'ekstrakurikuler'}.`, 'success');
        return member;
      }
      const stu = students.find((s) => s.profile_id === session.id);
      if (!stu) throw new Error('Data siswa tidak ditemukan.');
      const member: ExtracurricularMember = {
        id: makeUuid(),
        extracurricular_id: extracurricularId,
        student_id: stu.id,
        status: 'active',
        joined_at: new Date().toISOString(),
      };
      setExtracurricularMembers((prev) => [
        ...prev.filter(
          (m) => !(m.extracurricular_id === extracurricularId && m.student_id === stu.id)
        ),
        member,
      ]);
      notify(`Mode Demo: terdaftar di ${targetEkskul?.name || 'ekstrakurikuler'}.`, 'success');
      return member;
    },
    [session, extracurriculars, extracurricularMembers, students, getAuthHeaders, notify]
  );

  const leaveExtracurricular = useCallback(
    async (extracurricularId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(
          `/api/extracurriculars/${encodeURIComponent(extracurricularId)}/leave`,
          {
            method: 'DELETE',
            headers: getAuthHeaders(),
          }
        );
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal keluar dari ekstrakurikuler.');
      }
      const stu = students.find((s) => s.profile_id === session.id);
      if (stu) {
        setExtracurricularMembers((prev) =>
          prev.filter(
            (m) => !(m.extracurricular_id === extracurricularId && m.student_id === stu.id)
          )
        );
      }
      notify('Keanggotaan ekstrakurikuler dibatalkan.', 'info');
    },
    [session, students, getAuthHeaders, notify]
  );

  const upsertExtracurricularAttendance = useCallback(
    async (
      extracurricularId: string,
      date: string,
      records: Array<{ member_id: string; status: AttendanceStatus }>
    ) => {
      if (!session || records.length === 0) return;
      if (!session.isDemo) {
        const resp = await fetch(
          `/api/extracurriculars/${encodeURIComponent(extracurricularId)}/attendance`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
            body: JSON.stringify({ date, records }),
          }
        );
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan presensi ekskul.');
        const saved = (json.data || []) as ExtracurricularAttendance[];
        setExtracurricularAttendances((prev) => {
          const next = [...prev];
          for (const row of saved) {
            const idx = next.findIndex(
              (a) => a.member_id === row.member_id && a.date === row.date
            );
            if (idx >= 0) next[idx] = row;
            else next.unshift(row);
          }
          return next;
        });
        notify('Presensi ekstrakurikuler disimpan.', 'success');
        return;
      }
      setExtracurricularAttendances((prev) => {
        const next = [...prev];
        for (const rec of records) {
          const idx = next.findIndex((a) => a.member_id === rec.member_id && a.date === date);
          if (idx >= 0) {
            next[idx] = { ...next[idx], status: rec.status, recorded_by: session.id };
          } else {
            next.unshift({
              id: makeUuid(),
              member_id: rec.member_id,
              date,
              status: rec.status,
              recorded_by: session.id,
            });
          }
        }
        return next;
      });
      notify('Mode Demo: presensi ekstrakurikuler disimpan.', 'success');
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 5 — Manajemen Aset Sarpras
  // --------------------------------------------------------------------------
  const createSchoolAsset = useCallback(
    async (input: {
      name: string;
      category?: string | null;
      code?: string | null;
      location?: string | null;
      condition: AssetCondition;
      quantity: number;
      purchase_date?: string | null;
      purchase_price?: number | null;
      notes?: string | null;
      photoFile?: File | null;
    }): Promise<SchoolAsset> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const payload = {
        name: input.name,
        category: input.category ?? null,
        code: input.code ?? null,
        location: input.location ?? null,
        condition: input.condition,
        quantity: input.quantity,
        purchase_date: input.purchase_date ?? null,
        purchase_price: input.purchase_price ?? null,
        notes: input.notes ?? null,
      };
      let created: SchoolAsset;
      if (!session.isDemo) {
        const resp = await fetch('/api/assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(payload),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah aset sarpras.');
        created = json.data as SchoolAsset;
      } else {
        created = {
          id: makeUuid(),
          ...payload,
          photo_key: null,
          created_at: new Date().toISOString(),
        };
      }
      setSchoolAssets((prev) => [created, ...prev]);
      if (input.photoFile) {
        const photoKey = await uploadAndLinkFile({
          file: input.photoFile,
          purpose: 'asset_photo',
          entity_id: created.id,
        });
        created = { ...created, photo_key: photoKey };
      }
      notify('Aset sarpras berhasil ditambahkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, uploadAndLinkFile, notify]
  );

  const updateSchoolAsset = useCallback(
    async (
      assetId: string,
      input: Partial<{
        name: string;
        category: string | null;
        code: string | null;
        location: string | null;
        condition: AssetCondition;
        quantity: number;
        purchase_date: string | null;
        purchase_price: number | null;
        notes: string | null;
      }> & { photoFile?: File | null }
    ) => {
      if (!session) return;
      const { photoFile, ...patch } = input;
      let updated: SchoolAsset | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(patch),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui aset.');
        updated = json.data as SchoolAsset;
      }
      setSchoolAssets((prev) =>
        prev.map((a) => (a.id === assetId ? updated ?? { ...a, ...patch } : a))
      );
      if (photoFile) {
        await uploadAndLinkFile({
          file: photoFile,
          purpose: 'asset_photo',
          entity_id: assetId,
        });
      }
      notify('Data aset diperbarui.', 'success');
    },
    [session, getAuthHeaders, uploadAndLinkFile, notify]
  );

  const deleteSchoolAsset = useCallback(
    async (assetId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus aset.');
      }
      setSchoolAssets((prev) => prev.filter((a) => a.id !== assetId));
      notify('Data aset dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 6 — Disiplin & Prestasi Siswa
  // --------------------------------------------------------------------------
  const createStudentRecord = useCallback(
    async (input: {
      student_id: string;
      record_type: StudentRecordType;
      title: string;
      description?: string | null;
      points: number;
      occurred_at: string;
    }): Promise<StudentRecord> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/student-records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan catatan poin siswa.');
        const created = json.data as StudentRecord;
        setStudentRecords((prev) => [created, ...prev]);
        notify('Catatan disiplin/prestasi disimpan.', 'success');
        return created;
      }
      const created: StudentRecord = {
        id: makeUuid(),
        student_id: input.student_id,
        record_type: input.record_type,
        title: input.title,
        description: input.description ?? null,
        points: input.points,
        recorded_by: session.id,
        occurred_at: input.occurred_at,
        created_at: new Date().toISOString(),
      };
      setStudentRecords((prev) => [created, ...prev]);
      appendDemoAuditLog('CREATE_STUDENT_RECORD', 'student_records', created.id, {
        record_type: created.record_type,
        points: created.points,
      });
      notify('Mode Demo: catatan disiplin/prestasi disimpan.', 'success');
      return created;
    },
    [session, getAuthHeaders, appendDemoAuditLog, notify]
  );

  const deleteStudentRecord = useCallback(
    async (recordId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/student-records/${encodeURIComponent(recordId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus catatan.');
      }
      setStudentRecords((prev) => prev.filter((r) => r.id !== recordId));
      notify('Catatan siswa dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 7 — Kalender Akademik & Pengaturan Sekolah
  // --------------------------------------------------------------------------
  const createAcademicEvent = useCallback(
    async (input: {
      title: string;
      description?: string | null;
      event_type: AcademicEventType;
      start_date: string;
      end_date: string;
      target_roles: UserRole[];
    }): Promise<AcademicEvent> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      if (!session.isDemo) {
        const resp = await fetch('/api/academic-events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menambah agenda kalender.');
        const created = json.data as AcademicEvent;
        setAcademicEvents((prev) => [...prev, created]);
        notify('Agenda kalender akademik ditambahkan.', 'success');
        return created;
      }
      const created: AcademicEvent = {
        id: makeUuid(),
        title: input.title,
        description: input.description ?? null,
        event_type: input.event_type,
        start_date: input.start_date,
        end_date: input.end_date,
        target_roles: input.target_roles,
        created_by: session.id,
        created_at: new Date().toISOString(),
      };
      setAcademicEvents((prev) => [...prev, created]);
      notify('Mode Demo: agenda kalender ditambahkan.', 'success');
      return created;
    },
    [session, getAuthHeaders, notify]
  );

  const updateAcademicEvent = useCallback(
    async (
      eventId: string,
      input: Partial<{
        title: string;
        description: string | null;
        event_type: AcademicEventType;
        start_date: string;
        end_date: string;
        target_roles: UserRole[];
      }>
    ) => {
      if (!session) return;
      let updated: AcademicEvent | null = null;
      if (!session.isDemo) {
        const resp = await fetch(`/api/academic-events/${encodeURIComponent(eventId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui agenda.');
        updated = json.data as AcademicEvent;
      }
      setAcademicEvents((prev) =>
        prev.map((e) => (e.id === eventId ? updated ?? { ...e, ...input } : e))
      );
      notify('Agenda kalender diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify]
  );

  const deleteAcademicEvent = useCallback(
    async (eventId: string) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch(`/api/academic-events/${encodeURIComponent(eventId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal menghapus agenda.');
      }
      setAcademicEvents((prev) => prev.filter((e) => e.id !== eventId));
      notify('Agenda dihapus.', 'info');
    },
    [session, getAuthHeaders, notify]
  );

  const updateSchoolSettings = useCallback(
    async (input: {
      school_name: string;
      school_address?: string | null;
      school_phone?: string | null;
      school_email?: string | null;
      headmaster_name?: string | null;
      motto?: string | null;
      active_academic_year?: string | null;
      logoFile?: File | null;
    }): Promise<SchoolSettings> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const { logoFile, ...payload } = input;
      let nextSettings: SchoolSettings;
      if (!session.isDemo) {
        const resp = await fetch('/api/school-settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ ...payload, logo_key: schoolSettings.logo_key }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui profil sekolah.');
        nextSettings = json.data as SchoolSettings;
      } else {
        nextSettings = {
          ...schoolSettings,
          ...payload,
          id: 1,
          updated_at: new Date().toISOString(),
        };
      }
      setSchoolSettings(nextSettings);

      if (logoFile) {
        const logoKey = await uploadAndLinkFile({
          file: logoFile,
          purpose: 'school_logo',
          entity_id: 'school-1',
        });
        nextSettings = { ...nextSettings, logo_key: logoKey };
      }
      notify('Profil & pengaturan sekolah berhasil disimpan.', 'success');
      return nextSettings;
    },
    [session, schoolSettings, getAuthHeaders, uploadAndLinkFile, notify]
  );

  // --------------------------------------------------------------------------
  // Phase 3 Modul 8 — Kehadiran Guru
  // --------------------------------------------------------------------------
  const checkInTeacher = useCallback(
    async (note?: string): Promise<TeacherAttendance> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const today = getTodayWIBIso();
      if (teacherAttendances.some((a) => a.teacher_id === session.id && a.date === today && a.check_in)) {
        throw new Error('Anda sudah melakukan Check-In hari ini.');
      }
      if (!session.isDemo) {
        const resp = await fetch('/api/teacher-attendances/check-in', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ note: note?.trim() || undefined }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal mencatat Check-In.');
        const saved = json.data as TeacherAttendance;
        setTeacherAttendances((prev) => [
          saved,
          ...prev.filter((a) => !(a.teacher_id === saved.teacher_id && a.date === saved.date)),
        ]);
        notify('Check-In harian berhasil dicatat.', 'success');
        return saved;
      }
      const saved: TeacherAttendance = {
        id: makeUuid(),
        teacher_id: session.id,
        date: today,
        check_in: new Date().toISOString(),
        check_out: null,
        status: 'hadir',
        note: note?.trim() || null,
      };
      setTeacherAttendances((prev) => [
        saved,
        ...prev.filter((a) => !(a.teacher_id === saved.teacher_id && a.date === saved.date)),
      ]);
      notify('Mode Demo: Check-In harian dicatat.', 'success');
      return saved;
    },
    [session, teacherAttendances, getAuthHeaders, notify]
  );

  const checkOutTeacher = useCallback(async (): Promise<TeacherAttendance> => {
    if (!session) throw new Error('Sesi tidak ditemukan.');
    const today = getTodayWIBIso();
    const existing = teacherAttendances.find(
      (a) => a.teacher_id === session.id && a.date === today
    );
    if (!existing || !existing.check_in) {
      throw new Error('Silakan Check-In terlebih dahulu sebelum Check-Out.');
    }
    if (existing.check_out) {
      throw new Error('Anda sudah melakukan Check-Out hari ini.');
    }
    if (!session.isDemo) {
      const resp = await fetch('/api/teacher-attendances/check-out', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal mencatat Check-Out.');
      const saved = json.data as TeacherAttendance;
      setTeacherAttendances((prev) =>
        prev.map((a) => (a.teacher_id === saved.teacher_id && a.date === saved.date ? saved : a))
      );
      notify('Check-Out harian berhasil dicatat.', 'success');
      return saved;
    }
    const saved: TeacherAttendance = {
      ...existing,
      check_out: new Date().toISOString(),
    };
    setTeacherAttendances((prev) =>
      prev.map((a) => (a.teacher_id === saved.teacher_id && a.date === saved.date ? saved : a))
    );
    notify('Mode Demo: Check-Out harian dicatat.', 'success');
    return saved;
  }, [session, teacherAttendances, getAuthHeaders, notify]);

  const upsertTeacherAttendance = useCallback(
    async (input: {
      teacher_id: string;
      date: string;
      status: TeacherAttendanceStatus;
      note?: string | null;
    }) => {
      if (!session) return;
      if (!session.isDemo) {
        const resp = await fetch('/api/teacher-attendances/upsert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(input),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui kehadiran guru.');
        const saved = json.data as TeacherAttendance;
        setTeacherAttendances((prev) => {
          const idx = prev.findIndex(
            (a) => a.teacher_id === saved.teacher_id && a.date === saved.date
          );
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = saved;
            return next;
          }
          return [saved, ...prev];
        });
        notify('Status kehadiran guru diperbarui.', 'success');
        return;
      }
      setTeacherAttendances((prev) => {
        const idx = prev.findIndex(
          (a) => a.teacher_id === input.teacher_id && a.date === input.date
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], status: input.status, note: input.note ?? null };
          return next;
        }
        return [
          {
            id: makeUuid(),
            teacher_id: input.teacher_id,
            date: input.date,
            check_in: null,
            check_out: null,
            status: input.status,
            note: input.note ?? null,
          },
          ...prev,
        ];
      });
      notify('Mode Demo: status kehadiran guru diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify]
  );

  // --------------------------------------------------------------------------
  // Modul 14 — Multi-Language Content Translations
  // --------------------------------------------------------------------------
  const saveContentTranslation = useCallback(
    async (input: {
      entity_type: TranslationEntityType;
      entity_id: string;
      locale?: LocaleCode;
      title: string;
      content: string;
      status: TranslationStatus;
    }): Promise<ContentTranslationRecord> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const resp = await fetch('/api/translations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          entity_type: input.entity_type,
          entity_id: input.entity_id,
          locale: input.locale ?? 'en',
          title: input.title,
          content: input.content,
          status: input.status,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan terjemahan konten.');
      const saved = json.data as ContentTranslationRecord;
      setContentTranslations((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.entity_type === saved.entity_type &&
            item.entity_id === saved.entity_id &&
            item.locale === saved.locale
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      notify(
        saved.status === 'published'
          ? 'Terjemahan EN dipublikasikan.'
          : 'Draft terjemahan EN disimpan.',
        'success'
      );
      return saved;
    },
    [session, getAuthHeaders, notify]
  );

  const generateAiTranslationDraft = useCallback(
    async (input: {
      entity_type: TranslationEntityType;
      entity_id?: string;
      title: string;
      content: string;
      target_locale?: LocaleCode;
      save_draft?: boolean;
    }): Promise<ContentTranslationRecord> => {
      if (!session) throw new Error('Sesi tidak ditemukan.');
      const resp = await fetch('/api/translations/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          entity_type: input.entity_type,
          entity_id: input.entity_id,
          title: input.title,
          content: input.content,
          target_locale: input.target_locale ?? 'en',
          save_draft: input.save_draft ?? Boolean(input.entity_id),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal membuat draf terjemahan AI.');
      const saved = json.data as ContentTranslationRecord;
      if (input.entity_id) {
        setContentTranslations((prev) => {
          const idx = prev.findIndex(
            (item) =>
              item.entity_type === saved.entity_type &&
              item.entity_id === saved.entity_id &&
              item.locale === saved.locale
          );
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = saved;
            return next;
          }
          return [saved, ...prev];
        });
      }
      notify('Draf terjemahan AI siap ditinjau di tab English.', 'info');
      return saved;
    },
    [session, getAuthHeaders, notify]
  );

  const getLocalizedText = useCallback(
    (
      entityType: TranslationEntityType,
      entityId: string,
      fallbackTitle: string,
      fallbackContent?: string | null
    ): { title: string; content: string; isTranslated: boolean } => {
      const safeContent = fallbackContent || '';
      if (locale !== 'en') {
        return { title: fallbackTitle, content: safeContent, isTranslated: false };
      }
      const match = contentTranslations.find(
        (t) =>
          t.entity_type === entityType &&
          t.entity_id === entityId &&
          t.locale === 'en' &&
          t.status === 'published'
      );
      if (!match) {
        return { title: fallbackTitle, content: safeContent, isTranslated: false };
      }
      return {
        title: match.title || fallbackTitle,
        content: match.content || safeContent,
        isTranslated: true,
      };
    },
    [locale, contentTranslations]
  );

  return (
    <EduCoreContext.Provider
      value={{
        session,
        authReady,
        supabaseAvailable,
        dataLoading,
        dataError,
        profiles,
        classes,
        students,
        attendances,
        gradeEntries,
        invoices,
        cbtExams,
        cbtQuestions,
        cbtAttempts,
        cbtAnswers,
        tickets,
        ticketReplies,
        ticketAttachments,
        briefings,
        auditLogs,
        assets,
        schedules,
        materials,
        assignments,
        assignmentSubmissions,
        announcements,
        libraryBooks,
        libraryLoans,
        extracurriculars,
        extracurricularMembers,
        extracurricularAttendances,
        schoolAssets,
        studentRecords,
        academicEvents,
        schoolSettings,
        teacherAttendances,
        locale,
        setLocale,
        contentTranslations,
        toasts,
        notify,
        dismissToast,
        getAuthHeaders,
        loginDemo,
        loginWithEmail,
        loginAsParent,
        logout,
        refreshLiveData,
        addClass,
        updateClass,
        deleteClass,
        addStudent,
        linkExistingStudentProfile,
        updateStudent,
        updateProfileByAdmin,
        importStudentsBatch,
        createAdminUser,
        addAsset,
        upsertAttendances,
        upsertGradeEntries,
        generateBulkInvoices,
        uploadAndLinkFile,
        verifyInvoice,
        createCbtExam,
        updateCbtExam,
        togglePublishExam,
        addCbtQuestion,
        addBatchCbtQuestions,
        editCbtQuestion,
        deleteCbtQuestion,
        reorderCbtQuestions,
        generateAiQuestions,
        resetCbtAttempt,
        startCbtAttempt,
        saveCbtAnswer,
        recordTabSwitch,
        submitCbtAttempt,
        submitServiceTicket,
        updateTicketByStaff,
        addTicketReply,
        generateWeeklyBriefing,
        createSchedule,
        updateSchedule,
        deleteSchedule,
        createMaterial,
        updateMaterial,
        deleteMaterial,
        createAssignment,
        deleteAssignment,
        submitAssignment,
        createAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        saveContentTranslation,
        generateAiTranslationDraft,
        getLocalizedText,
        createLibraryBook,
        updateLibraryBook,
        deleteLibraryBook,
        borrowLibraryBook,
        returnLibraryBook,
        createExtracurricular,
        updateExtracurricular,
        deleteExtracurricular,
        joinExtracurricular,
        leaveExtracurricular,
        upsertExtracurricularAttendance,
        createSchoolAsset,
        updateSchoolAsset,
        deleteSchoolAsset,
        createStudentRecord,
        deleteStudentRecord,
        createAcademicEvent,
        updateAcademicEvent,
        deleteAcademicEvent,
        updateSchoolSettings,
        checkInTeacher,
        checkOutTeacher,
        upsertTeacherAttendance,
      }}
    >
      {children}
    </EduCoreContext.Provider>
  );
}

export function useEduCore(): EduCoreContextValue {
  const ctx = useContext(EduCoreContext);
  if (!ctx) {
    throw new Error('useEduCore must be used inside EduCoreProvider');
  }
  return ctx;
}
