import crypto from 'crypto';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import {
  createServerAdminClient,
  createServerUserClient,
  getProfileFromBearerToken,
  isServerSupabaseConfigured,
} from '../lib/supabase/server';
import {
  ALLOWED_MATERIAL_MIME_TYPES,
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  buildUserScopedObjectKey,
  createPresignedGetUrl,
  createPresignedPutUrl,
} from '../lib/r2/client';
import { verifyTurnstileToken } from '../lib/turnstile';
import {
  GeminiSchemaError,
  GeminiUnavailableError,
  generateCbtQuestionsWithGemini,
  generateExecutiveBriefing,
  triageTicketWithGemini,
} from '../lib/ai/gemini';
import {
  INITIAL_ACADEMIC_EVENTS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSIGNMENT_SUBMISSIONS,
  INITIAL_ASSIGNMENTS,
  INITIAL_ATTENDANCES,
  INITIAL_CBT_ANSWERS,
  INITIAL_CBT_ATTEMPTS,
  INITIAL_CBT_EXAMS,
  INITIAL_CBT_QUESTIONS,
  INITIAL_CLASSES,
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
  maskStudentName,
} from '../lib/demoData';
import { computeWeightedFinalScore } from '../lib/grading';
import type { GradeComponent, UserRole } from '../types/educore';

const aiQuestionQuotaMap = new Map<string, number>();

const localObjectPreviewStore = new Map<
  string,
  { buffer: Buffer; contentType: string; uploadedBy: string; createdAt: number }
>();

interface RequestIdentity {
  userId: string;
  role: UserRole;
  fullName: string;
  isDemo: boolean;
  accessToken?: string;
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function hashPinScrypt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPinScrypt(pin: string, storedHash: string): boolean {
  if (!storedHash.startsWith('scrypt$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;

  const expectedBuf = Buffer.from(hexDigest, 'hex');
  const actualBuf = crypto.scryptSync(pin, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && origin === appUrl) return true;

  return (
    /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) ||
    /^https:\/\/([a-zA-Z0-9-]+\.)*my\.id$/.test(origin) ||
    /^https:\/\/([a-zA-Z0-9-]+\.)*vercel\.app$/.test(origin) ||
    /^https:\/\/([a-zA-Z0-9-]+\.)*run\.app$/.test(origin)
  );
}

async function resolveRequestIdentity(
  req: Request
): Promise<RequestIdentity | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  if (token.startsWith('demo:')) {
    const role = token.slice('demo:'.length) as UserRole;
    const demoIdHeader = req.headers['x-demo-user-id'];
    const demoNameHeader = req.headers['x-demo-user-name'];
    if (
      typeof demoIdHeader === 'string' &&
      demoIdHeader.length > 0 &&
      [
        'super_admin',
        'guru',
        'guru_bk',
        'siswa',
        'wali_murid',
        'kepala_sekolah',
      ].includes(role)
    ) {
      return {
        userId: demoIdHeader,
        role,
        fullName:
          typeof demoNameHeader === 'string' && demoNameHeader.length > 0
            ? demoNameHeader
            : role,
        isDemo: true,
      };
    }
    return null;
  }

  const authResult = await getProfileFromBearerToken(authHeader);
  if (authResult) {
    return {
      userId: authResult.userId,
      role: authResult.profile.role,
      fullName: authResult.profile.full_name,
      isDemo: false,
      accessToken: token,
    };
  }
  return null;
}

function getClientIp(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0]?.trim();
  }
  return req.socket?.remoteAddress;
}

const ParentLoginSchema = z.object({
  nisn: z.string().trim().min(5).max(32),
  pin: z.string().trim().min(4).max(16),
  turnstile_token: z.string().min(1),
});

const AdminCreateUserSchema = z.object({
  role: z.enum(['super_admin', 'guru', 'guru_bk', 'kepala_sekolah', 'siswa', 'wali_murid']),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  full_name: z.string().trim().min(2).max(120),
  nisn: z.string().trim().min(5).max(32).nullable().optional(),
  nip: z.string().trim().min(5).max(32).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  class_id: z.string().uuid().optional(),
  guardian_id: z.string().uuid().nullable().optional(),
  enrollment_year: z.number().int().min(2015).max(2040).optional(),
  guardian_pin: z.string().trim().min(4).max(16).optional(),
});

const AdminClassSchema = z.object({
  name: z.string().trim().min(2).max(60),
  grade_level: z.number().int().min(7).max(12),
  homeroom_teacher_id: z.string().uuid().nullable().optional(),
});

const AdminStudentPatchSchema = z.object({
  class_id: z.string().uuid().optional(),
  guardian_id: z.string().uuid().nullable().optional(),
  is_active: z.boolean().optional(),
  enrollment_year: z.number().int().min(2015).max(2040).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  nisn: z.string().trim().min(5).max(32).optional(),
});

const AdminProfilePatchSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  nip: z.string().trim().max(32).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  role: z
    .enum([
      'super_admin',
      'guru',
      'guru_bk',
      'siswa',
      'wali_murid',
      'kepala_sekolah',
    ])
    .optional(),
});

const AdminStudentLinkSchema = z.object({
  profile_id: z.string().uuid(),
  class_id: z.string().uuid(),
  guardian_id: z.string().uuid().nullable().optional(),
  enrollment_year: z.number().int().min(2015).max(2040).optional(),
  is_active: z.boolean().optional(),
});

const AdminStudentImportSchema = z.object({
  rows: z
    .array(
      z.object({
        full_name: z.string().trim().min(2).max(120),
        nisn: z.string().trim().min(5).max(32),
        class_name: z.string().trim().min(1).max(60),
        enrollment_year: z.number().int().min(2015).max(2040),
        email: z.string().email().optional(),
        password: z.string().min(8).max(72).optional(),
      })
    )
    .min(1)
    .max(500),
});

const GradesUpsertSchema = z.object({
  records: z
    .array(
      z.object({
        student_id: z.string().min(1),
        class_id: z.string().min(1),
        subject: z.string().trim().min(2).max(100),
        component: z.enum(['tugas', 'uts', 'uas']),
        score: z.number().min(0).max(100),
      })
    )
    .min(1)
    .max(200),
});

const UploadRequestSchema = z.object({
  purpose: z.enum([
    'invoice_proof',
    'question_image',
    'ticket_attachment',
    'material_file',
    'asset_photo',
    'school_logo',
  ]),
  entity_id: z.string().min(1).max(128),
  content_type: z.enum(ALLOWED_MATERIAL_MIME_TYPES),
  file_size_bytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});

const UploadLinkSchema = z.object({
  purpose: z.enum([
    'invoice_proof',
    'question_image',
    'ticket_attachment',
    'material_file',
    'asset_photo',
    'school_logo',
  ]),
  entity_id: z.string().min(1).max(128),
  object_key: z.string().min(5).max(512),
});

const VerifyInvoiceSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  rejection_reason: z.string().trim().optional(),
});

const CbtStartSchema = z.object({
  exam_id: z.string().min(1),
  duration_minutes: z.number().int().positive().max(360).optional(),
});

const CbtEventSchema = z.object({
  event: z.literal('TAB_SWITCH'),
  current_count: z.number().int().nonnegative().optional(),
  max_tab_switches: z.number().int().positive().optional(),
});

const CbtSubmitSchema = z.object({
  deadline_at: z.string().optional(),
  is_terminated: z.boolean().optional(),
  answers: z
    .array(
      z.object({
        question_id: z.string(),
        selected_option: z.enum(['A', 'B', 'C', 'D']).nullable(),
      })
    )
    .optional(),
});

const TicketTriageSchema = z.object({
  ticket_id: z.string().min(1),
  title: z.string().min(3).max(200).optional(),
  description: z.string().min(5).max(4000).optional(),
  ticket_type: z.enum(['sarpras', 'peminjaman', 'konseling']).optional(),
});

const AnonymousTicketSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(4000),
  turnstile_token: z.string().min(1),
});

const AiBriefingSchema = z.object({
  week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  week_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  metrics: z
    .object({
      attendance_rate_pct: z.number().min(0).max(100),
      total_attendance_records: z.number().int().nonnegative(),
      invoices_paid: z.number().int().nonnegative(),
      invoices_unpaid: z.number().int().nonnegative(),
      invoices_pending: z.number().int().nonnegative(),
      tickets_darurat: z.number().int().nonnegative(),
      tickets_penting: z.number().int().nonnegative(),
      tickets_normal: z.number().int().nonnegative(),
      cbt_attempts_completed_week: z.number().int().nonnegative().optional(),
      cbt_avg_score_week: z.number().min(0).max(100).nullable().optional(),
    })
    .optional(),
});

const CbtExamCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  class_id: z.string().min(1),
  duration_minutes: z.number().int().positive().max(360),
  shuffle_questions: z.boolean().default(true),
  max_tab_switches: z.number().int().min(0).max(50),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
});

const CbtExamPatchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  class_id: z.string().min(1).optional(),
  duration_minutes: z.number().int().positive().max(360).optional(),
  shuffle_questions: z.boolean().optional(),
  max_tab_switches: z.number().int().min(0).max(50).optional(),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  is_published: z.boolean().optional(),
});

const CbtQuestionUpsertSchema = z.object({
  exam_id: z.string().min(1),
  question_text: z.string().trim().min(3).max(4000),
  options: z.object({
    A: z.string().trim().min(1).max(1000),
    B: z.string().trim().min(1).max(1000),
    C: z.string().trim().min(1).max(1000),
    D: z.string().trim().min(1).max(1000),
  }),
  correct_option: z.enum(['A', 'B', 'C', 'D']),
  image_key: z.string().nullable().optional(),
});

const CbtQuestionBatchSchema = z.object({
  exam_id: z.string().min(1),
  questions: z
    .array(
      z.object({
        question_text: z.string().trim().min(3).max(4000),
        options: z.object({
          A: z.string().trim().min(1).max(1000),
          B: z.string().trim().min(1).max(1000),
          C: z.string().trim().min(1).max(1000),
          D: z.string().trim().min(1).max(1000),
        }),
        correct_option: z.enum(['A', 'B', 'C', 'D']),
      })
    )
    .min(1)
    .max(20),
});

const CbtQuestionReorderSchema = z.object({
  exam_id: z.string().min(1),
  ordered_question_ids: z.array(z.string().min(1)).min(1),
});

const AiGenerateQuestionsSchema = z.object({
  subject: z.string().trim().min(2).max(120),
  grade_level: z.string().trim().min(1).max(60),
  topic: z.string().trim().min(2).max(200),
  source_material: z.string().trim().max(8000).optional(),
  question_count: z.number().int().min(3).max(10),
  difficulty: z.enum(['mudah', 'sedang', 'sulit', 'campuran']),
});

const BulkInvoicesSchema = z.object({
  class_id: z.string().min(1),
  period_month: z.number().int().min(1).max(12),
  period_year: z.number().int().min(2024).max(2035),
  amount: z.number().int().positive().max(100000000),
  preview: z.boolean().optional(),
});

const TicketReplyCreateSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  is_internal: z.boolean().optional().default(false),
});

const ScheduleUpsertSchema = z.object({
  class_id: z.string().min(1),
  subject: z.string().trim().min(2).max(120),
  day_of_week: z.number().int().min(1).max(6),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  teacher_id: z.string().nullable().optional(),
  room: z.string().trim().max(80).nullable().optional(),
});

const MaterialUpsertSchema = z.object({
  class_id: z.string().min(1),
  subject: z.string().trim().min(2).max(120),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(4000).nullable().optional(),
  link_url: z.string().trim().max(1000).nullable().optional(),
  file_key: z.string().trim().max(512).nullable().optional(),
});

const AssignmentCreateSchema = z.object({
  material_id: z.string().nullable().optional(),
  class_id: z.string().min(1),
  subject: z.string().trim().min(2).max(120),
  title: z.string().trim().min(3).max(200),
  instructions: z.string().trim().min(3).max(4000),
  due_date: z.string().nullable().optional(),
});

const AssignmentSubmitSchema = z.object({
  note: z.string().trim().max(1000).nullable().optional(),
});

const AnnouncementUpsertSchema = z.object({
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(5).max(4000),
  target_roles: z
    .array(
      z.enum([
        'super_admin',
        'guru',
        'guru_bk',
        'siswa',
        'wali_murid',
        'kepala_sekolah',
      ])
    )
    .min(1),
  is_active: z.boolean().default(true),
});

