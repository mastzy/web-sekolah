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
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  buildUserScopedObjectKey,
  createPresignedGetUrl,
  createPresignedPutUrl,
} from '../lib/r2/client';
import { verifyTurnstileToken } from '../lib/turnstile';
import {
  generateExecutiveBriefing,
  triageTicketWithGemini,
} from '../lib/ai/gemini';
import {
  INITIAL_ATTENDANCES,
  INITIAL_INVOICES,
  INITIAL_PROFILES,
  INITIAL_STUDENTS,
  INITIAL_TICKETS,
  maskStudentName,
} from '../lib/demoData';
import type { UserRole } from '../types/educore';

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
  role: z.enum(['guru', 'guru_bk', 'siswa', 'wali_murid']),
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
});

const UploadRequestSchema = z.object({
  purpose: z.enum(['invoice_proof', 'question_image', 'ticket_attachment']),
  entity_id: z.string().min(1).max(128),
  content_type: z.enum(ALLOWED_UPLOAD_MIME_TYPES),
  file_size_bytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});

const UploadLinkSchema = z.object({
  purpose: z.enum(['invoice_proof', 'question_image', 'ticket_attachment']),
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
    })
    .optional(),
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
      type: ['image/jpeg', 'image/png', 'image/webp'],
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
      const { error } = await adminClient
        .from('classes')
        .delete()
        .eq('id', req.params.id);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data: { deleted: true, id: req.params.id } });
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
      const { data, error } = await adminClient
        .from('students')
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

      const allowedRolesByPurpose: Record<string, UserRole[]> = {
        invoice_proof: ['wali_murid', 'super_admin'],
        question_image: ['guru', 'super_admin'],
        ticket_attachment: ['siswa', 'guru', 'guru_bk', 'super_admin'],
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
      !ALLOWED_UPLOAD_MIME_TYPES.includes(
        contentType as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number]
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

          const [{ data: attRows }, { data: invRows }, { data: ticketRows }] =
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
            ]);

          const totalAtt = attRows?.length || 0;
          const hadir =
            attRows?.filter((a) => a.status === 'hadir').length || 0;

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
          const [{ data: attRows }, { data: invRows }, { data: ticketRows }] =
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
            ]);

          const totalAtt = attRows?.length || 0;
          const hadirCount =
            attRows?.filter((a) => a.status === 'hadir').length || 0;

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

            res.json({ data: { briefing: saved, content }, briefing: saved, content });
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
          data: { briefing: demoBriefing, content },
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
