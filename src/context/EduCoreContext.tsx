import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEMO_USERS,
  INITIAL_ASSETS,
  INITIAL_ATTENDANCES,
  INITIAL_AUDIT_LOGS,
  INITIAL_BRIEFINGS,
  INITIAL_CBT_ANSWERS,
  INITIAL_CBT_ATTEMPTS,
  INITIAL_CBT_EXAMS,
  INITIAL_CBT_QUESTIONS,
  INITIAL_CLASSES,
  INITIAL_INVOICES,
  INITIAL_PROFILES,
  INITIAL_STUDENTS,
  INITIAL_TICKETS,
} from '../lib/demoData';
import { createBrowserClient, isSupabaseConfigured } from '../lib/supabase/client';
import type {
  AiBriefing,
  Attendance,
  AttendanceStatus,
  AuditLog,
  CbtAnswer,
  CbtAttempt,
  CbtExam,
  CbtOptionKey,
  CbtQuestion,
  Invoice,
  Profile,
  SarprasAssetItem,
  SchoolClass,
  ServiceTicket,
  SessionUser,
  Student,
  TicketStatus,
  TicketType,
  TicketUrgency,
  UserRole,
} from '../types/educore';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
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
  invoices: Invoice[];
  cbtExams: CbtExam[];
  cbtQuestions: CbtQuestion[];
  cbtAttempts: CbtAttempt[];
  cbtAnswers: CbtAnswer[];
  tickets: ServiceTicket[];
  ticketAttachments: Record<string, string>;
  briefings: AiBriefing[];
  auditLogs: AuditLog[];
  assets: SarprasAssetItem[];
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
  updateStudent: (
    studentId: string,
    input: {
      class_id?: string;
      guardian_id?: string | null;
      is_active?: boolean;
    }
  ) => Promise<void>;
  createAdminUser: (input: {
    role: 'guru' | 'guru_bk' | 'siswa' | 'wali_murid';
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
    records: Array<{ student_id: string; class_id: string; date: string; status: AttendanceStatus }>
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
    purpose: 'invoice_proof' | 'question_image' | 'ticket_attachment';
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
  togglePublishExam: (examId: string, is_published: boolean) => Promise<void>;
  addCbtQuestion: (input: {
    exam_id: string;
    question_text: string;
    options: Record<CbtOptionKey, string>;
    correct_option: CbtOptionKey;
    imageFile?: File | null;
  }) => Promise<void>;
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
  // Executive Briefing
  generateWeeklyBriefing: (weekStart: string, weekEnd: string) => Promise<AiBriefing>;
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
  const [invoices, setInvoices] = useState<Invoice[]>(INITIAL_INVOICES);
  const [cbtExams, setCbtExams] = useState<CbtExam[]>(INITIAL_CBT_EXAMS);
  const [cbtQuestions, setCbtQuestions] = useState<CbtQuestion[]>(INITIAL_CBT_QUESTIONS);
  const [cbtAttempts, setCbtAttempts] = useState<CbtAttempt[]>(INITIAL_CBT_ATTEMPTS);
  const [cbtAnswers, setCbtAnswers] = useState<CbtAnswer[]>(INITIAL_CBT_ANSWERS);
  const [tickets, setTickets] = useState<ServiceTicket[]>(INITIAL_TICKETS);
  const [ticketAttachments, setTicketAttachments] = useState<Record<string, string>>({});
  const [briefings, setBriefings] = useState<AiBriefing[]>(INITIAL_BRIEFINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(INITIAL_AUDIT_LOGS);
  const [assets, setAssets] = useState<SarprasAssetItem[]>(INITIAL_ASSETS);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const supabaseAvailable = isSupabaseConfigured();

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = makeUuid();
    setToasts((prev) => [...prev, { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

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
      setInvoices(INITIAL_INVOICES);
      setCbtExams(INITIAL_CBT_EXAMS);
      setCbtQuestions(INITIAL_CBT_QUESTIONS);
      setCbtAttempts(INITIAL_CBT_ATTEMPTS);
      setCbtAnswers(INITIAL_CBT_ANSWERS);
      setTickets(INITIAL_TICKETS);
      setBriefings(INITIAL_BRIEFINGS);
      setAuditLogs(INITIAL_AUDIT_LOGS);
      setAssets(INITIAL_ASSETS);
      setSession(nextSession);
      return nextSession;
    },
    []
  );

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<SessionUser> => {
    const client = createBrowserClient();
    if (!client) {
      throw new Error(
        'Supabase belum dikonfigurasi pada environment. Gunakan tombol Masuk Mode Demo di samping untuk mencoba seluruh fitur.'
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
      role: 'guru' | 'guru_bk' | 'siswa' | 'wali_murid';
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

  const updateStudent = useCallback(
    async (
      studentId: string,
      input: { class_id?: string; guardian_id?: string | null; is_active?: boolean }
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
        setStudents((prev) =>
          prev.map((s) => (s.id === studentId ? (json.data as Student) : s))
        );
        notify('Data siswa berhasil diperbarui.', 'success');
        return;
      }
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, ...input } : s))
      );
      appendDemoAuditLog('UPDATE_STUDENT', 'students', studentId, input);
      notify('Mode Demo: data siswa diperbarui.', 'success');
    },
    [session, getAuthHeaders, notify, appendDemoAuditLog]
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
      records: Array<{ student_id: string; class_id: string; date: string; status: AttendanceStatus }>
    ) => {
      if (!session || records.length === 0) return;

      if (!session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const rows = records.map((r) => ({
            ...r,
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
          notify('Presensi kelas berhasil disimpan.', 'success');
          return;
        }
      }

      setAttendances((prev) => {
        const next = [...prev];
        for (const rec of records) {
          const existingIdx = next.findIndex(
            (a) => a.student_id === rec.student_id && a.date === rec.date
          );
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              status: rec.status,
              recorded_by: session.id,
            };
          } else {
            next.unshift({
              id: makeUuid(),
              student_id: rec.student_id,
              class_id: rec.class_id,
              date: rec.date,
              status: rec.status,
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
      notify('Mode Demo: presensi kelas diperbarui.', 'success');
    },
    [session, refreshLiveData, notify, appendDemoAuditLog]
  );

  const generateBulkInvoices = useCallback(
    async (input: {
      class_id: string;
      period_month: number;
      period_year: number;
      amount: number;
    }): Promise<{ createdCount: number; skippedCount: number }> => {
      if (!session) return { createdCount: 0, skippedCount: 0 };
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

      if (toCreate.length > 0 && !session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const payload = toCreate.map((i) => ({
            student_id: i.student_id,
            period_month: i.period_month,
            period_year: i.period_year,
            amount: i.amount,
            status: 'unpaid',
          }));
          const { error } = await client
            .from('invoices')
            .upsert(payload, { onConflict: 'student_id,period_month,period_year', ignoreDuplicates: true });
          if (error) throw new Error(error.message);
          await refreshLiveData();
          notify(`Tagihan dibuat: ${createdCount} siswa (${skippedCount} duplikat dilewati).`, 'success');
          return { createdCount, skippedCount };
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
    [session, students, invoices, refreshLiveData, notify, appendDemoAuditLog]
  );

  const uploadAndLinkFile = useCallback(
    async (params: {
      file: File;
      purpose: 'invoice_proof' | 'question_image' | 'ticket_attachment';
      entity_id: string;
    }): Promise<string> => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowed.includes(params.file.type)) {
        throw new Error('Format file harus JPEG, PNG, atau WEBP.');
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

  const togglePublishExam = useCallback(
    async (examId: string, is_published: boolean) => {
      if (session && !session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const { error } = await client
            .from('cbt_exams')
            .update({ is_published })
            .eq('id', examId);
          if (error) throw new Error(error.message);
        }
      }
      setCbtExams((prev) =>
        prev.map((e) => (e.id === examId ? { ...e, is_published } : e))
      );
      notify(
        is_published ? 'Ujian dipublikasikan ke siswa kelas.' : 'Ujian ditarik ke draf.',
        'success'
      );
    },
    [session, notify]
  );

  const addCbtQuestion = useCallback(
    async (input: {
      exam_id: string;
      question_text: string;
      options: Record<CbtOptionKey, string>;
      correct_option: CbtOptionKey;
      imageFile?: File | null;
    }) => {
      const existingCount = cbtQuestions.filter((q) => q.exam_id === input.exam_id).length;
      let questionId = makeUuid();
      let imageKey: string | null = null;

      if (session && !session.isDemo) {
        const client = createBrowserClient();
        if (client) {
          const { data, error } = await client
            .from('cbt_questions')
            .insert({
              exam_id: input.exam_id,
              question_text: input.question_text,
              options: input.options,
              correct_option: input.correct_option,
              order_index: existingCount + 1,
            })
            .select()
            .single();
          if (error) throw new Error(error.message);
          questionId = data.id;
        }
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
    [session, cbtQuestions, uploadAndLinkFile, notify]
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
        invoices,
        cbtExams,
        cbtQuestions,
        cbtAttempts,
        cbtAnswers,
        tickets,
        ticketAttachments,
        briefings,
        auditLogs,
        assets,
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
        updateStudent,
        createAdminUser,
        addAsset,
        upsertAttendances,
        generateBulkInvoices,
        uploadAndLinkFile,
        verifyInvoice,
        createCbtExam,
        togglePublishExam,
        addCbtQuestion,
        startCbtAttempt,
        saveCbtAnswer,
        recordTabSwitch,
        submitCbtAttempt,
        submitServiceTicket,
        updateTicketByStaff,
        generateWeeklyBriefing,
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