export function createApiApp() {
  const app = express();
  app.set('trust proxy', true);

  // Strict CORS Policy: localhost, *.my.id, Vercel, and APP_URL
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-demo-user-id, x-demo-user-name'
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    '/api/upload/local-put',
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      limit: '2mb',
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // --------------------------------------------------------------------------
  // Health Check
  // --------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      data: {
        status: 'ok',
        supabaseConfigured: isServerSupabaseConfigured(),
        geminiConfigured: Boolean(
          process.env.GEMINI_API_KEY &&
            process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ),
      },
      status: 'ok',
    });
  });

  // --------------------------------------------------------------------------
  // POST /api/auth/parent — Guardian Login (NISN + scrypt PIN + Admin Session)
  // --------------------------------------------------------------------------
  app.post(
    '/api/auth/parent',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = ParentLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'NISN, PIN, dan token verifikasi Turnstile wajib diisi dengan benar.',
        });
        return;
      }

      const { nisn, pin, turnstile_token } = parsed.data;
      const turnstileCheck = await verifyTurnstileToken({
        token: turnstile_token,
        remoteIp: getClientIp(req),
      });

      if (!turnstileCheck.success) {
        res.status(403).json({
          error:
            'Verifikasi Cloudflare Turnstile gagal. Silakan muat ulang verifikasi.',
        });
        return;
      }

      const adminClient = createServerAdminClient();
      const userClient = createServerUserClient();
      if (adminClient && userClient) {
        const { data: studentProfile } = await adminClient
          .from('profiles')
          .select('id, full_name, nisn')
          .eq('nisn', nisn)
          .eq('role', 'siswa')
          .maybeSingle();

        if (!studentProfile) {
          res.status(401).json({ error: 'NISN siswa atau PIN wali tidak valid.' });
          return;
        }

        const { data: studentRow } = await adminClient
          .from('students')
          .select('id, guardian_id')
          .eq('profile_id', studentProfile.id)
          .maybeSingle();

        if (!studentRow?.guardian_id) {
          res
            .status(401)
            .json({ error: 'Akun wali murid belum terhubung pada data siswa.' });
          return;
        }

        const { data: parentAccess } = await adminClient
          .from('parent_access')
          .select('pin_hash')
          .eq('guardian_id', studentRow.guardian_id)
          .maybeSingle();

        const { data: guardianProfile } = await adminClient
          .from('profiles')
          .select('id, role, full_name, nisn, nip, phone, created_at')
          .eq('id', studentRow.guardian_id)
          .single();

        if (!guardianProfile) {
          res.status(401).json({ error: 'Profil wali tidak ditemukan.' });
          return;
        }

        const validScrypt =
          Boolean(parentAccess?.pin_hash) &&
          verifyPinScrypt(pin, parentAccess!.pin_hash);

        if (!validScrypt) {
          res.status(401).json({ error: 'NISN siswa atau PIN wali tidak valid.' });
          return;
        }

        const { data: authUserRes, error: authUserErr } =
          await adminClient.auth.admin.getUserById(studentRow.guardian_id);

        if (authUserErr || !authUserRes?.user?.email) {
          res.status(500).json({
            error:
              'Email akun wali di Supabase Auth tidak ditemukan untuk pembuatan sesi.',
          });
          return;
        }

        const { data: linkData, error: linkErr } =
          await adminClient.auth.admin.generateLink({
            type: 'magiclink',
            email: authUserRes.user.email,
          });

        const hashedToken = linkData?.properties?.hashed_token;
        if (linkErr || !hashedToken) {
          res.status(500).json({
            error: linkErr?.message || 'Gagal membuat tautan sesi Supabase Auth.',
          });
          return;
        }

        const { data: otpData, error: otpErr } =
          await userClient.auth.verifyOtp({
            token_hash: hashedToken,
            type: 'magiclink',
          });

        if (otpErr || !otpData?.session) {
          res.status(500).json({
            error: otpErr?.message || 'Gagal memverifikasi sesi Supabase wali.',
          });
          return;
        }

        res.json({
          data: {
            access_token: otpData.session.access_token,
            refresh_token: otpData.session.refresh_token,
            role: guardianProfile.role,
            profile: guardianProfile,
            student_name: studentProfile.full_name,
            isDemo: false,
          },
          access_token: otpData.session.access_token,
          refresh_token: otpData.session.refresh_token,
          role: guardianProfile.role,
          profile: guardianProfile,
          student_name: studentProfile.full_name,
          isDemo: false,
        });
        return;
      }

      // Preview fallback when Supabase server credentials are not configured
      const matchedStudent = INITIAL_PROFILES.find(
        (p) => p.role === 'siswa' && p.nisn === nisn
      );
      if (!matchedStudent || pin !== '123456') {
        res.status(401).json({
          error:
            'NISN atau PIN tidak cocok. Untuk pratinjau tanpa Supabase live, gunakan NISN 0094812301 dan PIN 123456 atau tombol Masuk Mode Demo.',
        });
        return;
      }

      const waliProfile = INITIAL_PROFILES.find((p) => p.role === 'wali_murid');
      res.json({
        data: {
          access_token: 'demo:wali_murid',
          role: 'wali_murid',
          profile: waliProfile,
          isDemo: true,
        },
        access_token: 'demo:wali_murid',
        role: 'wali_murid',
        profile: waliProfile,
        isDemo: true,
      });
    })
  );

  // --------------------------------------------------------------------------
  // Admin Master Data Routes (Super Admin / TU only)
  // --------------------------------------------------------------------------
  app.post(
    '/api/admin/users',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang.' });
        return;
      }

      const parsed = AdminCreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengguna tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        res.status(400).json({
          error: 'Endpoint pembuatan user Auth hanya berjalan pada mode live.',
        });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({
          error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.',
        });
        return;
      }

      const payload = parsed.data;
      const { data: createdAuth, error: authErr } =
        await adminClient.auth.admin.createUser({
          email: payload.email,
          password: payload.password,
          email_confirm: true,
        });

      if (authErr || !createdAuth?.user) {
        res
          .status(400)
          .json({ error: authErr?.message || 'Gagal membuat user Auth.' });
        return;
      }

      const userId = createdAuth.user.id;
      const { data: profile, error: profErr } = await adminClient
        .from('profiles')
        .insert({
          id: userId,
          role: payload.role,
          full_name: payload.full_name,
          nisn: payload.nisn ?? null,
          nip: payload.nip ?? null,
          phone: payload.phone ?? null,
        })
        .select()
        .single();

      if (profErr) {
        await adminClient.auth.admin.deleteUser(userId);
        res.status(400).json({ error: profErr.message });
        return;
      }

      let studentRow = null;
      if (payload.role === 'siswa' && payload.class_id) {
        const { data: stu, error: stuErr } = await adminClient
          .from('students')
          .insert({
            profile_id: userId,
            class_id: payload.class_id,
            guardian_id: payload.guardian_id ?? null,
            enrollment_year: payload.enrollment_year ?? new Date().getFullYear(),
            is_active: true,
          })
          .select()
          .single();
        if (stuErr) {
          res.status(400).json({ error: stuErr.message });
          return;
        }
        studentRow = stu;
      }

      if (payload.role === 'wali_murid' && payload.guardian_pin) {
        await adminClient.from('parent_access').upsert({
          guardian_id: userId,
          pin_hash: hashPinScrypt(payload.guardian_pin),
        });
      }

      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'CREATE_USER_PROFILE',
        entity: 'profiles',
        entity_id: userId,
        payload: { role: payload.role, full_name: payload.full_name },
      });

      res.status(201).json({ data: { profile, student: studentRow } });
    })
  );

  app.post(
    '/api/admin/classes',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AdminClassSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data kelas tidak valid.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.status(400).json({ error: 'Memerlukan koneksi Supabase live.' });
        return;
      }
      const { data, error } = await adminClient
        .from('classes')
        .insert({
          name: parsed.data.name,
          grade_level: parsed.data.grade_level,
          homeroom_teacher_id: parsed.data.homeroom_teacher_id ?? null,
        })
        .select()
        .single();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(201).json({ data });
    })
  );

  app.patch(
    '/api/admin/classes/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AdminClassSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan kelas tidak valid.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.json({ data: { id: req.params.id, ...parsed.data } });
        return;
      }
      const { data, error } = await adminClient
        .from('classes')
        .update(parsed.data)
        .eq('id', req.params.id)
        .select()
        .single();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data });
    })
  );

  app.delete(
    '/api/admin/classes/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.json({ data: { deleted: true, id: req.params.id } });
        return;
      }
      const { count, error: countErr } = await adminClient
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('class_id', req.params.id);
      if (countErr) {
        res.status(400).json({ error: countErr.message });
        return;
      }
      if ((count ?? 0) > 0) {
        res.status(400).json({
          error:
            'Kelas masih memiliki siswa terdaftar dan tidak dapat dihapus.',
        });
        return;
      }
      const { error } = await adminClient
        .from('classes')
        .delete()
        .eq('id', req.params.id);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'DELETE_CLASS',
        entity: 'classes',
        entity_id: req.params.id,
        payload: null,
      });
      res.json({ data: { deleted: true, id: req.params.id } });
    })
  );

  app.patch(
    '/api/admin/profiles/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AdminProfilePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan profil tidak valid.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.json({ data: { id: req.params.id, ...parsed.data } });
        return;
      }
      const patch: Record<string, unknown> = {};
      if (parsed.data.full_name !== undefined) {
        patch.full_name = parsed.data.full_name;
      }
      if (parsed.data.nip !== undefined) {
        patch.nip = parsed.data.nip || null;
      }
      if (parsed.data.phone !== undefined) {
        patch.phone = parsed.data.phone || null;
      }
      if (parsed.data.role !== undefined) {
        patch.role = parsed.data.role;
      }
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'Tidak ada field yang diperbarui.' });
        return;
      }
      const { data, error } = await adminClient
        .from('profiles')
        .update(patch)
        .eq('id', req.params.id)
        .select()
        .single();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'UPDATE_PROFILE',
        entity: 'profiles',
        entity_id: req.params.id,
        payload: patch,
      });
      res.json({ data });
    })
  );

  app.patch(
    '/api/admin/students/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AdminStudentPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan siswa tidak valid.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.json({ data: { id: req.params.id, ...parsed.data } });
        return;
      }

      const { data: existingStu, error: findErr } = await adminClient
        .from('students')
        .select('*')
        .eq('id', req.params.id)
        .single();
      if (findErr || !existingStu) {
        res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
        return;
      }

      let updatedProfile = null;
      const profilePatch: Record<string, unknown> = {};
      if (parsed.data.full_name !== undefined) {
        profilePatch.full_name = parsed.data.full_name;
      }
      if (parsed.data.nisn !== undefined) {
        profilePatch.nisn = parsed.data.nisn;
      }
      if (Object.keys(profilePatch).length > 0) {
        const { data: profData, error: profErr } = await adminClient
          .from('profiles')
          .update(profilePatch)
          .eq('id', existingStu.profile_id)
          .select()
          .single();
        if (profErr) {
          res.status(400).json({ error: profErr.message });
          return;
        }
        updatedProfile = profData;
      }

      const studentPatch: Record<string, unknown> = {};
      if (parsed.data.class_id !== undefined) {
        studentPatch.class_id = parsed.data.class_id;
      }
      if (parsed.data.guardian_id !== undefined) {
        studentPatch.guardian_id = parsed.data.guardian_id;
      }
      if (parsed.data.is_active !== undefined) {
        studentPatch.is_active = parsed.data.is_active;
      }
      if (parsed.data.enrollment_year !== undefined) {
        studentPatch.enrollment_year = parsed.data.enrollment_year;
      }

      let updatedStudent = existingStu;
      if (Object.keys(studentPatch).length > 0) {
        const { data: stuData, error: stuErr } = await adminClient
          .from('students')
          .update(studentPatch)
          .eq('id', req.params.id)
          .select()
          .single();
        if (stuErr) {
          res.status(400).json({ error: stuErr.message });
          return;
        }
        updatedStudent = stuData;
      }

      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'UPDATE_STUDENT',
        entity: 'students',
        entity_id: req.params.id,
        payload: parsed.data,
      });

      res.json({
        data: updatedStudent,
        student: updatedStudent,
        profile: updatedProfile,
      });
    })
  );

  app.post(
    '/api/admin/students/link',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AdminStudentLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload penautan profil siswa tidak valid.' });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        res.status(201).json({
          data: {
            id: nanoid(12),
            profile_id: parsed.data.profile_id,
            class_id: parsed.data.class_id,
            guardian_id: parsed.data.guardian_id ?? null,
            enrollment_year: parsed.data.enrollment_year ?? new Date().getFullYear(),
            is_active: parsed.data.is_active ?? true,
          },
        });
        return;
      }

      const { data: prof } = await adminClient
        .from('profiles')
        .select('id, role')
        .eq('id', parsed.data.profile_id)
        .maybeSingle();
      if (!prof || prof.role !== 'siswa') {
        res.status(400).json({
          error: 'Profil yang dipilih tidak ditemukan atau bukan berperan sebagai siswa.',
        });
        return;
      }

      const { data: existingLink } = await adminClient
        .from('students')
        .select('id')
        .eq('profile_id', parsed.data.profile_id)
        .maybeSingle();
      if (existingLink) {
        res.status(400).json({
          error: 'Profil siswa tersebut sudah tertaut pada kelas.',
        });
        return;
      }

      const { data: created, error } = await adminClient
        .from('students')
        .insert({
          profile_id: parsed.data.profile_id,
          class_id: parsed.data.class_id,
          guardian_id: parsed.data.guardian_id ?? null,
          enrollment_year: parsed.data.enrollment_year ?? new Date().getFullYear(),
          is_active: parsed.data.is_active ?? true,
        })
        .select()
        .single();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }

      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'LINK_STUDENT_PROFILE',
        entity: 'students',
        entity_id: created.id,
        payload: {
          profile_id: parsed.data.profile_id,
          class_id: parsed.data.class_id,
        },
      });
      res.status(201).json({ data: created });
    })
  );

  app.post(
    '/api/admin/students/import',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang dapat melakukan impor siswa.',
        });
        return;
      }
      const parsed = AdminStudentImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Format baris impor CSV tidak valid. Pastikan full_name, nisn, class_name, dan enrollment_year valid.',
        });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient || identity.isDemo) {
        const seenDemoNisn = new Set(
          INITIAL_PROFILES.map((p) => p.nisn).filter(Boolean) as string[]
        );
        let inserted = 0;
        let skipped = 0;
        const errors: Array<{ row: number; nisn: string; reason: string }> = [];

        parsed.data.rows.forEach((row, idx) => {
          if (seenDemoNisn.has(row.nisn)) {
            skipped += 1;
            errors.push({
              row: idx + 1,
              nisn: row.nisn,
              reason: 'NISN duplikat dan dilewati.',
            });
            return;
          }
          seenDemoNisn.add(row.nisn);
          inserted += 1;
        });

        res.json({
          data: {
            inserted,
            skipped,
            errors,
            createdProfiles: [],
            createdStudents: [],
            demoMode: true,
          },
        });
        return;
      }

      const [{ data: classRows }, { data: existingProfiles }] = await Promise.all([
        adminClient.from('classes').select('id, name'),
        adminClient.from('profiles').select('nisn').not('nisn', 'is', null),
      ]);

      const classByName = new Map<string, string>();
      for (const cls of classRows || []) {
        classByName.set(cls.name.trim().toLowerCase(), cls.id);
      }

      const existingNisnSet = new Set<string>(
        (existingProfiles || [])
          .map((p) => (p.nisn ? String(p.nisn).trim() : ''))
          .filter(Boolean)
      );

      let inserted = 0;
      let skipped = 0;
      const errors: Array<{ row: number; nisn: string; reason: string }> = [];
      const createdProfiles: unknown[] = [];
      const createdStudents: unknown[] = [];

      for (let i = 0; i < parsed.data.rows.length; i += 1) {
        const row = parsed.data.rows[i];
        const cleanNisn = row.nisn.trim();
        const classId = classByName.get(row.class_name.trim().toLowerCase());

        if (existingNisnSet.has(cleanNisn)) {
          skipped += 1;
          errors.push({
            row: i + 1,
            nisn: cleanNisn,
            reason: 'NISN sudah terdaftar di sistem.',
          });
          continue;
        }

        if (!classId) {
          skipped += 1;
          errors.push({
            row: i + 1,
            nisn: cleanNisn,
            reason: `Kelas "${row.class_name}" tidak ditemukan pada master kelas.`,
          });
          continue;
        }

        const safeEmail =
          row.email || `${cleanNisn.replace(/[^a-zA-Z0-9]/g, '')}@siswa.educore.local`;
        const safePassword =
          row.password || `${crypto.randomBytes(9).toString('base64url')}A1!`;

        const { data: createdAuth, error: authErr } =
          await adminClient.auth.admin.createUser({
            email: safeEmail,
            password: safePassword,
            email_confirm: true,
          });

        if (authErr || !createdAuth?.user) {
          skipped += 1;
          errors.push({
            row: i + 1,
            nisn: cleanNisn,
            reason: authErr?.message || 'Gagal membuat akun Auth siswa.',
          });
          continue;
        }

        const userId = createdAuth.user.id;
        const { data: profileRow, error: profErr } = await adminClient
          .from('profiles')
          .insert({
            id: userId,
            role: 'siswa',
            full_name: row.full_name.trim(),
            nisn: cleanNisn,
          })
          .select()
          .single();

        if (profErr) {
          await adminClient.auth.admin.deleteUser(userId);
          skipped += 1;
          errors.push({
            row: i + 1,
            nisn: cleanNisn,
            reason: profErr.message,
          });
          continue;
        }

        const { data: studentRow, error: stuErr } = await adminClient
          .from('students')
          .insert({
            profile_id: userId,
            class_id: classId,
            guardian_id: null,
            enrollment_year: row.enrollment_year,
            is_active: true,
          })
          .select()
          .single();

        if (stuErr) {
          await adminClient.from('profiles').delete().eq('id', userId);
          await adminClient.auth.admin.deleteUser(userId);
          skipped += 1;
          errors.push({
            row: i + 1,
            nisn: cleanNisn,
            reason: stuErr.message,
          });
          continue;
        }

        existingNisnSet.add(cleanNisn);
        inserted += 1;
        createdProfiles.push(profileRow);
        createdStudents.push(studentRow);
      }

      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'IMPORT_STUDENTS_CSV',
        entity: 'students',
        entity_id: null,
        payload: {
          total_rows: parsed.data.rows.length,
          inserted,
          skipped,
        },
      });

      res.json({
        data: {
          inserted,
          skipped,
          errors,
          createdProfiles,
          createdStudents,
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // POST /api/grades/upsert — Grade entries (Tugas, UTS, UAS)
  // --------------------------------------------------------------------------
  app.post(
    '/api/grades/upsert',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'guru' && identity.role !== 'super_admin')
      ) {
        res.status(403).json({
          error: 'Hanya Guru atau Super Admin yang dapat menyimpan nilai.',
        });
        return;
      }
      const parsed = GradesUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Payload nilai tidak valid. Pastikan nilai berada pada rentang 0–100.',
        });
        return;
      }

      if (identity.isDemo) {
        const nowIso = new Date().toISOString();
        const demoRows = parsed.data.records.map((r) => ({
          id: nanoid(12),
          ...r,
          recorded_by: identity.userId,
          created_at: nowIso,
        }));
        res.json({
          data: demoRows,
          weights: { tugas: 0.3, uts: 0.3, uas: 0.4 },
        });
        return;
      }

      const client =
        (identity.accessToken
          ? createServerUserClient(identity.accessToken)
          : null) ?? createServerAdminClient();
      if (!client) {
        res.status(503).json({ error: 'Koneksi Supabase tidak tersedia.' });
        return;
      }

      const rows = parsed.data.records.map((r) => ({
        student_id: r.student_id,
        class_id: r.class_id,
        subject: r.subject,
        component: r.component,
        score: Number(r.score),
        recorded_by: identity.userId,
      }));

      const { data, error } = await client
        .from('grade_entries')
        .upsert(rows, { onConflict: 'student_id,subject,component' })
        .select();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data, weights: { tugas: 0.3, uts: 0.3, uas: 0.4 } });
    })
  );

  // --------------------------------------------------------------------------
  // GET /api/grades/summary — Server-computed final score (30% Tugas, 30% UTS, 40% UAS)
  // --------------------------------------------------------------------------
  app.get(
    '/api/grades/summary',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const studentId =
        typeof req.query.student_id === 'string' ? req.query.student_id.trim() : '';
      const classId =
        typeof req.query.class_id === 'string' ? req.query.class_id.trim() : '';
      const subjectFilter =
        typeof req.query.subject === 'string' ? req.query.subject.trim() : '';

      let rawEntries = INITIAL_GRADE_ENTRIES;

      if (!identity.isDemo) {
        const userClient = identity.accessToken
          ? createServerUserClient(identity.accessToken)
          : null;
        const client = userClient ?? createServerAdminClient();
        if (!client) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        let query = client.from('grade_entries').select('*');
        if (studentId) query = query.eq('student_id', studentId);
        if (classId) query = query.eq('class_id', classId);
        if (subjectFilter) query = query.ilike('subject', subjectFilter);

        const { data, error } = await query;
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        rawEntries = data || [];
      } else {
        rawEntries = INITIAL_GRADE_ENTRIES.filter((g) => {
          if (studentId && g.student_id !== studentId) return false;
          if (classId && g.class_id !== classId) return false;
          if (
            subjectFilter &&
            g.subject.trim().toLowerCase() !== subjectFilter.toLowerCase()
          ) {
            return false;
          }
          return true;
        });
      }

      const grouped = new Map<
        string,
        {
          student_id: string;
          class_id: string;
          subject: string;
          tugas: number | null;
          uts: number | null;
          uas: number | null;
        }
      >();

      for (const row of rawEntries) {
        const key = `${row.student_id}::${row.subject.trim().toLowerCase()}`;
        const existing = grouped.get(key) || {
          student_id: row.student_id,
          class_id: row.class_id,
          subject: row.subject,
          tugas: null,
          uts: null,
          uas: null,
        };
        existing[row.component] = Number(row.score);
        grouped.set(key, existing);
      }

      const summaries = Array.from(grouped.values()).map((item) => ({
        ...item,
        final_score: computeWeightedFinalScore({
          tugas: item.tugas,
          uts: item.uts,
          uas: item.uas,
        }),
      }));

      res.json({
        data: {
          weights: { tugas: 0.3, uts: 0.3, uas: 0.4 },
          formula: '0.30 × Tugas + 0.30 × UTS + 0.40 × UAS',
          summaries,
        },
        summaries,
        weights: { tugas: 0.3, uts: 0.3, uas: 0.4 },
      });
    })
  );

  // --------------------------------------------------------------------------
  // GET /api/invoices/summary & POST /api/invoices/bulk-generate (Modul 3A)
  // --------------------------------------------------------------------------
  app.get(
    '/api/invoices/summary',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah')
      ) {
        res.status(403).json({
          error: 'Hanya Super Admin / TU atau Kepala Sekolah yang dapat melihat ringkasan SPP.',
        });
        return;
      }

      let rows = INITIAL_INVOICES;
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('invoices')
          .select('amount, status, period_month, period_year');
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        rows = (data || []) as typeof INITIAL_INVOICES;
      }

      const totalPaidAmount = rows
        .filter((i) => i.status === 'paid')
        .reduce((acc, i) => acc + Number(i.amount || 0), 0);
      const totalArrearsAmount = rows
        .filter((i) => i.status === 'unpaid' || i.status === 'pending_verification' || i.status === 'rejected')
        .reduce((acc, i) => acc + Number(i.amount || 0), 0);

      const summary = {
        total_paid_amount: totalPaidAmount,
        total_arrears_amount: totalArrearsAmount,
        paid_count: rows.filter((i) => i.status === 'paid').length,
        pending_count: rows.filter((i) => i.status === 'pending_verification').length,
        unpaid_count: rows.filter((i) => i.status === 'unpaid').length,
        rejected_count: rows.filter((i) => i.status === 'rejected').length,
        total_count: rows.length,
      };

      res.json({ data: summary, ...summary });
    })
  );

  app.post(
    '/api/invoices/bulk-generate',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang berwenang menerbitkan tagihan massal.',
        });
        return;
      }

      const parsed = BulkInvoicesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Parameter tagihan massal tidak valid. Pastikan kelas, bulan, tahun, dan nominal benar.',
        });
        return;
      }

      const { class_id, period_month, period_year, amount, preview } = parsed.data;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.' });
          return;
        }

        const { data: classStudents, error: stuErr } = await adminClient
          .from('students')
          .select('id, profile_id, profiles:profile_id(full_name, nisn)')
          .eq('class_id', class_id)
          .eq('is_active', true);

        if (stuErr) {
          res.status(500).json({ error: stuErr.message });
          return;
        }

        const studentIds = (classStudents || []).map((s) => s.id);
        const existingSet = new Set<string>();
        if (studentIds.length > 0) {
          const { data: existingInv } = await adminClient
            .from('invoices')
            .select('student_id')
            .in('student_id', studentIds)
            .eq('period_month', period_month)
            .eq('period_year', period_year);
          for (const inv of existingInv || []) {
            existingSet.add(inv.student_id);
          }
        }

        const toCreateStudents = (classStudents || []).filter((s) => !existingSet.has(s.id));
        const skippedCount = (classStudents || []).length - toCreateStudents.length;

        if (preview) {
          const studentPreviews = (classStudents || []).map((s) => {
            const prof = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
            return {
              student_id: s.id,
              full_name: (prof as { full_name?: string } | null)?.full_name || 'Siswa',
              nisn: (prof as { nisn?: string } | null)?.nisn || '-',
              already_exists: existingSet.has(s.id),
            };
          });
          res.json({
            data: {
              to_bill_count: toCreateStudents.length,
              skipped_count: skippedCount,
              total_amount: toCreateStudents.length * amount,
              student_previews: studentPreviews,
            },
          });
          return;
        }

        let createdInvoices: unknown[] = [];
        if (toCreateStudents.length > 0) {
          const payload = toCreateStudents.map((s) => ({
            student_id: s.id,
            period_month,
            period_year,
            amount,
            status: 'unpaid',
          }));
          const { data: insertedRows, error: insErr } = await adminClient
            .from('invoices')
            .upsert(payload, {
              onConflict: 'student_id,period_month,period_year',
              ignoreDuplicates: true,
            })
            .select();
          if (insErr) {
            res.status(500).json({ error: insErr.message });
            return;
          }
          createdInvoices = insertedRows || [];
        }

        await adminClient.from('audit_logs').insert({
          actor_id: identity.userId,
          action: 'BULK_GENERATE_INVOICES',
          entity: 'invoices',
          entity_id: class_id,
          payload: {
            period_month,
            period_year,
            amount,
            inserted: createdInvoices.length,
            skipped: skippedCount,
          },
        });

        res.status(201).json({
          data: {
            inserted: createdInvoices.length,
            skipped: skippedCount,
            total_amount: createdInvoices.length * amount,
            created_invoices: createdInvoices,
          },
          inserted: createdInvoices.length,
          skipped: skippedCount,
          total_amount: createdInvoices.length * amount,
        });
        return;
      }

      // Demo fallback
      const demoClassStudents = INITIAL_STUDENTS.filter(
        (s) => s.class_id === class_id && s.is_active
      );
      const demoExisting = new Set(
        INITIAL_INVOICES.filter(
          (inv) => inv.period_month === period_month && inv.period_year === period_year
        ).map((inv) => inv.student_id)
      );
      const toBill = demoClassStudents.filter((s) => !demoExisting.has(s.id));
      const skipped = demoClassStudents.length - toBill.length;

      res.json({
        data: {
          to_bill_count: toBill.length,
          inserted: toBill.length,
          skipped,
          skipped_count: skipped,
          total_amount: toBill.length * amount,
          student_previews: demoClassStudents.map((s) => {
            const prof = INITIAL_PROFILES.find((p) => p.id === s.profile_id);
            return {
              student_id: s.id,
              full_name: prof?.full_name || 'Siswa',
              nisn: prof?.nisn || '-',
              already_exists: demoExisting.has(s.id),
            };
          }),
          demoMode: true,
        },
        inserted: toBill.length,
        skipped,
        total_amount: toBill.length * amount,
      });
    })
  );

  // --------------------------------------------------------------------------
  // POST /api/upload — Presigned R2 PutObjectCommand with strict checks
  // --------------------------------------------------------------------------
  app.post(
    '/api/upload',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid. Silakan login kembali.' });
        return;
      }

      const parsed = UploadRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'File tidak valid. Gunakan format JPEG, PNG, atau WEBP dengan ukuran maksimal 2 MB.',
        });
        return;
      }

      const { purpose, entity_id, content_type, file_size_bytes } = parsed.data;

      if (
        purpose !== 'material_file' &&
        !ALLOWED_UPLOAD_MIME_TYPES.includes(
          content_type as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number]
        )
      ) {
        res.status(400).json({
          error:
            'File tidak valid. Gunakan format JPEG, PNG, atau WEBP dengan ukuran maksimal 2 MB.',
        });
        return;
      }

      const allowedRolesByPurpose: Record<string, UserRole[]> = {
        invoice_proof: ['wali_murid', 'super_admin'],
        question_image: ['guru', 'super_admin'],
        ticket_attachment: ['siswa', 'guru', 'guru_bk', 'super_admin'],
        material_file: ['guru', 'super_admin'],
        asset_photo: ['super_admin'],
        school_logo: ['super_admin'],
      };

      if (!allowedRolesByPurpose[purpose].includes(identity.role)) {
        res.status(403).json({
          error: 'Role Anda tidak memiliki izin untuk mengunggah file jenis ini.',
        });
        return;
      }

      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          if (purpose === 'invoice_proof') {
            const { data: inv } = await userClient
              .from('invoices')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!inv) {
              res.status(403).json({
                error: 'Tagihan tidak ditemukan atau bukan milik akun Anda.',
              });
              return;
            }
          } else if (purpose === 'question_image') {
            const { data: qRow } = await userClient
              .from('cbt_questions')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            const { data: examRow } = qRow
              ? { data: qRow }
              : await userClient
                  .from('cbt_exams')
                  .select('id')
                  .eq('id', entity_id)
                  .maybeSingle();
            if (!examRow) {
              res.status(403).json({
                error: 'Soal atau ujian CBT tidak ditemukan atau bukan milik Anda.',
              });
              return;
            }
          }
        }
      }

      const objectKey = buildUserScopedObjectKey({
        userId: identity.userId,
        purpose,
        entityId: entity_id,
        contentType: content_type,
      });

      const signed = await createPresignedPutUrl({
        objectKey,
        contentType: content_type,
        fileSizeBytes: file_size_bytes,
      });

      res.json({
        data: {
          uploadUrl: signed.uploadUrl,
          objectKey,
          mode: signed.mode,
        },
        uploadUrl: signed.uploadUrl,
        objectKey,
        mode: signed.mode,
      });
    })
  );

  // --------------------------------------------------------------------------
  // PUT & GET /api/upload/local-* — Preview buffer when R2 isn't configured
  // --------------------------------------------------------------------------
  app.put('/api/upload/local-put', (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    const contentType = req.headers['content-type'] || '';
    if (!key || !key.startsWith('users/')) {
      res.status(400).json({ error: 'Object key tidak valid.' });
      return;
    }
    if (
      !ALLOWED_MATERIAL_MIME_TYPES.includes(
        contentType as (typeof ALLOWED_MATERIAL_MIME_TYPES)[number]
      )
    ) {
      res.status(400).json({ error: 'Tipe file tidak diizinkan.' });
      return;
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Ukuran file melebihi batas 2 MB.' });
      return;
    }
    localObjectPreviewStore.set(key, {
      buffer: buf,
      contentType,
      uploadedBy: key.split('/')[1] || 'unknown',
      createdAt: Date.now(),
    });
    res.status(200).json({ data: { ok: true, objectKey: key }, ok: true, objectKey: key });
  });

  app.get('/api/upload/local-get', (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    const entry = localObjectPreviewStore.get(key);
    if (!entry) {
      res.status(404).json({ error: 'Lampiran pratinjau tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Type', entry.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(entry.buffer);
  });

  // --------------------------------------------------------------------------
  // POST /api/upload/link — Server-verified attachment linking
  // --------------------------------------------------------------------------
  app.post(
    '/api/upload/link',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const parsed = UploadLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload penautan berkas tidak valid.' });
        return;
      }

      const { purpose, entity_id, object_key } = parsed.data;
      const expectedPrefix = `users/${identity.userId.replace(/[^a-zA-Z0-9_-]/g, '')}/${purpose}/`;
      if (!object_key.startsWith(expectedPrefix)) {
        res.status(403).json({
          error: 'Object key tidak sesuai dengan prefix kepemilikan sesi Anda.',
        });
        return;
      }

      if (!identity.isDemo && identity.accessToken) {
        const adminClient = createServerAdminClient();
        const userClient = createServerUserClient(identity.accessToken);
        if (adminClient && userClient) {
          if (purpose === 'invoice_proof') {
            const { data: inv } = await userClient
              .from('invoices')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!inv) {
              res.status(403).json({ error: 'Akses tagihan ditolak.' });
              return;
            }
            const { error: updErr } = await adminClient
              .from('invoices')
              .update({
                proof_object_key: object_key,
                status: 'pending_verification',
                rejection_reason: null,
              })
              .eq('id', entity_id);
            if (updErr) {
              res.status(500).json({ error: updErr.message });
              return;
            }
          } else if (purpose === 'question_image') {
            const { error: qErr } = await adminClient
              .from('cbt_questions')
              .update({ image_key: object_key })
              .eq('id', entity_id);
            if (qErr) {
              res.status(500).json({ error: qErr.message });
              return;
            }
          } else if (purpose === 'ticket_attachment') {
            await adminClient.from('audit_logs').insert({
              actor_id: identity.userId,
              action: 'ATTACH_FILE',
              entity: 'service_tickets',
              entity_id,
              payload: { object_key },
            });
          } else if (purpose === 'material_file') {
            await adminClient
              .from('materials')
              .update({ file_key: object_key })
              .eq('id', entity_id);
          } else if (purpose === 'asset_photo') {
            await adminClient
              .from('assets')
              .update({ photo_key: object_key })
              .eq('id', entity_id);
          } else if (purpose === 'school_logo') {
            await adminClient
              .from('school_settings')
              .update({ logo_key: object_key, updated_at: new Date().toISOString() })
              .eq('id', 1);
          }
        }
      }

      res.json({
        data: { linked: true, purpose, entity_id, object_key },
        linked: true,
        purpose,
        entity_id,
        object_key,
      });
    })
  );

  // --------------------------------------------------------------------------
  // GET /api/upload/signed-get — Signed R2 GET URL
  // --------------------------------------------------------------------------
  app.get(
    '/api/upload/signed-get',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const key = typeof req.query.key === 'string' ? req.query.key : '';
      if (!key) {
        res.status(400).json({ error: 'Parameter key wajib diisi.' });
        return;
      }

      if (key.startsWith('demo/')) {
        res.json({
          data: { viewUrl: null, isDemoAsset: true, objectKey: key },
          viewUrl: null,
          isDemoAsset: true,
          objectKey: key,
        });
        return;
      }

      const signed = await createPresignedGetUrl(key);
      res.json({
        data: { viewUrl: signed.viewUrl, mode: signed.mode },
        viewUrl: signed.viewUrl,
        mode: signed.mode,
      });
    })
  );

  // --------------------------------------------------------------------------
  // POST /api/invoices/:invoiceId/verify — TU verification + nanoid receipt_code
  // --------------------------------------------------------------------------
  app.post(
    '/api/invoices/:invoiceId/verify',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error:
            'Hanya Super Admin / TU yang berwenang memverifikasi pembayaran.',
        });
        return;
      }

      const parsed = VerifyInvoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload verifikasi tidak valid.' });
        return;
      }

      const { decision, rejection_reason } = parsed.data;
      if (
        decision === 'reject' &&
        (!rejection_reason || rejection_reason.length < 3)
      ) {
        res.status(400).json({
          error: 'Alasan penolakan (rejection_reason) wajib diisi.',
        });
        return;
      }

      const invoiceId = req.params.invoiceId;
      const nowIso = new Date().toISOString();
      const receiptCode = decision === 'approve' ? nanoid(12).toUpperCase() : null;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const updatePayload =
            decision === 'approve'
              ? {
                  status: 'paid',
                  receipt_code: receiptCode,
                  rejection_reason: null,
                  verified_by: identity.userId,
                  verified_at: nowIso,
                }
              : {
                  status: 'rejected',
                  rejection_reason,
                  verified_by: identity.userId,
                  verified_at: nowIso,
                };

          const { data: updated, error } = await adminClient
            .from('invoices')
            .update(updatePayload)
            .eq('id', invoiceId)
            .select()
            .single();

          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }

          await adminClient.from('audit_logs').insert({
            actor_id: identity.userId,
            action:
              decision === 'approve'
                ? 'VERIFY_INVOICE_PAID'
                : 'REJECT_INVOICE_PROOF',
            entity: 'invoices',
            entity_id: invoiceId,
            payload: updatePayload,
          });

          res.json({ data: { invoice: updated }, invoice: updated });
          return;
        }
      }

      const demoRes = {
        invoice_id: invoiceId,
        status: decision === 'approve' ? 'paid' : 'rejected',
        receipt_code: receiptCode,
        rejection_reason: decision === 'reject' ? rejection_reason : null,
        verified_by: identity.userId,
        verified_at: nowIso,
      };
      res.json({ data: demoRes, ...demoRes });
    })
  );

  // --------------------------------------------------------------------------
  // GET /api/verify/:receipt_code — Public Zero-PII Receipt Verification
  // --------------------------------------------------------------------------
  app.get(
    '/api/verify/:receipt_code',
    asyncHandler(async (req: Request, res: Response) => {
      const code = (req.params.receipt_code || '').trim();
      if (!code) {
        res.status(404).json({ error: 'Kuitansi tidak ditemukan.' });
        return;
      }

      const adminClient = createServerAdminClient();
      if (adminClient) {
        const { data: inv } = await adminClient
          .from('invoices')
          .select(
            'receipt_code, period_month, period_year, amount, status, verified_at, students(profiles:profile_id(full_name))'
          )
          .eq('receipt_code', code)
          .maybeSingle();

        if (!inv) {
          res.status(404).json({ error: 'Kuitansi tidak ditemukan.' });
          return;
        }

        const rawStudent = inv.students as unknown as
          | { profiles?: { full_name?: string } | Array<{ full_name?: string }> }
          | null;
        const profileObj = Array.isArray(rawStudent?.profiles)
          ? rawStudent?.profiles[0]
          : rawStudent?.profiles;
        const fullName = profileObj?.full_name || 'Siswa Terdaftar';

        const result = {
          receipt_code: inv.receipt_code,
          masked_student_name: maskStudentName(fullName),
          period_month: inv.period_month,
          period_year: inv.period_year,
          amount: inv.amount,
          status: inv.status,
          verified_at: inv.verified_at,
        };
        res.json({ data: result, ...result });
        return;
      }

      const demoInv = INITIAL_INVOICES.find((inv) => inv.receipt_code === code);
      if (!demoInv) {
        res.status(404).json({ error: 'Kuitansi tidak ditemukan.' });
        return;
      }
      const demoStudent = INITIAL_STUDENTS.find(
        (s) => s.id === demoInv.student_id
      );
      const demoProfile = INITIAL_PROFILES.find(
        (p) => p.id === demoStudent?.profile_id
      );

      const demoResult = {
        receipt_code: demoInv.receipt_code,
        masked_student_name: maskStudentName(demoProfile?.full_name || 'Siswa'),
        period_month: demoInv.period_month,
        period_year: demoInv.period_year,
        amount: demoInv.amount,
        status: demoInv.status,
        verified_at: demoInv.verified_at,
      };
      res.json({ data: demoResult, ...demoResult });
    })
  );

  // --------------------------------------------------------------------------
  // CBT Endpoints: /api/cbt/start, /api/cbt/:attemptId/event, /submit
  // --------------------------------------------------------------------------
  app.post(
    '/api/cbt/start',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res
          .status(403)
          .json({ error: 'Hanya siswa yang dapat memulai ujian CBT.' });
        return;
      }

      const parsed = CbtStartSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data ujian tidak valid.' });
        return;
      }

      const startedAt = new Date();
      let durationMinutes = parsed.data.duration_minutes ?? 30;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const { data: exam } = await adminClient
            .from('cbt_exams')
            .select('id, duration_minutes, is_published')
            .eq('id', parsed.data.exam_id)
            .single();

          if (!exam || !exam.is_published) {
            res.status(404).json({
              error: 'Ujian tidak ditemukan atau belum dipublikasikan.',
            });
            return;
          }
          durationMinutes = exam.duration_minutes;

          const { data: student } = await adminClient
            .from('students')
            .select('id')
            .eq('profile_id', identity.userId)
            .single();

          if (!student) {
            res.status(403).json({ error: 'Profil siswa tidak ditemukan.' });
            return;
          }

          const { data: existingAttempt } = await adminClient
            .from('cbt_attempts')
            .select('*')
            .eq('exam_id', exam.id)
            .eq('student_id', student.id)
            .maybeSingle();

          if (existingAttempt) {
            if (
              existingAttempt.submitted_at === null &&
              !existingAttempt.is_terminated &&
              existingAttempt.tab_switch_count === 0
            ) {
              const { count: ansCount } = await adminClient
                .from('cbt_answers')
                .select('id', { count: 'exact', head: true })
                .eq('attempt_id', existingAttempt.id);
              if ((ansCount ?? 0) === 0) {
                const freshDeadline = new Date(
                  startedAt.getTime() + durationMinutes * 60 * 1000
                );
                const { data: refreshed } = await adminClient
                  .from('cbt_attempts')
                  .update({
                    started_at: startedAt.toISOString(),
                    deadline_at: freshDeadline.toISOString(),
                  })
                  .eq('id', existingAttempt.id)
                  .select()
                  .single();
                res.json({
                  data: { attempt: refreshed || existingAttempt },
                  attempt: refreshed || existingAttempt,
                });
                return;
              }
            }
            res.json({ data: { attempt: existingAttempt }, attempt: existingAttempt });
            return;
          }

          const deadlineAt = new Date(
            startedAt.getTime() + durationMinutes * 60 * 1000
          );

          const { data: attempt, error } = await adminClient
            .from('cbt_attempts')
            .insert({
              exam_id: exam.id,
              student_id: student.id,
              started_at: startedAt.toISOString(),
              deadline_at: deadlineAt.toISOString(),
            })
            .select()
            .single();

          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }

          res.json({ data: { attempt }, attempt });
          return;
        }
      }

      const deadlineAt = new Date(
        startedAt.getTime() + durationMinutes * 60 * 1000
      );
      res.json({
        data: {
          started_at: startedAt.toISOString(),
          deadline_at: deadlineAt.toISOString(),
        },
        started_at: startedAt.toISOString(),
        deadline_at: deadlineAt.toISOString(),
      });
    })
  );

  app.post(
    '/api/cbt/:attemptId/event',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const parsed = CbtEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Event tidak valid.' });
        return;
      }

      const attemptId = req.params.attemptId;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const { data: attempt } = await adminClient
            .from('cbt_attempts')
            .select(
              'id, exam_id, tab_switch_count, is_terminated, submitted_at'
            )
            .eq('id', attemptId)
            .single();

          if (!attempt) {
            res.status(404).json({ error: 'Attempt ujian tidak ditemukan.' });
            return;
          }

          if (attempt.submitted_at || attempt.is_terminated) {
            const unchanged = {
              tab_switch_count: attempt.tab_switch_count,
              is_terminated: attempt.is_terminated,
              submitted_at: attempt.submitted_at,
            };
            res.json({ data: unchanged, ...unchanged });
            return;
          }

          const { data: exam } = await adminClient
            .from('cbt_exams')
            .select('max_tab_switches')
            .eq('id', attempt.exam_id)
            .single();

          const nextCount = attempt.tab_switch_count + 1;
          const maxSwitches = exam?.max_tab_switches ?? 3;
          const shouldTerminate = nextCount > maxSwitches;
          const nowIso = new Date().toISOString();

          const { data: updated, error } = await adminClient
            .from('cbt_attempts')
            .update({
              tab_switch_count: nextCount,
              is_terminated: shouldTerminate,
              submitted_at: shouldTerminate ? nowIso : null,
            })
            .eq('id', attemptId)
            .select()
            .single();

          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }

          const payload = {
            tab_switch_count: updated.tab_switch_count,
            is_terminated: updated.is_terminated,
            submitted_at: updated.submitted_at,
          };
          res.json({ data: payload, ...payload });
          return;
        }
      }

      const nextCount = (parsed.data.current_count ?? 0) + 1;
      const maxAllowed = parsed.data.max_tab_switches ?? 3;
      const terminated = nextCount > maxAllowed;
      const demoPayload = {
        tab_switch_count: nextCount,
        is_terminated: terminated,
        submitted_at: terminated ? new Date().toISOString() : null,
      };
      res.json({ data: demoPayload, ...demoPayload });
    })
  );

  app.post(
    '/api/cbt/:attemptId/submit',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const parsed = CbtSubmitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload submit ujian tidak valid.' });
        return;
      }

      const attemptId = req.params.attemptId;
      const now = new Date();

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const { data: attempt } = await adminClient
            .from('cbt_attempts')
            .select('*')
            .eq('id', attemptId)
            .single();

          if (!attempt) {
            res.status(404).json({ error: 'Attempt ujian tidak ditemukan.' });
            return;
          }

          const deadline = new Date(attempt.deadline_at);
          if (
            now.getTime() > deadline.getTime() + 15000 &&
            !attempt.is_terminated
          ) {
            res.status(400).json({
              error: 'Waktu ujian telah habis (melewati deadline_at server).',
            });
            return;
          }

          const { data: questions } = await adminClient
            .from('cbt_questions')
            .select('id, correct_option')
            .eq('exam_id', attempt.exam_id);

          const { data: answers } = await adminClient
            .from('cbt_answers')
            .select('id, question_id, selected_option')
            .eq('attempt_id', attemptId);

          const totalQuestions = questions?.length || 0;
          let correctCount = 0;

          if (questions && answers) {
            const answerMap = new Map(
              answers.map((a) => [a.question_id, a.selected_option])
            );
            for (const q of questions) {
              const selected = answerMap.get(q.id) || null;
              const isCorrect = selected === q.correct_option;
              if (isCorrect) correctCount += 1;

              await adminClient
                .from('cbt_answers')
                .update({ is_correct: isCorrect })
                .eq('attempt_id', attemptId)
                .eq('question_id', q.id);
            }
          }

          const score =
            totalQuestions > 0
              ? Number(((correctCount / totalQuestions) * 100).toFixed(2))
              : 0;

          const { data: updatedAttempt, error } = await adminClient
            .from('cbt_attempts')
            .update({
              score,
              submitted_at: attempt.submitted_at || now.toISOString(),
            })
            .eq('id', attemptId)
            .select()
            .single();

          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }

          res.json({
            data: { attempt: updatedAttempt, score, correctCount, totalQuestions },
            attempt: updatedAttempt,
            score,
            correctCount,
            totalQuestions,
          });
          return;
        }
      }

      if (parsed.data.deadline_at && !parsed.data.is_terminated) {
        const deadline = new Date(parsed.data.deadline_at);
        if (now.getTime() > deadline.getTime() + 15000) {
          res.status(400).json({
            error: 'Batas waktu server (deadline_at) telah terlewati.',
          });
          return;
        }
      }

      const demoSubmit = {
        attempt_id: attemptId,
        submitted_at: now.toISOString(),
        validated: true,
      };
      res.json({ data: demoSubmit, ...demoSubmit });
    })
  );

  // --------------------------------------------------------------------------
  // CBT Exam & Question Management + AI Generator + Reset Attempt (Modul 2)
  // --------------------------------------------------------------------------
  app.post(
    '/api/cbt/exams',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya Guru atau Super Admin yang dapat membuat ujian CBT.' });
        return;
      }
      const parsed = CbtExamCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data paket ujian tidak valid.' });
        return;
      }
      const { starts_at, ends_at } = parsed.data;
      if (starts_at && ends_at && new Date(ends_at).getTime() <= new Date(starts_at).getTime()) {
        res.status(400).json({
          error: 'Waktu selesai ujian (ends_at) harus lebih besar dari waktu mulai (starts_at).',
        });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('cbt_exams')
          .insert({
            title: parsed.data.title,
            class_id: parsed.data.class_id,
            duration_minutes: parsed.data.duration_minutes,
            shuffle_questions: parsed.data.shuffle_questions,
            max_tab_switches: parsed.data.max_tab_switches,
            starts_at: starts_at ?? null,
            ends_at: ends_at ?? null,
            created_by: identity.userId,
            is_published: false,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          starts_at: starts_at ?? null,
          ends_at: ends_at ?? null,
          created_by: identity.userId,
          is_published: false,
        },
      });
    })
  );

  app.patch(
    '/api/cbt/exams/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CbtExamPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan ujian tidak valid.' });
        return;
      }
      const examId = req.params.id;
      const { starts_at, ends_at, is_published } = parsed.data;
      if (starts_at && ends_at && new Date(ends_at).getTime() <= new Date(starts_at).getTime()) {
        res.status(400).json({
          error: 'Waktu selesai ujian (ends_at) harus lebih besar dari waktu mulai (starts_at).',
        });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: exam } = await adminClient
          .from('cbt_exams')
          .select('*')
          .eq('id', examId)
          .maybeSingle();
        if (!exam) {
          res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru' && exam.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda bukan pembuat paket ujian ini.' });
          return;
        }

        const finalStart = starts_at !== undefined ? starts_at : exam.starts_at;
        const finalEnd = ends_at !== undefined ? ends_at : exam.ends_at;
        if (finalStart && finalEnd && new Date(finalEnd).getTime() <= new Date(finalStart).getTime()) {
          res.status(400).json({
            error: 'Waktu selesai ujian harus lebih besar dari waktu mulai.',
          });
          return;
        }

        if (is_published === true) {
          const { count } = await adminClient
            .from('cbt_questions')
            .select('id', { count: 'exact', head: true })
            .eq('exam_id', examId);
          if ((count ?? 0) < 1) {
            res.status(400).json({
              error: 'Ujian harus memiliki minimal 1 soal sebelum dipublikasikan.',
            });
            return;
          }
        }

        const { data: updated, error } = await adminClient
          .from('cbt_exams')
          .update(parsed.data)
          .eq('id', examId)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: updated });
        return;
      }

      if (is_published === true) {
        const qCount = INITIAL_CBT_QUESTIONS.filter((q) => q.exam_id === examId).length;
        if (INITIAL_CBT_EXAMS.some((e) => e.id === examId) && qCount < 1) {
          res.status(400).json({
            error: 'Ujian harus memiliki minimal 1 soal sebelum dipublikasikan.',
          });
          return;
        }
      }
      res.json({ data: { id: examId, ...parsed.data } });
    })
  );

  app.post(
    '/api/cbt/questions',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CbtQuestionUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Pertanyaan, seluruh opsi A–D, dan kunci jawaban wajib diisi lengkap.',
        });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { count } = await adminClient
          .from('cbt_questions')
          .select('id', { count: 'exact', head: true })
          .eq('exam_id', parsed.data.exam_id);
        const { data, error } = await adminClient
          .from('cbt_questions')
          .insert({
            exam_id: parsed.data.exam_id,
            question_text: parsed.data.question_text,
            options: parsed.data.options,
            correct_option: parsed.data.correct_option,
            image_key: parsed.data.image_key ?? null,
            order_index: (count ?? 0) + 1,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          image_key: parsed.data.image_key ?? null,
          order_index: 1,
        },
      });
    })
  );

  app.post(
    '/api/cbt/questions/batch',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CbtQuestionBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload batch soal CBT tidak valid.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: exam } = await adminClient
          .from('cbt_exams')
          .select('id, created_by')
          .eq('id', parsed.data.exam_id)
          .maybeSingle();
        if (!exam) {
          res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru' && exam.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda tidak memiliki izin mengubah bank soal ujian ini.' });
          return;
        }

        const { count } = await adminClient
          .from('cbt_questions')
          .select('id', { count: 'exact', head: true })
          .eq('exam_id', parsed.data.exam_id);
        const startOrder = (count ?? 0) + 1;

        const rows = parsed.data.questions.map((q, idx) => ({
          exam_id: parsed.data.exam_id,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          image_key: null,
          order_index: startOrder + idx,
        }));

        const { data, error } = await adminClient
          .from('cbt_questions')
          .insert(rows)
          .select();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }

      res.status(201).json({
        data: parsed.data.questions.map((q, idx) => ({
          id: nanoid(12),
          exam_id: parsed.data.exam_id,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          image_key: null,
          order_index: idx + 1,
        })),
      });
    })
  );

  app.patch(
    '/api/cbt/questions/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CbtQuestionUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pembaruan soal tidak valid.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('cbt_questions')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }

      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/cbt/questions/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('cbt_questions')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }

      res.json({ data: { deleted: true, id: req.params.id } });
    })
  );

  app.post(
    '/api/cbt/questions/reorder',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CbtQuestionReorderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Urutan ID soal tidak valid.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        for (let i = 0; i < parsed.data.ordered_question_ids.length; i += 1) {
          const qId = parsed.data.ordered_question_ids[i];
          await adminClient
            .from('cbt_questions')
            .update({ order_index: i + 1 })
            .eq('id', qId)
            .eq('exam_id', parsed.data.exam_id);
        }
      }

      res.json({ data: { reordered: true, exam_id: parsed.data.exam_id } });
    })
  );

  app.post(
    '/api/ai/generate-questions',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'guru') {
        res.status(403).json({
          error: 'Hanya pengguna dengan role Guru yang dapat menggunakan generator soal AI.',
        });
        return;
      }

      const parsed = AiGenerateQuestionsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Parameter generator soal tidak valid. Pastikan mata pelajaran, tingkat, topik, jumlah (3–10), dan kesulitan terisi benar.',
        });
        return;
      }

      const todayKey = `${identity.userId}:${new Date().toISOString().slice(0, 10)}`;
      const usedToday = aiQuestionQuotaMap.get(todayKey) ?? 0;
      const MAX_DAILY_AI_QUESTIONS = 3;
      if (usedToday >= MAX_DAILY_AI_QUESTIONS) {
        res.status(429).json({
          error:
            'Batas harian generator soal AI tercapai (maksimal 3 permintaan per guru per hari). Silakan coba lagi besok.',
        });
        return;
      }

      try {
        const questions = await generateCbtQuestionsWithGemini(parsed.data);
        aiQuestionQuotaMap.set(todayKey, usedToday + 1);
        const remainingQuota = Math.max(0, MAX_DAILY_AI_QUESTIONS - (usedToday + 1));

        res.json({
          data: {
            questions,
            remaining_quota: remainingQuota,
          },
          questions,
          remaining_quota: remainingQuota,
        });
      } catch (err) {
        if (err instanceof GeminiSchemaError) {
          res.status(422).json({ error: err.message });
          return;
        }
        if (err instanceof GeminiUnavailableError) {
          res.status(503).json({ error: err.message });
          return;
        }
        res.status(503).json({
          error:
            err instanceof Error
              ? err.message
              : 'Layanan Gemini AI sedang tidak tersedia.',
        });
      }
    })
  );

  app.post(
    '/api/cbt/:examId/attempts/:attemptId/reset',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'guru') {
        res.status(403).json({
          error: 'Hanya Guru pembuat ujian yang berwenang mereset pengerjaan CBT siswa.',
        });
        return;
      }

      const { examId, attemptId } = req.params;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }

        const { data: exam } = await adminClient
          .from('cbt_exams')
          .select('id, created_by, duration_minutes')
          .eq('id', examId)
          .maybeSingle();

        if (!exam) {
          res.status(404).json({ error: 'Ujian CBT tidak ditemukan.' });
          return;
        }
        if (exam.created_by !== identity.userId) {
          res.status(403).json({
            error: 'Anda tidak memiliki izin mereset pengerjaan pada ujian milik guru lain.',
          });
          return;
        }

        const { data: existingAttempt } = await adminClient
          .from('cbt_attempts')
          .select('id, student_id')
          .eq('id', attemptId)
          .eq('exam_id', examId)
          .maybeSingle();

        if (!existingAttempt) {
          res.status(404).json({ error: 'Attempt siswa tidak ditemukan.' });
          return;
        }

        await adminClient.from('cbt_answers').delete().eq('attempt_id', attemptId);
        const now = new Date();
        const freshDeadline = new Date(
          now.getTime() + (exam.duration_minutes || 30) * 60 * 1000
        );
        const { data: updatedAttempt, error: updErr } = await adminClient
          .from('cbt_attempts')
          .update({
            started_at: now.toISOString(),
            deadline_at: freshDeadline.toISOString(),
            submitted_at: null,
            score: null,
            tab_switch_count: 0,
            is_terminated: false,
          })
          .eq('id', attemptId)
          .eq('exam_id', examId)
          .select()
          .single();

        if (updErr) {
          res.status(500).json({ error: updErr.message });
          return;
        }

        await adminClient.from('audit_logs').insert({
          actor_id: identity.userId,
          action: 'RESET_CBT_ATTEMPT',
          entity: 'cbt_attempts',
          entity_id: attemptId,
          payload: { exam_id: examId, student_id: existingAttempt.student_id },
        });

        res.json({
          data: {
            reset: true,
            exam_id: examId,
            attempt_id: attemptId,
            attempt: updatedAttempt,
          },
        });
        return;
      }

      res.json({
        data: { reset: true, exam_id: examId, attempt_id: attemptId, demoMode: true },
      });
    })
  );

  app.get(
    '/api/cbt/:examId/analytics',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya Guru atau Super Admin yang dapat melihat analisis butir soal.' });
        return;
      }

      const { examId } = req.params;
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: exam } = await adminClient
          .from('cbt_exams')
          .select('id, created_by')
          .eq('id', examId)
          .maybeSingle();
        if (!exam) {
          res.status(404).json({ error: 'Ujian CBT tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru' && exam.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda tidak memiliki izin melihat analisis ujian guru lain.' });
          return;
        }

        const [{ data: questions }, { data: attempts }] = await Promise.all([
          adminClient
            .from('cbt_questions')
            .select('id, order_index, question_text, correct_option')
            .eq('exam_id', examId)
            .order('order_index', { ascending: true }),
          adminClient
            .from('cbt_attempts')
            .select('id')
            .eq('exam_id', examId)
            .not('submitted_at', 'is', null),
        ]);

        const attemptIds = (attempts || []).map((a) => a.id);
        let answers: Array<{ question_id: string; selected_option: string | null; is_correct: boolean | null }> = [];
        if (attemptIds.length > 0) {
          const { data: ansData } = await adminClient
            .from('cbt_answers')
            .select('question_id, selected_option, is_correct')
            .in('attempt_id', attemptIds);
          answers = (ansData || []) as typeof answers;
        }

        const rows = (questions || []).map((q) => {
          const qAns = answers.filter((a) => a.question_id === q.id);
          const correctCount = qAns.filter(
            (a) => a.is_correct === true || a.selected_option === q.correct_option
          ).length;
          const total = qAns.length;
          return {
            question_id: q.id,
            order_index: q.order_index,
            question_text: q.question_text,
            correct_option: q.correct_option,
            total_answers: total,
            correct_answers: correctCount,
            correct_pct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
          };
        });

        const sortedHardest = [...rows]
          .filter((r) => r.total_answers > 0)
          .sort((a, b) => a.correct_pct - b.correct_pct)
          .slice(0, 5);

        res.json({ data: { questions: rows, hardest_top_5: sortedHardest } });
        return;
      }

      const demoQuestions = INITIAL_CBT_QUESTIONS.filter((q) => q.exam_id === examId);
      const demoAttempts = INITIAL_CBT_ATTEMPTS.filter(
        (a) => a.exam_id === examId && Boolean(a.submitted_at)
      );
      const demoAttemptIds = new Set(demoAttempts.map((a) => a.id));
      const rows = demoQuestions.map((q) => {
        const qAns = INITIAL_CBT_ANSWERS.filter(
          (a) => a.question_id === q.id && demoAttemptIds.has(a.attempt_id)
        );
        const correctCount = qAns.filter(
          (a) => a.is_correct === true || a.selected_option === q.correct_option
        ).length;
        const total = qAns.length;
        return {
          question_id: q.id,
          order_index: q.order_index,
          question_text: q.question_text,
          correct_option: q.correct_option,
          total_answers: total,
          correct_answers: correctCount,
          correct_pct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
        };
      });
      const sortedHardest = [...rows]
        .filter((r) => r.total_answers > 0)
        .sort((a, b) => a.correct_pct - b.correct_pct)
        .slice(0, 5);
      res.json({ data: { questions: rows, hardest_top_5: sortedHardest } });
    })
  );

  // --------------------------------------------------------------------------
  // POST /api/tickets/triage & /api/tickets/anonymous
  // --------------------------------------------------------------------------
  app.post(
    '/api/tickets/triage',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const parsed = TicketTriageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload triase tiket tidak valid.' });
        return;
      }

      const { ticket_id } = parsed.data;
      let title = parsed.data.title || '';
      let description = parsed.data.description || '';
      let ticketType = parsed.data.ticket_type || 'konseling';

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const { data: ticket, error } = await adminClient
            .from('service_tickets')
            .select('id, title, description, ticket_type')
            .eq('id', ticket_id)
            .single();

          if (error || !ticket) {
            res.status(404).json({ error: 'Tiket tidak ditemukan.' });
            return;
          }

          title = ticket.title;
          description = ticket.description;
          ticketType = ticket.ticket_type;

          const result = await triageTicketWithGemini({
            title,
            description,
            ticketType,
          });

          await adminClient
            .from('service_tickets')
            .update({
              urgency: result.urgency,
              ai_summary: result.ai_summary,
              ai_fallback_used: result.ai_fallback_used,
              updated_at: new Date().toISOString(),
            })
            .eq('id', ticket_id);

          res.json({ data: { ticket_id, ...result }, ticket_id, ...result });
          return;
        }
      }

      if (!title || !description) {
        const demoTicket = INITIAL_TICKETS.find((t) => t.id === ticket_id);
        if (demoTicket) {
          title = demoTicket.title;
          description = demoTicket.description;
          ticketType = demoTicket.ticket_type;
        } else {
          res.status(400).json({
            error: 'Judul dan deskripsi tiket dibutuhkan untuk triase.',
          });
          return;
        }
      }

      const result = await triageTicketWithGemini({
        title,
        description,
        ticketType,
      });
      res.json({ data: { ticket_id, ...result }, ticket_id, ...result });
    })
  );

  app.post(
    '/api/tickets/anonymous',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res
          .status(401)
          .json({ error: 'Sesi diperlukan untuk mengakses formulir sekolah.' });
        return;
      }

      const parsed = AnonymousTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Judul, deskripsi, dan verifikasi Turnstile wajib diisi.',
        });
        return;
      }

      const turnstileCheck = await verifyTurnstileToken({
        token: parsed.data.turnstile_token,
        remoteIp: getClientIp(req),
      });

      if (!turnstileCheck.success) {
        res.status(403).json({
          error:
            'Verifikasi Cloudflare Turnstile gagal pada pengiriman tiket anonim.',
        });
        return;
      }

      const triage = await triageTicketWithGemini({
        title: parsed.data.title,
        description: parsed.data.description,
        ticketType: 'konseling',
      });

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const { data: created, error } = await adminClient
            .from('service_tickets')
            .insert({
              ticket_type: 'konseling',
              submitted_by: null,
              is_anonymous: true,
              title: parsed.data.title,
              description: parsed.data.description,
              urgency: triage.urgency,
              ai_summary: triage.ai_summary,
              ai_fallback_used: triage.ai_fallback_used,
              status: 'open',
            })
            .select()
            .single();

          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }
          res.json({ data: { ticket: created, triage }, ticket: created, triage });
          return;
        }
      }

      const demoTicket = {
        id: `anon-${nanoid(8)}`,
        ticket_type: 'konseling' as const,
        submitted_by: null,
        is_anonymous: true,
        title: parsed.data.title,
        description: parsed.data.description,
        urgency: triage.urgency,
        ai_summary: triage.ai_summary,
        ai_fallback_used: triage.ai_fallback_used,
        status: 'open' as const,
        assigned_to: null,
        internal_note: null,
        rejection_reason: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      res.json({ data: { ticket: demoTicket, triage }, ticket: demoTicket, triage });
    })
  );

  // --------------------------------------------------------------------------
  // GET & POST /api/tickets/:id/replies — Thread Balasan & Catatan Internal (Modul 4A)
  // --------------------------------------------------------------------------
  app.get(
    '/api/tickets/:id/replies',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const ticketId = req.params.id;
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: ticket } = await adminClient
          .from('service_tickets')
          .select('id, ticket_type, submitted_by, is_anonymous')
          .eq('id', ticketId)
          .maybeSingle();

        if (!ticket) {
          res.status(404).json({ error: 'Tiket tidak ditemukan.' });
          return;
        }

        const isBkCounseling =
          identity.role === 'guru_bk' && ticket.ticket_type === 'konseling';
        const isAdminFacility =
          identity.role === 'super_admin' &&
          (ticket.ticket_type === 'sarpras' || ticket.ticket_type === 'peminjaman');
        const isOwnerNonAnon =
          !ticket.is_anonymous && ticket.submitted_by === identity.userId;

        if (!isBkCounseling && !isAdminFacility && !isOwnerNonAnon) {
          res.status(403).json({ error: 'Akses balasan tiket ditolak.' });
          return;
        }

        let query = adminClient
          .from('service_ticket_replies')
          .select('*')
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: true });

        if (!isBkCounseling && !isAdminFacility) {
          query = query.eq('is_internal', false);
        }

        const { data: replies, error } = await query;
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ data: replies || [] });
        return;
      }

      const demoTicket = INITIAL_TICKETS.find((t) => t.id === ticketId);
      const canSeeInternal =
        identity.role === 'guru_bk' || identity.role === 'super_admin';
      const demoReplies = INITIAL_TICKET_REPLIES.filter(
        (r) =>
          r.ticket_id === ticketId &&
          (canSeeInternal || (!r.is_internal && !demoTicket?.is_anonymous))
      );
      res.json({ data: demoReplies });
    })
  );

  app.post(
    '/api/tickets/:id/replies',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      const parsed = TicketReplyCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Isi balasan wajib diisi (maks 3000 karakter).' });
        return;
      }

      const ticketId = req.params.id;
      const wantInternal = Boolean(parsed.data.is_internal);

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }

        const { data: ticket } = await adminClient
          .from('service_tickets')
          .select('id, ticket_type, submitted_by, is_anonymous')
          .eq('id', ticketId)
          .maybeSingle();

        if (!ticket) {
          res.status(404).json({ error: 'Tiket tidak ditemukan.' });
          return;
        }

        const isBkCounseling =
          identity.role === 'guru_bk' && ticket.ticket_type === 'konseling';
        const isAdminFacility =
          identity.role === 'super_admin' &&
          (ticket.ticket_type === 'sarpras' || ticket.ticket_type === 'peminjaman');
        const isOwnerNonAnon =
          !ticket.is_anonymous && ticket.submitted_by === identity.userId;

        if (!isBkCounseling && !isAdminFacility && !isOwnerNonAnon) {
          res.status(403).json({ error: 'Anda tidak memiliki izin membalas tiket ini.' });
          return;
        }

        const finalInternal = isBkCounseling || isAdminFacility ? wantInternal : false;
        const { data: created, error } = await adminClient
          .from('service_ticket_replies')
          .insert({
            ticket_id: ticketId,
            author_id: identity.userId,
            is_internal: finalInternal,
            message: parsed.data.message,
          })
          .select()
          .single();

        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }

        await adminClient
          .from('service_tickets')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', ticketId);

        res.status(201).json({ data: created });
        return;
      }

      const isStaff = identity.role === 'guru_bk' || identity.role === 'super_admin';
      const createdReply = {
        id: nanoid(12),
        ticket_id: ticketId,
        author_id: identity.userId,
        is_internal: isStaff ? wantInternal : false,
        message: parsed.data.message,
        created_at: new Date().toISOString(),
      };
      res.status(201).json({ data: createdReply });
    })
  );

  // --------------------------------------------------------------------------
  // GET /api/kepsek/kpi & POST /api/ai/briefing
  // --------------------------------------------------------------------------
  app.get(
    '/api/kepsek/kpi',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error: 'Hanya Kepala Sekolah yang berwenang mengakses agregat KPI.',
        });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const now = new Date();
          const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000)
            .toISOString()
            .slice(0, 10);

          const [{ data: attRows }, { data: invRows }, { data: ticketRows }, { data: cbtRows }] =
            await Promise.all([
              adminClient
                .from('attendances')
                .select('status')
                .gte('date', sevenDaysAgo),
              adminClient.from('invoices').select('status'),
              adminClient
                .from('service_tickets')
                .select('urgency, status')
                .in('status', ['open', 'in_progress']),
              adminClient
                .from('cbt_attempts')
                .select('score, submitted_at')
                .not('submitted_at', 'is', null)
                .gte('submitted_at', `${sevenDaysAgo}T00:00:00Z`),
            ]);

          const totalAtt = attRows?.length || 0;
          const hadir =
            attRows?.filter((a) => a.status === 'hadir').length || 0;
          const completedCbt = cbtRows?.length || 0;
          const cbtScores = (cbtRows || [])
            .map((c) => c.score)
            .filter((s): s is number => typeof s === 'number');
          const cbtAvgScore =
            cbtScores.length > 0
              ? Number(
                  (cbtScores.reduce((acc, s) => acc + s, 0) / cbtScores.length).toFixed(1)
                )
              : null;

          const kpi = {
            attendance_rate_pct:
              totalAtt > 0 ? Math.round((hadir / totalAtt) * 100) : 0,
            total_attendance_records: totalAtt,
            invoices_paid:
              invRows?.filter((i) => i.status === 'paid').length || 0,
            invoices_pending:
              invRows?.filter((i) => i.status === 'pending_verification')
                .length || 0,
            invoices_unpaid:
              invRows?.filter(
                (i) => i.status === 'unpaid' || i.status === 'rejected'
              ).length || 0,
            tickets_darurat:
              ticketRows?.filter((t) => t.urgency === 'darurat').length || 0,
            tickets_penting:
              ticketRows?.filter((t) => t.urgency === 'penting').length || 0,
            tickets_normal:
              ticketRows?.filter((t) => t.urgency === 'normal').length || 0,
            cbt_attempts_completed_week: completedCbt,
            cbt_avg_score_week: cbtAvgScore,
          };
          res.json({ data: kpi });
          return;
        }
      }

      const totalAtt = INITIAL_ATTENDANCES.length;
      const hadir = INITIAL_ATTENDANCES.filter(
        (a) => a.status === 'hadir'
      ).length;
      const openTickets = INITIAL_TICKETS.filter(
        (t) => t.status === 'open' || t.status === 'in_progress'
      );
      const demoCompletedCbt = INITIAL_CBT_ATTEMPTS.filter((a) => a.submitted_at);
      const demoCbtScores = demoCompletedCbt
        .map((a) => a.score)
        .filter((s): s is number => typeof s === 'number');

      const demoKpi = {
        attendance_rate_pct:
          totalAtt > 0 ? Math.round((hadir / totalAtt) * 100) : 0,
        total_attendance_records: totalAtt,
        invoices_paid: INITIAL_INVOICES.filter((i) => i.status === 'paid').length,
        invoices_pending: INITIAL_INVOICES.filter(
          (i) => i.status === 'pending_verification'
        ).length,
        invoices_unpaid: INITIAL_INVOICES.filter(
          (i) => i.status === 'unpaid' || i.status === 'rejected'
        ).length,
        tickets_darurat: openTickets.filter((t) => t.urgency === 'darurat').length,
        tickets_penting: openTickets.filter((t) => t.urgency === 'penting').length,
        tickets_normal: openTickets.filter((t) => t.urgency === 'normal').length,
        cbt_attempts_completed_week: demoCompletedCbt.length,
        cbt_avg_score_week:
          demoCbtScores.length > 0
            ? Number(
                (
                  demoCbtScores.reduce((acc, s) => acc + s, 0) / demoCbtScores.length
                ).toFixed(1)
              )
            : null,
      };
      res.json({ data: demoKpi });
    })
  );

  app.post(
    '/api/ai/briefing',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error:
            'Hanya Kepala Sekolah yang dapat menghasilkan AI Weekly Briefing.',
        });
        return;
      }

      const parsed = AiBriefingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Rentang tanggal minggu tidak valid.' });
        return;
      }

      const { week_start, week_end } = parsed.data;
      let metrics = parsed.data.metrics;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const [{ data: attRows }, { data: invRows }, { data: ticketRows }, { data: cbtRows }] =
            await Promise.all([
              adminClient
                .from('attendances')
                .select('status')
                .gte('date', week_start)
                .lte('date', week_end),
              adminClient.from('invoices').select('status'),
              adminClient
                .from('service_tickets')
                .select('urgency, status')
                .in('status', ['open', 'in_progress']),
              adminClient
                .from('cbt_attempts')
                .select('score, submitted_at')
                .not('submitted_at', 'is', null)
                .gte('submitted_at', `${week_start}T00:00:00Z`)
                .lte('submitted_at', `${week_end}T23:59:59Z`),
            ]);

          const totalAtt = attRows?.length || 0;
          const hadirCount =
            attRows?.filter((a) => a.status === 'hadir').length || 0;
          const cbtScores = (cbtRows || [])
            .map((c) => c.score)
            .filter((s): s is number => typeof s === 'number');

          metrics = {
            attendance_rate_pct:
              totalAtt > 0 ? Math.round((hadirCount / totalAtt) * 100) : 0,
            total_attendance_records: totalAtt,
            invoices_paid:
              invRows?.filter((i) => i.status === 'paid').length || 0,
            invoices_unpaid:
              invRows?.filter(
                (i) => i.status === 'unpaid' || i.status === 'rejected'
              ).length || 0,
            invoices_pending:
              invRows?.filter((i) => i.status === 'pending_verification')
                .length || 0,
            tickets_darurat:
              ticketRows?.filter((t) => t.urgency === 'darurat').length || 0,
            tickets_penting:
              ticketRows?.filter((t) => t.urgency === 'penting').length || 0,
            tickets_normal:
              ticketRows?.filter((t) => t.urgency === 'normal').length || 0,
            cbt_attempts_completed_week: cbtRows?.length || 0,
            cbt_avg_score_week:
              cbtScores.length > 0
                ? Number(
                    (cbtScores.reduce((acc, s) => acc + s, 0) / cbtScores.length).toFixed(1)
                  )
                : null,
          };
        }
      }

      if (!metrics) {
        const totalAtt = INITIAL_ATTENDANCES.length;
        const hadirCount = INITIAL_ATTENDANCES.filter(
          (a) => a.status === 'hadir'
        ).length;
        metrics = {
          attendance_rate_pct: Math.round((hadirCount / totalAtt) * 100),
          total_attendance_records: totalAtt,
          invoices_paid: INITIAL_INVOICES.filter((i) => i.status === 'paid').length,
          invoices_unpaid: INITIAL_INVOICES.filter(
            (i) => i.status === 'unpaid' || i.status === 'rejected'
          ).length,
          invoices_pending: INITIAL_INVOICES.filter(
            (i) => i.status === 'pending_verification'
          ).length,
          tickets_darurat: INITIAL_TICKETS.filter(
            (t) => t.urgency === 'darurat' && t.status !== 'closed'
          ).length,
          tickets_penting: INITIAL_TICKETS.filter(
            (t) => t.urgency === 'penting' && t.status !== 'closed'
          ).length,
          tickets_normal: INITIAL_TICKETS.filter(
            (t) => t.urgency === 'normal' && t.status !== 'closed'
          ).length,
          cbt_attempts_completed_week: 0,
          cbt_avg_score_week: null,
        };
      }

      try {
        const content = await generateExecutiveBriefing({
          week_start,
          week_end,
          ...metrics,
        });

        if (!identity.isDemo) {
          const adminClient = createServerAdminClient();
          if (adminClient) {
            const { data: saved, error } = await adminClient
              .from('ai_briefings')
              .insert({
                week_start,
                week_end,
                content,
                generated_by: identity.userId,
              })
              .select()
              .single();

            if (error) {
              res.status(500).json({ error: error.message });
              return;
            }

            await adminClient.from('audit_logs').insert({
              actor_id: identity.userId,
              action: 'GENERATE_AI_BRIEFING',
              entity: 'ai_briefings',
              entity_id: saved.id,
              payload: { week_start, week_end },
            });

            res.json({
              data: { briefing_id: saved.id, briefing: saved, content },
              briefing_id: saved.id,
              briefing: saved,
              content,
            });
            return;
          }
        }

        const demoBriefing = {
          id: `brief-${nanoid(8)}`,
          week_start,
          week_end,
          content,
          generated_by: identity.userId,
          created_at: new Date().toISOString(),
        };
        res.json({
          data: { briefing_id: demoBriefing.id, briefing: demoBriefing, content },
          briefing_id: demoBriefing.id,
          briefing: demoBriefing,
          content,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghasilkan briefing eksekutif dari Gemini.';
        res.status(503).json({ error: msg });
      }
    })
  );

  // --------------------------------------------------------------------------
  // Modul 2B — Jadwal Pelajaran (Schedules CRUD + Conflict Detection 409)
  // --------------------------------------------------------------------------
  const toMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map((n) => Number(n));
    return (h || 0) * 60 + (m || 0);
  };

  app.get(
    '/api/schedules',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (!userClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await userClient
          .from('schedules')
          .select('*')
          .order('day_of_week', { ascending: true })
          .order('start_time', { ascending: true });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }

      res.json({ data: INITIAL_SCHEDULES });
    })
  );

  app.post(
    '/api/schedules',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang mengatur jadwal.' });
        return;
      }
      const parsed = ScheduleUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data jadwal pelajaran tidak valid.' });
        return;
      }
      const { class_id, subject, day_of_week, start_time, end_time, teacher_id, room } = parsed.data;
      if (toMinutes(end_time) <= toMinutes(start_time)) {
        res.status(400).json({ error: 'Jam selesai harus lebih besar dari jam mulai.' });
        return;
      }

      const startMin = toMinutes(start_time);
      const endMin = toMinutes(end_time);

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: sameDayRows, error: qErr } = await adminClient
          .from('schedules')
          .select('id, class_id, teacher_id, start_time, end_time, subject')
          .eq('day_of_week', day_of_week);
        if (qErr) {
          res.status(500).json({ error: qErr.message });
          return;
        }

        for (const row of sameDayRows || []) {
          const rStart = toMinutes(String(row.start_time));
          const rEnd = toMinutes(String(row.end_time));
          const overlaps = startMin < rEnd && endMin > rStart;
          if (!overlaps) continue;
          if (row.class_id === class_id) {
            res.status(409).json({
              error: `Bentrok jadwal kelas: sudah ada pelajaran ${row.subject} pada jam ${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}.`,
            });
            return;
          }
          if (teacher_id && row.teacher_id === teacher_id) {
            res.status(409).json({
              error: `Bentrok jadwal guru: guru pengampu sudah mengajar ${row.subject} pada jam ${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}.`,
            });
            return;
          }
        }

        const { data: inserted, error: insErr } = await adminClient
          .from('schedules')
          .insert({
            class_id,
            subject,
            day_of_week,
            start_time: start_time.slice(0, 5),
            end_time: end_time.slice(0, 5),
            teacher_id: teacher_id ?? null,
            room: room ?? null,
          })
          .select()
          .single();
        if (insErr) {
          res.status(400).json({ error: insErr.message });
          return;
        }
        res.status(201).json({ data: inserted });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          class_id,
          subject,
          day_of_week,
          start_time: start_time.slice(0, 5),
          end_time: end_time.slice(0, 5),
          teacher_id: teacher_id ?? null,
          room: room ?? null,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.patch(
    '/api/schedules/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang mengubah jadwal.' });
        return;
      }
      const parsed = ScheduleUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pembaruan jadwal tidak valid.' });
        return;
      }
      const scheduleId = req.params.id;
      const { class_id, subject, day_of_week, start_time, end_time, teacher_id, room } = parsed.data;
      if (toMinutes(end_time) <= toMinutes(start_time)) {
        res.status(400).json({ error: 'Jam selesai harus lebih besar dari jam mulai.' });
        return;
      }
      const startMin = toMinutes(start_time);
      const endMin = toMinutes(end_time);

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: sameDayRows } = await adminClient
          .from('schedules')
          .select('id, class_id, teacher_id, start_time, end_time, subject')
          .eq('day_of_week', day_of_week)
          .neq('id', scheduleId);

        for (const row of sameDayRows || []) {
          const rStart = toMinutes(String(row.start_time));
          const rEnd = toMinutes(String(row.end_time));
          const overlaps = startMin < rEnd && endMin > rStart;
          if (!overlaps) continue;
          if (row.class_id === class_id) {
            res.status(409).json({
              error: `Bentrok jadwal kelas dengan ${row.subject} (${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}).`,
            });
            return;
          }
          if (teacher_id && row.teacher_id === teacher_id) {
            res.status(409).json({
              error: `Bentrok jadwal guru dengan ${row.subject} (${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}).`,
            });
            return;
          }
        }

        const { data: updated, error } = await adminClient
          .from('schedules')
          .update({
            class_id,
            subject,
            day_of_week,
            start_time: start_time.slice(0, 5),
            end_time: end_time.slice(0, 5),
            teacher_id: teacher_id ?? null,
            room: room ?? null,
          })
          .eq('id', scheduleId)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: updated });
        return;
      }

      res.json({
        data: {
          id: scheduleId,
          class_id,
          subject,
          day_of_week,
          start_time: start_time.slice(0, 5),
          end_time: end_time.slice(0, 5),
          teacher_id: teacher_id ?? null,
          room: room ?? null,
        },
      });
    })
  );

  app.delete(
    '/api/schedules/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang menghapus jadwal.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient.from('schedules').delete().eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  // --------------------------------------------------------------------------
  // Modul 2D — Bank Materi & Tugas Kelas
  // --------------------------------------------------------------------------
  app.get(
    '/api/materials',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (!userClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await userClient
          .from('materials')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }
      res.json({ data: INITIAL_MATERIALS });
    })
  );

  app.post(
    '/api/materials',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya Guru atau Super Admin yang dapat menambah materi.' });
        return;
      }
      const parsed = MaterialUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data materi tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('materials')
          .insert({
            class_id: parsed.data.class_id,
            subject: parsed.data.subject,
            title: parsed.data.title,
            description: parsed.data.description ?? null,
            link_url: parsed.data.link_url ?? null,
            file_key: parsed.data.file_key ?? null,
            created_by: identity.userId,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          description: parsed.data.description ?? null,
          link_url: parsed.data.link_url ?? null,
          file_key: parsed.data.file_key ?? null,
          created_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.patch(
    '/api/materials/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = MaterialUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data materi tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('materials')
          .select('id, created_by')
          .eq('id', req.params.id)
          .maybeSingle();
        if (!existing) {
          res.status(404).json({ error: 'Materi tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru' && existing.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda bukan pembuat materi ini.' });
          return;
        }
        const { data, error } = await adminClient
          .from('materials')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/materials/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('materials')
          .select('id, created_by')
          .eq('id', req.params.id)
          .maybeSingle();
        if (existing && identity.role === 'guru' && existing.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda bukan pembuat materi ini.' });
          return;
        }
        const { error } = await adminClient.from('materials').delete().eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.get(
    '/api/assignments',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (!userClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await userClient
          .from('assignments')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }
      res.json({ data: INITIAL_ASSIGNMENTS });
    })
  );

  app.post(
    '/api/assignments',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya Guru atau Super Admin yang dapat membuat tugas.' });
        return;
      }
      const parsed = AssignmentCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data tugas tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('assignments')
          .insert({
            material_id: parsed.data.material_id ?? null,
            class_id: parsed.data.class_id,
            subject: parsed.data.subject,
            title: parsed.data.title,
            instructions: parsed.data.instructions,
            due_date: parsed.data.due_date ?? null,
            created_by: identity.userId,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          material_id: parsed.data.material_id ?? null,
          due_date: parsed.data.due_date ?? null,
          created_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.delete(
    '/api/assignments/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient.from('assignments').delete().eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/assignments/:id/submit',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res.status(403).json({ error: 'Hanya siswa yang dapat mengumpulkan tugas kelas.' });
        return;
      }
      const parsed = AssignmentSubmitSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Catatan pengumpulan tugas tidak valid.' });
        return;
      }
      const assignmentId = req.params.id;
      const nowIso = new Date().toISOString();

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: stu } = await adminClient
          .from('students')
          .select('id, class_id')
          .eq('profile_id', identity.userId)
          .maybeSingle();
        if (!stu) {
          res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
          return;
        }
        const { data: assignment } = await adminClient
          .from('assignments')
          .select('id, class_id')
          .eq('id', assignmentId)
          .maybeSingle();
        if (!assignment || assignment.class_id !== stu.class_id) {
          res.status(403).json({ error: 'Tugas ini bukan untuk kelas Anda.' });
          return;
        }

        const { data, error } = await adminClient
          .from('assignment_submissions')
          .upsert(
            {
              assignment_id: assignmentId,
              student_id: stu.id,
              status: 'submitted',
              submitted_at: nowIso,
              note: parsed.data.note?.trim() || null,
            },
            { onConflict: 'assignment_id,student_id' }
          )
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }

      const demoStu = INITIAL_STUDENTS.find((s) => s.profile_id === identity.userId) || INITIAL_STUDENTS[0];
      const existingDemo = INITIAL_ASSIGNMENT_SUBMISSIONS.find(
        (sub) => sub.assignment_id === assignmentId && sub.student_id === demoStu.id
      );
      res.json({
        data: {
          id: existingDemo?.id || nanoid(12),
          assignment_id: assignmentId,
          student_id: demoStu.id,
          status: 'submitted',
          submitted_at: nowIso,
          note: parsed.data.note?.trim() || null,
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // Modul 5C — Pengumuman Sekolah (Announcements CRUD)
  // --------------------------------------------------------------------------
  app.get(
    '/api/announcements',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (!userClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await userClient
          .from('announcements')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }
      const list =
        identity.role === 'kepala_sekolah' || identity.role === 'super_admin'
          ? INITIAL_ANNOUNCEMENTS
          : INITIAL_ANNOUNCEMENTS.filter(
              (a) => a.is_active && a.target_roles.includes(identity.role)
            );
      res.json({ data: list });
    })
  );

  app.post(
    '/api/announcements',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'kepala_sekolah' && identity.role !== 'super_admin')
      ) {
        res.status(403).json({
          error: 'Hanya Kepala Sekolah atau Super Admin yang dapat menerbitkan pengumuman.',
        });
        return;
      }
      const parsed = AnnouncementUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengumuman tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('announcements')
          .insert({
            title: parsed.data.title,
            content: parsed.data.content,
            target_roles: parsed.data.target_roles,
            is_active: parsed.data.is_active,
            published_by: identity.userId,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          published_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.patch(
    '/api/announcements/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'kepala_sekolah' && identity.role !== 'super_admin')
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AnnouncementUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan pengumuman tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('announcements')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/announcements/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'kepala_sekolah' && identity.role !== 'super_admin')
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('announcements')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  // ==========================================================================
  // PHASE 3 API ENDPOINTS — Modul 3 s.d. Modul 9
  // ==========================================================================

  // --------------------------------------------------------------------------
  // MODUL 3 — Perpustakaan Digital (/api/library/*)
  // --------------------------------------------------------------------------
  const LibraryBookSchema = z.object({
    title: z.string().trim().min(2).max(200),
    author: z.string().trim().max(150).nullable().optional(),
    isbn: z.string().trim().max(40).nullable().optional(),
    category: z.string().trim().max(80).nullable().optional(),
    total_copies: z.number().int().min(0).max(500),
    available_copies: z.number().int().min(0).max(500).optional(),
    cover_key: z.string().nullable().optional(),
  });

  const LibraryLoanCreateSchema = z.object({
    book_id: z.string().min(1),
    student_id: z.string().min(1),
    borrowed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    due_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  });

  app.get(
    '/api/library/books',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('library_books')
            .select('*')
            .order('created_at', { ascending: false });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_LIBRARY_BOOKS });
    })
  );

  app.post(
    '/api/library/books',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang mengelola katalog buku.' });
        return;
      }
      const parsed = LibraryBookSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data buku tidak valid.' });
        return;
      }
      const available =
        parsed.data.available_copies !== undefined
          ? Math.min(parsed.data.available_copies, parsed.data.total_copies)
          : parsed.data.total_copies;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('library_books')
          .insert({
            title: parsed.data.title,
            author: parsed.data.author || null,
            isbn: parsed.data.isbn || null,
            category: parsed.data.category || null,
            total_copies: parsed.data.total_copies,
            available_copies: available,
            cover_key: parsed.data.cover_key || null,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          title: parsed.data.title,
          author: parsed.data.author || null,
          isbn: parsed.data.isbn || null,
          category: parsed.data.category || null,
          total_copies: parsed.data.total_copies,
          available_copies: available,
          cover_key: parsed.data.cover_key || null,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.patch(
    '/api/library/books/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = LibraryBookSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan buku tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('library_books')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/library/books/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('library_books')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.get(
    '/api/library/loans',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('library_loans')
            .select('*')
            .order('created_at', { ascending: false });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_LIBRARY_LOANS });
    })
  );

  app.post(
    '/api/library/loans',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang mencatat peminjaman.' });
        return;
      }
      const parsed = LibraryLoanCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data peminjaman tidak valid.' });
        return;
      }
      const borrowedAt = parsed.data.borrowed_at || new Date().toISOString().slice(0, 10);

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: book, error: bookErr } = await adminClient
          .from('library_books')
          .select('id, available_copies')
          .eq('id', parsed.data.book_id)
          .single();
        if (bookErr || !book) {
          res.status(404).json({ error: 'Buku tidak ditemukan.' });
          return;
        }
        if (book.available_copies < 1) {
          res.status(400).json({ error: 'Stok buku tersedia sedang habis (0 eksemplar).' });
          return;
        }
        const { data: loan, error: loanErr } = await adminClient
          .from('library_loans')
          .insert({
            book_id: parsed.data.book_id,
            student_id: parsed.data.student_id,
            borrowed_at: borrowedAt,
            due_at: parsed.data.due_at,
            fine_amount: 0,
            status: 'borrowed',
            handled_by: identity.userId,
          })
          .select()
          .single();
        if (loanErr) {
          res.status(400).json({ error: loanErr.message });
          return;
        }
        await adminClient
          .from('library_books')
          .update({ available_copies: book.available_copies - 1 })
          .eq('id', book.id);
        res.status(201).json({ data: loan });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          book_id: parsed.data.book_id,
          student_id: parsed.data.student_id,
          borrowed_at: borrowedAt,
          due_at: parsed.data.due_at,
          returned_at: null,
          fine_amount: 0,
          status: 'borrowed',
          handled_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.post(
    '/api/library/loans/:id/return',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang memproses pengembalian.' });
        return;
      }
      const returnedAt =
        typeof req.body?.returned_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.returned_at)
          ? req.body.returned_at
          : new Date().toISOString().slice(0, 10);

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: loan, error: loanFetchErr } = await adminClient
          .from('library_loans')
          .select('*')
          .eq('id', req.params.id)
          .single();
        if (loanFetchErr || !loan) {
          res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
          return;
        }
        if (loan.status === 'returned') {
          res.status(400).json({ error: 'Buku sudah dikembalikan sebelumnya.' });
          return;
        }

        const dueMs = new Date(`${loan.due_at}T00:00:00Z`).getTime();
        const retMs = new Date(`${returnedAt}T00:00:00Z`).getTime();
        const lateDays = Math.max(0, Math.floor((retMs - dueMs) / 86400000));
        const fineAmount = lateDays * 1000;

        const { data: updatedLoan, error: updErr } = await adminClient
          .from('library_loans')
          .update({
            returned_at: returnedAt,
            fine_amount: fineAmount,
            status: 'returned',
            handled_by: identity.userId,
          })
          .eq('id', loan.id)
          .select()
          .single();
        if (updErr) {
          res.status(400).json({ error: updErr.message });
          return;
        }

        const { data: book } = await adminClient
          .from('library_books')
          .select('id, available_copies, total_copies')
          .eq('id', loan.book_id)
          .single();
        if (book) {
          await adminClient
            .from('library_books')
            .update({
              available_copies: Math.min(book.total_copies, book.available_copies + 1),
            })
            .eq('id', book.id);
        }

        res.json({ data: updatedLoan });
        return;
      }

      const demoLoan = INITIAL_LIBRARY_LOANS.find((l) => l.id === req.params.id);
      const dueStr = demoLoan?.due_at || returnedAt;
      const lateDays = Math.max(
        0,
        Math.floor(
          (new Date(`${returnedAt}T00:00:00Z`).getTime() -
            new Date(`${dueStr}T00:00:00Z`).getTime()) /
            86400000
        )
      );
      res.json({
        data: {
          id: req.params.id,
          returned_at: returnedAt,
          fine_amount: lateDays * 1000,
          status: 'returned',
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 4 — Ekstrakurikuler (/api/extracurriculars/*)
  // --------------------------------------------------------------------------
  const ExtracurricularUpsertSchema = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    schedule_day: z.number().int().min(1).max(6).nullable().optional(),
    schedule_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
    coach_id: z.string().nullable().optional(),
    capacity: z.number().int().min(1).max(500).nullable().optional(),
    is_active: z.boolean().optional().default(true),
  });

  const EkskulAttendanceBatchSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    records: z
      .array(
        z.object({
          member_id: z.string().min(1),
          status: z.enum(['hadir', 'sakit', 'izin', 'alpha']),
        })
      )
      .min(1)
      .max(200),
  });

  app.get(
    '/api/extracurriculars',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const [ekRes, memRes, attRes] = await Promise.all([
            userClient.from('extracurriculars').select('*').order('name', { ascending: true }),
            userClient.from('extracurricular_members').select('*'),
            userClient.from('extracurricular_attendance').select('*').order('date', { ascending: false }),
          ]);
          if (ekRes.error) {
            res.status(400).json({ error: ekRes.error.message });
            return;
          }
          res.json({
            data: {
              extracurriculars: ekRes.data || [],
              members: memRes.data || [],
              attendances: attRes.data || [],
            },
          });
          return;
        }
      }
      res.json({
        data: {
          extracurriculars: INITIAL_EXTRACURRICULARS,
          members: INITIAL_EXTRACURRICULAR_MEMBERS,
          attendances: INITIAL_EXTRACURRICULAR_ATTENDANCE,
        },
      });
    })
  );

  app.post(
    '/api/extracurriculars',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang menambah ekstrakurikuler.' });
        return;
      }
      const parsed = ExtracurricularUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data ekstrakurikuler tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('extracurriculars')
          .insert(parsed.data)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: { id: nanoid(12), ...parsed.data, created_at: new Date().toISOString() },
      });
    })
  );

  app.patch(
    '/api/extracurriculars/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'super_admin' && identity.role !== 'guru')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = ExtracurricularUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan ekstrakurikuler tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        if (identity.role === 'guru') {
          const { data: existing } = await adminClient
            .from('extracurriculars')
            .select('coach_id')
            .eq('id', req.params.id)
            .single();
          if (!existing || existing.coach_id !== identity.userId) {
            res.status(403).json({ error: 'Anda bukan pembina ekstrakurikuler ini.' });
            return;
          }
        }
        const { data, error } = await adminClient
          .from('extracurriculars')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/extracurriculars/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('extracurriculars')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/extracurriculars/:id/join',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res.status(403).json({ error: 'Hanya siswa yang dapat mendaftar ekstrakurikuler.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: stu } = await adminClient
          .from('students')
          .select('id')
          .eq('profile_id', identity.userId)
          .single();
        if (!stu) {
          res.status(404).json({ error: 'Profil siswa tidak ditemukan.' });
          return;
        }
        const { data: ekskul } = await adminClient
          .from('extracurriculars')
          .select('id, capacity, is_active')
          .eq('id', req.params.id)
          .single();
        if (!ekskul || !ekskul.is_active) {
          res.status(404).json({ error: 'Ekstrakurikuler tidak aktif atau tidak ditemukan.' });
          return;
        }
        const { count } = await adminClient
          .from('extracurricular_members')
          .select('*', { count: 'exact', head: true })
          .eq('extracurricular_id', ekskul.id)
          .eq('status', 'active');
        if (ekskul.capacity && (count ?? 0) >= ekskul.capacity) {
          res.status(400).json({ error: 'Kapasitas peserta ekstrakurikuler sudah penuh.' });
          return;
        }
        const { data, error } = await adminClient
          .from('extracurricular_members')
          .upsert(
            {
              extracurricular_id: ekskul.id,
              student_id: stu.id,
              status: 'active',
              joined_at: new Date().toISOString(),
            },
            { onConflict: 'extracurricular_id,student_id' }
          )
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      const demoStu = INITIAL_STUDENTS.find((s) => s.profile_id === identity.userId);
      res.status(201).json({
        data: {
          id: nanoid(12),
          extracurricular_id: req.params.id,
          student_id: demoStu?.id || INITIAL_STUDENTS[0].id,
          status: 'active',
          joined_at: new Date().toISOString(),
        },
      });
    })
  );

  app.delete(
    '/api/extracurriculars/:id/leave',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'siswa') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: stu } = await adminClient
          .from('students')
          .select('id')
          .eq('profile_id', identity.userId)
          .single();
        if (!stu) {
          res.status(404).json({ error: 'Profil siswa tidak ditemukan.' });
          return;
        }
        const { error } = await adminClient
          .from('extracurricular_members')
          .delete()
          .eq('extracurricular_id', req.params.id)
          .eq('student_id', stu.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { left: true } });
    })
  );

  app.post(
    '/api/extracurriculars/:id/attendance',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya pembina/guru atau TU yang dapat mengisi presensi ekskul.' });
        return;
      }
      const parsed = EkskulAttendanceBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data presensi ekstrakurikuler tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const rows = parsed.data.records.map((r) => ({
          member_id: r.member_id,
          date: parsed.data.date,
          status: r.status,
          recorded_by: identity.userId,
        }));
        const { data, error } = await adminClient
          .from('extracurricular_attendance')
          .upsert(rows, { onConflict: 'member_id,date' })
          .select();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }
      res.json({
        data: parsed.data.records.map((r) => ({
          id: nanoid(12),
          member_id: r.member_id,
          date: parsed.data.date,
          status: r.status,
          recorded_by: identity.userId,
        })),
      });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 5 — Manajemen Aset Sarpras (/api/assets/*)
  // --------------------------------------------------------------------------
  const SchoolAssetSchema = z.object({
    name: z.string().trim().min(2).max(160),
    category: z.string().trim().max(80).nullable().optional(),
    code: z.string().trim().max(60).nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    condition: z.enum(['baik', 'rusak_ringan', 'rusak_berat']).default('baik'),
    quantity: z.number().int().min(0).max(10000).default(1),
    purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    purchase_price: z.number().min(0).nullable().optional(),
    photo_key: z.string().nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  });

  app.get(
    '/api/assets',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        !['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(identity.role)
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('assets')
            .select('*')
            .order('created_at', { ascending: false });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_SCHOOL_ASSETS });
    })
  );

  app.post(
    '/api/assets',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang menambah aset.' });
        return;
      }
      const parsed = SchoolAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data aset tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('assets')
          .insert(parsed.data)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: { id: nanoid(12), ...parsed.data, created_at: new Date().toISOString() },
      });
    })
  );

  app.patch(
    '/api/assets/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = SchoolAssetSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan aset tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('assets')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/assets/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('assets')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 6 — Disiplin & Prestasi Siswa (/api/student-records/*)
  // --------------------------------------------------------------------------
  const StudentRecordCreateSchema = z.object({
    student_id: z.string().min(1),
    record_type: z.enum(['pelanggaran', 'prestasi']),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    points: z.number().int().min(0).max(500),
    occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  });

  app.get(
    '/api/student-records',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('student_records')
            .select('*')
            .order('occurred_at', { ascending: false });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_STUDENT_RECORDS });
    })
  );

  app.post(
    '/api/student-records',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru_bk' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Hanya Guru BK atau Super Admin yang dapat mencatat poin siswa.' });
        return;
      }
      const parsed = StudentRecordCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data catatan disiplin/prestasi tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('student_records')
          .insert({
            ...parsed.data,
            recorded_by: identity.userId,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          description: parsed.data.description ?? null,
          recorded_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.delete(
    '/api/student-records/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || (identity.role !== 'guru_bk' && identity.role !== 'super_admin')) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('student_records')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 7 — Kalender Akademik & Pengaturan Sekolah
  // --------------------------------------------------------------------------
  const AcademicEventUpsertSchema = z.object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1500).nullable().optional(),
    event_type: z.enum(['umum', 'ujian', 'libur', 'kegiatan']).default('umum'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    target_roles: z
      .array(
        z.enum([
          'super_admin',
          'guru',
          'guru_bk',
          'siswa',
          'wali_murid',
          'kepala_sekolah',
        ])
      )
      .min(1),
  });

  const SchoolSettingsPatchSchema = z.object({
    school_name: z.string().trim().min(2).max(160),
    school_address: z.string().trim().max(400).nullable().optional(),
    school_phone: z.string().trim().max(60).nullable().optional(),
    school_email: z.string().trim().max(120).nullable().optional(),
    headmaster_name: z.string().trim().max(120).nullable().optional(),
    logo_key: z.string().nullable().optional(),
    motto: z.string().trim().max(300).nullable().optional(),
    active_academic_year: z.string().trim().max(40).nullable().optional(),
  });

  app.get(
    '/api/academic-events',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('academic_events')
            .select('*')
            .order('start_date', { ascending: true });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_ACADEMIC_EVENTS });
    })
  );

  app.post(
    '/api/academic-events',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah')
      ) {
        res.status(403).json({ error: 'Hanya Tata Usaha atau Kepala Sekolah yang dapat menambah agenda.' });
        return;
      }
      const parsed = AcademicEventUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data agenda kalender akademik tidak valid.' });
        return;
      }
      if (parsed.data.end_date < parsed.data.start_date) {
        res.status(400).json({ error: 'Tanggal selesai tidak boleh mendahului tanggal mulai.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('academic_events')
          .insert({
            ...parsed.data,
            created_by: identity.userId,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }
      res.status(201).json({
        data: {
          id: nanoid(12),
          ...parsed.data,
          description: parsed.data.description ?? null,
          created_by: identity.userId,
          created_at: new Date().toISOString(),
        },
      });
    })
  );

  app.patch(
    '/api/academic-events/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah')
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = AcademicEventUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload agenda tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('academic_events')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({ data: { id: req.params.id, ...parsed.data } });
    })
  );

  app.delete(
    '/api/academic-events/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah')
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('academic_events')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.get(
    '/api/school-settings',
    asyncHandler(async (_req: Request, res: Response) => {
      const adminClient = createServerAdminClient();
      if (adminClient) {
        const { data, error } = await adminClient
          .from('school_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle();
        if (!error && data) {
          res.json({ data });
          return;
        }
      }
      res.json({ data: INITIAL_SCHOOL_SETTINGS });
    })
  );

  app.put(
    '/api/school-settings',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang mengubah profil sekolah.' });
        return;
      }
      const parsed = SchoolSettingsPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengaturan sekolah tidak valid.' });
        return;
      }
      const nowIso = new Date().toISOString();
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('school_settings')
          .upsert({
            id: 1,
            ...parsed.data,
            updated_at: nowIso,
          })
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({
        data: {
          ...INITIAL_SCHOOL_SETTINGS,
          ...parsed.data,
          id: 1,
          updated_at: nowIso,
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 8 — Kehadiran Guru & Laporan Agregat
  // --------------------------------------------------------------------------
  const TeacherAttendanceUpsertSchema = z.object({
    teacher_id: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['hadir', 'sakit', 'izin', 'dinas_luar', 'alpha']),
    note: z.string().trim().max(500).nullable().optional(),
  });

  app.get(
    '/api/teacher-attendances',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        !['guru', 'super_admin', 'kepala_sekolah'].includes(identity.role)
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (userClient) {
          const { data, error } = await userClient
            .from('teacher_attendances')
            .select('*')
            .order('date', { ascending: false });
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          res.json({ data: data || [] });
          return;
        }
      }
      res.json({ data: INITIAL_TEACHER_ATTENDANCES });
    })
  );

  app.post(
    '/api/teacher-attendances/check-in',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'guru') {
        res.status(403).json({ error: 'Hanya guru yang dapat melakukan check-in harian.' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const note =
        typeof req.body?.note === 'string' && req.body.note.trim()
          ? req.body.note.trim().slice(0, 300)
          : null;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('teacher_attendances')
          .select('*')
          .eq('teacher_id', identity.userId)
          .eq('date', today)
          .maybeSingle();
        if (existing?.check_in) {
          res.status(409).json({ error: 'Anda sudah melakukan Check-In hari ini.' });
          return;
        }
        const { data, error } = await adminClient
          .from('teacher_attendances')
          .upsert(
            {
              teacher_id: identity.userId,
              date: today,
              check_in: nowIso,
              status: 'hadir',
              note,
            },
            { onConflict: 'teacher_id,date' }
          )
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(201).json({ data });
        return;
      }

      res.status(201).json({
        data: {
          id: nanoid(12),
          teacher_id: identity.userId,
          date: today,
          check_in: nowIso,
          check_out: null,
          status: 'hadir',
          note,
        },
      });
    })
  );

  app.post(
    '/api/teacher-attendances/check-out',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'guru') {
        res.status(403).json({ error: 'Hanya guru yang dapat melakukan check-out harian.' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('teacher_attendances')
          .select('*')
          .eq('teacher_id', identity.userId)
          .eq('date', today)
          .maybeSingle();
        if (!existing || !existing.check_in) {
          res.status(400).json({ error: 'Anda belum melakukan Check-In hari ini.' });
          return;
        }
        if (existing.check_out) {
          res.status(409).json({ error: 'Anda sudah melakukan Check-Out hari ini.' });
          return;
        }
        const { data, error } = await adminClient
          .from('teacher_attendances')
          .update({ check_out: nowIso })
          .eq('id', existing.id)
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }

      res.json({
        data: {
          teacher_id: identity.userId,
          date: today,
          check_out: nowIso,
        },
      });
    })
  );

  app.post(
    '/api/teacher-attendances/upsert',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin / TU yang berwenang memperbarui status guru.' });
        return;
      }
      const parsed = TeacherAttendanceUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data kehadiran guru tidak valid.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('teacher_attendances')
          .upsert(
            {
              teacher_id: parsed.data.teacher_id,
              date: parsed.data.date,
              status: parsed.data.status,
              note: parsed.data.note ?? null,
            },
            { onConflict: 'teacher_id,date' }
          )
          .select()
          .single();
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data });
        return;
      }
      res.json({
        data: {
          id: nanoid(12),
          teacher_id: parsed.data.teacher_id,
          date: parsed.data.date,
          check_in: null,
          check_out: null,
          status: parsed.data.status,
          note: parsed.data.note ?? null,
        },
      });
    })
  );

  app.get(
    '/api/reports/summary',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah')
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const startDate =
        typeof req.query.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.start_date)
          ? req.query.start_date
          : '2026-01-01';
      const endDate =
        typeof req.query.end_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.end_date)
          ? req.query.end_date
          : '2027-12-31';

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const [attRes, tAttRes, invRes, tktRes, gradeRes] = await Promise.all([
            adminClient
              .from('attendances')
              .select('status, date')
              .gte('date', startDate)
              .lte('date', endDate),
            adminClient
              .from('teacher_attendances')
              .select('status, date')
              .gte('date', startDate)
              .lte('date', endDate),
            adminClient.from('invoices').select('amount, status, period_month, period_year'),
            adminClient
              .from('service_tickets')
              .select('ticket_type, status, urgency, created_at'),
            adminClient.from('grade_entries').select('subject, component, score'),
          ]);

          const attRows = attRes.data || [];
          const tAttRows = tAttRes.data || [];
          const invRows = invRes.data || [];
          const tktRows = tktRes.data || [];
          const gRows = gradeRes.data || [];

          res.json({
            data: {
              period: { start_date: startDate, end_date: endDate },
              student_attendance: {
                total: attRows.length,
                hadir: attRows.filter((a) => a.status === 'hadir').length,
                sakit: attRows.filter((a) => a.status === 'sakit').length,
                izin: attRows.filter((a) => a.status === 'izin').length,
                alpha: attRows.filter((a) => a.status === 'alpha').length,
              },
              teacher_attendance: {
                total: tAttRows.length,
                hadir: tAttRows.filter((a) => a.status === 'hadir').length,
                sakit: tAttRows.filter((a) => a.status === 'sakit').length,
                izin: tAttRows.filter((a) => a.status === 'izin').length,
                dinas_luar: tAttRows.filter((a) => a.status === 'dinas_luar').length,
                alpha: tAttRows.filter((a) => a.status === 'alpha').length,
              },
              finance: {
                total_invoices: invRows.length,
                paid_count: invRows.filter((i) => i.status === 'paid').length,
                paid_amount: invRows
                  .filter((i) => i.status === 'paid')
                  .reduce((s, i) => s + Number(i.amount || 0), 0),
                pending_count: invRows.filter((i) => i.status === 'pending_verification').length,
                unpaid_count: invRows.filter(
                  (i) => i.status === 'unpaid' || i.status === 'rejected'
                ).length,
                outstanding_amount: invRows
                  .filter((i) => i.status !== 'paid')
                  .reduce((s, i) => s + Number(i.amount || 0), 0),
              },
              tickets: {
                total: tktRows.length,
                open: tktRows.filter((t) => t.status === 'open').length,
                in_progress: tktRows.filter((t) => t.status === 'in_progress').length,
                resolved: tktRows.filter((t) => t.status === 'resolved').length,
                darurat: tktRows.filter((t) => t.urgency === 'darurat').length,
              },
              grades: {
                total_entries: gRows.length,
                avg_score:
                  gRows.length > 0
                    ? Number(
                        (
                          gRows.reduce((s, g) => s + Number(g.score || 0), 0) / gRows.length
                        ).toFixed(1)
                      )
                    : 0,
              },
            },
          });
          return;
        }
      }

      const demoAtt = INITIAL_ATTENDANCES.filter(
        (a) => a.date >= startDate && a.date <= endDate
      );
      const demoTAtt = INITIAL_TEACHER_ATTENDANCES.filter(
        (a) => a.date >= startDate && a.date <= endDate
      );
      res.json({
        data: {
          period: { start_date: startDate, end_date: endDate },
          student_attendance: {
            total: demoAtt.length,
            hadir: demoAtt.filter((a) => a.status === 'hadir').length,
            sakit: demoAtt.filter((a) => a.status === 'sakit').length,
            izin: demoAtt.filter((a) => a.status === 'izin').length,
            alpha: demoAtt.filter((a) => a.status === 'alpha').length,
          },
          teacher_attendance: {
            total: demoTAtt.length,
            hadir: demoTAtt.filter((a) => a.status === 'hadir').length,
            sakit: demoTAtt.filter((a) => a.status === 'sakit').length,
            izin: demoTAtt.filter((a) => a.status === 'izin').length,
            dinas_luar: demoTAtt.filter((a) => a.status === 'dinas_luar').length,
            alpha: demoTAtt.filter((a) => a.status === 'alpha').length,
          },
          finance: {
            total_invoices: INITIAL_INVOICES.length,
            paid_count: INITIAL_INVOICES.filter((i) => i.status === 'paid').length,
            paid_amount: INITIAL_INVOICES.filter((i) => i.status === 'paid').reduce(
              (s, i) => s + i.amount,
              0
            ),
            pending_count: INITIAL_INVOICES.filter(
              (i) => i.status === 'pending_verification'
            ).length,
            unpaid_count: INITIAL_INVOICES.filter(
              (i) => i.status === 'unpaid' || i.status === 'rejected'
            ).length,
            outstanding_amount: INITIAL_INVOICES.filter((i) => i.status !== 'paid').reduce(
              (s, i) => s + i.amount,
              0
            ),
          },
          tickets: {
            total: INITIAL_TICKETS.length,
            open: INITIAL_TICKETS.filter((t) => t.status === 'open').length,
            in_progress: INITIAL_TICKETS.filter((t) => t.status === 'in_progress').length,
            resolved: INITIAL_TICKETS.filter((t) => t.status === 'resolved').length,
            darurat: INITIAL_TICKETS.filter((t) => t.urgency === 'darurat').length,
          },
          grades: {
            total_entries: INITIAL_GRADE_ENTRIES.length,
            avg_score:
              INITIAL_GRADE_ENTRIES.length > 0
                ? Number(
                    (
                      INITIAL_GRADE_ENTRIES.reduce((s, g) => s + g.score, 0) /
                      INITIAL_GRADE_ENTRIES.length
                    ).toFixed(1)
                  )
                : 0,
          },
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 9 — Global Search (/api/search)
  // --------------------------------------------------------------------------
  app.get(
    '/api/search',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().toLowerCase();
      if (q.length < 2) {
        res.json({
          data: {
            students: [],
            invoices: [],
            tickets: [],
            books: [],
          },
        });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        const userClient = identity.accessToken
          ? createServerUserClient(identity.accessToken)
          : null;
        if (adminClient && userClient) {
          const canSearchStudents = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(
            identity.role
          );
          const canSearchInvoices = identity.role === 'super_admin';
          const canSearchTickets = ['super_admin', 'guru_bk', 'kepala_sekolah'].includes(
            identity.role
          );

          const [stuProfilesRes, invRes, tktRes, booksRes] = await Promise.all([
            canSearchStudents
              ? adminClient
                  .from('profiles')
                  .select('id, full_name, nisn')
                  .eq('role', 'siswa')
                  .or(`full_name.ilike.%${q}%,nisn.ilike.%${q}%`)
                  .limit(5)
              : Promise.resolve({ data: [] }),
            canSearchInvoices
              ? adminClient
                  .from('invoices')
                  .select('id, receipt_code, period_month, period_year, status, amount')
                  .ilike('receipt_code', `%${q}%`)
                  .limit(5)
              : Promise.resolve({ data: [] }),
            canSearchTickets
              ? userClient
                  .from('service_tickets')
                  .select('id, title, ticket_type, status, urgency')
                  .ilike('title', `%${q}%`)
                  .limit(5)
              : Promise.resolve({ data: [] }),
            userClient
              .from('library_books')
              .select('id, title, author, category')
              .or(`title.ilike.%${q}%,author.ilike.%${q}%`)
              .limit(5),
          ]);

          res.json({
            data: {
              students: (stuProfilesRes.data || []).slice(0, 5),
              invoices: (invRes.data || []).slice(0, 5),
              tickets: (tktRes.data || []).slice(0, 5),
              books: (booksRes.data || []).slice(0, 5),
            },
          });
          return;
        }
      }

      const canSearchStudents = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(
        identity.role
      );
      const canSearchInvoices = identity.role === 'super_admin';
      const canSearchTickets = ['super_admin', 'guru_bk', 'kepala_sekolah'].includes(
        identity.role
      );

      const students = canSearchStudents
        ? INITIAL_PROFILES.filter(
            (p) =>
              p.role === 'siswa' &&
              (p.full_name.toLowerCase().includes(q) || (p.nisn || '').toLowerCase().includes(q))
          )
            .slice(0, 5)
            .map((p) => ({ id: p.id, full_name: p.full_name, nisn: p.nisn }))
        : [];

      const invoices = canSearchInvoices
        ? INITIAL_INVOICES.filter(
            (i) =>
              (i.receipt_code || '').toLowerCase().includes(q) ||
              `${i.period_month}/${i.period_year}`.includes(q)
          )
            .slice(0, 5)
            .map((i) => ({
              id: i.id,
              receipt_code: i.receipt_code,
              period_month: i.period_month,
              period_year: i.period_year,
              status: i.status,
              amount: i.amount,
            }))
        : [];

      const tickets = canSearchTickets
        ? INITIAL_TICKETS.filter((t) => t.title.toLowerCase().includes(q))
            .slice(0, 5)
            .map((t) => ({
              id: t.id,
              title: t.title,
              ticket_type: t.ticket_type,
              status: t.status,
              urgency: t.urgency,
            }))
        : [];

      const books = INITIAL_LIBRARY_BOOKS.filter(
        (b) =>
          b.title.toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q)
      )
        .slice(0, 5)
        .map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author,
          category: b.category,
        }));

      res.json({ data: { students, invoices, tickets, books } });
    })
  );

  // Unknown API route guard
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Global Express Error Handler
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      console.error('[EduCore API Error]', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan internal pada server.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}
