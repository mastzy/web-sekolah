import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import JSZip from 'jszip';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import {
  getBackupStatus,
  getGeminiStatus,
  getR2Status,
  getSupabaseEnvDiagnostics,
  getSupabaseServiceRoleKey,
  getSupabaseStatus,
  getSupabaseUrl,
  getTurnstileStatus,
} from './env';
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
  deleteObjectKey,
  detectBufferMimeType,
  getR2UsageSummary,
  isR2Configured,
  putObjectBuffer,
  verifyLocalPreviewSignature,
} from '../lib/r2/client';
import { addDaysWIBIso, getTodayWIBIso } from '../lib/datetime';
import { normalizeLegacySchoolName } from '../lib/brand';
import { verifyTurnstileToken } from '../lib/turnstile';
import {
  GeminiSchemaError,
  GeminiUnavailableError,
  cosineSimilarity,
  generateCbtQuestionsWithGemini,
  generateExecutiveBriefing,
  generateTextEmbedding768,
  generateWellbeingInsight,
  translateContentWithGemini,
  triageTicketWithGemini,
} from '../lib/ai/gemini';
import {
  INITIAL_ACADEMIC_EVENTS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSIGNMENT_SUBMISSIONS,
  INITIAL_ASSIGNMENTS,
  INITIAL_ATTENDANCES,
  INITIAL_AUDIT_LOGS,
  INITIAL_BADGES,
  INITIAL_BUDGET_CATEGORIES,
  INITIAL_BUDGETS,
  INITIAL_CBT_ANSWERS,
  INITIAL_CBT_ATTEMPTS,
  INITIAL_CBT_EXAMS,
  INITIAL_CBT_QUESTIONS,
  INITIAL_CERTIFICATIONS,
  INITIAL_CLASSES,
  INITIAL_COLLAB_DOCUMENTS,
  INITIAL_CONTENT_TRANSLATIONS,
  INITIAL_DATA_REQUESTS,
  INITIAL_EXPENSES,
  INITIAL_EXTRACURRICULAR_ATTENDANCE,
  INITIAL_EXTRACURRICULAR_MEMBERS,
  INITIAL_EXTRACURRICULARS,
  INITIAL_GRADE_ENTRIES,
  INITIAL_INVOICES,
  INITIAL_LIBRARY_BOOKS,
  INITIAL_LIBRARY_LOANS,
  INITIAL_MATERIALS,
  INITIAL_POINT_TRANSACTIONS,
  INITIAL_PROCUREMENT_RECEIVED,
  INITIAL_PROFESSIONAL_DEVELOPMENT,
  INITIAL_PROFILES,
  INITIAL_QUESTS,
  INITIAL_RETENTION_POLICIES,
  INITIAL_RISK_ALERTS,
  INITIAL_SCHEDULES,
  INITIAL_SCHOOL_ASSETS,
  INITIAL_SCHOOL_SETTINGS,
  INITIAL_STUDENT_BADGES,
  INITIAL_STUDENT_QUESTS,
  INITIAL_STUDENT_RECORDS,
  INITIAL_STUDENTS,
  INITIAL_TEACHER_ATTENDANCES,
  INITIAL_TICKET_REPLIES,
  INITIAL_TICKETS,
  INITIAL_USER_CONSENTS,
  INITIAL_WELLBEING_CHECKINS,
  maskStudentName,
} from '../lib/demoData';
import { computeWeightedFinalScore } from '../lib/grading';
import { circuitBreakers } from '../lib/resilience';
import {
  hashApiKeySha256,
  signWebhookBody,
  verifySha256ConstantTime,
} from '../lib/security';
import {
  AiTranslationDraftSchema,
  ContentTranslationUpsertSchema,
  UserConsentUpsertSchema,
} from '../lib/schemas';
import {
  WEBHOOK_EVENTS,
  type ApiKeyRecord,
  type ApiRequestLogRecord,
  type ApiScope,
  type AuditLog,
  type BackupRecord,
  type BackupScheduleRecord,
  type BackupTableArtifact,
  type BudgetCategoryRecord,
  type BudgetRecord,
  type CertificationRecord,
  type CertificationStatus,
  type CollabDocType,
  type CollabDocumentRecord,
  type CollabPresenceRecord,
  type ContentTranslationRecord,
  type DataRequestRecord,
  type DataRequestStatus,
  type DataRequestType,
  type DataSubjectType,
  type ExpenseRecord,
  type ExpenseStatus,
  type GamificationBadge,
  type GamificationCriterionType,
  type GamificationLeaderboardEntry,
  type GamificationQuest,
  type GlobalSearchResultItem,
  type GradeComponent,
  type PointTransactionRecord,
  type ProcurementReceivedCandidate,
  type ProfessionalDevelopmentRecord,
  type RetentionPolicyRecord,
  type RiskAlertRecord,
  type RiskAlertStatus,
  type RiskSeverity,
  type RiskType,
  type SearchEntityType,
  type StudentBadgeRecord,
  type StudentQuestRecord,
  type TeacherApprovalStatus,
  type UserConsentRecord,
  type UserRole,
  type WebhookDeliveryRecord,
  type WebhookEventType,
  type WebhookRecord,
  type WellbeingAnomalyAlert,
  type WellbeingCheckin,
  type WellbeingClassAggregate,
  type WellbeingDailyPoint,
} from '../types/educore';

const SERVER_PROCESS_STARTED_AT = new Date().toISOString();
const aiQuestionQuotaMap = new Map<string, number>();

interface DemoApiKeyStored extends ApiKeyRecord {
  key_hash: string;
}

const demoApiKeysStore: DemoApiKeyStored[] = [];
const demoApiRequestsLogStore: ApiRequestLogRecord[] = [];
let demoApiLogSeq = 1;
let demoDevelopersPublished = false;
const apiKeyRateBuckets = new Map<string, { count: number; resetAt: number }>();

interface DemoWebhookStored extends WebhookRecord {
  secret: string;
}

const demoWebhooksStore: DemoWebhookStored[] = [];
const demoWebhookDeliveriesStore: WebhookDeliveryRecord[] = [];
let demoWebhookDeliverySeq = 1;

const demoBackupsStore: BackupRecord[] = [];

const demoBadgesStore: GamificationBadge[] = INITIAL_BADGES.map((b) => ({
  ...b,
  criteria: { ...b.criteria },
}));
const demoStudentBadgesStore: StudentBadgeRecord[] = INITIAL_STUDENT_BADGES.map((sb) => ({
  ...sb,
}));
const demoQuestsStore: GamificationQuest[] = INITIAL_QUESTS.map((q) => ({
  ...q,
  criteria: { ...q.criteria },
}));
const demoStudentQuestsStore: StudentQuestRecord[] = INITIAL_STUDENT_QUESTS.map((sq) => ({
  ...sq,
}));
const demoPointTransactionsStore: PointTransactionRecord[] = INITIAL_POINT_TRANSACTIONS.map((pt) => ({
  ...pt,
}));
const demoWellbeingCheckinsStore: WellbeingCheckin[] = INITIAL_WELLBEING_CHECKINS.map((w) => ({
  ...w,
}));
const wellbeingAiDailyQuotaMap = new Map<string, number>();

const demoBudgetCategoriesStore: BudgetCategoryRecord[] = INITIAL_BUDGET_CATEGORIES.map((c) => ({
  ...c,
}));
const demoBudgetsStore: BudgetRecord[] = INITIAL_BUDGETS.map((b) => ({
  ...b,
}));
const demoExpensesStore: ExpenseRecord[] = INITIAL_EXPENSES.map((e) => ({
  ...e,
}));
const demoProcurementReceivedStore: ProcurementReceivedCandidate[] = INITIAL_PROCUREMENT_RECEIVED.map(
  (p) => ({ ...p })
);
const demoCollabDocumentsStore: CollabDocumentRecord[] = INITIAL_COLLAB_DOCUMENTS.map((d) => ({
  ...d,
  collaborators: [...d.collaborators],
}));
const demoCollabPresenceMap = new Map<string, CollabPresenceRecord>();
const demoRiskAlertsStore: RiskAlertRecord[] = INITIAL_RISK_ALERTS.map((r) => ({
  ...r,
  indicators: { ...r.indicators },
}));
const demoRetentionPoliciesStore: RetentionPolicyRecord[] = INITIAL_RETENTION_POLICIES.map((p) => ({
  ...p,
}));
const demoDataRequestsStore: DataRequestRecord[] = INITIAL_DATA_REQUESTS.map((d) => ({
  ...d,
}));
const demoCertificationsStore: CertificationRecord[] = INITIAL_CERTIFICATIONS.map((c) => ({
  ...c,
}));
const demoPdStore: ProfessionalDevelopmentRecord[] = INITIAL_PROFESSIONAL_DEVELOPMENT.map((p) => ({
  ...p,
}));
const demoAuditLogsStore: AuditLog[] = INITIAL_AUDIT_LOGS.map((a) => ({
  ...a,
  payload: a.payload ? { ...a.payload } : null,
}));
let demoAuditLogSeq = Math.max(100, demoAuditLogsStore.length + 10);
const demoAnonymizedProfileOverrides = new Map<string, { full_name: string }>();
const demoTranslationsStore: ContentTranslationRecord[] = INITIAL_CONTENT_TRANSLATIONS.map((t) => ({
  ...t,
}));
const demoUserConsentsStore: UserConsentRecord[] = INITIAL_USER_CONSENTS.map((c) => ({ ...c }));

const pendingWebhookTimers = new Set<ReturnType<typeof setTimeout>>();
const inFlightWebhookDeliveries = new Set<Promise<unknown>>();

export async function flushWebhookQueue(timeoutMs = 5000): Promise<void> {
  for (const timer of pendingWebhookTimers) {
    clearTimeout(timer);
  }
  pendingWebhookTimers.clear();

  if (inFlightWebhookDeliveries.size === 0) return;
  const active = Promise.allSettled(Array.from(inFlightWebhookDeliveries));
  await Promise.race([
    active,
    new Promise<void>((resolve) => {
      setTimeout(resolve, Math.max(100, timeoutMs));
    }),
  ]);
}

let demoBackupSchedule: BackupScheduleRecord = {
  id: 1,
  is_enabled: false,
  cron_expression: '0 2 * * *',
  retention_days: 30,
  last_run_at: null,
  updated_at: SERVER_PROCESS_STARTED_AT,
};

const localBackupObjectStore = new Map<
  string,
  { buffer: Buffer; contentType: string; filename: string; createdAt: number }
>();

const endpointTrafficEvents: Array<{
  ts: number;
  endpoint: string;
  method: string;
  statusCode: number;
  durationMs: number;
}> = [];
const serverErrorTimestamps: number[] = [];
const clientErrorEvents: Array<{
  ts: number;
  message: string;
  route?: string;
  role?: string;
}> = [];
const demoAiUsageMap = new Map<
  string,
  { usage_date: string; feature: string; request_count: number; fallback_count: number }
>();

const demoSemanticEmbeddingsCache = new Map<
  string,
  {
    entityType: SearchEntityType;
    entityId: string;
    contentHash: string;
    embedding: number[];
  }
>();

async function upsertEntityEmbedding(params: {
  entityType: SearchEntityType;
  entityId: string;
  text: string;
  isDemo: boolean;
  ticketType?: string | null;
  isAnonymous?: boolean | null;
}): Promise<'indexed' | 'skipped' | 'unavailable'> {
  // STRICT PRIVACY: never generate/store embeddings for counseling or anonymous tickets
  if (
    params.entityType === 'tiket' &&
    (params.ticketType === 'konseling' || params.isAnonymous)
  ) {
    return 'skipped';
  }
  const cleanText = params.text.trim();
  if (!cleanText) return 'skipped';

  const contentHash = crypto.createHash('sha256').update(cleanText).digest('hex');
  const cacheKey = `${params.entityType}:${params.entityId}`;

  if (params.isDemo) {
    const existing = demoSemanticEmbeddingsCache.get(cacheKey);
    if (existing && existing.contentHash === contentHash) {
      return 'skipped';
    }
    const vec = await generateTextEmbedding768(cleanText);
    if (!vec) return 'unavailable';
    demoSemanticEmbeddingsCache.set(cacheKey, {
      entityType: params.entityType,
      entityId: params.entityId,
      contentHash,
      embedding: vec,
    });
    recordAiUsageMetric('semantic_search', false);
    return 'indexed';
  }

  const adminClient = createServerAdminClient();
  if (!adminClient) return 'unavailable';

  try {
    const { data: existing, error: selErr } = await adminClient
      .from('embeddings')
      .select('content_hash')
      .eq('entity_type', params.entityType)
      .eq('entity_id', params.entityId)
      .maybeSingle();

    if (selErr) {
      return 'unavailable';
    }
    if (existing && existing.content_hash === contentHash) {
      return 'skipped';
    }

    const vec = await generateTextEmbedding768(cleanText);
    if (!vec) return 'unavailable';

    const { error: upsertErr } = await adminClient.from('embeddings').upsert(
      {
        entity_type: params.entityType,
        entity_id: params.entityId,
        content_hash: contentHash,
        embedding: `[${vec.join(',')}]`,
      },
      { onConflict: 'entity_type,entity_id' }
    );
    if (upsertErr) return 'unavailable';

    recordAiUsageMetric('semantic_search', false);
    return 'indexed';
  } catch {
    return 'unavailable';
  }
}

function maskWebhookSecret(secret: string): string {
  if (!secret || secret.length < 10) return 'whsec_****';
  return `${secret.slice(0, 6)}****${secret.slice(-4)}`;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice('::ffff:'.length));
  }
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe80') || ip.startsWith('fe90') || ip.startsWith('fea0') || ip.startsWith('feb0')) {
      return true; // Link-local fe80::/10
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
}

async function validateWebhookUrlSsrf(
  rawUrl: string,
  options?: { requireResolvableDns?: boolean }
): Promise<{ ok: true; normalizedUrl: string } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Format URL webhook tidak valid.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'URL webhook wajib menggunakan protokol http atau https.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URL webhook tidak boleh menyertakan kredensial user/password.' };
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    return { ok: false, error: 'Hostname URL webhook tidak valid.' };
  }
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata'
  ) {
    return {
      ok: false,
      error: 'URL webhook ditolak oleh proteksi SSRF (host lokal/internal dilarang).',
    };
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return {
        ok: false,
        error: 'URL webhook ditolak oleh proteksi SSRF (alamat IP privat/loopback/metadata dilarang).',
      };
    }
    return { ok: true, normalizedUrl: parsed.toString() };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          error: 'URL webhook ditolak oleh proteksi SSRF (DNS mengarah ke IP privat/lokal).',
        };
      }
    }
  } catch {
    if (options?.requireResolvableDns) {
      return {
        ok: false,
        error: 'Domain tujuan webhook tidak dapat di-resolve saat pengiriman.',
      };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}

function normalizeEndpointPath(rawPath: string): string {
  return rawPath
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/[A-Za-z0-9_-]{12,}/g, '/:id');
}

function recordAiUsageMetric(
  feature:
    | 'generate_questions'
    | 'ticket_triage'
    | 'weekly_briefing'
    | 'semantic_search'
    | 'wellbeing_insight'
    | 'content_translation',
  usedFallback: boolean
) {
  const today = getTodayWIBIso();
  const key = `${today}:${feature}`;
  const current = demoAiUsageMap.get(key) || {
    usage_date: today,
    feature,
    request_count: 0,
    fallback_count: 0,
  };
  current.request_count += 1;
  if (usedFallback) current.fallback_count += 1;
  demoAiUsageMap.set(key, current);

  const adminClient = createServerAdminClient();
  if (adminClient) {
    void (async () => {
      try {
        const { data: existing } = await adminClient
          .from('ai_usage_log')
          .select('id, request_count, fallback_count')
          .eq('usage_date', today)
          .eq('feature', feature)
          .maybeSingle();
        if (existing) {
          await adminClient
            .from('ai_usage_log')
            .update({
              request_count: Number(existing.request_count || 0) + 1,
              fallback_count: Number(existing.fallback_count || 0) + (usedFallback ? 1 : 0),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existing.id);
        } else {
          await adminClient.from('ai_usage_log').insert({
            usage_date: today,
            feature,
            request_count: 1,
            fallback_count: usedFallback ? 1 : 0,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {
        // Ignore non-fatal telemetry write errors
      }
    })();
  }
}

function toCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str =
    typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsvBuffer(
  rows: Array<Record<string, unknown>>,
  fallbackColumns: string[]
): Buffer {
  const cols =
    rows.length > 0
      ? Array.from(new Set(rows.flatMap((r) => Object.keys(r))))
      : fallbackColumns;
  const header = cols.map(toCsvCell).join(',');
  const lines = rows.map((row) => cols.map((col) => toCsvCell(row[col])).join(','));
  return Buffer.from(`\uFEFF${[header, ...lines].join('\r\n')}\r\n`, 'utf8');
}

function getBackupEncryptionKeyBuffer(): Buffer | null {
  const raw = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw || /^(MY_|dummy_|your_|placeholder)/i.test(raw)) {
    return null;
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function encryptBackupBufferIfConfigured(plain: Buffer): {
  buffer: Buffer;
  encrypted: boolean;
} {
  const key = getBackupEncryptionKeyBuffer();
  if (!key) {
    return { buffer: plain, encrypted: false };
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const header = Buffer.from('ECBK1', 'ascii');
  return {
    buffer: Buffer.concat([header, iv, authTag, ciphertext]),
    encrypted: true,
  };
}

function authorizeAdminOrCronSecret(
  req: Request,
  identity: RequestIdentity | null
): { authorized: boolean; isDemo: boolean; actorId: string | null } {
  if (identity?.role === 'super_admin') {
    return { authorized: true, isDemo: identity.isDemo, actorId: identity.userId };
  }
  const configuredSecret = (process.env.BACKUP_CRON_SECRET || '').trim();
  if (!configuredSecret) {
    return { authorized: false, isDemo: false, actorId: null };
  }
  const headerSecret =
    (typeof req.headers['x-cron-secret'] === 'string' && req.headers['x-cron-secret']) ||
    (typeof req.headers.authorization === 'string' &&
    req.headers.authorization.startsWith('Bearer cron_')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : '');
  if (!headerSecret) {
    return { authorized: false, isDemo: false, actorId: null };
  }
  const a = Buffer.from(configuredSecret, 'utf8');
  const b = Buffer.from(headerSecret, 'utf8');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { authorized: true, isDemo: !isServerSupabaseConfigured(), actorId: null };
  }
  return { authorized: false, isDemo: false, actorId: null };
}

function checkApiKeyHourlyRateLimit(
  keyId: string,
  limitPerHour: number
): { allowed: boolean; limit: number; remaining: number; resetEpochSec: number } {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const limit = Math.max(1, Math.min(limitPerHour || 100, 100000));
  if (apiKeyRateBuckets.size > 2000) {
    for (const [k, v] of apiKeyRateBuckets.entries()) {
      if (now >= v.resetAt) apiKeyRateBuckets.delete(k);
    }
  }
  const existing = apiKeyRateBuckets.get(keyId);
  if (!existing || now >= existing.resetAt) {
    const resetAt = now + windowMs;
    apiKeyRateBuckets.set(keyId, { count: 1, resetAt });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetEpochSec: Math.ceil(resetAt / 1000),
    };
  }
  if (existing.count >= limit) {
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetEpochSec: Math.ceil(existing.resetAt / 1000),
    };
  }
  existing.count += 1;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetEpochSec: Math.ceil(existing.resetAt / 1000),
  };
}

function sanitizePostgrestFilter(raw: string): string {
  return raw.replace(/[(),%*\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

function computeFuzzyRank(query: string, primary: string, secondary = ''): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const p = primary.toLowerCase();
  const s = secondary.toLowerCase();
  if (p === q) return 1.0;
  if (p.startsWith(q)) return 0.94;
  if (p.includes(q)) return 0.86;
  if (s.includes(q)) return 0.72;
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length > 0) {
    const combined = `${p} ${s}`;
    const matched = tokens.filter((t) => combined.includes(t)).length;
    if (matched > 0) {
      return Number((0.45 + (matched / tokens.length) * 0.25).toFixed(2));
    }
  }
  // Simple bigram similarity for typo tolerance
  if (q.length >= 3 && p.length >= 3) {
    const bigrams = (str: string) => {
      const set = new Set<string>();
      for (let i = 0; i < str.length - 1; i += 1) {
        set.add(str.slice(i, i + 2));
      }
      return set;
    };
    const qb = bigrams(q);
    const pb = bigrams(p);
    let hit = 0;
    for (const bg of qb) {
      if (pb.has(bg)) hit += 1;
    }
    const sim = (2 * hit) / (qb.size + pb.size || 1);
    if (sim >= 0.35) return Number(Math.min(0.65, sim).toFixed(2));
  }
  return 0;
}

const MAX_LOCAL_PREVIEW_OBJECTS = 200;
const LOCAL_PREVIEW_TTL_MS = 2 * 60 * 60 * 1000;
const localObjectPreviewStore = new Map<
  string,
  { buffer: Buffer; contentType: string; uploadedBy: string; createdAt: number }
>();

function setLocalPreviewObject(
  key: string,
  entry: { buffer: Buffer; contentType: string; uploadedBy: string; createdAt: number }
) {
  const now = Date.now();
  for (const [k, v] of localObjectPreviewStore.entries()) {
    if (now - v.createdAt > LOCAL_PREVIEW_TTL_MS) {
      localObjectPreviewStore.delete(k);
    }
  }
  while (localObjectPreviewStore.size >= MAX_LOCAL_PREVIEW_OBJECTS) {
    const oldestKey = localObjectPreviewStore.keys().next().value;
    if (!oldestKey) break;
    localObjectPreviewStore.delete(oldestKey);
  }
  localObjectPreviewStore.set(key, entry);
}

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkSlidingRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 2000) {
    for (const [k, v] of rateLimitBuckets.entries()) {
      if (now >= v.resetAt) rateLimitBuckets.delete(k);
    }
  }
  const existing = rateLimitBuckets.get(bucketKey);
  if (!existing || now >= existing.resetAt) {
    rateLimitBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function resetRateLimitsForTests(): void {
  rateLimitBuckets.clear();
  apiKeyRateBuckets.clear();
}

const idempotencyCache = new Map<
  string,
  { status: number; body: unknown; expiresAt: number }
>();

const ALLOWED_UPLOAD_ROLES_BY_PURPOSE: Record<string, UserRole[]> = {
  invoice_proof: ['wali_murid', 'super_admin'],
  question_image: ['guru', 'super_admin'],
  ticket_attachment: ['siswa', 'guru', 'guru_bk', 'super_admin'],
  material_file: ['guru', 'super_admin'],
  asset_photo: ['super_admin'],
  school_logo: ['super_admin'],
  expense_receipt: ['super_admin'],
  expense_transfer_proof: ['super_admin'],
  certification_doc: ['super_admin', 'guru', 'guru_bk'],
  pd_doc: ['super_admin', 'guru', 'guru_bk'],
};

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
    'expense_receipt',
    'expense_transfer_proof',
    'certification_doc',
    'pd_doc',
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
    'expense_receipt',
    'expense_transfer_proof',
    'certification_doc',
    'pd_doc',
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

  let supabaseConnectSrc = '';
  const resolvedSupabaseUrl = getSupabaseUrl();
  if (resolvedSupabaseUrl) {
    try {
      const parsed = new URL(resolvedSupabaseUrl);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      supabaseConnectSrc = ` ${parsed.origin} ${wsProtocol}//${parsed.host}`;
    } catch {
      // Invalid resolved URL is reported by /api/health diagnostics.
    }
  }

  // Security Headers + Enforced CSP + Strict CORS Policy: localhost, *.my.id, Vercel, and APP_URL
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://challenges.cloudflare.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https:",
        `connect-src 'self' https://*.supabase.co wss://*.supabase.co${supabaseConnectSrc} https://*.r2.cloudflarestorage.com https://challenges.cloudflare.com`,
        "frame-src 'self' https://challenges.cloudflare.com",
        "frame-ancestors 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    );

    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Idempotency-Key, x-demo-user-id, x-demo-user-name'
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

  // Lightweight endpoint traffic & 5xx observability recorder (rolling 24h / 7d in-memory)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }
    const startedAt = Date.now();
    res.on('finish', () => {
      const now = Date.now();
      const durationMs = Math.max(0, now - startedAt);
      const normalized = normalizeEndpointPath(req.path);
      endpointTrafficEvents.push({
        ts: now,
        endpoint: normalized,
        method: req.method,
        statusCode: res.statusCode,
        durationMs,
      });
      if (endpointTrafficEvents.length > 5000) {
        const cutoff24h = now - 24 * 60 * 60 * 1000;
        const idx = endpointTrafficEvents.findIndex((e) => e.ts >= cutoff24h);
        if (idx > 0) endpointTrafficEvents.splice(0, idx);
        if (endpointTrafficEvents.length > 5000) {
          endpointTrafficEvents.splice(0, endpointTrafficEvents.length - 5000);
        }
      }
      if (res.statusCode >= 500) {
        serverErrorTimestamps.push(now);
        if (serverErrorTimestamps.length > 2000) {
          serverErrorTimestamps.splice(0, serverErrorTimestamps.length - 2000);
        }
      }
    });
    next();
  });

  // Lightweight Idempotency-Key middleware for critical POST mutations
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST') {
      next();
      return;
    }
    const rawKey = req.headers['idempotency-key'];
    const idempKey = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!idempKey || idempKey.length > 128) {
      next();
      return;
    }
    const now = Date.now();
    if (idempotencyCache.size > 1000) {
      for (const [k, v] of idempotencyCache.entries()) {
        if (now >= v.expiresAt) idempotencyCache.delete(k);
      }
    }
    const authDigest = crypto
      .createHash('sha256')
      .update(String(req.headers.authorization || 'anon'))
      .digest('hex')
      .slice(0, 16);
    const cacheKey = `${authDigest}:${req.method}:${req.originalUrl}:${idempKey}`;
    const hit = idempotencyCache.get(cacheKey);
    if (hit && now < hit.expiresAt) {
      res.setHeader('X-Idempotency-Replayed', 'true');
      res.status(hit.status).json(hit.body);
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        idempotencyCache.set(cacheKey, {
          status: res.statusCode,
          body,
          expiresAt: Date.now() + 5 * 60 * 1000,
        });
      }
      return originalJson(body);
    }) as Response['json'];
    next();
  });

  // --------------------------------------------------------------------------
  // Health Check
  // --------------------------------------------------------------------------
  app.get(
    '/api/health',
    asyncHandler(async (_req: Request, res: Response) => {
      const geminiStatus = getGeminiStatus();
      const supabaseStatus = getSupabaseStatus();
      const r2Status = getR2Status();
      const turnstileStatus = getTurnstileStatus();
      const backupStatus = getBackupStatus();
      const serviceRoleOk = getSupabaseServiceRoleKey() !== null;

      const geminiConfigured = geminiStatus.ok;
      const supabaseConfigured = supabaseStatus.ok && serviceRoleOk;
      const r2Configured = r2Status.ok;
      const backupEncryptionConfigured = backupStatus.ok || Boolean(getBackupEncryptionKeyBuffer());
      const uptimeSeconds = Math.floor(process.uptime());

      let activeApiKeys = demoApiKeysStore.filter((k) => k.is_active).length;
      let activeWebhooks = demoWebhooksStore.filter((w) => w.is_active).length;
      let embeddingsCount = demoSemanticEmbeddingsCache.size;
      let backupsCount = demoBackupsStore.length;

      const cutoff24hMs = Date.now() - 24 * 60 * 60 * 1000;
      const demoDeliveries24h = demoWebhookDeliveriesStore.filter(
        (d) => new Date(d.created_at).getTime() >= cutoff24hMs
      );
      let deliveriesTotal24h = demoDeliveries24h.length;
      let deliveriesSuccess24h = demoDeliveries24h.filter(
        (d) => d.delivery_status === 'delivered'
      ).length;

      if (supabaseConfigured) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          try {
            const sinceIso = new Date(cutoff24hMs).toISOString();
            const [keysRes, hooksRes, embRes, bkpRes, delRes] = await Promise.all([
              adminClient
                .from('api_keys')
                .select('id', { count: 'exact', head: true })
                .eq('is_active', true),
              adminClient
                .from('webhooks')
                .select('id', { count: 'exact', head: true })
                .eq('is_active', true),
              adminClient
                .from('embeddings')
                .select('id', { count: 'exact', head: true }),
              adminClient
                .from('backups')
                .select('id', { count: 'exact', head: true }),
              adminClient
                .from('webhook_deliveries')
                .select('delivery_status')
                .gte('created_at', sinceIso)
                .limit(500),
            ]);
            if (typeof keysRes.count === 'number') activeApiKeys = keysRes.count;
            if (typeof hooksRes.count === 'number') activeWebhooks = hooksRes.count;
            if (typeof embRes.count === 'number') embeddingsCount = embRes.count;
            if (typeof bkpRes.count === 'number') backupsCount = bkpRes.count;
            if (Array.isArray(delRes.data)) {
              deliveriesTotal24h = delRes.data.length;
              deliveriesSuccess24h = delRes.data.filter(
                (r) => r.delivery_status === 'delivered'
              ).length;
            }
          } catch {
            // Keep fast graceful fallback on transient DB error
          }
        }
      }

      const webhookSuccessRatePct =
        deliveriesTotal24h > 0
          ? Math.round((deliveriesSuccess24h / deliveriesTotal24h) * 1000) / 10
          : 100;

      const payload = {
        ok: true,
        service: 'sakusekolah',
        status: 'ok',
        dateWib: getTodayWIBIso(),
        supabaseConfigured,
        geminiConfigured,
        r2Configured,
        backupEncryptionConfigured,
        uptimeSeconds,
        uptime_seconds: uptimeSeconds,
        node_version: process.version,
        startedAt: SERVER_PROCESS_STARTED_AT,
        migrations_count: 10,
        env: {
          supabase: supabaseStatus,
          supabaseDiagnostics: getSupabaseEnvDiagnostics(),
          supabaseServiceRole: {
            ok: serviceRoleOk,
            missing: serviceRoleOk ? [] : ['SUPABASE_SERVICE_ROLE_KEY'],
          },
          gemini: geminiStatus,
          r2: r2Status,
          turnstile: turnstileStatus,
          backup: backupStatus,
        },
        api_keys: { active_count: activeApiKeys },
        webhooks: {
          active_count: activeWebhooks,
          deliveries_24h: deliveriesTotal24h,
          success_rate_24h_pct: webhookSuccessRatePct,
        },
        embeddings_count: embeddingsCount,
        backups_count: backupsCount,
        circuit_breakers: circuitBreakers.getSnapshot(),
      };

      res.json({
        data: payload,
        ...payload,
      });
    })
  );

  // --------------------------------------------------------------------------
  // POST /api/auth/parent — Guardian Login (NISN + scrypt PIN + Admin Session)
  // --------------------------------------------------------------------------
  app.post(
    '/api/auth/parent',
    asyncHandler(async (req: Request, res: Response) => {
      const clientIp = getClientIp(req) || 'unknown';
      if (!checkSlidingRateLimit(`parent_login:${clientIp}`, 20, 60_000)) {
        res.status(429).json({
          error: 'Terlalu banyak percobaan login. Silakan tunggu 1 menit sebelum mencoba lagi.',
        });
        return;
      }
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
          await adminClient.from('profiles').delete().eq('id', userId);
          await adminClient.auth.admin.deleteUser(userId);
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

      if (payload.role === 'siswa' && studentRow) {
        void emitWebhook(
          'student.created',
          {
            student_id: (studentRow as { id?: string }).id ?? null,
            profile_id: userId,
            class_id: payload.class_id ?? null,
            enrollment_year: payload.enrollment_year ?? new Date().getFullYear(),
          },
          { isDemo: false }
        );
      }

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
          row.email || `${cleanNisn.replace(/[^a-zA-Z0-9]/g, '')}@siswa.sakusekolah.local`;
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

      if (inserted > 0) {
        void emitWebhook(
          'student.created',
          { batch: true, inserted, skipped },
          { isDemo: false }
        );
      }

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
        void emitWebhook(
          'result.published',
          {
            source: 'grade_entries',
            count: demoRows.length,
          },
          { isDemo: true }
        );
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
      void emitWebhook(
        'result.published',
        {
          source: 'grade_entries',
          count: rows.length,
        },
        { isDemo: false }
      );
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

      const allowsPdf =
        purpose === 'material_file' ||
        purpose === 'expense_receipt' ||
        purpose === 'expense_transfer_proof' ||
        purpose === 'certification_doc' ||
        purpose === 'pd_doc';
      if (
        !allowsPdf &&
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

      if (!ALLOWED_UPLOAD_ROLES_BY_PURPOSE[purpose].includes(identity.role)) {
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
  // PUT & GET /api/upload/local-* — Signed preview buffer when R2 isn't configured
  // --------------------------------------------------------------------------
  app.put('/api/upload/local-put', (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    const exp = typeof req.query.exp === 'string' ? Number(req.query.exp) : NaN;
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim();

    if (!key || !key.startsWith('users/') || key.includes('..')) {
      res.status(400).json({ error: 'Object key tidak valid.' });
      return;
    }
    if (!verifyLocalPreviewSignature({ key, op: 'put', exp, sig })) {
      res.status(403).json({ error: 'Tanda tangan URL unggah pratinjau tidak valid atau kedaluwarsa.' });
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
      res.status(400).json({ error: 'Ukuran file kosong atau melebihi batas 2 MB.' });
      return;
    }
    const detectedMime = detectBufferMimeType(buf);
    if (!detectedMime || detectedMime !== contentType) {
      res.status(400).json({
        error: 'Konten berkas tidak cocok dengan tipe MIME yang dideklarasikan.',
      });
      return;
    }
    setLocalPreviewObject(key, {
      buffer: buf,
      contentType: detectedMime,
      uploadedBy: key.split('/')[1] || 'unknown',
      createdAt: Date.now(),
    });
    res.status(200).json({ data: { ok: true, objectKey: key }, ok: true, objectKey: key });
  });

  app.get('/api/upload/local-get', (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    const exp = typeof req.query.exp === 'string' ? Number(req.query.exp) : NaN;
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    if (!key || key.includes('..') || !verifyLocalPreviewSignature({ key, op: 'get', exp, sig })) {
      res.status(403).json({ error: 'Tanda tangan URL pratinjau tidak valid atau kedaluwarsa.' });
      return;
    }
    const backupEntry = localBackupObjectStore.get(key);
    if (backupEntry) {
      res.setHeader('Content-Type', backupEntry.contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${backupEntry.filename.replace(/"/g, '')}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(backupEntry.buffer);
      return;
    }
    const entry = localObjectPreviewStore.get(key);
    if (!entry) {
      res.status(404).json({ error: 'Lampiran pratinjau tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Type', entry.contentType);
    if (entry.contentType === 'application/json') {
      const safeFilename = (key.split('/').pop() || 'compliance-export.json').replace(/"/g, '');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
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
      if (!ALLOWED_UPLOAD_ROLES_BY_PURPOSE[purpose].includes(identity.role)) {
        res.status(403).json({
          error: 'Role Anda tidak memiliki izin menautkan berkas jenis ini.',
        });
        return;
      }

      const expectedPrefix = `users/${identity.userId.replace(/[^a-zA-Z0-9_-]/g, '')}/${purpose}/`;
      if (!object_key.startsWith(expectedPrefix) || object_key.includes('..')) {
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
            const { data: qRow } = await adminClient
              .from('cbt_questions')
              .select('id, exam_id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!qRow) {
              res.status(404).json({ error: 'Soal CBT tidak ditemukan.' });
              return;
            }
            if (identity.role === 'guru') {
              const { data: examRow } = await adminClient
                .from('cbt_exams')
                .select('created_by')
                .eq('id', qRow.exam_id)
                .maybeSingle();
              if (!examRow || examRow.created_by !== identity.userId) {
                res.status(403).json({ error: 'Anda tidak berwenang menautkan gambar pada soal ini.' });
                return;
              }
            }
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
            const { data: matRow } = await adminClient
              .from('materials')
              .select('id, teacher_id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!matRow) {
              res.status(404).json({ error: 'Materi ajar tidak ditemukan.' });
              return;
            }
            if (identity.role === 'guru' && matRow.teacher_id !== identity.userId) {
              res.status(403).json({ error: 'Anda tidak berwenang mengubah file materi ini.' });
              return;
            }
            await adminClient
              .from('materials')
              .update({ file_key: object_key })
              .eq('id', entity_id);
          } else if (purpose === 'asset_photo') {
            const { data: assetRow } = await adminClient
              .from('assets')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!assetRow) {
              res.status(404).json({ error: 'Aset sarpras tidak ditemukan.' });
              return;
            }
            await adminClient
              .from('assets')
              .update({ photo_key: object_key })
              .eq('id', entity_id);
          } else if (purpose === 'school_logo') {
            await adminClient
              .from('school_settings')
              .update({ logo_key: object_key, updated_at: new Date().toISOString() })
              .eq('id', 1);
          } else if (purpose === 'expense_receipt') {
            const { data: expRow } = await adminClient
              .from('expenses')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!expRow) {
              res.status(404).json({ error: 'Pengeluaran anggaran tidak ditemukan.' });
              return;
            }
            const { error: expErr } = await adminClient
              .from('expenses')
              .update({ receipt_key: object_key })
              .eq('id', entity_id);
            if (expErr) {
              res.status(500).json({ error: expErr.message });
              return;
            }
          } else if (purpose === 'expense_transfer_proof') {
            const { data: expRow } = await adminClient
              .from('expenses')
              .select('id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!expRow) {
              res.status(404).json({ error: 'Pengeluaran anggaran tidak ditemukan.' });
              return;
            }
            const { error: expErr } = await adminClient
              .from('expenses')
              .update({ transfer_proof_key: object_key })
              .eq('id', entity_id);
            if (expErr) {
              res.status(500).json({ error: expErr.message });
              return;
            }
          } else if (purpose === 'certification_doc') {
            const { data: certRow } = await adminClient
              .from('certifications')
              .select('id, teacher_id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!certRow) {
              res.status(404).json({ error: 'Data sertifikasi tidak ditemukan.' });
              return;
            }
            if (identity.role !== 'super_admin' && certRow.teacher_id !== identity.userId) {
              res.status(403).json({ error: 'Anda tidak berwenang menautkan dokumen sertifikasi ini.' });
              return;
            }
            const { error: cErr } = await adminClient
              .from('certifications')
              .update({ document_key: object_key })
              .eq('id', entity_id);
            if (cErr) {
              res.status(500).json({ error: cErr.message });
              return;
            }
          } else if (purpose === 'pd_doc') {
            const { data: pdRow } = await adminClient
              .from('professional_development')
              .select('id, teacher_id')
              .eq('id', entity_id)
              .maybeSingle();
            if (!pdRow) {
              res.status(404).json({ error: 'Catatan pengembangan profesi tidak ditemukan.' });
              return;
            }
            if (identity.role !== 'super_admin' && pdRow.teacher_id !== identity.userId) {
              res.status(403).json({ error: 'Anda tidak berwenang menautkan dokumen PD ini.' });
              return;
            }
            const { error: pErr } = await adminClient
              .from('professional_development')
              .update({ document_key: object_key })
              .eq('id', entity_id);
            if (pErr) {
              res.status(500).json({ error: pErr.message });
              return;
            }
          }
        }
      } else if (identity.isDemo) {
        if (purpose === 'expense_receipt') {
          const target = demoExpensesStore.find((e) => e.id === entity_id);
          if (target) target.receipt_key = object_key;
        } else if (purpose === 'expense_transfer_proof') {
          const target = demoExpensesStore.find((e) => e.id === entity_id);
          if (target) target.transfer_proof_key = object_key;
        } else if (purpose === 'certification_doc') {
          const target = demoCertificationsStore.find((c) => c.id === entity_id);
          if (target && (identity.role === 'super_admin' || target.teacher_id === identity.userId)) {
            target.document_key = object_key;
          }
        } else if (purpose === 'pd_doc') {
          const target = demoPdStore.find((p) => p.id === entity_id);
          if (target && (identity.role === 'super_admin' || target.teacher_id === identity.userId)) {
            target.document_key = object_key;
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
      if (!key || key.includes('..')) {
        res.status(400).json({ error: 'Parameter key wajib diisi dan valid.' });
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

      if (key.startsWith('users/')) {
        const segments = key.split('/');
        const ownerSegment = segments[1] || '';
        const purposeSegment = segments[2] || '';
        const sanitizedSelf = identity.userId.replace(/[^a-zA-Z0-9_-]/g, '');
        if (
          purposeSegment === 'invoice_proof' &&
          ownerSegment !== sanitizedSelf &&
          identity.role !== 'super_admin' &&
          identity.role !== 'kepala_sekolah'
        ) {
          res.status(403).json({ error: 'Akses bukti pembayaran ditolak.' });
          return;
        }
        if (
          purposeSegment === 'ticket_attachment' &&
          ownerSegment !== sanitizedSelf &&
          identity.role !== 'super_admin' &&
          identity.role !== 'guru_bk' &&
          identity.role !== 'kepala_sekolah'
        ) {
          res.status(403).json({ error: 'Akses lampiran tiket ditolak.' });
          return;
        }
        if (
          (purposeSegment === 'expense_receipt' ||
            purposeSegment === 'expense_transfer_proof') &&
          identity.role !== 'super_admin' &&
          identity.role !== 'kepala_sekolah'
        ) {
          res.status(403).json({ error: 'Akses bukti pengeluaran anggaran ditolak.' });
          return;
        }
        if (
          (purposeSegment === 'certification_doc' || purposeSegment === 'pd_doc') &&
          ownerSegment !== sanitizedSelf &&
          identity.role !== 'super_admin' &&
          identity.role !== 'kepala_sekolah'
        ) {
          res.status(403).json({ error: 'Akses dokumen sertifikasi/PD ditolak.' });
          return;
        }
        if (
          purposeSegment === 'compliance_export' &&
          identity.role !== 'super_admin' &&
          ownerSegment !== sanitizedSelf
        ) {
          let liveAllowed = false;
          if (identity.isDemo) {
            const matchingReq = demoDataRequestsStore.find(
              (dr) => dr.export_object_key === key
            );
            if (matchingReq) {
              const isRequester = matchingReq.requested_by === identity.userId;
              const isSubjectSelf = matchingReq.subject_id === identity.userId;
              const isSubjectGuardian = INITIAL_STUDENTS.some(
                (stu) =>
                  (stu.id === matchingReq.subject_id ||
                    stu.profile_id === matchingReq.subject_id) &&
                  stu.guardian_id === identity.userId
              );
              liveAllowed = isRequester || isSubjectSelf || isSubjectGuardian;
            }
          } else {
            const adminClient = createServerAdminClient();
            if (adminClient) {
              const { data: drRow } = await adminClient
                .from('data_requests')
                .select('id, requested_by, subject_id')
                .eq('export_object_key', key)
                .maybeSingle();
              if (drRow) {
                if (
                  drRow.requested_by === identity.userId ||
                  drRow.subject_id === identity.userId
                ) {
                  liveAllowed = true;
                } else {
                  const { data: guardStu } = await adminClient
                    .from('students')
                    .select('id')
                    .eq('guardian_id', identity.userId)
                    .or(`id.eq.${drRow.subject_id},profile_id.eq.${drRow.subject_id}`)
                    .limit(1);
                  liveAllowed = Boolean(guardStu && guardStu.length > 0);
                }
              }
            }
          }
          if (!liveAllowed) {
            res.status(403).json({ error: 'Akses berkas ekspor kepatuhan data ditolak.' });
            return;
          }
        }
      }

      const signed = await createPresignedGetUrl(key);
      if (key.includes('/compliance_export/')) {
        await recordAuditLogSafe({
          isDemo: identity.isDemo,
          actorId: identity.userId,
          action: 'DOWNLOAD_COMPLIANCE_EXPORT',
          entity: 'data_requests',
          entityId: key.split('/').pop()?.replace('.json', '') || null,
          payload: { key, mode: signed.mode },
        });
      }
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

          if (decision === 'approve') {
            void emitWebhook(
              'invoice.paid',
              {
                invoice_id: invoiceId,
                receipt_code: receiptCode,
                verified_at: nowIso,
              },
              { isDemo: false }
            );
          }

          res.json({ data: { invoice: updated }, invoice: updated });
          return;
        }
      }

      if (decision === 'approve') {
        void emitWebhook(
          'invoice.paid',
          {
            invoice_id: invoiceId,
            receipt_code: receiptCode,
            verified_at: nowIso,
          },
          { isDemo: true }
        );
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
          const { data: stu } = await adminClient
            .from('students')
            .select('id')
            .eq('profile_id', identity.userId)
            .maybeSingle();

          const { data: attempt } = await adminClient
            .from('cbt_attempts')
            .select(
              'id, exam_id, student_id, tab_switch_count, is_terminated, submitted_at'
            )
            .eq('id', attemptId)
            .single();

          if (!attempt) {
            res.status(404).json({ error: 'Attempt ujian tidak ditemukan.' });
            return;
          }
          if (!stu || attempt.student_id !== stu.id) {
            res.status(403).json({ error: 'Attempt ujian ini bukan milik akun Anda.' });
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
          const { data: stu } = await adminClient
            .from('students')
            .select('id')
            .eq('profile_id', identity.userId)
            .maybeSingle();

          const { data: attempt } = await adminClient
            .from('cbt_attempts')
            .select('*')
            .eq('id', attemptId)
            .single();

          if (!attempt) {
            res.status(404).json({ error: 'Attempt ujian tidak ditemukan.' });
            return;
          }
          if (!stu || attempt.student_id !== stu.id) {
            res.status(403).json({ error: 'Attempt ujian ini bukan milik akun Anda.' });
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
        if (is_published === true) {
          void emitWebhook(
            'result.published',
            { source: 'cbt_exam', exam_id: examId, is_published: true },
            { isDemo: false }
          );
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
        void emitWebhook(
          'result.published',
          { source: 'cbt_exam', exam_id: examId, is_published: true },
          { isDemo: true }
        );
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
          res.status(403).json({ error: 'Anda tidak memiliki izin menambah soal pada ujian ini.' });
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
        const { data: existingQuestion } = await adminClient
          .from('cbt_questions')
          .select('id, exam_id')
          .eq('id', req.params.id)
          .maybeSingle();
        if (!existingQuestion) {
          res.status(404).json({ error: 'Soal CBT tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru') {
          const { data: exam } = await adminClient
            .from('cbt_exams')
            .select('created_by')
            .eq('id', existingQuestion.exam_id)
            .maybeSingle();
          if (!exam || exam.created_by !== identity.userId) {
            res.status(403).json({ error: 'Anda tidak memiliki izin mengubah soal ujian ini.' });
            return;
          }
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
        const { data: existingQuestion } = await adminClient
          .from('cbt_questions')
          .select('id, exam_id')
          .eq('id', req.params.id)
          .maybeSingle();
        if (!existingQuestion) {
          res.status(404).json({ error: 'Soal CBT tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru') {
          const { data: exam } = await adminClient
            .from('cbt_exams')
            .select('created_by')
            .eq('id', existingQuestion.exam_id)
            .maybeSingle();
          if (!exam || exam.created_by !== identity.userId) {
            res.status(403).json({ error: 'Anda tidak memiliki izin menghapus soal ujian ini.' });
            return;
          }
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
          res.status(403).json({ error: 'Anda tidak memiliki izin mengurutkan soal ujian ini.' });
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

      const todayKey = `${identity.userId}:${getTodayWIBIso()}`;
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
        recordAiUsageMetric('generate_questions', false);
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

          recordAiUsageMetric('ticket_triage', result.ai_fallback_used);
          if (ticketType !== 'konseling') {
            void upsertEntityEmbedding({
              entityType: 'tiket',
              entityId: ticket_id,
              text: `${title} ${description}`,
              isDemo: false,
              ticketType,
              isAnonymous: false,
            });
          }
          void emitWebhook(
            'ticket.created',
            {
              ticket_id,
              ticket_type: ticketType,
              urgency: result.urgency,
              is_anonymous: false,
            },
            { isDemo: false }
          );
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
      recordAiUsageMetric('ticket_triage', result.ai_fallback_used);
      if (ticketType !== 'konseling') {
        void upsertEntityEmbedding({
          entityType: 'tiket',
          entityId: ticket_id,
          text: `${title} ${description}`,
          isDemo: true,
          ticketType,
          isAnonymous: false,
        });
      }
      void emitWebhook(
        'ticket.created',
        {
          ticket_id,
          ticket_type: ticketType,
          urgency: result.urgency,
          is_anonymous: false,
        },
        { isDemo: true }
      );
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
      if (!checkSlidingRateLimit(`anon_ticket:${identity.userId}`, 10, 60_000)) {
        res.status(429).json({
          error: 'Terlalu banyak pengiriman laporan anonim. Mohon tunggu sebentar.',
        });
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
          recordAiUsageMetric('ticket_triage', triage.ai_fallback_used);
          // STRICT PRIVACY: never emit counseling title/description in webhook payload
          void emitWebhook(
            'ticket.created',
            {
              ticket_id: created.id,
              ticket_type: 'konseling',
              urgency: triage.urgency,
              is_anonymous: true,
              created_at: created.created_at,
            },
            { isDemo: false }
          );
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
      recordAiUsageMetric('ticket_triage', triage.ai_fallback_used);
      void emitWebhook(
        'ticket.created',
        {
          ticket_id: demoTicket.id,
          ticket_type: 'konseling',
          urgency: triage.urgency,
          is_anonymous: true,
          created_at: demoTicket.created_at,
        },
        { isDemo: true }
      );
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
      if (!checkSlidingRateLimit(`ai_briefing:${identity.userId}`, 10, 60_000)) {
        res.status(429).json({
          error: 'Permintaan AI Weekly Briefing terlalu sering. Silakan tunggu 1 menit.',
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
            recordAiUsageMetric('weekly_briefing', false);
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
        recordAiUsageMetric('weekly_briefing', false);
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
        void upsertEntityEmbedding({
          entityType: 'materi',
          entityId: data.id,
          text: `${data.subject} ${data.title} ${data.description || ''}`,
          isDemo: false,
        });
        res.status(201).json({ data });
        return;
      }
      const demoMatId = nanoid(12);
      void upsertEntityEmbedding({
        entityType: 'materi',
        entityId: demoMatId,
        text: `${parsed.data.subject} ${parsed.data.title} ${parsed.data.description || ''}`,
        isDemo: true,
      });
      res.status(201).json({
        data: {
          id: demoMatId,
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
        void upsertEntityEmbedding({
          entityType: 'materi',
          entityId: data.id,
          text: `${data.subject} ${data.title} ${data.description || ''}`,
          isDemo: false,
        });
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
        const { data: existingAssignment } = await adminClient
          .from('assignments')
          .select('id, created_by')
          .eq('id', req.params.id)
          .maybeSingle();
        if (!existingAssignment) {
          res.status(404).json({ error: 'Tugas kelas tidak ditemukan.' });
          return;
        }
        if (identity.role === 'guru' && existingAssignment.created_by !== identity.userId) {
          res.status(403).json({ error: 'Anda tidak memiliki izin menghapus tugas guru lain.' });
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
        void upsertEntityEmbedding({
          entityType: 'berita',
          entityId: data.id,
          text: `${data.title} ${data.content}`,
          isDemo: false,
        });
        res.status(201).json({ data });
        return;
      }
      const demoAnnId = nanoid(12);
      void upsertEntityEmbedding({
        entityType: 'berita',
        entityId: demoAnnId,
        text: `${parsed.data.title} ${parsed.data.content}`,
        isDemo: true,
      });
      res.status(201).json({
        data: {
          id: demoAnnId,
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
        void upsertEntityEmbedding({
          entityType: 'berita',
          entityId: data.id,
          text: `${data.title} ${data.content}`,
          isDemo: false,
        });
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
        void upsertEntityEmbedding({
          entityType: 'buku',
          entityId: data.id,
          text: `${data.title} ${data.author || ''} ${data.category || ''} ${data.isbn || ''}`,
          isDemo: false,
        });
        res.status(201).json({ data });
        return;
      }

      const demoBookId = nanoid(12);
      void upsertEntityEmbedding({
        entityType: 'buku',
        entityId: demoBookId,
        text: `${parsed.data.title} ${parsed.data.author || ''} ${parsed.data.category || ''} ${parsed.data.isbn || ''}`,
        isDemo: true,
      });
      res.status(201).json({
        data: {
          id: demoBookId,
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
        void upsertEntityEmbedding({
          entityType: 'buku',
          entityId: data.id,
          text: `${data.title} ${data.author || ''} ${data.category || ''} ${data.isbn || ''}`,
          isDemo: false,
        });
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
      const borrowedAt = parsed.data.borrowed_at || getTodayWIBIso();
      if (parsed.data.due_at < borrowedAt) {
        res.status(400).json({
          error: 'Tanggal jatuh tempo tidak boleh lebih awal dari tanggal peminjaman.',
        });
        return;
      }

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
        const { data: decBook, error: decErr } = await adminClient
          .from('library_books')
          .update({ available_copies: book.available_copies - 1 })
          .eq('id', book.id)
          .gt('available_copies', 0)
          .select('id')
          .maybeSingle();
        if (decErr || !decBook) {
          res.status(409).json({ error: 'Stok buku baru saja habis dipinjam.' });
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
          await adminClient
            .from('library_books')
            .update({ available_copies: book.available_copies })
            .eq('id', book.id);
          res.status(400).json({ error: loanErr.message });
          return;
        }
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
          : getTodayWIBIso();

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
          .neq('status', 'returned')
          .select()
          .maybeSingle();
        if (updErr) {
          res.status(400).json({ error: updErr.message });
          return;
        }
        if (!updatedLoan) {
          res.status(409).json({ error: 'Pengembalian buku sudah diproses sebelumnya.' });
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
        const { data: existingMember } = await adminClient
          .from('extracurricular_members')
          .select('*')
          .eq('extracurricular_id', ekskul.id)
          .eq('student_id', stu.id)
          .maybeSingle();
        if (existingMember?.status === 'active') {
          res.json({ data: existingMember });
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
        void upsertEntityEmbedding({
          entityType: 'aset',
          entityId: data.id,
          text: `${data.name} ${data.code || ''} ${data.category || ''} ${data.location || ''} ${data.condition || ''}`,
          isDemo: false,
        });
        res.status(201).json({ data });
        return;
      }
      const demoAssetId = nanoid(12);
      void upsertEntityEmbedding({
        entityType: 'aset',
        entityId: demoAssetId,
        text: `${parsed.data.name} ${parsed.data.code || ''} ${parsed.data.category || ''} ${parsed.data.location || ''} ${parsed.data.condition || ''}`,
        isDemo: true,
      });
      res.status(201).json({
        data: { id: demoAssetId, ...parsed.data, created_at: new Date().toISOString() },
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
        void upsertEntityEmbedding({
          entityType: 'aset',
          entityId: data.id,
          text: `${data.name} ${data.code || ''} ${data.category || ''} ${data.location || ''} ${data.condition || ''}`,
          isDemo: false,
        });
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
      res.json({
        data: {
          ...INITIAL_SCHOOL_SETTINGS,
          developers_portal_published: demoDevelopersPublished,
        },
      });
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
          developers_portal_published: demoDevelopersPublished,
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
            // PGRST205 / schema cache: table may not be cached yet; show empty state
            if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
              res.json({ data: [], error: null });
            } else {
              res.status(400).json({ error: error.message });
            }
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
      const today = getTodayWIBIso();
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
      const today = getTodayWIBIso();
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
  // MODUL 9 (Search 2.0) — Full-Text + Trigram Unified Search (/api/search)
  // --------------------------------------------------------------------------
  const EMPTY_COUNTS = (): Record<SearchEntityType, number> => ({
    siswa: 0,
    guru: 0,
    berita: 0,
    materi: 0,
    buku: 0,
    aset: 0,
    tiket: 0,
    tagihan: 0,
  });

  async function runUnifiedSearch(
    identity: RequestIdentity,
    rawQuery: string,
    typeFilter: SearchEntityType | 'all',
    limit: number,
    page: number
  ) {
    const q = rawQuery.trim();
    const countsByType = EMPTY_COUNTS();
    if (q.length < 2) {
      return {
        query: q,
        type: typeFilter,
        page,
        limit,
        total: 0,
        countsByType,
        semanticEnabled: false,
        fallbackUsed: false,
        items: [] as GlobalSearchResultItem[],
      };
    }

    const role = identity.role;
    const studentUrl =
      role === 'super_admin'
        ? '/dashboard/admin/master'
        : role === 'guru'
          ? '/dashboard/guru/presensi'
          : role === 'guru_bk'
            ? '/dashboard/bk/disiplin'
            : '/dashboard/kepsek/disiplin';
    const staffUrl =
      role === 'super_admin'
        ? '/dashboard/admin/master'
        : role === 'kepala_sekolah'
          ? '/dashboard/kepsek/kehadiran-guru'
          : role === 'guru'
            ? '/dashboard/guru/jadwal'
            : role === 'guru_bk'
              ? '/dashboard/bk'
              : role === 'siswa'
                ? '/dashboard/siswa/jadwal'
                : '/dashboard/wali/jadwal';
    const newsUrl =
      role === 'super_admin'
        ? '/dashboard/admin/pengumuman'
        : role === 'kepala_sekolah'
          ? '/dashboard/kepsek/pengumuman'
          : '/pengumuman';
    const materialUrl =
      role === 'guru'
        ? '/dashboard/guru/materi'
        : role === 'siswa'
          ? '/dashboard/siswa/materi'
          : role === 'wali_murid'
            ? '/dashboard/wali/materi'
            : role === 'super_admin'
              ? '/dashboard/admin/jadwal'
              : '/dashboard/kepsek/laporan';
    const bookUrl =
      role === 'super_admin'
        ? '/dashboard/admin/perpustakaan'
        : role === 'guru'
          ? '/dashboard/guru/perpustakaan'
          : role === 'siswa'
            ? '/dashboard/siswa/perpustakaan'
            : role === 'wali_murid'
              ? '/dashboard/wali/perpustakaan'
              : role === 'guru_bk'
                ? '/dashboard/bk'
                : '/dashboard/kepsek';
    const assetUrl =
      role === 'super_admin'
        ? '/dashboard/admin/aset'
        : role === 'kepala_sekolah'
          ? '/dashboard/kepsek/laporan'
          : role === 'guru'
            ? '/dashboard/guru/tiket'
            : '/dashboard/bk';
    const ticketUrl =
      role === 'super_admin'
        ? '/dashboard/admin/tiket-sarpras'
        : role === 'guru_bk'
          ? '/dashboard/bk/tiket'
          : role === 'guru'
            ? '/dashboard/guru/tiket'
            : role === 'siswa'
              ? '/dashboard/siswa/tiket'
              : '/dashboard/kepsek';

    const canSearchStudents = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(role);
    const canSearchMaterials = ['super_admin', 'guru', 'siswa', 'wali_murid', 'kepala_sekolah'].includes(role);
    const canSearchAssets = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(role);
    const canSearchTickets = role !== 'wali_murid';
    const canSearchInvoices = ['super_admin', 'kepala_sekolah', 'wali_murid', 'siswa'].includes(role);

    const allItems: GlobalSearchResultItem[] = [];
    const safeQ = sanitizePostgrestFilter(q);

    if (!identity.isDemo && identity.accessToken) {
      const userClient = createServerUserClient(identity.accessToken);
      if (userClient && safeQ.length >= 2) {
        const studentPromise = canSearchStudents
          ? (async () => {
              const rpcRes = await userClient.rpc('search_students', {
                q,
                lim: 25,
              });
              if (!rpcRes.error && Array.isArray(rpcRes.data)) {
                return rpcRes.data as Array<{
                  student_id: string;
                  full_name: string;
                  nisn: string | null;
                  class_name: string | null;
                  rank: number;
                }>;
              }
              const [stuRes, profRes, clsRes] = await Promise.all([
                userClient.from('students').select('id, profile_id, class_id, is_active').limit(200),
                userClient.from('profiles').select('id, full_name, nisn').eq('role', 'siswa').limit(250),
                userClient.from('classes').select('id, name').limit(100),
              ]);
              const profMap = new Map(
                ((profRes.data || []) as Array<{ id: string; full_name: string; nisn: string | null }>).map((p) => [
                  p.id,
                  p,
                ])
              );
              const clsMap = new Map(
                ((clsRes.data || []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name])
              );
              return ((stuRes.data || []) as Array<{ id: string; profile_id: string; class_id: string }>)
                .map((row) => {
                  const prof = profMap.get(row.profile_id);
                  const fullName = prof?.full_name || '';
                  const nisn = prof?.nisn || null;
                  const className = clsMap.get(row.class_id) || '-';
                  const rank = computeFuzzyRank(q, fullName, `${nisn || ''} ${className}`);
                  return {
                    student_id: row.id,
                    full_name: fullName,
                    nisn,
                    class_name: className,
                    rank,
                  };
                })
                .filter((r) => r.rank > 0);
            })()
          : Promise.resolve([]);

        const staffPromise = userClient
          .from('profiles')
          .select('id, full_name, nip, role')
          .in('role', ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'])
          .or(`full_name.ilike.%${safeQ}%,nip.ilike.%${safeQ}%`)
          .limit(20);

        const newsPromise = userClient
          .from('announcements')
          .select('id, title, content, is_active, created_at')
          .or(`title.ilike.%${safeQ}%,content.ilike.%${safeQ}%`)
          .limit(20);

        const materialsPromise = canSearchMaterials
          ? userClient
              .from('materials')
              .select('id, subject, title, description')
              .or(`title.ilike.%${safeQ}%,description.ilike.%${safeQ}%,subject.ilike.%${safeQ}%`)
              .limit(20)
          : Promise.resolve({ data: [] });

        const booksPromise = userClient
          .from('library_books')
          .select('id, title, author, isbn, category, available_copies, total_copies')
          .or(`title.ilike.%${safeQ}%,author.ilike.%${safeQ}%,isbn.ilike.%${safeQ}%`)
          .limit(20);

        const assetsPromise = canSearchAssets
          ? userClient
              .from('assets')
              .select('id, name, code, category, location, condition')
              .or(`name.ilike.%${safeQ}%,code.ilike.%${safeQ}%,location.ilike.%${safeQ}%`)
              .limit(20)
          : Promise.resolve({ data: [] });

        const ticketsPromise = canSearchTickets
          ? userClient
              .from('service_tickets')
              .select('id, title, description, ticket_type, status, urgency')
              .or(`title.ilike.%${safeQ}%,description.ilike.%${safeQ}%`)
              .limit(20)
          : Promise.resolve({ data: [] });

        const invoicesPromise = canSearchInvoices
          ? Promise.all([
              userClient
                .from('invoices')
                .select('id, student_id, receipt_code, period_month, period_year, status, amount')
                .order('created_at', { ascending: false })
                .limit(100),
              userClient.from('students').select('id, profile_id').limit(250),
              userClient.from('profiles').select('id, full_name').eq('role', 'siswa').limit(250),
            ]).then(([invRes, stuRes, profRes]) => {
              const profMap = new Map(
                ((profRes.data || []) as Array<{ id: string; full_name: string }>).map((p) => [
                  p.id,
                  p.full_name,
                ])
              );
              const stuNameMap = new Map(
                ((stuRes.data || []) as Array<{ id: string; profile_id: string }>).map((s) => [
                  s.id,
                  profMap.get(s.profile_id) || '',
                ])
              );
              return {
                data: ((invRes.data || []) as Array<Record<string, unknown>>).map((inv) => ({
                  ...inv,
                  student_name: stuNameMap.get(String(inv.student_id || '')) || '',
                })),
              };
            })
          : Promise.resolve({ data: [] as Array<Record<string, unknown>> });

        const [
          stuRows,
          staffRes,
          newsRes,
          matRes,
          bookRes,
          assetRes,
          tktRes,
          invRes,
        ] = await Promise.all([
          studentPromise,
          staffPromise,
          newsPromise,
          materialsPromise,
          booksPromise,
          assetsPromise,
          ticketsPromise,
          invoicesPromise,
        ]);

        for (const s of stuRows) {
          allItems.push({
            id: `siswa:${s.student_id}`,
            rank: Number((s.rank || 0.7).toFixed(3)),
            type: 'siswa',
            title: s.full_name,
            subtitle: `NISN ${s.nisn || '-'} · Kelas ${s.class_name || '-'}`,
            url: studentUrl,
            icon: 'User',
          });
        }

        for (const g of (staffRes.data || []) as Array<{ id: string; full_name: string; nip: string | null; role: string }>) {
          const rank = computeFuzzyRank(q, g.full_name, g.nip || g.role) || 0.65;
          allItems.push({
            id: `guru:${g.id}`,
            rank,
            type: 'guru',
            title: g.full_name,
            subtitle: `NIP ${g.nip || '-'} · ${g.role.replace('_', ' ')}`,
            url: staffUrl,
            icon: 'UserCheck',
          });
        }

        for (const a of (newsRes.data || []) as Array<{ id: string; title: string; content: string }>) {
          const rank = computeFuzzyRank(q, a.title, a.content) || 0.65;
          allItems.push({
            id: `berita:${a.id}`,
            rank,
            type: 'berita',
            title: a.title,
            subtitle: a.content.slice(0, 110),
            url: newsUrl,
            icon: 'Megaphone',
          });
        }

        for (const m of (matRes.data || []) as Array<{ id: string; subject: string; title: string; description: string | null }>) {
          const rank = computeFuzzyRank(q, m.title, `${m.subject} ${m.description || ''}`) || 0.65;
          allItems.push({
            id: `materi:${m.id}`,
            rank,
            type: 'materi',
            title: m.title,
            subtitle: `${m.subject}${m.description ? ` · ${m.description.slice(0, 80)}` : ''}`,
            url: materialUrl,
            icon: 'FileText',
          });
        }

        for (const b of (bookRes.data || []) as Array<{ id: string; title: string; author: string | null; isbn: string | null; available_copies: number; total_copies: number }>) {
          const rank = computeFuzzyRank(q, b.title, `${b.author || ''} ${b.isbn || ''}`) || 0.65;
          allItems.push({
            id: `buku:${b.id}`,
            rank,
            type: 'buku',
            title: b.title,
            subtitle: `${b.author || 'Anonim'} · ISBN ${b.isbn || '-'} · ${b.available_copies}/${b.total_copies} eks`,
            url: bookUrl,
            icon: 'BookOpen',
          });
        }

        for (const ast of (assetRes.data || []) as Array<{ id: string; name: string; code: string | null; location: string | null; condition: string }>) {
          const rank = computeFuzzyRank(q, ast.name, `${ast.code || ''} ${ast.location || ''}`) || 0.65;
          allItems.push({
            id: `aset:${ast.id}`,
            rank,
            type: 'aset',
            title: ast.name,
            subtitle: `Kode ${ast.code || '-'} · ${ast.location || '-'} · ${ast.condition}`,
            url: assetUrl,
            icon: 'Package',
          });
        }

        for (const t of (tktRes.data || []) as Array<{ id: string; title: string; ticket_type: string; status: string; urgency: string; description: string }>) {
          const rank = computeFuzzyRank(q, t.title, t.description) || 0.65;
          allItems.push({
            id: `tiket:${t.id}`,
            rank,
            type: 'tiket',
            title: t.title,
            subtitle: `${t.ticket_type.toUpperCase()} · ${t.urgency} · ${t.status}`,
            url: ticketUrl,
            icon: 'Ticket',
          });
        }

        for (const inv of (invRes.data || []) as Array<Record<string, unknown>>) {
          const studentName = String(inv.student_name || '');
          const receiptCode = (inv.receipt_code as string | null) || '';
          const periodLabel = `${inv.period_month}/${inv.period_year}`;
          const rank = computeFuzzyRank(q, `${receiptCode} ${studentName}`, `${periodLabel} ${inv.status}`);
          if (rank > 0) {
            const invUrl =
              role === 'super_admin'
                ? `/dashboard/admin/keuangan/${inv.id}`
                : role === 'wali_murid'
                  ? '/dashboard/wali/tagihan'
                  : role === 'kepala_sekolah'
                    ? '/dashboard/kepsek/laporan'
                    : '/dashboard/siswa';
            allItems.push({
              id: `tagihan:${inv.id}`,
              rank,
              type: 'tagihan',
              title: receiptCode || `Tagihan SPP ${periodLabel}`,
              subtitle: `${studentName ? `${studentName} · ` : ''}Rp${Number(inv.amount || 0).toLocaleString('id-ID')} · ${inv.status}`,
              url: invUrl,
              icon: 'Receipt',
            });
          }
        }
      }
    } else {
      // Demo Mode Search 2.0 across all demo entities with strict role isolation
      if (canSearchStudents) {
        for (const stu of INITIAL_STUDENTS) {
          const p = INITIAL_PROFILES.find((pr) => pr.id === stu.profile_id);
          if (!p) continue;
          const cls = INITIAL_CLASSES.find((c) => c.id === stu.class_id);
          const rank = computeFuzzyRank(q, p.full_name, `${p.nisn || ''} ${cls?.name || ''}`);
          if (rank > 0) {
            allItems.push({
              id: `siswa:${stu.id}`,
              rank,
              type: 'siswa',
              title: p.full_name,
              subtitle: `NISN ${p.nisn || '-'} · Kelas ${cls?.name || '-'}`,
              url: studentUrl,
              icon: 'User',
            });
          }
        }
      }

      for (const g of INITIAL_PROFILES.filter((pr) =>
        ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(pr.role)
      )) {
        const rank = computeFuzzyRank(q, g.full_name, `${g.nip || ''} ${g.role}`);
        if (rank > 0) {
          allItems.push({
            id: `guru:${g.id}`,
            rank,
            type: 'guru',
            title: g.full_name,
            subtitle: `NIP ${g.nip || '-'} · ${g.role.replace('_', ' ')}`,
            url: staffUrl,
            icon: 'UserCheck',
          });
        }
      }

      for (const a of INITIAL_ANNOUNCEMENTS) {
        const visible =
          a.target_roles.includes(role) &&
          (role === 'super_admin' || role === 'kepala_sekolah' || a.is_active);
        if (!visible) continue;
        const rank = computeFuzzyRank(q, a.title, a.content);
        if (rank > 0) {
          allItems.push({
            id: `berita:${a.id}`,
            rank,
            type: 'berita',
            title: a.title,
            subtitle: a.content.slice(0, 110),
            url: newsUrl,
            icon: 'Megaphone',
          });
        }
      }

      if (canSearchMaterials) {
        const allowedClassIds = new Set(
          INITIAL_STUDENTS.filter((s) =>
            role === 'siswa'
              ? s.profile_id === identity.userId
              : role === 'wali_murid'
                ? s.guardian_id === identity.userId
                : true
          ).map((s) => s.class_id)
        );
        for (const m of INITIAL_MATERIALS) {
          if ((role === 'siswa' || role === 'wali_murid') && !allowedClassIds.has(m.class_id)) {
            continue;
          }
          const rank = computeFuzzyRank(q, m.title, `${m.subject} ${m.description || ''}`);
          if (rank > 0) {
            allItems.push({
              id: `materi:${m.id}`,
              rank,
              type: 'materi',
              title: m.title,
              subtitle: `${m.subject}${m.description ? ` · ${m.description.slice(0, 80)}` : ''}`,
              url: materialUrl,
              icon: 'FileText',
            });
          }
        }
      }

      for (const b of INITIAL_LIBRARY_BOOKS) {
        const rank = computeFuzzyRank(q, b.title, `${b.author || ''} ${b.isbn || ''}`);
        if (rank > 0) {
          allItems.push({
            id: `buku:${b.id}`,
            rank,
            type: 'buku',
            title: b.title,
            subtitle: `${b.author || 'Anonim'} · ISBN ${b.isbn || '-'} · ${b.available_copies}/${b.total_copies} eks`,
            url: bookUrl,
            icon: 'BookOpen',
          });
        }
      }

      if (canSearchAssets) {
        for (const ast of INITIAL_SCHOOL_ASSETS) {
          const rank = computeFuzzyRank(q, ast.name, `${ast.code || ''} ${ast.location || ''}`);
          if (rank > 0) {
            allItems.push({
              id: `aset:${ast.id}`,
              rank,
              type: 'aset',
              title: ast.name,
              subtitle: `Kode ${ast.code || '-'} · ${ast.location || '-'} · ${ast.condition}`,
              url: assetUrl,
              icon: 'Package',
            });
          }
        }
      }

      if (canSearchTickets) {
        for (const t of INITIAL_TICKETS) {
          const allowedTicket =
            role === 'guru_bk'
              ? t.ticket_type === 'konseling' || t.submitted_by === identity.userId
              : role === 'super_admin' || role === 'kepala_sekolah'
                ? t.ticket_type !== 'konseling' || t.submitted_by === identity.userId
                : t.submitted_by === identity.userId;
          if (!allowedTicket) continue;
          const rank = computeFuzzyRank(q, t.title, t.description);
          if (rank > 0) {
            allItems.push({
              id: `tiket:${t.id}`,
              rank,
              type: 'tiket',
              title: t.title,
              subtitle: `${t.ticket_type.toUpperCase()} · ${t.urgency} · ${t.status}`,
              url: ticketUrl,
              icon: 'Ticket',
            });
          }
        }
      }

      if (canSearchInvoices) {
        const allowedStudentIds = new Set(
          INITIAL_STUDENTS.filter((s) =>
            role === 'siswa'
              ? s.profile_id === identity.userId
              : role === 'wali_murid'
                ? s.guardian_id === identity.userId
                : true
          ).map((s) => s.id)
        );
        for (const inv of INITIAL_INVOICES) {
          if ((role === 'siswa' || role === 'wali_murid') && !allowedStudentIds.has(inv.student_id)) {
            continue;
          }
          const stu = INITIAL_STUDENTS.find((s) => s.id === inv.student_id);
          const prof = stu ? INITIAL_PROFILES.find((p) => p.id === stu.profile_id) : null;
          const studentName = prof?.full_name || '';
          const periodLabel = `${inv.period_month}/${inv.period_year}`;
          const rank = computeFuzzyRank(
            q,
            `${inv.receipt_code || ''} ${studentName}`,
            `${periodLabel} ${inv.status}`
          );
          if (rank > 0) {
            const invUrl =
              role === 'super_admin'
                ? `/dashboard/admin/keuangan/${inv.id}`
                : role === 'wali_murid'
                  ? '/dashboard/wali/tagihan'
                  : role === 'kepala_sekolah'
                    ? '/dashboard/kepsek/laporan'
                    : '/dashboard/siswa';
            allItems.push({
              id: `tagihan:${inv.id}`,
              rank,
              type: 'tagihan',
              title: inv.receipt_code || `Tagihan SPP ${periodLabel}`,
              subtitle: `${studentName ? `${studentName} · ` : ''}Rp${inv.amount.toLocaleString('id-ID')} · ${inv.status}`,
              url: invUrl,
              icon: 'Receipt',
            });
          }
        }
      }
    }

    for (const item of allItems) {
      countsByType[item.type] += 1;
    }

    const filtered = (
      typeFilter === 'all' ? allItems : allItems.filter((item) => item.type === typeFilter)
    ).sort((a, b) => b.rank - a.rank || a.title.localeCompare(b.title));

    const total = filtered.length;
    const startIdx = (page - 1) * limit;
    const paged = filtered.slice(startIdx, startIdx + limit);

    return {
      query: q,
      type: typeFilter,
      page,
      limit,
      total,
      countsByType,
      semanticEnabled: false,
      fallbackUsed: false,
      items: paged,
    };
  }

  const VALID_SEARCH_TYPES = new Set<SearchEntityType>([
    'siswa',
    'guru',
    'berita',
    'materi',
    'buku',
    'aset',
    'tiket',
    'tagihan',
  ]);

  app.get(
    '/api/search',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
      const typeFilter: SearchEntityType | 'all' = VALID_SEARCH_TYPES.has(
        rawType as SearchEntityType
      )
        ? (rawType as SearchEntityType)
        : 'all';
      const limitRaw = Number(req.query.limit || 20);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, Math.floor(limitRaw))) : 20;
      const pageRaw = Number(req.query.page || 1);
      const page = Number.isFinite(pageRaw) ? Math.max(1, Math.floor(pageRaw)) : 1;

      const data = await runUnifiedSearch(identity, q, typeFilter, limit, page);
      res.json({ data });
    })
  );

  // Semantic search endpoint — pgvector + Gemini Embeddings 768-dim with graceful fallback to Search 2.0
  const handleSemanticReindex = asyncHandler(async (req: Request, res: Response) => {
    const identity = await resolveRequestIdentity(req);
    if (!identity || identity.role !== 'super_admin') {
      res.status(identity ? 403 : 401).json({
        error: 'Hanya Super Admin yang dapat melakukan reindex semantik.',
      });
      return;
    }

    if (!checkSlidingRateLimit(`embeddings:${identity.userId}`, 10, 60 * 60 * 1000)) {
      res.status(429).json({
        error: 'Batas pembuatan embedding (maks 10 permintaan/jam) telah tercapai. Coba lagi nanti.',
      });
      return;
    }

    let indexed = 0;
    let skipped = 0;
    let unavailable = 0;

    const collectBatch = async (
      entries: Array<{
        entityType: SearchEntityType;
        entityId: string;
        text: string;
        ticketType?: string | null;
        isAnonymous?: boolean | null;
      }>
    ) => {
      for (const item of entries) {
        const outcome = await upsertEntityEmbedding({
          ...item,
          isDemo: identity.isDemo,
        });
        if (outcome === 'indexed') indexed += 1;
        else if (outcome === 'skipped') skipped += 1;
        else unavailable += 1;
      }
    };

    if (!identity.isDemo) {
      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
        return;
      }
      const [newsRes, matRes, bookRes, assetRes, tktRes] = await Promise.all([
        adminClient.from('announcements').select('id, title, content').limit(30),
        adminClient.from('materials').select('id, subject, title, description').limit(30),
        adminClient.from('library_books').select('id, title, author, category, isbn').limit(30),
        adminClient.from('assets').select('id, name, code, category, location, condition').limit(30),
        adminClient
          .from('service_tickets')
          .select('id, title, description, ticket_type, is_anonymous')
          .neq('ticket_type', 'konseling')
          .eq('is_anonymous', false)
          .limit(30),
      ]);

      await collectBatch([
        ...((newsRes.data || []) as Array<{ id: string; title: string; content: string }>).map((a) => ({
          entityType: 'berita' as const,
          entityId: a.id,
          text: `${a.title} ${a.content}`,
        })),
        ...((matRes.data || []) as Array<{ id: string; subject: string; title: string; description: string | null }>).map((m) => ({
          entityType: 'materi' as const,
          entityId: m.id,
          text: `${m.subject} ${m.title} ${m.description || ''}`,
        })),
        ...((bookRes.data || []) as Array<{ id: string; title: string; author: string | null; category: string | null; isbn: string | null }>).map((b) => ({
          entityType: 'buku' as const,
          entityId: b.id,
          text: `${b.title} ${b.author || ''} ${b.category || ''} ${b.isbn || ''}`,
        })),
        ...((assetRes.data || []) as Array<{ id: string; name: string; code: string | null; category: string | null; location: string | null; condition: string }>).map((ast) => ({
          entityType: 'aset' as const,
          entityId: ast.id,
          text: `${ast.name} ${ast.code || ''} ${ast.category || ''} ${ast.location || ''} ${ast.condition}`,
        })),
        ...((tktRes.data || []) as Array<{ id: string; title: string; description: string; ticket_type: string; is_anonymous: boolean }>).map((t) => ({
          entityType: 'tiket' as const,
          entityId: t.id,
          text: `${t.title} ${t.description}`,
          ticketType: t.ticket_type,
          isAnonymous: t.is_anonymous,
        })),
      ]);
    } else {
      await collectBatch([
        ...INITIAL_ANNOUNCEMENTS.map((a) => ({
          entityType: 'berita' as const,
          entityId: a.id,
          text: `${a.title} ${a.content}`,
        })),
        ...INITIAL_MATERIALS.map((m) => ({
          entityType: 'materi' as const,
          entityId: m.id,
          text: `${m.subject} ${m.title} ${m.description || ''}`,
        })),
        ...INITIAL_LIBRARY_BOOKS.map((b) => ({
          entityType: 'buku' as const,
          entityId: b.id,
          text: `${b.title} ${b.author || ''} ${b.category || ''} ${b.isbn || ''}`,
        })),
        ...INITIAL_SCHOOL_ASSETS.map((ast) => ({
          entityType: 'aset' as const,
          entityId: ast.id,
          text: `${ast.name} ${ast.code || ''} ${ast.category || ''} ${ast.location || ''} ${ast.condition}`,
        })),
        ...INITIAL_TICKETS.filter((t) => t.ticket_type !== 'konseling' && !t.is_anonymous).map((t) => ({
          entityType: 'tiket' as const,
          entityId: t.id,
          text: `${t.title} ${t.description}`,
          ticketType: t.ticket_type,
          isAnonymous: t.is_anonymous,
        })),
      ]);
    }

    const semanticConfigured = indexed > 0 || skipped > 0;
    res.json({
      data: {
        indexed,
        skipped,
        unavailable,
        semanticConfigured,
        message: semanticConfigured
          ? `Reindex semantik selesai: ${indexed} baru diindeks, ${skipped} sudah mutakhir.`
          : 'GEMINI_API_KEY atau tabel embeddings (pgvector) belum aktif untuk membuat indeks vektor.',
      },
    });
  });

  app.post('/api/search/reindex', handleSemanticReindex);
  app.post('/api/embeddings/generate', handleSemanticReindex);

  app.get(
    '/api/search/semantic',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
      const typeFilter: SearchEntityType | 'all' = VALID_SEARCH_TYPES.has(
        rawType as SearchEntityType
      )
        ? (rawType as SearchEntityType)
        : 'all';
      const limitRaw = Number(req.query.limit || 20);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, Math.floor(limitRaw))) : 20;
      const pageRaw = Number(req.query.page || 1);
      const page = Number.isFinite(pageRaw) ? Math.max(1, Math.floor(pageRaw)) : 1;

      if (q.trim().length < 2) {
        const empty = await runUnifiedSearch(identity, q, typeFilter, limit, page);
        res.json({ data: empty });
        return;
      }

      const queryVec = await generateTextEmbedding768(q);
      if (!queryVec) {
        recordAiUsageMetric('semantic_search', true);
        const fallback = await runUnifiedSearch(identity, q, typeFilter, limit, page);
        res.json({
          data: {
            ...fallback,
            semanticEnabled: false,
            fallbackUsed: true,
          },
        });
        return;
      }

      recordAiUsageMetric('semantic_search', false);

      const role = identity.role;
      const newsUrl =
        role === 'super_admin'
          ? '/dashboard/admin/pengumuman'
          : role === 'kepala_sekolah'
            ? '/dashboard/kepsek/pengumuman'
            : '/pengumuman';
      const materialUrl =
        role === 'guru'
          ? '/dashboard/guru/materi'
          : role === 'siswa'
            ? '/dashboard/siswa/materi'
            : role === 'wali_murid'
              ? '/dashboard/wali/materi'
              : role === 'super_admin'
                ? '/dashboard/admin/jadwal'
                : '/dashboard/kepsek/laporan';
      const bookUrl =
        role === 'super_admin'
          ? '/dashboard/admin/perpustakaan'
          : role === 'guru'
            ? '/dashboard/guru/perpustakaan'
            : role === 'siswa'
              ? '/dashboard/siswa/perpustakaan'
              : role === 'wali_murid'
                ? '/dashboard/wali/perpustakaan'
                : role === 'guru_bk'
                  ? '/dashboard/bk'
                  : '/dashboard/kepsek';
      const assetUrl =
        role === 'super_admin'
          ? '/dashboard/admin/aset'
          : role === 'kepala_sekolah'
            ? '/dashboard/kepsek/laporan'
            : role === 'guru'
              ? '/dashboard/guru/tiket'
              : '/dashboard/bk';
      const ticketUrl =
        role === 'super_admin'
          ? '/dashboard/admin/tiket-sarpras'
          : role === 'guru_bk'
            ? '/dashboard/bk/tiket'
            : role === 'guru'
              ? '/dashboard/guru/tiket'
              : role === 'siswa'
                ? '/dashboard/siswa/tiket'
                : '/dashboard/kepsek';

      const canSearchMaterials = ['super_admin', 'guru', 'siswa', 'wali_murid', 'kepala_sekolah'].includes(role);
      const canSearchAssets = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'].includes(role);
      const canSearchTickets = role !== 'wali_murid';

      const semanticHits: GlobalSearchResultItem[] = [];

      if (!identity.isDemo && identity.accessToken) {
        const userClient = createServerUserClient(identity.accessToken);
        if (!userClient) {
          const fallback = await runUnifiedSearch(identity, q, typeFilter, limit, page);
          res.json({ data: { ...fallback, semanticEnabled: false, fallbackUsed: true } });
          return;
        }

        const rpcRes = await userClient.rpc('match_embeddings', {
          query_embedding: `[${queryVec.join(',')}]`,
          match_threshold: 0.25,
          match_count: 30,
          filter_types: typeFilter === 'all' ? null : [typeFilter],
        });

        if (rpcRes.error || !Array.isArray(rpcRes.data)) {
          const fallback = await runUnifiedSearch(identity, q, typeFilter, limit, page);
          res.json({
            data: {
              ...fallback,
              semanticEnabled: false,
              fallbackUsed: true,
            },
          });
          return;
        }

        const matches = rpcRes.data as Array<{
          entity_type: SearchEntityType;
          entity_id: string;
          similarity: number;
        }>;
        const simMap = new Map<string, number>(
          matches.map((m) => [`${m.entity_type}:${m.entity_id}`, Number(m.similarity || 0)])
        );
        const idsByType = (t: SearchEntityType) =>
          matches.filter((m) => m.entity_type === t).map((m) => m.entity_id);

        const [newsIds, matIds, bookIds, assetIds, tktIds] = [
          idsByType('berita'),
          canSearchMaterials ? idsByType('materi') : [],
          idsByType('buku'),
          canSearchAssets ? idsByType('aset') : [],
          canSearchTickets ? idsByType('tiket') : [],
        ];

        const [newsHydrate, matHydrate, bookHydrate, assetHydrate, tktHydrate] = await Promise.all([
          newsIds.length > 0
            ? userClient.from('announcements').select('id, title, content').in('id', newsIds)
            : Promise.resolve({ data: [] }),
          matIds.length > 0
            ? userClient.from('materials').select('id, subject, title, description').in('id', matIds)
            : Promise.resolve({ data: [] }),
          bookIds.length > 0
            ? userClient
                .from('library_books')
                .select('id, title, author, isbn, available_copies, total_copies')
                .in('id', bookIds)
            : Promise.resolve({ data: [] }),
          assetIds.length > 0
            ? userClient.from('assets').select('id, name, code, location, condition').in('id', assetIds)
            : Promise.resolve({ data: [] }),
          tktIds.length > 0
            ? userClient
                .from('service_tickets')
                .select('id, title, ticket_type, status, urgency, is_anonymous')
                .in('id', tktIds)
                .neq('ticket_type', 'konseling')
                .eq('is_anonymous', false)
            : Promise.resolve({ data: [] }),
        ]);

        for (const a of (newsHydrate.data || []) as Array<{ id: string; title: string; content: string }>) {
          const sim = simMap.get(`berita:${a.id}`) ?? 0.5;
          semanticHits.push({
            id: `berita:${a.id}`,
            rank: Number(sim.toFixed(3)),
            type: 'berita',
            title: a.title,
            subtitle: a.content.slice(0, 110),
            url: newsUrl,
            icon: 'Megaphone',
          });
        }
        for (const m of (matHydrate.data || []) as Array<{ id: string; subject: string; title: string; description: string | null }>) {
          const sim = simMap.get(`materi:${m.id}`) ?? 0.5;
          semanticHits.push({
            id: `materi:${m.id}`,
            rank: Number(sim.toFixed(3)),
            type: 'materi',
            title: m.title,
            subtitle: `${m.subject}${m.description ? ` · ${m.description.slice(0, 80)}` : ''}`,
            url: materialUrl,
            icon: 'FileText',
          });
        }
        for (const b of (bookHydrate.data || []) as Array<{ id: string; title: string; author: string | null; isbn: string | null; available_copies: number; total_copies: number }>) {
          const sim = simMap.get(`buku:${b.id}`) ?? 0.5;
          semanticHits.push({
            id: `buku:${b.id}`,
            rank: Number(sim.toFixed(3)),
            type: 'buku',
            title: b.title,
            subtitle: `${b.author || 'Anonim'} · ISBN ${b.isbn || '-'} · ${b.available_copies}/${b.total_copies} eks`,
            url: bookUrl,
            icon: 'BookOpen',
          });
        }
        for (const ast of (assetHydrate.data || []) as Array<{ id: string; name: string; code: string | null; location: string | null; condition: string }>) {
          const sim = simMap.get(`aset:${ast.id}`) ?? 0.5;
          semanticHits.push({
            id: `aset:${ast.id}`,
            rank: Number(sim.toFixed(3)),
            type: 'aset',
            title: ast.name,
            subtitle: `Kode ${ast.code || '-'} · ${ast.location || '-'} · ${ast.condition}`,
            url: assetUrl,
            icon: 'Package',
          });
        }
        for (const t of (tktHydrate.data || []) as Array<{ id: string; title: string; ticket_type: string; status: string; urgency: string }>) {
          const sim = simMap.get(`tiket:${t.id}`) ?? 0.5;
          semanticHits.push({
            id: `tiket:${t.id}`,
            rank: Number(sim.toFixed(3)),
            type: 'tiket',
            title: t.title,
            subtitle: `${t.ticket_type.toUpperCase()} · ${t.urgency} · ${t.status}`,
            url: ticketUrl,
            icon: 'Ticket',
          });
        }
      } else {
        // Demo Mode Semantic Search using cached Gemini 768-dim vectors + cosineSimilarity
        const demoCandidates: Array<{
          entityType: SearchEntityType;
          entityId: string;
          text: string;
          title: string;
          subtitle: string;
          url: string;
          icon: string;
        }> = [];

        for (const a of INITIAL_ANNOUNCEMENTS) {
          const visible =
            a.target_roles.includes(role) &&
            (role === 'super_admin' || role === 'kepala_sekolah' || a.is_active);
          if (!visible) continue;
          demoCandidates.push({
            entityType: 'berita',
            entityId: a.id,
            text: `${a.title} ${a.content}`,
            title: a.title,
            subtitle: a.content.slice(0, 110),
            url: newsUrl,
            icon: 'Megaphone',
          });
        }

        if (canSearchMaterials) {
          const allowedClassIds = new Set(
            INITIAL_STUDENTS.filter((s) =>
              role === 'siswa'
                ? s.profile_id === identity.userId
                : role === 'wali_murid'
                  ? s.guardian_id === identity.userId
                  : true
            ).map((s) => s.class_id)
          );
          for (const m of INITIAL_MATERIALS) {
            if ((role === 'siswa' || role === 'wali_murid') && !allowedClassIds.has(m.class_id)) {
              continue;
            }
            demoCandidates.push({
              entityType: 'materi',
              entityId: m.id,
              text: `${m.subject} ${m.title} ${m.description || ''}`,
              title: m.title,
              subtitle: `${m.subject}${m.description ? ` · ${m.description.slice(0, 80)}` : ''}`,
              url: materialUrl,
              icon: 'FileText',
            });
          }
        }

        for (const b of INITIAL_LIBRARY_BOOKS) {
          demoCandidates.push({
            entityType: 'buku',
            entityId: b.id,
            text: `${b.title} ${b.author || ''} ${b.category || ''} ${b.isbn || ''}`,
            title: b.title,
            subtitle: `${b.author || 'Anonim'} · ISBN ${b.isbn || '-'} · ${b.available_copies}/${b.total_copies} eks`,
            url: bookUrl,
            icon: 'BookOpen',
          });
        }

        if (canSearchAssets) {
          for (const ast of INITIAL_SCHOOL_ASSETS) {
            demoCandidates.push({
              entityType: 'aset',
              entityId: ast.id,
              text: `${ast.name} ${ast.code || ''} ${ast.category || ''} ${ast.location || ''} ${ast.condition}`,
              title: ast.name,
              subtitle: `Kode ${ast.code || '-'} · ${ast.location || '-'} · ${ast.condition}`,
              url: assetUrl,
              icon: 'Package',
            });
          }
        }

        if (canSearchTickets) {
          for (const t of INITIAL_TICKETS) {
            if (t.ticket_type === 'konseling' || t.is_anonymous) continue;
            const allowed =
              role === 'super_admin' ||
              role === 'kepala_sekolah' ||
              role === 'guru_bk' ||
              t.submitted_by === identity.userId;
            if (!allowed) continue;
            demoCandidates.push({
              entityType: 'tiket',
              entityId: t.id,
              text: `${t.title} ${t.description}`,
              title: t.title,
              subtitle: `${t.ticket_type.toUpperCase()} · ${t.urgency} · ${t.status}`,
              url: ticketUrl,
              icon: 'Ticket',
            });
          }
        }

        const filteredCandidates =
          typeFilter === 'all'
            ? demoCandidates
            : demoCandidates.filter((c) => c.entityType === typeFilter);

        for (const cand of filteredCandidates.slice(0, 25)) {
          await upsertEntityEmbedding({
            entityType: cand.entityType,
            entityId: cand.entityId,
            text: cand.text,
            isDemo: true,
          });
          const cached = demoSemanticEmbeddingsCache.get(`${cand.entityType}:${cand.entityId}`);
          if (cached) {
            const sim = cosineSimilarity(queryVec, cached.embedding);
            if (sim >= 0.25) {
              semanticHits.push({
                id: `${cand.entityType}:${cand.entityId}`,
                rank: Number(sim.toFixed(3)),
                type: cand.entityType,
                title: cand.title,
                subtitle: cand.subtitle,
                url: cand.url,
                icon: cand.icon,
              });
            }
          }
        }
      }

      // Merge full-text results with semantic cosine hits for balanced Search 2.0 ranking
      const fullText = await runUnifiedSearch(identity, q, 'all', 100, 1);
      const mergedMap = new Map<string, GlobalSearchResultItem>();
      for (const item of fullText.items) {
        mergedMap.set(item.id, item);
      }
      for (const sItem of semanticHits) {
        const existing = mergedMap.get(sItem.id);
        if (existing) {
          mergedMap.set(sItem.id, {
            ...existing,
            rank: Number((Math.max(existing.rank, sItem.rank) + 0.15).toFixed(3)),
          });
        } else {
          mergedMap.set(sItem.id, sItem);
        }
      }

      const mergedAll = Array.from(mergedMap.values());
      const countsByType = EMPTY_COUNTS();
      for (const item of mergedAll) {
        countsByType[item.type] += 1;
      }
      const filtered = (
        typeFilter === 'all' ? mergedAll : mergedAll.filter((it) => it.type === typeFilter)
      ).sort((a, b) => b.rank - a.rank || a.title.localeCompare(b.title));

      const startIdx = (page - 1) * limit;
      res.json({
        data: {
          query: q,
          type: typeFilter,
          page,
          limit,
          total: filtered.length,
          countsByType,
          semanticEnabled: true,
          fallbackUsed: false,
          items: filtered.slice(startIdx, startIdx + limit),
        },
      });
    })
  );

  // --------------------------------------------------------------------------
  // MODUL 4A — Developer API Keys Management & Public /api/v1/* Endpoints
  // --------------------------------------------------------------------------
  const ApiKeyCreateSchema = z.object({
    name: z.string().trim().min(2).max(100),
    scopes: z
      .array(
        z.enum([
          'read:students',
          'read:classes',
          'read:invoices',
          'read:attendance',
          'read:tickets',
        ])
      )
      .min(1),
    rate_limit_per_hour: z.number().int().min(10).max(100000).default(100),
    expires_at: z.string().nullable().optional(),
  });

  const ApiKeyPatchSchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    is_active: z.boolean().optional(),
    rate_limit_per_hour: z.number().int().min(10).max(100000).optional(),
    scopes: z
      .array(
        z.enum([
          'read:students',
          'read:classes',
          'read:invoices',
          'read:attendance',
          'read:tickets',
        ])
      )
      .min(1)
      .optional(),
  });

  app.get(
    '/api/developers/docs-config',
    asyncHandler(async (_req: Request, res: Response) => {
      const adminClient = createServerAdminClient();
      if (adminClient) {
        const { data } = await adminClient
          .from('school_settings')
          .select('school_name, developers_portal_published')
          .eq('id', 1)
          .maybeSingle();
        if (data) {
          res.json({
            data: {
              published: Boolean((data as { developers_portal_published?: boolean }).developers_portal_published),
              school_name: normalizeLegacySchoolName(
                (data as { school_name?: string }).school_name || INITIAL_SCHOOL_SETTINGS.school_name
              ),
            },
          });
          return;
        }
      }
      res.json({
        data: {
          published: demoDevelopersPublished,
          school_name: INITIAL_SCHOOL_SETTINGS.school_name,
        },
      });
    })
  );

  app.patch(
    '/api/admin/developers-portal',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengatur portal developer.' });
        return;
      }
      const parsed = z.object({ published: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload tidak valid.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('school_settings')
          .update({
            developers_portal_published: parsed.data.published,
            updated_at: new Date().toISOString(),
          })
          .eq('id', 1);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      } else {
        demoDevelopersPublished = parsed.data.published;
      }

      res.json({ data: { published: parsed.data.published } });
    })
  );

  app.get(
    '/api/admin/api-keys',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat mengelola API keys.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const [keysRes, logsRes, settingsRes] = await Promise.all([
          adminClient
            .from('api_keys')
            .select('id, name, key_prefix, scopes, rate_limit_per_hour, is_active, last_used_at, expires_at, created_by, created_at')
            .order('created_at', { ascending: false }),
          adminClient
            .from('api_requests_log')
            .select('id, api_key_id, endpoint, method, status_code, duration_ms, ip, created_at')
            .order('created_at', { ascending: false })
            .limit(100),
          adminClient
            .from('school_settings')
            .select('developers_portal_published')
            .eq('id', 1)
            .maybeSingle(),
        ]);
        if (keysRes.error) {
          res.status(400).json({ error: keysRes.error.message });
          return;
        }
        res.json({
          data: {
            keys: keysRes.data || [],
            logs: logsRes.data || [],
            developers_portal_published: Boolean(
              (settingsRes.data as { developers_portal_published?: boolean } | null)
                ?.developers_portal_published
            ),
          },
        });
        return;
      }

      res.json({
        data: {
          keys: demoApiKeysStore.map(({ key_hash: _omit, ...rest }) => rest),
          logs: demoApiRequestsLogStore.slice(0, 100),
          developers_portal_published: demoDevelopersPublished,
        },
      });
    })
  );

  app.post(
    '/api/admin/api-keys',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat API key.' });
        return;
      }
      const parsed = ApiKeyCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Konfigurasi API key tidak valid.' });
        return;
      }

      const plaintextKey = `ec_${nanoid(32)}`;
      const keyHash = hashApiKeySha256(plaintextKey);
      const keyPrefix = plaintextKey.slice(0, 11);
      const nowIso = new Date().toISOString();
      const expiresAtIso =
        parsed.data.expires_at && !Number.isNaN(Date.parse(parsed.data.expires_at))
          ? new Date(parsed.data.expires_at).toISOString()
          : null;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('api_keys')
          .insert({
            name: parsed.data.name,
            key_hash: keyHash,
            key_prefix: keyPrefix,
            scopes: parsed.data.scopes,
            rate_limit_per_hour: parsed.data.rate_limit_per_hour,
            is_active: true,
            expires_at: expiresAtIso,
            created_by: identity.userId,
          })
          .select('id, name, key_prefix, scopes, rate_limit_per_hour, is_active, last_used_at, expires_at, created_by, created_at')
          .single();
        if (error || !data) {
          res.status(400).json({ error: error?.message || 'Gagal menyimpan API key.' });
          return;
        }
        await adminClient.from('audit_logs').insert({
          actor_id: identity.userId,
          action: 'CREATE_API_KEY',
          entity: 'api_keys',
          entity_id: data.id,
          payload: { name: data.name, key_prefix: data.key_prefix, scopes: data.scopes },
        });
        res.status(201).json({
          data: {
            ...data,
            key: plaintextKey,
          },
        });
        return;
      }

      const demoRecord: DemoApiKeyStored = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        key_hash: keyHash,
        key_prefix: keyPrefix,
        scopes: parsed.data.scopes,
        rate_limit_per_hour: parsed.data.rate_limit_per_hour,
        is_active: true,
        last_used_at: null,
        expires_at: expiresAtIso,
        created_by: identity.userId,
        created_at: nowIso,
      };
      demoApiKeysStore.unshift(demoRecord);
      const { key_hash: _omit, ...safeRecord } = demoRecord;
      res.status(201).json({
        data: {
          ...safeRecord,
          key: plaintextKey,
        },
      });
    })
  );

  app.patch(
    '/api/admin/api-keys/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat mengubah API key.' });
        return;
      }
      const parsed = ApiKeyPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pembaruan API key tidak valid.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('api_keys')
          .update(parsed.data)
          .eq('id', req.params.id)
          .select('id, name, key_prefix, scopes, rate_limit_per_hour, is_active, last_used_at, expires_at, created_by, created_at')
          .single();
        if (error || !data) {
          res.status(400).json({ error: error?.message || 'API key tidak ditemukan.' });
          return;
        }
        res.json({ data });
        return;
      }

      const idx = demoApiKeysStore.findIndex((k) => k.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'API key tidak ditemukan.' });
        return;
      }
      demoApiKeysStore[idx] = {
        ...demoApiKeysStore[idx],
        ...parsed.data,
      };
      const { key_hash: _omit, ...safeRecord } = demoApiKeysStore[idx];
      res.json({ data: safeRecord });
    })
  );

  app.delete(
    '/api/admin/api-keys/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat menghapus API key.' });
        return;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient
          .from('api_keys')
          .delete()
          .eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: { deleted: true } });
        return;
      }

      const idx = demoApiKeysStore.findIndex((k) => k.id === req.params.id);
      if (idx !== -1) {
        demoApiKeysStore.splice(idx, 1);
      }
      res.json({ data: { deleted: true } });
    })
  );

  interface VerifiedApiKeyContext {
    keyId: string;
    scopes: string[];
    rateLimitPerHour: number;
    source: 'live' | 'demo';
  }

  async function recordApiV1Log(
    ctx: VerifiedApiKeyContext | null,
    req: Request,
    statusCode: number,
    startedAtMs: number
  ) {
    const durationMs = Math.max(0, Date.now() - startedAtMs);
    const endpoint = req.path;
    const method = req.method;
    const ip = getClientIp(req) || null;
    if (!ctx) return;

    if (ctx.source === 'live') {
      const adminClient = createServerAdminClient();
      if (adminClient) {
        await Promise.all([
          adminClient.from('api_requests_log').insert({
            api_key_id: ctx.keyId,
            endpoint,
            method,
            status_code: statusCode,
            duration_ms: durationMs,
            ip,
          }),
          adminClient
            .from('api_keys')
            .update({ last_used_at: new Date().toISOString() })
            .eq('id', ctx.keyId),
        ]);
      }
      return;
    }

    const stored = demoApiKeysStore.find((k) => k.id === ctx.keyId);
    if (stored) {
      stored.last_used_at = new Date().toISOString();
    }
    demoApiRequestsLogStore.unshift({
      id: demoApiLogSeq++,
      api_key_id: ctx.keyId,
      endpoint,
      method,
      status_code: statusCode,
      duration_ms: durationMs,
      ip,
      created_at: new Date().toISOString(),
    });
    if (demoApiRequestsLogStore.length > 500) {
      demoApiRequestsLogStore.length = 500;
    }
  }

  function requirePublicApiScope(requiredScope: ApiScope) {
    return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
      const startedAt = Date.now();
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ec_')) {
        res.status(401).json({ error: 'Header Authorization: Bearer ec_... wajib disertakan.' });
        return;
      }
      const rawKey = authHeader.slice('Bearer '.length).trim();
      const keyHash = hashApiKeySha256(rawKey);

      let resolvedKey: {
        id: string;
        scopes: string[];
        rate_limit_per_hour: number;
        is_active: boolean;
        expires_at: string | null;
        source: 'live' | 'demo';
      } | null = null;

      const adminClient = createServerAdminClient();
      if (adminClient) {
        const { data } = await adminClient
          .from('api_keys')
          .select('id, key_hash, scopes, rate_limit_per_hour, is_active, expires_at')
          .eq('key_hash', keyHash)
          .maybeSingle();
        if (data && verifySha256ConstantTime(String(data.key_hash || ''), keyHash)) {
          resolvedKey = {
            id: data.id as string,
            scopes: (data.scopes as string[]) || [],
            rate_limit_per_hour: Number(data.rate_limit_per_hour || 100),
            is_active: Boolean(data.is_active),
            expires_at: (data.expires_at as string | null) || null,
            source: 'live',
          };
        }
      }

      if (!resolvedKey) {
        const demoHit = demoApiKeysStore.find((k) =>
          verifySha256ConstantTime(k.key_hash, keyHash)
        );
        if (demoHit) {
          resolvedKey = {
            id: demoHit.id,
            scopes: demoHit.scopes,
            rate_limit_per_hour: demoHit.rate_limit_per_hour,
            is_active: demoHit.is_active,
            expires_at: demoHit.expires_at,
            source: 'demo',
          };
        }
      }

      if (!resolvedKey) {
        res.status(401).json({ error: 'API key tidak valid.' });
        return;
      }

      const keyCtx: VerifiedApiKeyContext = {
        keyId: resolvedKey.id,
        scopes: resolvedKey.scopes,
        rateLimitPerHour: resolvedKey.rate_limit_per_hour,
        source: resolvedKey.source,
      };

      if (!resolvedKey.is_active) {
        await recordApiV1Log(keyCtx, req, 403, startedAt);
        res.status(403).json({ error: 'API key tidak aktif / dicabut.' });
        return;
      }

      if (resolvedKey.expires_at && new Date(resolvedKey.expires_at).getTime() <= Date.now()) {
        await recordApiV1Log(keyCtx, req, 403, startedAt);
        res.status(403).json({ error: 'API key telah kedaluwarsa.' });
        return;
      }

      const rl = checkApiKeyHourlyRateLimit(resolvedKey.id, resolvedKey.rate_limit_per_hour);
      res.setHeader('X-RateLimit-Limit', String(rl.limit));
      res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
      res.setHeader('X-RateLimit-Reset', String(rl.resetEpochSec));

      if (!rl.allowed) {
        await recordApiV1Log(keyCtx, req, 429, startedAt);
        res.status(429).json({ error: 'Rate limit per jam untuk API key ini telah terlampaui.' });
        return;
      }

      if (!resolvedKey.scopes.includes(requiredScope)) {
        await recordApiV1Log(keyCtx, req, 403, startedAt);
        res.status(403).json({
          error: `Scope '${requiredScope}' diperlukan untuk mengakses endpoint ini.`,
        });
        return;
      }

      res.locals.apiV1Context = keyCtx;
      res.locals.apiV1StartedAt = startedAt;
      res.on('finish', () => {
        void recordApiV1Log(keyCtx, req, res.statusCode, startedAt);
      });

      next();
    });
  }

  app.get(
    '/api/v1/students',
    requirePublicApiScope('read:students'),
    asyncHandler(async (req: Request, res: Response) => {
      const ctx = res.locals.apiV1Context as VerifiedApiKeyContext;
      const limitRaw = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, Math.floor(limitRaw))) : 50;

      if (ctx.source === 'live') {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const [stuRes, profRes, clsRes] = await Promise.all([
            adminClient
              .from('students')
              .select('id, profile_id, class_id, enrollment_year, is_active')
              .limit(limit),
            adminClient.from('profiles').select('id, full_name, nisn').eq('role', 'siswa'),
            adminClient.from('classes').select('id, name'),
          ]);
          if (stuRes.error) {
            res.status(400).json({ error: stuRes.error.message });
            return;
          }
          const profMap = new Map(
            ((profRes.data || []) as Array<{ id: string; full_name: string; nisn: string | null }>).map((p) => [
              p.id,
              p,
            ])
          );
          const clsMap = new Map(
            ((clsRes.data || []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name])
          );
          const items = ((stuRes.data || []) as Array<{
            id: string;
            profile_id: string;
            class_id: string;
            enrollment_year: number;
            is_active: boolean;
          }>).map((row) => {
            const prof = profMap.get(row.profile_id);
            return {
              id: row.id,
              full_name: prof?.full_name || '-',
              nisn: prof?.nisn || null,
              class_name: clsMap.get(row.class_id) || '-',
              enrollment_year: row.enrollment_year,
              is_active: row.is_active,
            };
          });
          res.json({ data: { count: items.length, items } });
          return;
        }
      }

      const items = INITIAL_STUDENTS.slice(0, limit).map((stu) => {
        const prof = INITIAL_PROFILES.find((p) => p.id === stu.profile_id);
        const cls = INITIAL_CLASSES.find((c) => c.id === stu.class_id);
        return {
          id: stu.id,
          full_name: prof?.full_name || '-',
          nisn: prof?.nisn || null,
          class_name: cls?.name || '-',
          enrollment_year: stu.enrollment_year,
          is_active: stu.is_active,
        };
      });
      res.json({ data: { count: items.length, items } });
    })
  );

  app.get(
    '/api/v1/classes',
    requirePublicApiScope('read:classes'),
    asyncHandler(async (_req: Request, res: Response) => {
      const ctx = res.locals.apiV1Context as VerifiedApiKeyContext;
      if (ctx.source === 'live') {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const [clsRes, profRes] = await Promise.all([
            adminClient
              .from('classes')
              .select('id, name, grade_level, homeroom_teacher_id, created_at')
              .order('grade_level', { ascending: true })
              .order('name', { ascending: true }),
            adminClient.from('profiles').select('id, full_name'),
          ]);
          if (clsRes.error) {
            res.status(400).json({ error: clsRes.error.message });
            return;
          }
          const profMap = new Map(
            ((profRes.data || []) as Array<{ id: string; full_name: string }>).map((p) => [
              p.id,
              p.full_name,
            ])
          );
          const items = ((clsRes.data || []) as Array<{
            id: string;
            name: string;
            grade_level: number;
            homeroom_teacher_id: string | null;
            created_at: string;
          }>).map((row) => ({
            id: row.id,
            name: row.name,
            grade_level: row.grade_level,
            homeroom_teacher_name: row.homeroom_teacher_id
              ? profMap.get(row.homeroom_teacher_id) || null
              : null,
            created_at: row.created_at,
          }));
          res.json({ data: { count: items.length, items } });
          return;
        }
      }

      const items = INITIAL_CLASSES.map((cls) => {
        const teacher = cls.homeroom_teacher_id
          ? INITIAL_PROFILES.find((p) => p.id === cls.homeroom_teacher_id)
          : null;
        return {
          id: cls.id,
          name: cls.name,
          grade_level: cls.grade_level,
          homeroom_teacher_name: teacher?.full_name || null,
          created_at: cls.created_at,
        };
      });
      res.json({ data: { count: items.length, items } });
    })
  );

  app.get(
    '/api/v1/invoices',
    requirePublicApiScope('read:invoices'),
    asyncHandler(async (req: Request, res: Response) => {
      const ctx = res.locals.apiV1Context as VerifiedApiKeyContext;
      const limitRaw = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, Math.floor(limitRaw))) : 50;
      const monthFilter = req.query.period_month ? Number(req.query.period_month) : null;
      const yearFilter = req.query.period_year ? Number(req.query.period_year) : null;
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;

      let rows: Array<{
        id: string;
        period_month: number;
        period_year: number;
        amount: number;
        status: string;
        receipt_code: string | null;
        verified_at: string | null;
        created_at: string;
      }> = [];

      if (ctx.source === 'live') {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          let query = adminClient
            .from('invoices')
            .select('id, period_month, period_year, amount, status, receipt_code, verified_at, created_at')
            .order('created_at', { ascending: false })
            .limit(limit);
          if (monthFilter) query = query.eq('period_month', monthFilter);
          if (yearFilter) query = query.eq('period_year', yearFilter);
          if (statusFilter) query = query.eq('status', statusFilter);
          const { data, error } = await query;
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          rows = (data || []) as typeof rows;
        }
      } else {
        rows = INITIAL_INVOICES.filter((inv) => {
          if (monthFilter && inv.period_month !== monthFilter) return false;
          if (yearFilter && inv.period_year !== yearFilter) return false;
          if (statusFilter && inv.status !== statusFilter) return false;
          return true;
        })
          .slice(0, limit)
          .map((inv) => ({
            id: inv.id,
            period_month: inv.period_month,
            period_year: inv.period_year,
            amount: inv.amount,
            status: inv.status,
            receipt_code: inv.receipt_code,
            verified_at: inv.verified_at,
            created_at: inv.created_at,
          }));
      }

      const summary = {
        total_count: rows.length,
        total_amount: rows.reduce((s, r) => s + Number(r.amount || 0), 0),
        paid_count: rows.filter((r) => r.status === 'paid').length,
        unpaid_count: rows.filter((r) => r.status === 'unpaid').length,
        pending_count: rows.filter((r) => r.status === 'pending_verification').length,
      };
      res.json({ data: { summary, items: rows } });
    })
  );

  app.get(
    '/api/v1/attendance',
    requirePublicApiScope('read:attendance'),
    asyncHandler(async (req: Request, res: Response) => {
      const ctx = res.locals.apiV1Context as VerifiedApiKeyContext;
      const limitRaw = Number(req.query.limit || 100);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.floor(limitRaw))) : 100;
      const classId = typeof req.query.class_id === 'string' ? req.query.class_id : null;
      const dateFilter = typeof req.query.date === 'string' ? req.query.date : null;

      let items: Array<{
        id: string;
        student_id: string;
        class_id: string;
        date: string;
        status: string;
        created_at: string;
      }> = [];

      if (ctx.source === 'live') {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          let query = adminClient
            .from('attendances')
            .select('id, student_id, class_id, date, status, created_at')
            .order('date', { ascending: false })
            .limit(limit);
          if (classId) query = query.eq('class_id', classId);
          if (dateFilter) query = query.eq('date', dateFilter);
          const { data, error } = await query;
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          items = (data || []) as typeof items;
        }
      } else {
        items = INITIAL_ATTENDANCES.filter((a) => {
          if (classId && a.class_id !== classId) return false;
          if (dateFilter && a.date !== dateFilter) return false;
          return true;
        })
          .slice(0, limit)
          .map((a) => ({
            id: a.id,
            student_id: a.student_id,
            class_id: a.class_id,
            date: a.date,
            status: a.status,
            created_at: a.created_at,
          }));
      }

      res.json({ data: { count: items.length, items } });
    })
  );

  app.get(
    '/api/v1/tickets',
    requirePublicApiScope('read:tickets'),
    asyncHandler(async (req: Request, res: Response) => {
      const ctx = res.locals.apiV1Context as VerifiedApiKeyContext;
      const limitRaw = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, Math.floor(limitRaw))) : 50;
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;

      // STRICT PRIVACY: never expose konseling or anonymous tickets via public API
      let items: Array<{
        id: string;
        ticket_type: string;
        title: string;
        urgency: string;
        status: string;
        created_at: string;
        updated_at: string;
      }> = [];

      if (ctx.source === 'live') {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          let query = adminClient
            .from('service_tickets')
            .select('id, ticket_type, title, urgency, status, created_at, updated_at')
            .neq('ticket_type', 'konseling')
            .eq('is_anonymous', false)
            .order('created_at', { ascending: false })
            .limit(limit);
          if (statusFilter) query = query.eq('status', statusFilter);
          const { data, error } = await query;
          if (error) {
            res.status(400).json({ error: error.message });
            return;
          }
          items = (data || []) as typeof items;
        }
      } else {
        items = INITIAL_TICKETS.filter((t) => {
          if (t.ticket_type === 'konseling' || t.is_anonymous) return false;
          if (statusFilter && t.status !== statusFilter) return false;
          return true;
        })
          .slice(0, limit)
          .map((t) => ({
            id: t.id,
            ticket_type: t.ticket_type,
            title: t.title,
            urgency: t.urgency,
            status: t.status,
            created_at: t.created_at,
            updated_at: t.updated_at,
          }));
      }

      res.json({ data: { count: items.length, items } });
    })
  );

  // ==========================================================================
  // MODUL 4B — Webhooks (CRUD + In-process Retry Worker + HMAC + SSRF Guard)
  // ==========================================================================
  const WebhookCreateSchema = z.object({
    name: z.string().trim().min(2).max(120),
    url: z.string().trim().url().max(500),
    secret: z.string().trim().min(8).max(160).optional(),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
    is_active: z.boolean().default(true),
  });

  const WebhookPatchSchema = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    url: z.string().trim().url().max(500).optional(),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
    is_active: z.boolean().optional(),
  });

  async function executeWebhookAttempt(params: {
    deliveryId: number;
    webhookId: string;
    url: string;
    secret: string;
    event: string;
    payload: Record<string, unknown>;
    attempt: number;
    isDemo: boolean;
  }): Promise<{
    delivery_status: 'delivered' | 'failed' | 'pending';
    status_code: number | null;
    response_body: string | null;
    attempts: number;
  }> {
    const bodyObject = {
      id: params.deliveryId,
      event: params.event,
      timestamp: new Date().toISOString(),
      data: params.payload,
    };
    const bodyJson = JSON.stringify(bodyObject);
    const signature = signWebhookBody(bodyJson, params.secret);

    let statusCode: number | null = null;
    let responseBody: string | null = null;
    let succeeded = false;

    const ssrfCheck = await validateWebhookUrlSsrf(params.url, { requireResolvableDns: true });
    if (!ssrfCheck.ok) {
      responseBody = ssrfCheck.error;
    } else {
      try {
        const resp = await circuitBreakers.execute('webhooks', async () => {
          const r = await fetch(ssrfCheck.normalizedUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'SakuSekolah-Webhook/1.0',
              'X-SakuSekolah-Event': params.event,
              'X-SakuSekolah-Delivery': String(params.deliveryId),
              'X-SakuSekolah-Signature': signature,
            },
            body: bodyJson,
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
          });
          if (r.status >= 500) {
            throw new Error(`HTTP ${r.status}`);
          }
          return r;
        });
        statusCode = resp.status;
        const text = await resp.text().catch(() => '');
        responseBody = text.slice(0, 500) || `HTTP ${resp.status}`;
        succeeded = resp.ok;
      } catch (err) {
        responseBody =
          err instanceof Error ? err.message.slice(0, 500) : 'Koneksi webhook gagal.';
      }
    }

    const willRetry = !succeeded && params.attempt < 3;
    const nextStatus: 'delivered' | 'failed' | 'pending' = succeeded
      ? 'delivered'
      : willRetry
        ? 'pending'
        : 'failed';
    const deliveredAt = succeeded ? new Date().toISOString() : null;

    if (!params.isDemo) {
      const adminClient = createServerAdminClient();
      if (adminClient) {
        await adminClient
          .from('webhook_deliveries')
          .update({
            delivery_status: nextStatus,
            status_code: statusCode,
            response_body: responseBody,
            attempts: params.attempt,
            delivered_at: deliveredAt,
          })
          .eq('id', params.deliveryId);
      }
    } else {
      const target = demoWebhookDeliveriesStore.find((d) => d.id === params.deliveryId);
      if (target) {
        target.delivery_status = nextStatus;
        target.status_code = statusCode;
        target.response_body = responseBody;
        target.attempts = params.attempt;
        target.delivered_at = deliveredAt;
      }
    }

    if (willRetry) {
      const backoffMs = params.attempt === 1 ? 1000 : 4000;
      const timer = setTimeout(() => {
        pendingWebhookTimers.delete(timer);
        const task = executeWebhookAttempt({
          ...params,
          attempt: params.attempt + 1,
        }).finally(() => {
          inFlightWebhookDeliveries.delete(task);
        });
        inFlightWebhookDeliveries.add(task);
      }, backoffMs);
      pendingWebhookTimers.add(timer);
    }

    return {
      delivery_status: nextStatus,
      status_code: statusCode,
      response_body: responseBody,
      attempts: params.attempt,
    };
  }

  async function emitWebhook(
    event: WebhookEventType,
    payload: Record<string, unknown>,
    options?: { isDemo?: boolean }
  ): Promise<void> {
    const useDemo = Boolean(options?.isDemo) || !isServerSupabaseConfigured();
    try {
      if (!useDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) return;
        const { data: hooks } = await adminClient
          .from('webhooks')
          .select('id, url, secret, events, is_active')
          .eq('is_active', true)
          .contains('events', [event]);
        for (const hook of hooks || []) {
          const { data: deliveryRow } = await adminClient
            .from('webhook_deliveries')
            .insert({
              webhook_id: hook.id,
              event,
              payload,
              delivery_status: 'pending',
              attempts: 1,
            })
            .select('id')
            .single();
          if (deliveryRow?.id) {
            const timer = setTimeout(() => {
              pendingWebhookTimers.delete(timer);
              const task = executeWebhookAttempt({
                deliveryId: Number(deliveryRow.id),
                webhookId: String(hook.id),
                url: String(hook.url),
                secret: String(hook.secret),
                event,
                payload,
                attempt: 1,
                isDemo: false,
              }).finally(() => {
                inFlightWebhookDeliveries.delete(task);
              });
              inFlightWebhookDeliveries.add(task);
            }, 15);
            pendingWebhookTimers.add(timer);
          }
        }
        return;
      }

      const matchingHooks = demoWebhooksStore.filter(
        (h) => h.is_active && h.events.includes(event)
      );
      for (const hook of matchingHooks) {
        const deliveryId = demoWebhookDeliverySeq++;
        demoWebhookDeliveriesStore.unshift({
          id: deliveryId,
          webhook_id: hook.id,
          event,
          payload,
          delivery_status: 'pending',
          status_code: null,
          response_body: null,
          attempts: 1,
          delivered_at: null,
          created_at: new Date().toISOString(),
        });
        if (demoWebhookDeliveriesStore.length > 500) {
          demoWebhookDeliveriesStore.length = 500;
        }
        const timer = setTimeout(() => {
          pendingWebhookTimers.delete(timer);
          const task = executeWebhookAttempt({
            deliveryId,
            webhookId: hook.id,
            url: hook.url,
            secret: hook.secret,
            event,
            payload,
            attempt: 1,
            isDemo: true,
          }).finally(() => {
            inFlightWebhookDeliveries.delete(task);
          });
          inFlightWebhookDeliveries.add(task);
        }, 15);
        pendingWebhookTimers.add(timer);
      }
    } catch {
      // Never fail primary business request if webhook emission fails
    }
  }

  app.get(
    '/api/admin/webhooks',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengelola webhook.' });
        return;
      }

      const cutoff24hMs = Date.now() - 24 * 60 * 60 * 1000;
      const build24hStats = (rows: Array<{ delivery_status: string; created_at: string }>) => {
        const recent = rows.filter((d) => new Date(d.created_at).getTime() >= cutoff24hMs);
        const total = recent.length;
        const delivered = recent.filter((d) => d.delivery_status === 'delivered').length;
        const failed = recent.filter((d) => d.delivery_status === 'failed').length;
        const successRatePct = total > 0 ? Math.round((delivered / total) * 1000) / 10 : 100;
        return {
          stats24h: { total, delivered, failed, successRatePct },
          lowSuccessAlert: total >= 5 && successRatePct < 80,
        };
      };

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const [hooksRes, delRes] = await Promise.all([
          adminClient
            .from('webhooks')
            .select('id, name, url, secret, events, is_active, created_by, created_at')
            .order('created_at', { ascending: false }),
          adminClient
            .from('webhook_deliveries')
            .select('id, webhook_id, event, payload, delivery_status, status_code, response_body, attempts, delivered_at, created_at')
            .order('created_at', { ascending: false })
            .limit(100),
        ]);
        if (hooksRes.error) {
          res.status(400).json({ error: hooksRes.error.message });
          return;
        }
        const safeHooks: WebhookRecord[] = (hooksRes.data || []).map((row) => ({
          id: String(row.id),
          name: String(row.name),
          url: String(row.url),
          secret_masked: maskWebhookSecret(String(row.secret || '')),
          events: (row.events as WebhookEventType[]) || [],
          is_active: Boolean(row.is_active),
          created_by: String(row.created_by),
          created_at: String(row.created_at),
        }));
        const deliveries = (delRes.data || []) as WebhookDeliveryRecord[];
        const { stats24h, lowSuccessAlert } = build24hStats(deliveries);
        res.json({
          data: {
            webhooks: safeHooks,
            deliveries,
            stats24h,
            lowSuccessAlert,
          },
        });
        return;
      }

      const demoDeliveries = demoWebhookDeliveriesStore.slice(0, 100);
      const { stats24h, lowSuccessAlert } = build24hStats(demoDeliveries);
      res.json({
        data: {
          webhooks: demoWebhooksStore.map(({ secret, ...rest }) => ({
            ...rest,
            secret_masked: maskWebhookSecret(secret),
          })),
          deliveries: demoDeliveries,
          stats24h,
          lowSuccessAlert,
        },
      });
    })
  );

  app.post(
    '/api/admin/webhooks',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang membuat webhook.' });
        return;
      }
      const parsed = WebhookCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Konfigurasi webhook tidak valid.' });
        return;
      }
      const ssrfCheck = await validateWebhookUrlSsrf(parsed.data.url);
      if (!ssrfCheck.ok) {
        res.status(400).json({ error: ssrfCheck.error });
        return;
      }

      const plaintextSecret = parsed.data.secret || `whsec_${nanoid(24)}`;
      const nowIso = new Date().toISOString();

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('webhooks')
          .insert({
            name: parsed.data.name,
            url: ssrfCheck.normalizedUrl,
            secret: plaintextSecret,
            events: parsed.data.events,
            is_active: parsed.data.is_active,
            created_by: identity.userId,
          })
          .select('id, name, url, secret, events, is_active, created_by, created_at')
          .single();
        if (error || !data) {
          res.status(400).json({ error: error?.message || 'Gagal menyimpan webhook.' });
          return;
        }
        await adminClient.from('audit_logs').insert({
          actor_id: identity.userId,
          action: 'CREATE_WEBHOOK',
          entity: 'webhooks',
          entity_id: data.id,
          payload: { name: data.name, events: data.events },
        });
        res.status(201).json({
          data: {
            id: data.id,
            name: data.name,
            url: data.url,
            secret_masked: maskWebhookSecret(String(data.secret)),
            secret: plaintextSecret,
            events: data.events,
            is_active: data.is_active,
            created_by: data.created_by,
            created_at: data.created_at,
          },
        });
        return;
      }

      const demoHook: DemoWebhookStored = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        url: ssrfCheck.normalizedUrl,
        secret: plaintextSecret,
        secret_masked: maskWebhookSecret(plaintextSecret),
        events: parsed.data.events,
        is_active: parsed.data.is_active,
        created_by: identity.userId,
        created_at: nowIso,
      };
      demoWebhooksStore.unshift(demoHook);
      const { secret: _omit, ...safeHook } = demoHook;
      res.status(201).json({
        data: {
          ...safeHook,
          secret: plaintextSecret,
        },
      });
    })
  );

  app.patch(
    '/api/admin/webhooks/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengubah webhook.' });
        return;
      }
      const parsed = WebhookPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan webhook tidak valid.' });
        return;
      }
      const updates: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.url) {
        const ssrfCheck = await validateWebhookUrlSsrf(parsed.data.url);
        if (!ssrfCheck.ok) {
          res.status(400).json({ error: ssrfCheck.error });
          return;
        }
        updates.url = ssrfCheck.normalizedUrl;
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('webhooks')
          .update(updates)
          .eq('id', req.params.id)
          .select('id, name, url, secret, events, is_active, created_by, created_at')
          .single();
        if (error || !data) {
          res.status(400).json({ error: error?.message || 'Webhook tidak ditemukan.' });
          return;
        }
        res.json({
          data: {
            id: data.id,
            name: data.name,
            url: data.url,
            secret_masked: maskWebhookSecret(String(data.secret)),
            events: data.events,
            is_active: data.is_active,
            created_by: data.created_by,
            created_at: data.created_at,
          },
        });
        return;
      }

      const idx = demoWebhooksStore.findIndex((w) => w.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Webhook tidak ditemukan.' });
        return;
      }
      demoWebhooksStore[idx] = {
        ...demoWebhooksStore[idx],
        ...(updates as Partial<DemoWebhookStored>),
      };
      const { secret, ...safeHook } = demoWebhooksStore[idx];
      res.json({ data: { ...safeHook, secret_masked: maskWebhookSecret(secret) } });
    })
  );

  app.delete(
    '/api/admin/webhooks/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang menghapus webhook.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { error } = await adminClient.from('webhooks').delete().eq('id', req.params.id);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: { deleted: true } });
        return;
      }
      const idx = demoWebhooksStore.findIndex((w) => w.id === req.params.id);
      if (idx !== -1) demoWebhooksStore.splice(idx, 1);
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/admin/webhooks/:id/test',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang menguji webhook.' });
        return;
      }
      const parsedBody = z
        .object({ event: z.enum(WEBHOOK_EVENTS).optional() })
        .safeParse(req.body || {});
      const requestedEvent = parsedBody.success ? parsedBody.data.event : undefined;

      let hook: { id: string; url: string; secret: string; events: string[] } | null = null;
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data } = await adminClient
          .from('webhooks')
          .select('id, url, secret, events')
          .eq('id', req.params.id)
          .maybeSingle();
        if (data) {
          hook = {
            id: String(data.id),
            url: String(data.url),
            secret: String(data.secret),
            events: (data.events as string[]) || [],
          };
        }
      } else {
        const found = demoWebhooksStore.find((w) => w.id === req.params.id);
        if (found) {
          hook = { id: found.id, url: found.url, secret: found.secret, events: found.events };
        }
      }

      if (!hook) {
        res.status(404).json({ error: 'Webhook tidak ditemukan.' });
        return;
      }

      const ssrfCheck = await validateWebhookUrlSsrf(hook.url);
      if (!ssrfCheck.ok) {
        res.status(400).json({ error: ssrfCheck.error });
        return;
      }

      const eventToSend = requestedEvent || hook.events[0] || 'invoice.paid';
      const testPayload = {
        test: true,
        sample_event: eventToSend,
        triggered_by: identity.fullName,
        school: INITIAL_SCHOOL_SETTINGS.school_name,
      };

      let deliveryId = 0;
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient()!;
        const { data: delRow, error: delErr } = await adminClient
          .from('webhook_deliveries')
          .insert({
            webhook_id: hook.id,
            event: eventToSend,
            payload: testPayload,
            delivery_status: 'pending',
            attempts: 1,
          })
          .select('id')
          .single();
        if (delErr || !delRow) {
          res.status(400).json({ error: delErr?.message || 'Gagal mencatat test delivery.' });
          return;
        }
        deliveryId = Number(delRow.id);
      } else {
        deliveryId = demoWebhookDeliverySeq++;
        demoWebhookDeliveriesStore.unshift({
          id: deliveryId,
          webhook_id: hook.id,
          event: eventToSend,
          payload: testPayload,
          delivery_status: 'pending',
          status_code: null,
          response_body: null,
          attempts: 1,
          delivered_at: null,
          created_at: new Date().toISOString(),
        });
      }

      const attemptResult = await executeWebhookAttempt({
        deliveryId,
        webhookId: hook.id,
        url: ssrfCheck.normalizedUrl,
        secret: hook.secret,
        event: eventToSend,
        payload: testPayload,
        attempt: 1,
        isDemo: identity.isDemo,
      });

      res.json({
        data: {
          delivery_id: deliveryId,
          event: eventToSend,
          ...attemptResult,
        },
      });
    })
  );

  app.get(
    '/api/admin/webhooks/:id/deliveries',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat melihat riwayat delivery.' });
        return;
      }
      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('webhook_deliveries')
          .select('id, webhook_id, event, payload, delivery_status, status_code, response_body, attempts, delivered_at, created_at')
          .eq('webhook_id', req.params.id)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.json({ data: data || [] });
        return;
      }
      res.json({
        data: demoWebhookDeliveriesStore
          .filter((d) => d.webhook_id === req.params.id)
          .slice(0, 50),
      });
    })
  );

  // ==========================================================================
  // MODUL 5A — Automated Backup & Disaster Recovery
  // ==========================================================================
  const BACKUP_TABLE_SPECS: Array<{
    name: string;
    columns: string[];
    demoRows: Array<Record<string, unknown>>;
  }> = [
    { name: 'profiles', columns: ['id', 'role', 'full_name', 'nisn', 'nip', 'phone', 'created_at'], demoRows: INITIAL_PROFILES as unknown as Array<Record<string, unknown>> },
    { name: 'classes', columns: ['id', 'name', 'grade_level', 'homeroom_teacher_id', 'created_at'], demoRows: INITIAL_CLASSES as unknown as Array<Record<string, unknown>> },
    { name: 'students', columns: ['id', 'profile_id', 'class_id', 'guardian_id', 'enrollment_year', 'is_active', 'created_at'], demoRows: INITIAL_STUDENTS as unknown as Array<Record<string, unknown>> },
    { name: 'attendances', columns: ['id', 'student_id', 'class_id', 'date', 'status', 'note', 'recorded_by', 'created_at'], demoRows: INITIAL_ATTENDANCES as unknown as Array<Record<string, unknown>> },
    { name: 'invoices', columns: ['id', 'student_id', 'period_month', 'period_year', 'amount', 'status', 'receipt_code', 'verified_at', 'created_at'], demoRows: INITIAL_INVOICES as unknown as Array<Record<string, unknown>> },
    { name: 'grade_entries', columns: ['id', 'student_id', 'class_id', 'subject', 'component', 'score', 'recorded_by', 'created_at'], demoRows: INITIAL_GRADE_ENTRIES as unknown as Array<Record<string, unknown>> },
    { name: 'service_tickets', columns: ['id', 'ticket_type', 'is_anonymous', 'title', 'urgency', 'status', 'created_at'], demoRows: INITIAL_TICKETS as unknown as Array<Record<string, unknown>> },
    { name: 'cbt_exams', columns: ['id', 'title', 'subject', 'class_id', 'duration_minutes', 'is_published', 'created_at'], demoRows: INITIAL_CBT_EXAMS as unknown as Array<Record<string, unknown>> },
    { name: 'schedules', columns: ['id', 'class_id', 'day_of_week', 'start_time', 'end_time', 'subject', 'teacher_id'], demoRows: INITIAL_SCHEDULES as unknown as Array<Record<string, unknown>> },
    { name: 'materials', columns: ['id', 'class_id', 'teacher_id', 'subject', 'title', 'created_at'], demoRows: INITIAL_MATERIALS as unknown as Array<Record<string, unknown>> },
    { name: 'library_books', columns: ['id', 'isbn', 'title', 'author', 'stock', 'available_stock'], demoRows: INITIAL_LIBRARY_BOOKS as unknown as Array<Record<string, unknown>> },
    { name: 'assets', columns: ['id', 'code', 'name', 'category', 'location', 'condition', 'created_at'], demoRows: INITIAL_SCHOOL_ASSETS as unknown as Array<Record<string, unknown>> },
    { name: 'student_records', columns: ['id', 'student_id', 'record_type', 'category', 'points', 'recorded_at'], demoRows: INITIAL_STUDENT_RECORDS as unknown as Array<Record<string, unknown>> },
    { name: 'academic_events', columns: ['id', 'title', 'event_type', 'start_date', 'end_date'], demoRows: INITIAL_ACADEMIC_EVENTS as unknown as Array<Record<string, unknown>> },
    { name: 'teacher_attendances', columns: ['id', 'teacher_id', 'date', 'status', 'checked_in_at'], demoRows: INITIAL_TEACHER_ATTENDANCES as unknown as Array<Record<string, unknown>> },
    { name: 'school_settings', columns: ['id', 'school_name', 'npsn', 'academic_year', 'semester'], demoRows: [INITIAL_SCHOOL_SETTINGS as unknown as Record<string, unknown>] },
  ];

  app.get(
    '/api/admin/backups',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang melihat daftar backup.' });
        return;
      }

      const r2Configured = isR2Configured();
      const encryptionEnabled = Boolean(getBackupEncryptionKeyBuffer());

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const [backupsPrimary, schedRes] = await Promise.all([
          adminClient
            .from('backups')
            .select('id, filename, size_bytes, tables, zip_object_key, checksum, encrypted, storage_mode, created_by, created_at, expires_at')
            .order('created_at', { ascending: false })
            .limit(60),
          adminClient
            .from('backup_schedules')
            .select('id, is_enabled, cron_expression, retention_days, last_run_at, updated_at')
            .eq('id', 1)
            .maybeSingle(),
        ]);
        let rawBackups: Array<Record<string, unknown>> = (backupsPrimary.data || []) as Array<
          Record<string, unknown>
        >;
        let backupsError = backupsPrimary.error;
        if (backupsError && backupsError.message?.includes('zip_object_key')) {
          const fallbackRes = await adminClient
            .from('backups')
            .select('id, filename, size_bytes, tables, checksum, encrypted, storage_mode, created_by, created_at, expires_at')
            .order('created_at', { ascending: false })
            .limit(60);
          rawBackups = (fallbackRes.data || []) as Array<Record<string, unknown>>;
          backupsError = fallbackRes.error;
        }
        if (backupsError) {
          res.status(400).json({ error: backupsError.message });
          return;
        }
        const normalizedBackups = rawBackups.map((rec) => {
          const zipKey = typeof rec.zip_object_key === 'string' ? rec.zip_object_key : null;
          return {
            ...rec,
            zip_object_key: zipKey,
            zip_filename: zipKey ? zipKey.split('/').pop() || null : null,
          };
        });
        res.json({
          data: {
            backups: normalizedBackups,
            schedule: schedRes.data || demoBackupSchedule,
            r2Configured,
            encryptionEnabled,
          },
        });
        return;
      }

      res.json({
        data: {
          backups: demoBackupsStore,
          schedule: demoBackupSchedule,
          r2Configured,
          encryptionEnabled,
        },
      });
    })
  );

  app.post(
    '/api/admin/backup/create',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const auth = authorizeAdminOrCronSecret(req, identity);
      if (!auth.authorized) {
        res.status(403).json({ error: 'Hanya Super Admin atau Cron Secret valid yang dapat membuat backup.' });
        return;
      }
      const rlKey = `backup_ops:${auth.actorId || getClientIp(req) || 'cron'}`;
      if (!checkSlidingRateLimit(rlKey, 5, 60 * 60 * 1000)) {
        res.status(429).json({ error: 'Batas operasi backup (maks 5 kali/jam) telah tercapai.' });
        return;
      }

      const backupId = crypto.randomUUID();
      const dateFolder = getTodayWIBIso();
      const now = new Date();
      const nowIso = now.toISOString();
      const encryptionEnabled = Boolean(getBackupEncryptionKeyBuffer());
      const useR2 = isR2Configured();
      const adminClient = !auth.isDemo ? createServerAdminClient() : null;

      let retentionDays = demoBackupSchedule.retention_days || 30;
      if (adminClient) {
        const { data: schedRow } = await adminClient
          .from('backup_schedules')
          .select('retention_days')
          .eq('id', 1)
          .maybeSingle();
        if (schedRow?.retention_days) {
          retentionDays = Number(schedRow.retention_days);
        }
      }

      const combinedHash = crypto.createHash('sha256');
      const tableArtifacts: BackupTableArtifact[] = [];
      let totalSizeBytes = 0;
      const zip = new JSZip();

      for (const spec of BACKUP_TABLE_SPECS) {
        let rows: Array<Record<string, unknown>> = spec.demoRows;
        if (adminClient) {
          const { data: dbRows, error } = await adminClient
            .from(spec.name)
            .select('*')
            .limit(10000);
          if (!error && Array.isArray(dbRows)) {
            rows = dbRows as Array<Record<string, unknown>>;
          } else {
            rows = [];
          }
        }

        const plainCsv = rowsToCsvBuffer(rows, spec.columns);
        zip.file(`${spec.name}.csv`, plainCsv);
        const { buffer: finalBuffer, encrypted } = encryptBackupBufferIfConfigured(plainCsv);
        combinedHash.update(spec.name);
        combinedHash.update(finalBuffer);

        const ext = encrypted ? 'csv.enc' : 'csv';
        const filename = `${spec.name}.${ext}`;
        const objectKey = `backups/${dateFolder}/${backupId}/${filename}`;
        const contentType = encrypted ? 'application/octet-stream' : 'text/csv; charset=utf-8';

        if (useR2) {
          await putObjectBuffer({
            objectKey,
            body: finalBuffer,
            contentType,
          });
        } else {
          localBackupObjectStore.set(objectKey, {
            buffer: finalBuffer,
            contentType,
            filename,
            createdAt: Date.now(),
          });
          if (localBackupObjectStore.size > 400) {
            const oldest = localBackupObjectStore.keys().next().value;
            if (oldest) localBackupObjectStore.delete(oldest);
          }
        }

        totalSizeBytes += finalBuffer.byteLength;
        tableArtifacts.push({
          table: spec.name,
          row_count: rows.length,
          object_key: objectKey,
          filename,
          size_bytes: finalBuffer.byteLength,
          encrypted,
        });
      }

      const checksum = combinedHash.digest('hex');

      // Bundle all 16 plain CSVs + manifest.json into single .zip (and .zip.enc if AES-256-GCM key set)
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            backup_id: backupId,
            created_at: nowIso,
            date_wib: dateFolder,
            checksum_sha256: checksum,
            encrypted: encryptionEnabled,
            tables: tableArtifacts.map((t) => ({
              table: t.table,
              row_count: t.row_count,
              filename: `${t.table}.csv`,
            })),
          },
          null,
          2
        )
      );

      const plainZipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const { buffer: finalZipBuffer, encrypted: zipEncrypted } =
        encryptBackupBufferIfConfigured(plainZipBuffer);
      const zipFilename = `sakusekolah-backup-${dateFolder}.zip${zipEncrypted ? '.enc' : ''}`;
      const zipObjectKey = `backups/${dateFolder}/${backupId}/${zipFilename}`;
      const zipContentType = zipEncrypted ? 'application/octet-stream' : 'application/zip';

      if (useR2) {
        await putObjectBuffer({
          objectKey: zipObjectKey,
          body: finalZipBuffer,
          contentType: zipContentType,
        });
      } else {
        localBackupObjectStore.set(zipObjectKey, {
          buffer: finalZipBuffer,
          contentType: zipContentType,
          filename: zipFilename,
          createdAt: Date.now(),
        });
      }

      const expiresAtIso = new Date(
        now.getTime() + retentionDays * 24 * 60 * 60 * 1000
      ).toISOString();
      const folderLabel = `backups/${dateFolder}/${backupId} (${tableArtifacts.length} file CSV + bundle .zip${encryptionEnabled ? ' terenkripsi AES-256-GCM' : ''})`;
      const storageMode: 'r2' | 'preview_local' = useR2 ? 'r2' : 'preview_local';

      if (adminClient) {
        let insertRes = await adminClient
          .from('backups')
          .insert({
            id: backupId,
            filename: folderLabel,
            size_bytes: totalSizeBytes,
            tables: tableArtifacts,
            zip_object_key: zipObjectKey,
            checksum,
            encrypted: encryptionEnabled,
            storage_mode: storageMode,
            created_by: auth.actorId,
            expires_at: expiresAtIso,
          })
          .select()
          .single();
        if (insertRes.error && insertRes.error.message?.includes('zip_object_key')) {
          insertRes = await adminClient
            .from('backups')
            .insert({
              id: backupId,
              filename: folderLabel,
              size_bytes: totalSizeBytes,
              tables: tableArtifacts,
              checksum,
              encrypted: encryptionEnabled,
              storage_mode: storageMode,
              created_by: auth.actorId,
              expires_at: expiresAtIso,
            })
            .select()
            .single();
        }
        const { data: inserted, error: insErr } = insertRes;
        if (insErr || !inserted) {
          res.status(400).json({ error: insErr?.message || 'Gagal mencatat metadata backup.' });
          return;
        }
        await Promise.all([
          adminClient
            .from('backup_schedules')
            .update({ last_run_at: nowIso, updated_at: nowIso })
            .eq('id', 1),
          adminClient.from('audit_logs').insert({
            actor_id: auth.actorId,
            action: 'CREATE_BACKUP',
            entity: 'backups',
            entity_id: backupId,
            payload: {
              tables_count: tableArtifacts.length,
              size_bytes: totalSizeBytes,
              zip_size_bytes: finalZipBuffer.byteLength,
              zip_object_key: zipObjectKey,
              encrypted: encryptionEnabled,
              storage_mode: storageMode,
            },
          }),
        ]);
        res.status(201).json({
          data: {
            ...inserted,
            zip_object_key: (inserted as Record<string, unknown>).zip_object_key ?? zipObjectKey,
            zip_filename: zipFilename,
          },
        });
        return;
      }

      const demoBackup: BackupRecord = {
        id: backupId,
        filename: folderLabel,
        size_bytes: totalSizeBytes,
        tables: tableArtifacts,
        zip_object_key: zipObjectKey,
        zip_filename: zipFilename,
        checksum,
        encrypted: encryptionEnabled,
        storage_mode: storageMode,
        created_by: auth.actorId,
        created_at: nowIso,
        expires_at: expiresAtIso,
      };
      demoBackupsStore.unshift(demoBackup);
      demoBackupSchedule = {
        ...demoBackupSchedule,
        last_run_at: nowIso,
        updated_at: nowIso,
      };
      res.status(201).json({ data: demoBackup });
    })
  );

  app.get(
    '/api/admin/backup/:id/download-url',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengunduh arsip backup.' });
        return;
      }
      if (!checkSlidingRateLimit(`backup_ops:${identity.userId}`, 5, 60 * 60 * 1000)) {
        res.status(429).json({ error: 'Batas operasi backup (maks 5 kali/jam) telah tercapai.' });
        return;
      }
      const { id } = req.params;
      let backup: BackupRecord | null = null;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data } = await adminClient
          .from('backups')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (data) backup = data as BackupRecord;
      } else {
        backup = demoBackupsStore.find((b) => b.id === id) || null;
      }

      if (!backup) {
        res.status(404).json({ error: 'Snapshot backup tidak ditemukan.' });
        return;
      }

      let zipObjectKey = backup.zip_object_key || null;
      if (!zipObjectKey && Array.isArray(backup.tables) && backup.tables.length > 0) {
        const firstKey = backup.tables[0].object_key;
        const parts = firstKey.split('/');
        if (parts.length >= 3 && parts[0] === 'backups') {
          const dateFolder = parts[1];
          const bId = parts[2];
          zipObjectKey = `backups/${dateFolder}/${bId}/sakusekolah-backup-${dateFolder}.zip${backup.encrypted ? '.enc' : ''}`;
        }
      }

      if (!zipObjectKey) {
        res.status(404).json({ error: 'Arsip bundle .zip tidak tersedia untuk snapshot ini.' });
        return;
      }

      if (!isR2Configured() && !localBackupObjectStore.has(zipObjectKey)) {
        res.status(404).json({ error: 'File bundle .zip tidak ditemukan di buffer lokal (mungkin sudah dibersihkan atau dari sesi sebelumnya).' });
        return;
      }

      const filename = zipObjectKey.split('/').pop() || 'sakusekolah-backup.zip';
      const signed = await createPresignedGetUrl(zipObjectKey);
      res.json({
        data: {
          downloadUrl: signed.viewUrl,
          filename,
          encrypted: backup.encrypted,
          mode: signed.mode,
        },
      });
    })
  );

  app.get(
    '/api/admin/backup/:id/files/:table/download-url',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengunduh file backup.' });
        return;
      }
      const { id, table } = req.params;
      let backup: BackupRecord | null = null;

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const { data } = await adminClient
          .from('backups')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (data) backup = data as BackupRecord;
      } else {
        backup = demoBackupsStore.find((b) => b.id === id) || null;
      }

      if (!backup) {
        res.status(404).json({ error: 'Snapshot backup tidak ditemukan.' });
        return;
      }
      const artifact = (backup.tables || []).find((t) => t.table === table);
      if (!artifact) {
        res.status(404).json({ error: `Tabel '${table}' tidak ada di dalam backup ini.` });
        return;
      }

      const signed = await createPresignedGetUrl(artifact.object_key);
      res.json({
        data: {
          downloadUrl: signed.viewUrl,
          filename: artifact.filename,
          encrypted: artifact.encrypted,
          mode: signed.mode,
        },
      });
    })
  );

  app.post(
    '/api/admin/backup/cleanup',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const auth = authorizeAdminOrCronSecret(req, identity);
      if (!auth.authorized) {
        res.status(403).json({ error: 'Hanya Super Admin atau Cron Secret valid yang dapat membersihkan backup kedaluwarsa.' });
        return;
      }
      const rlKey = `backup_ops:${auth.actorId || getClientIp(req) || 'cron'}`;
      if (!checkSlidingRateLimit(rlKey, 5, 60 * 60 * 1000)) {
        res.status(429).json({ error: 'Batas operasi backup (maks 5 kali/jam) telah tercapai.' });
        return;
      }
      const nowIso = new Date().toISOString();

      if (!auth.isDemo) {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi database tidak tersedia.' });
          return;
        }
        const expiredPrimary = await adminClient
          .from('backups')
          .select('id, tables, zip_object_key')
          .lt('expires_at', nowIso);
        let expired: Array<Record<string, unknown>> = (expiredPrimary.data || []) as Array<
          Record<string, unknown>
        >;
        if (expiredPrimary.error && expiredPrimary.error.message?.includes('zip_object_key')) {
          const expiredFallback = await adminClient
            .from('backups')
            .select('id, tables')
            .lt('expires_at', nowIso);
          expired = (expiredFallback.data || []) as Array<Record<string, unknown>>;
        }

        let deletedObjects = 0;
        for (const b of expired) {
          const row = b as Record<string, unknown>;
          const artifacts = (row.tables as BackupTableArtifact[] | null) || [];
          const keysToRemove = [
            ...artifacts.map((art) => art.object_key),
            ...(typeof row.zip_object_key === 'string' && row.zip_object_key
              ? [row.zip_object_key]
              : []),
          ];
          for (const objKey of keysToRemove) {
            localBackupObjectStore.delete(objKey);
            if (isR2Configured()) {
              try {
                await deleteObjectKey(objKey);
              } catch {
                // Ignore missing R2 objects during cleanup
              }
            }
            deletedObjects += 1;
          }
        }
        const expiredIds = expired.map((b) => (b as { id: string }).id);
        if (expiredIds.length > 0) {
          await adminClient.from('backups').delete().in('id', expiredIds);
        }
        res.json({
          data: {
            deleted_backups: expiredIds.length,
            deleted_objects: deletedObjects,
          },
        });
        return;
      }

      const nowMs = Date.now();
      let deletedBackups = 0;
      let deletedObjects = 0;
      for (let i = demoBackupsStore.length - 1; i >= 0; i -= 1) {
        if (new Date(demoBackupsStore[i].expires_at).getTime() < nowMs) {
          const snap = demoBackupsStore[i];
          for (const art of snap.tables) {
            localBackupObjectStore.delete(art.object_key);
            deletedObjects += 1;
          }
          if (snap.zip_object_key) {
            localBackupObjectStore.delete(snap.zip_object_key);
            deletedObjects += 1;
          }
          demoBackupsStore.splice(i, 1);
          deletedBackups += 1;
        }
      }
      res.json({
        data: {
          deleted_backups: deletedBackups,
          deleted_objects: deletedObjects,
        },
      });
    })
  );

  app.put(
    '/api/admin/backup/schedule',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang mengatur jadwal backup.' });
        return;
      }
      if (!checkSlidingRateLimit(`backup_ops:${identity.userId}`, 5, 60 * 60 * 1000)) {
        res.status(429).json({ error: 'Batas operasi backup (maks 5 kali/jam) telah tercapai.' });
        return;
      }
      const parsed = z
        .object({
          is_enabled: z.boolean(),
          cron_expression: z.string().trim().min(5).max(80),
          retention_days: z.number().int().min(1).max(365),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Konfigurasi jadwal backup tidak valid.' });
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
          .from('backup_schedules')
          .upsert({
            id: 1,
            is_enabled: parsed.data.is_enabled,
            cron_expression: parsed.data.cron_expression,
            retention_days: parsed.data.retention_days,
            updated_at: nowIso,
          })
          .select()
          .single();
        if (error || !data) {
          res.status(400).json({ error: error?.message || 'Gagal menyimpan jadwal backup.' });
          return;
        }
        res.json({ data });
        return;
      }

      demoBackupSchedule = {
        ...demoBackupSchedule,
        is_enabled: parsed.data.is_enabled,
        cron_expression: parsed.data.cron_expression,
        retention_days: parsed.data.retention_days,
        updated_at: nowIso,
      };
      res.json({ data: demoBackupSchedule });
    })
  );

  // ==========================================================================
  // MODUL 5B — Observability Dashboard & Telemetry
  // ==========================================================================
  app.post(
    '/api/telemetry/client-error',
    asyncHandler(async (req: Request, res: Response) => {
      const ip = getClientIp(req) || 'unknown';
      if (!checkSlidingRateLimit(`client_err:${ip}`, 20, 60_000)) {
        res.status(429).json({ error: 'Rate limit laporan error klien terlampaui.' });
        return;
      }
      const parsed = z
        .object({
          message: z.string().trim().min(1).max(400),
          route: z.string().trim().max(200).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload error klien tidak valid.' });
        return;
      }
      const identity = await resolveRequestIdentity(req);
      clientErrorEvents.push({
        ts: Date.now(),
        message: parsed.data.message,
        route: parsed.data.route,
        role: identity?.role,
      });
      if (clientErrorEvents.length > 500) {
        clientErrorEvents.splice(0, clientErrorEvents.length - 500);
      }

      if (identity && !identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          await adminClient.from('audit_logs').insert({
            actor_id: identity.userId,
            action: 'CLIENT_ERROR',
            entity: 'client_error',
            entity_id: null,
            payload: {
              message: parsed.data.message,
              route: parsed.data.route || null,
            },
          });
        }
      }
      res.status(201).json({ data: { recorded: true } });
    })
  );

  app.get(
    '/api/admin/observability',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang berwenang melihat dashboard observability.' });
        return;
      }

      const now = Date.now();
      const cutoff24h = now - 24 * 60 * 60 * 1000;
      const endpointAggMap = new Map<
        string,
        { endpoint: string; count: number; errorCount: number; totalLatencyMs: number }
      >();

      for (const ev of endpointTrafficEvents) {
        if (ev.ts < cutoff24h) continue;
        const curr = endpointAggMap.get(ev.endpoint) || {
          endpoint: ev.endpoint,
          count: 0,
          errorCount: 0,
          totalLatencyMs: 0,
        };
        curr.count += 1;
        if (ev.statusCode >= 500) curr.errorCount += 1;
        curr.totalLatencyMs += ev.durationMs;
        endpointAggMap.set(ev.endpoint, curr);
      }

      // Include persisted /api/v1 logs in live mode
      let dbStartedAt: string | null = null;
      let supabaseDatabaseBytes: number | null = null;
      let aiUsageRows: Array<{
        usage_date: string;
        feature: string;
        request_count: number;
        fallback_count: number;
      }> = Array.from(demoAiUsageMap.values());
      const clientErrorsByDay = new Map<string, number>();
      for (const ce of clientErrorEvents) {
        const day = new Date(ce.ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        clientErrorsByDay.set(day, (clientErrorsByDay.get(day) || 0) + 1);
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const since24hIso = new Date(cutoff24h).toISOString();
          const since7dIso = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
          const [v1LogsRes, dbSizeRes, metaRes, aiRes, clientErrRes] = await Promise.all([
            adminClient
              .from('api_requests_log')
              .select('endpoint, status_code, duration_ms, created_at')
              .gte('created_at', since24hIso)
              .limit(1000),
            adminClient.rpc('get_database_size_bytes'),
            adminClient
              .from('app_runtime_meta')
              .select('started_at')
              .eq('id', 1)
              .maybeSingle(),
            adminClient
              .from('ai_usage_log')
              .select('usage_date, feature, request_count, fallback_count')
              .gte('usage_date', getTodayWIBIso())
              .limit(20),
            adminClient
              .from('audit_logs')
              .select('created_at')
              .eq('entity', 'client_error')
              .gte('created_at', since7dIso)
              .limit(500),
          ]);

          for (const row of v1LogsRes.data || []) {
            const ep = String(row.endpoint || '/api/v1');
            const curr = endpointAggMap.get(ep) || {
              endpoint: ep,
              count: 0,
              errorCount: 0,
              totalLatencyMs: 0,
            };
            curr.count += 1;
            if (Number(row.status_code || 0) >= 500) curr.errorCount += 1;
            curr.totalLatencyMs += Number(row.duration_ms || 0);
            endpointAggMap.set(ep, curr);
          }

          if (!dbSizeRes.error && typeof dbSizeRes.data === 'number') {
            supabaseDatabaseBytes = dbSizeRes.data;
          }
          if (metaRes.data?.started_at) {
            dbStartedAt = String(metaRes.data.started_at);
          }
          if (aiRes.data && aiRes.data.length > 0) {
            aiUsageRows = aiRes.data as typeof aiUsageRows;
          }
          for (const row of clientErrRes.data || []) {
            const day = new Date(String(row.created_at)).toLocaleDateString('en-CA', {
              timeZone: 'Asia/Jakarta',
            });
            clientErrorsByDay.set(day, (clientErrorsByDay.get(day) || 0) + 1);
          }
        }
      } else {
        // Estimate demo dataset footprint cleanly
        supabaseDatabaseBytes = Buffer.byteLength(
          JSON.stringify({
            INITIAL_PROFILES,
            INITIAL_STUDENTS,
            INITIAL_INVOICES,
            INITIAL_ATTENDANCES,
            INITIAL_TICKETS,
          }),
          'utf8'
        );
      }

      const requestsByEndpoint = Array.from(endpointAggMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 10)
        .map((item) => ({
          endpoint: item.endpoint,
          count: item.count,
          errorCount: item.errorCount,
          avgLatencyMs: item.count > 0 ? Math.round(item.totalLatencyMs / item.count) : 0,
        }));

      const serverErrorsByDay = new Map<string, number>();
      for (const ts of serverErrorTimestamps) {
        const day = new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        serverErrorsByDay.set(day, (serverErrorsByDay.get(day) || 0) + 1);
      }

      const errorRateSeries: Array<{
        date: string;
        label: string;
        serverErrors: number;
        clientErrors: number;
      }> = [];
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        const label = iso.slice(5); // MM-DD
        errorRateSeries.push({
          date: iso,
          label,
          serverErrors: serverErrorsByDay.get(iso) || 0,
          clientErrors: clientErrorsByDay.get(iso) || 0,
        });
      }

      const r2Summary = await getR2UsageSummary();
      let localBackupBytes = 0;
      for (const entry of localBackupObjectStore.values()) {
        localBackupBytes += entry.buffer.byteLength;
      }

      const todayWib = getTodayWIBIso();
      let activeTeacherQuotaUsed = 0;
      for (const [k, v] of aiQuestionQuotaMap.entries()) {
        if (k.endsWith(`:${todayWib}`)) activeTeacherQuotaUsed += v;
      }

      const todayFeatureRows = aiUsageRows.filter((r) => r.usage_date === todayWib);
      const totalAiRequestsToday = todayFeatureRows.reduce(
        (acc, r) => acc + Number(r.request_count || 0),
        0
      );
      const totalAiFallbackToday = todayFeatureRows.reduce(
        (acc, r) => acc + Number(r.fallback_count || 0),
        0
      );

      res.json({
        data: {
          health: {
            status: 'ok',
            dateWib: todayWib,
            supabaseConfigured: isServerSupabaseConfigured(),
            geminiConfigured: Boolean(
              process.env.GEMINI_API_KEY &&
                process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
            ),
            r2Configured: r2Summary.configured,
            backupEncryptionConfigured: Boolean(getBackupEncryptionKeyBuffer()),
          },
          uptime: {
            uptimeSeconds: Math.floor(process.uptime()),
            processStartedAt: SERVER_PROCESS_STARTED_AT,
            dbStartedAt,
          },
          requestsByEndpoint,
          errorRateSeries,
          storage: {
            supabaseDatabaseBytes,
            r2: {
              ...r2Summary,
              localPreviewBackupBytes: localBackupBytes,
              localPreviewBackupObjects: localBackupObjectStore.size,
            },
          },
          geminiQuota: {
            dateWib: todayWib,
            perTeacherDailyLimit: 3,
            activeTeacherQuestionRequestsToday: activeTeacherQuotaUsed,
            totalRequestsToday: totalAiRequestsToday,
            totalFallbacksToday: totalAiFallbackToday,
            byFeature: todayFeatureRows,
          },
          circuitBreakers: circuitBreakers.getSnapshot(),
          migrationsCount: 10,
        },
      });
    })
  );

  // ==========================================================================
  // MODUL 7 — ADVANCED GAMIFICATION 2.0 (BADGES, QUESTS, POINTS)
  // ==========================================================================
  const GamificationCriteriaSchema = z.object({
    type: z.enum([
      'attendance_pct',
      'avg_grade',
      'books_read',
      'cbt_completed',
      'submit_assignments',
      'prestasi_count',
    ]),
    threshold: z.number().min(0).max(10000).optional(),
    count: z.number().min(0).max(10000).optional(),
    period: z.string().trim().min(1).max(40).optional(),
  });

  const BadgeUpsertSchema = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    icon: z.string().trim().max(60).nullable().optional(),
    criteria: GamificationCriteriaSchema,
    points: z.number().int().min(0).max(10000).default(10),
    is_active: z.boolean().default(true),
  });

  const QuestUpsertSchema = z.object({
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(500).nullable().optional(),
    criteria: GamificationCriteriaSchema,
    reward_points: z.number().int().min(0).max(10000).default(20),
    starts_at: z.string().nullable().optional(),
    ends_at: z.string().nullable().optional(),
    is_active: z.boolean().default(true),
  });

  function periodCutoffIso(period?: string): string {
    const today = getTodayWIBIso();
    if (period === 'week') return addDaysWIBIso(today, -7);
    if (period === 'month') return addDaysWIBIso(today, -30);
    return addDaysWIBIso(today, -180);
  }

  interface StudentEvalSources {
    attendances: Array<{ student_id: string; date: string; status: string }>;
    grades: Array<{ student_id: string; score: number; created_at: string }>;
    loans: Array<{ student_id: string; borrowed_at: string }>;
    cbtAttempts: Array<{ student_id: string; submitted_at: string | null }>;
    submissions: Array<{ student_id: string; status: string; submitted_at: string | null }>;
    records: Array<{ student_id: string; record_type: string; occurred_at: string }>;
  }

  function computeStudentCriterionValue(
    studentId: string,
    criterionType: GamificationCriterionType,
    period: string | undefined,
    sources: StudentEvalSources
  ): number {
    const cutoff = periodCutoffIso(period);
    switch (criterionType) {
      case 'attendance_pct': {
        const rows = sources.attendances.filter(
          (a) => a.student_id === studentId && String(a.date).slice(0, 10) >= cutoff
        );
        if (rows.length === 0) return 0;
        const present = rows.filter((a) => a.status === 'hadir').length;
        return Math.round((present / rows.length) * 100);
      }
      case 'avg_grade': {
        const rows = sources.grades.filter((g) => g.student_id === studentId);
        if (rows.length === 0) return 0;
        const sum = rows.reduce((acc, g) => acc + Number(g.score || 0), 0);
        return Math.round((sum / rows.length) * 10) / 10;
      }
      case 'books_read': {
        return sources.loans.filter(
          (l) => l.student_id === studentId && String(l.borrowed_at).slice(0, 10) >= cutoff
        ).length;
      }
      case 'cbt_completed': {
        return sources.cbtAttempts.filter(
          (c) =>
            c.student_id === studentId &&
            Boolean(c.submitted_at) &&
            String(c.submitted_at).slice(0, 10) >= cutoff
        ).length;
      }
      case 'submit_assignments': {
        return sources.submissions.filter(
          (s) =>
            s.student_id === studentId &&
            s.status === 'submitted' &&
            String(s.submitted_at || '').slice(0, 10) >= cutoff
        ).length;
      }
      case 'prestasi_count': {
        return sources.records.filter(
          (r) =>
            r.student_id === studentId &&
            r.record_type === 'prestasi' &&
            String(r.occurred_at).slice(0, 10) >= cutoff
        ).length;
      }
      default:
        return 0;
    }
  }

  app.get(
    '/api/gamification/summary',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }

      const requestedStudentId =
        typeof req.query.student_id === 'string' && req.query.student_id.trim()
          ? req.query.student_id.trim()
          : null;

      let studentsList: Array<{
        id: string;
        profile_id: string;
        class_id: string;
        guardian_id: string | null;
        is_active: boolean;
      }> = [];
      let profilesList: Array<{ id: string; full_name: string }> = [];
      let classesList: Array<{ id: string; name: string }> = [];
      let badges: GamificationBadge[] = [];
      let studentBadges: StudentBadgeRecord[] = [];
      let quests: GamificationQuest[] = [];
      let studentQuests: StudentQuestRecord[] = [];
      let pointTransactions: PointTransactionRecord[] = [];

      if (identity.isDemo) {
        studentsList = INITIAL_STUDENTS.filter((s) => s.is_active);
        profilesList = INITIAL_PROFILES.map((p) => ({ id: p.id, full_name: p.full_name }));
        classesList = INITIAL_CLASSES.map((c) => ({ id: c.id, name: c.name }));
        badges = [...demoBadgesStore];
        studentBadges = [...demoStudentBadgesStore];
        quests = [...demoQuestsStore];
        studentQuests = [...demoStudentQuestsStore];
        pointTransactions = [...demoPointTransactionsStore];
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
          return;
        }
        const [stuRes, profRes, clsRes, badgeRes, sbRes, questRes, sqRes, ptRes] =
          await Promise.all([
            adminClient
              .from('students')
              .select('id, profile_id, class_id, guardian_id, is_active')
              .eq('is_active', true),
            adminClient.from('profiles').select('id, full_name'),
            adminClient.from('classes').select('id, name'),
            adminClient.from('badges').select('*').order('created_at', { ascending: false }),
            adminClient
              .from('student_badges')
              .select('*')
              .order('awarded_at', { ascending: false }),
            adminClient.from('quests').select('*').order('created_at', { ascending: false }),
            adminClient.from('student_quests').select('*'),
            adminClient
              .from('point_transactions')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(1000),
          ]);
        if (badgeRes.error) {
          res.status(500).json({ error: badgeRes.error.message });
          return;
        }
        studentsList = (stuRes.data || []) as typeof studentsList;
        profilesList = (profRes.data || []) as typeof profilesList;
        classesList = (clsRes.data || []) as typeof classesList;
        badges = (badgeRes.data || []) as GamificationBadge[];
        studentBadges = (sbRes.data || []) as StudentBadgeRecord[];
        quests = (questRes.data || []) as GamificationQuest[];
        studentQuests = (sqRes.data || []) as StudentQuestRecord[];
        pointTransactions = (ptRes.data || []) as PointTransactionRecord[];
      }

      const profileNameById = new Map(profilesList.map((p) => [p.id, p.full_name]));
      const classNameById = new Map(classesList.map((c) => [c.id, c.name]));

      // Determine accessible student IDs by role
      const ownStudent = studentsList.find((s) => s.profile_id === identity.userId) || null;
      const guardianChildren = studentsList.filter((s) => s.guardian_id === identity.userId);

      let targetStudentId: string | null = null;
      if (identity.role === 'siswa') {
        targetStudentId = ownStudent?.id || studentsList[0]?.id || null;
      } else if (identity.role === 'wali_murid') {
        if (
          requestedStudentId &&
          guardianChildren.some((c) => c.id === requestedStudentId)
        ) {
          targetStudentId = requestedStudentId;
        } else {
          targetStudentId = guardianChildren[0]?.id || null;
        }
      } else if (requestedStudentId && studentsList.some((s) => s.id === requestedStudentId)) {
        targetStudentId = requestedStudentId;
      }

      // Compute leaderboard across active students
      const pointsByStudent = new Map<string, number>();
      for (const tx of pointTransactions) {
        pointsByStudent.set(
          tx.student_id,
          (pointsByStudent.get(tx.student_id) || 0) + Number(tx.delta || 0)
        );
      }
      const badgeCountByStudent = new Map<string, number>();
      for (const sb of studentBadges) {
        badgeCountByStudent.set(sb.student_id, (badgeCountByStudent.get(sb.student_id) || 0) + 1);
      }
      const questCompletedByStudent = new Map<string, number>();
      for (const sq of studentQuests) {
        if (sq.completed_at) {
          questCompletedByStudent.set(
            sq.student_id,
            (questCompletedByStudent.get(sq.student_id) || 0) + 1
          );
        }
      }

      const rawLeaderboard = studentsList
        .map((stu) => ({
          student_id: stu.id,
          student_name: profileNameById.get(stu.profile_id) || 'Siswa',
          class_name: classNameById.get(stu.class_id) || '-',
          total_points: pointsByStudent.get(stu.id) || 0,
          badge_count: badgeCountByStudent.get(stu.id) || 0,
          completed_quests_count: questCompletedByStudent.get(stu.id) || 0,
        }))
        .sort(
          (a, b) =>
            b.total_points - a.total_points ||
            b.badge_count - a.badge_count ||
            a.student_name.localeCompare(b.student_name)
        );

      const leaderboard: GamificationLeaderboardEntry[] = rawLeaderboard.map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
      }));

      // Scope transactions / studentBadges / studentQuests for non-staff roles
      const scopedStudentIds =
        identity.role === 'siswa'
          ? new Set(targetStudentId ? [targetStudentId] : [])
          : identity.role === 'wali_murid'
          ? new Set(guardianChildren.map((c) => c.id))
          : targetStudentId
          ? new Set([targetStudentId])
          : null;

      const visibleStudentBadges = scopedStudentIds
        ? studentBadges.filter((sb) => scopedStudentIds.has(sb.student_id))
        : studentBadges;
      const visibleStudentQuests = scopedStudentIds
        ? studentQuests.filter((sq) => scopedStudentIds.has(sq.student_id))
        : studentQuests;
      const visiblePointTransactions = scopedStudentIds
        ? pointTransactions.filter((pt) => scopedStudentIds.has(pt.student_id))
        : pointTransactions.slice(0, 100);

      const childStudents = guardianChildren.map((c) => ({
        id: c.id,
        full_name: profileNameById.get(c.profile_id) || 'Anak',
        class_name: classNameById.get(c.class_id) || '-',
      }));

      res.json({
        data: {
          myStudentId: targetStudentId,
          childStudents,
          badges,
          studentBadges: visibleStudentBadges,
          quests,
          studentQuests: visibleStudentQuests,
          pointTransactions: visiblePointTransactions.sort((a, b) =>
            b.created_at.localeCompare(a.created_at)
          ),
          leaderboard,
        },
      });
    })
  );

  app.post(
    '/api/gamification/badges',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat badge.' });
        return;
      }

      const parsed = BadgeUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data badge tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const created: GamificationBadge = {
          id: crypto.randomUUID(),
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          icon: parsed.data.icon ?? 'Award',
          criteria: parsed.data.criteria,
          points: parsed.data.points,
          is_active: parsed.data.is_active,
          created_at: new Date().toISOString(),
        };
        demoBadgesStore.unshift(created);
        res.status(201).json({ data: created });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }

      const { data, error } = await adminClient
        .from('badges')
        .insert({
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          icon: parsed.data.icon ?? 'Award',
          criteria: parsed.data.criteria,
          points: parsed.data.points,
          is_active: parsed.data.is_active,
        })
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(201).json({ data });
    })
  );

  app.patch(
    '/api/gamification/badges/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat memperbarui badge.' });
        return;
      }

      const parsed = BadgeUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data pembaruan badge tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const idx = demoBadgesStore.findIndex((b) => b.id === req.params.id);
        if (idx === -1) {
          res.status(404).json({ error: 'Badge tidak ditemukan.' });
          return;
        }
        demoBadgesStore[idx] = {
          ...demoBadgesStore[idx],
          ...parsed.data,
          criteria: parsed.data.criteria ?? demoBadgesStore[idx].criteria,
        };
        res.json({ data: demoBadgesStore[idx] });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }

      const { data, error } = await adminClient
        .from('badges')
        .update(parsed.data)
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data });
    })
  );

  app.delete(
    '/api/gamification/badges/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat menghapus badge.' });
        return;
      }

      if (identity.isDemo) {
        const idx = demoBadgesStore.findIndex((b) => b.id === req.params.id);
        if (idx !== -1) demoBadgesStore.splice(idx, 1);
        res.json({ ok: true });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }
      const { error } = await adminClient.from('badges').delete().eq('id', req.params.id);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/gamification/quests',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat quest.' });
        return;
      }

      const parsed = QuestUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data quest tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const created: GamificationQuest = {
          id: crypto.randomUUID(),
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          criteria: parsed.data.criteria,
          reward_points: parsed.data.reward_points,
          starts_at: parsed.data.starts_at ?? null,
          ends_at: parsed.data.ends_at ?? null,
          is_active: parsed.data.is_active,
          created_at: new Date().toISOString(),
        };
        demoQuestsStore.unshift(created);
        res.status(201).json({ data: created });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }

      const { data, error } = await adminClient
        .from('quests')
        .insert({
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          criteria: parsed.data.criteria,
          reward_points: parsed.data.reward_points,
          starts_at: parsed.data.starts_at || null,
          ends_at: parsed.data.ends_at || null,
          is_active: parsed.data.is_active,
        })
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(201).json({ data });
    })
  );

  app.patch(
    '/api/gamification/quests/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat memperbarui quest.' });
        return;
      }

      const parsed = QuestUpsertSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data quest tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const idx = demoQuestsStore.findIndex((q) => q.id === req.params.id);
        if (idx === -1) {
          res.status(404).json({ error: 'Quest tidak ditemukan.' });
          return;
        }
        demoQuestsStore[idx] = {
          ...demoQuestsStore[idx],
          ...parsed.data,
          criteria: parsed.data.criteria ?? demoQuestsStore[idx].criteria,
        };
        res.json({ data: demoQuestsStore[idx] });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }

      const { data, error } = await adminClient
        .from('quests')
        .update(parsed.data)
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data });
    })
  );

  app.delete(
    '/api/gamification/quests/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya Super Admin yang dapat menghapus quest.' });
        return;
      }

      if (identity.isDemo) {
        const idx = demoQuestsStore.findIndex((q) => q.id === req.params.id);
        if (idx !== -1) demoQuestsStore.splice(idx, 1);
        res.json({ ok: true });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
        return;
      }
      const { error } = await adminClient.from('quests').delete().eq('id', req.params.id);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/gamification/evaluate',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const cronAuth = authorizeAdminOrCronSecret(req, identity);
      const isAuthorizedRole =
        cronAuth.authorized ||
        identity?.role === 'super_admin' ||
        identity?.role === 'kepala_sekolah';

      if (!identity && !cronAuth.authorized) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (!isAuthorizedRole) {
        res.status(403).json({
          error: 'Hanya Super Admin, Kepala Sekolah, atau scheduler yang dapat menjalankan evaluasi gamifikasi.',
        });
        return;
      }
      const evalRlKey = `gamification_eval:${identity?.userId || getClientIp(req) || 'cron'}`;
      if (!checkSlidingRateLimit(evalRlKey, 10, 60 * 60 * 1000)) {
        res.status(429).json({
          error: 'Batas evaluasi gamifikasi (maks 10 kali/jam) telah tercapai.',
        });
        return;
      }

      const isDemo = identity ? identity.isDemo : !isServerSupabaseConfigured();
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();

      let activeStudents: Array<{ id: string }> = [];
      let activeBadges: GamificationBadge[] = [];
      let existingStudentBadges: StudentBadgeRecord[] = [];
      let activeQuests: GamificationQuest[] = [];
      let existingStudentQuests: StudentQuestRecord[] = [];
      let sources: StudentEvalSources;

      if (isDemo) {
        activeStudents = INITIAL_STUDENTS.filter((s) => s.is_active).map((s) => ({ id: s.id }));
        activeBadges = demoBadgesStore.filter((b) => b.is_active);
        existingStudentBadges = [...demoStudentBadgesStore];
        activeQuests = demoQuestsStore.filter((q) => q.is_active);
        existingStudentQuests = [...demoStudentQuestsStore];
        sources = {
          attendances: INITIAL_ATTENDANCES,
          grades: INITIAL_GRADE_ENTRIES,
          loans: INITIAL_LIBRARY_LOANS,
          cbtAttempts: INITIAL_CBT_ATTEMPTS,
          submissions: INITIAL_ASSIGNMENT_SUBMISSIONS,
          records: INITIAL_STUDENT_RECORDS,
        };
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi server Supabase belum lengkap.' });
          return;
        }
        const cutoffMax = addDaysWIBIso(getTodayWIBIso(), -185);
        const [
          stuRes,
          badgeRes,
          sbRes,
          questRes,
          sqRes,
          attRes,
          gradeRes,
          loanRes,
          cbtRes,
          subRes,
          recRes,
        ] = await Promise.all([
          adminClient.from('students').select('id').eq('is_active', true),
          adminClient.from('badges').select('*').eq('is_active', true),
          adminClient.from('student_badges').select('*'),
          adminClient.from('quests').select('*').eq('is_active', true),
          adminClient.from('student_quests').select('*'),
          adminClient
            .from('attendances')
            .select('student_id, date, status')
            .gte('date', cutoffMax),
          adminClient.from('grade_entries').select('student_id, score, created_at'),
          adminClient
            .from('library_loans')
            .select('student_id, borrowed_at')
            .gte('borrowed_at', cutoffMax),
          adminClient
            .from('cbt_attempts')
            .select('student_id, submitted_at')
            .not('submitted_at', 'is', null),
          adminClient
            .from('assignment_submissions')
            .select('student_id, status, submitted_at')
            .eq('status', 'submitted'),
          adminClient
            .from('student_records')
            .select('student_id, record_type, occurred_at')
            .eq('record_type', 'prestasi'),
        ]);

        if (stuRes.error) {
          res.status(500).json({ error: stuRes.error.message });
          return;
        }

        activeStudents = (stuRes.data || []) as Array<{ id: string }>;
        activeBadges = (badgeRes.data || []) as GamificationBadge[];
        existingStudentBadges = (sbRes.data || []) as StudentBadgeRecord[];
        activeQuests = (questRes.data || []) as GamificationQuest[];
        existingStudentQuests = (sqRes.data || []) as StudentQuestRecord[];
        sources = {
          attendances: (attRes.data || []) as StudentEvalSources['attendances'],
          grades: (gradeRes.data || []) as StudentEvalSources['grades'],
          loans: (loanRes.data || []) as StudentEvalSources['loans'],
          cbtAttempts: (cbtRes.data || []) as StudentEvalSources['cbtAttempts'],
          submissions: (subRes.data || []) as StudentEvalSources['submissions'],
          records: (recRes.data || []) as StudentEvalSources['records'],
        };
      }

      const ownedBadgeSet = new Set(
        existingStudentBadges.map((sb) => `${sb.student_id}:${sb.badge_id}`)
      );
      const questByKey = new Map(
        existingStudentQuests.map((sq) => [`${sq.student_id}:${sq.quest_id}`, sq])
      );

      let awardedBadgesCount = 0;
      let completedQuestsCount = 0;
      let totalPointsAwarded = 0;

      const newBadgeRows: Array<{ student_id: string; badge_id: string; awarded_at: string }> = [];
      const newPointTxRows: Array<{
        student_id: string;
        delta: number;
        reason: string;
        reference_type: string;
        reference_id: string;
        created_at: string;
      }> = [];
      const questUpserts: Array<{
        student_id: string;
        quest_id: string;
        progress: number;
        completed_at: string | null;
      }> = [];

      for (const stu of activeStudents) {
        // 1) Evaluate Badges (rule-based)
        for (const badge of activeBadges) {
          const key = `${stu.id}:${badge.id}`;
          if (ownedBadgeSet.has(key)) continue;

          const target = Number(badge.criteria?.threshold ?? badge.criteria?.count ?? 1);
          const actual = computeStudentCriterionValue(
            stu.id,
            badge.criteria.type,
            badge.criteria.period,
            sources
          );
          if (actual >= target && target > 0) {
            ownedBadgeSet.add(key);
            awardedBadgesCount += 1;
            newBadgeRows.push({
              student_id: stu.id,
              badge_id: badge.id,
              awarded_at: nowIso,
            });
            if (badge.points > 0) {
              totalPointsAwarded += badge.points;
              newPointTxRows.push({
                student_id: stu.id,
                delta: badge.points,
                reason: `Meraih badge: ${badge.name}`,
                reference_type: 'badge',
                reference_id: badge.id,
                created_at: nowIso,
              });
            }
          }
        }

        // 2) Evaluate Quests (rule-based)
        for (const quest of activeQuests) {
          if (quest.starts_at && Date.parse(quest.starts_at) > nowMs) continue;
          if (quest.ends_at && Date.parse(quest.ends_at) < nowMs) continue;

          const key = `${stu.id}:${quest.id}`;
          const existingSq = questByKey.get(key);
          const target = Math.max(1, Number(quest.criteria?.count ?? quest.criteria?.threshold ?? 1));
          const actual = computeStudentCriterionValue(
            stu.id,
            quest.criteria.type,
            quest.criteria.period,
            sources
          );
          const cappedProgress = Math.min(target, Math.max(0, Math.floor(actual)));
          const isCompletedNow = actual >= target;

          if (existingSq?.completed_at) {
            continue;
          }

          if (
            !existingSq ||
            existingSq.progress !== cappedProgress ||
            isCompletedNow
          ) {
            const completedAt = isCompletedNow ? nowIso : null;
            questUpserts.push({
              student_id: stu.id,
              quest_id: quest.id,
              progress: cappedProgress,
              completed_at: completedAt,
            });
            if (isCompletedNow) {
              completedQuestsCount += 1;
              if (quest.reward_points > 0) {
                totalPointsAwarded += quest.reward_points;
                newPointTxRows.push({
                  student_id: stu.id,
                  delta: quest.reward_points,
                  reason: `Menyelesaikan quest: ${quest.name}`,
                  reference_type: 'quest',
                  reference_id: quest.id,
                  created_at: nowIso,
                });
              }
            }
          }
        }
      }

      if (isDemo) {
        for (const b of newBadgeRows) {
          demoStudentBadgesStore.unshift({
            id: crypto.randomUUID(),
            ...b,
          });
        }
        for (const qUp of questUpserts) {
          const idx = demoStudentQuestsStore.findIndex(
            (sq) => sq.student_id === qUp.student_id && sq.quest_id === qUp.quest_id
          );
          if (idx === -1) {
            demoStudentQuestsStore.unshift({
              id: crypto.randomUUID(),
              ...qUp,
            });
          } else {
            demoStudentQuestsStore[idx] = {
              ...demoStudentQuestsStore[idx],
              progress: qUp.progress,
              completed_at: qUp.completed_at,
            };
          }
        }
        for (const pt of newPointTxRows) {
          demoPointTransactionsStore.unshift({
            id: crypto.randomUUID(),
            ...pt,
          });
        }
      } else {
        const adminClient = createServerAdminClient()!;
        if (newBadgeRows.length > 0) {
          const { error } = await adminClient
            .from('student_badges')
            .upsert(newBadgeRows, { onConflict: 'student_id,badge_id', ignoreDuplicates: true });
          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }
        }
        if (questUpserts.length > 0) {
          const { error } = await adminClient
            .from('student_quests')
            .upsert(questUpserts, { onConflict: 'student_id,quest_id' });
          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }
        }
        if (newPointTxRows.length > 0) {
          const { error } = await adminClient.from('point_transactions').insert(newPointTxRows);
          if (error) {
            res.status(500).json({ error: error.message });
            return;
          }
        }
        await adminClient.from('audit_logs').insert({
          actor_id: identity?.userId || null,
          action: 'gamification_evaluate',
          entity: 'gamification',
          entity_id: null,
          metadata: {
            studentsEvaluated: activeStudents.length,
            awardedBadgesCount,
            completedQuestsCount,
            totalPointsAwarded,
          },
        });
      }

      res.json({
        data: {
          studentsEvaluated: activeStudents.length,
          awardedBadgesCount,
          completedQuestsCount,
          totalPointsAwarded,
          evaluatedAt: nowIso,
        },
      });
    })
  );

  // ==========================================================================
  // MODUL 8 — STUDENT WELLBEING TRACKER (PRIVACY-FIRST)
  // ==========================================================================
  const WellbeingCheckinSchema = z.object({
    mood: z.number().int().min(1).max(5),
    stress: z.number().int().min(1).max(5),
    sleep_hours: z.number().min(0).max(24),
    notes: z.string().trim().max(500).nullable().optional(),
    checkin_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    is_private: z.boolean().optional(),
  });

  function computeWellbeingStreak(checkins: Array<{ checkin_date: string }>): number {
    if (checkins.length === 0) return 0;
    const dates = new Set(checkins.map((c) => c.checkin_date.slice(0, 10)));
    const today = getTodayWIBIso();
    let cursor = dates.has(today) ? today : addDaysWIBIso(today, -1);
    if (!dates.has(cursor)) return 0;
    let streak = 0;
    while (dates.has(cursor) && streak < 366) {
      streak += 1;
      cursor = addDaysWIBIso(cursor, -1);
    }
    return streak;
  }

  function computeWellbeingAnalytics(params: {
    checkins: WellbeingCheckin[];
    students: Array<{ id: string; profile_id: string; class_id: string }>;
    classes: Array<{ id: string; name: string }>;
    filterClassId?: string | null;
    days: number;
  }): {
    overall: {
      totalCheckins: number;
      avgMood: number;
      avgStress: number;
      avgSleepHours: number;
      sharedCount: number;
    };
    classAggregates: WellbeingClassAggregate[];
    dailyTrend: WellbeingDailyPoint[];
    anomalies: WellbeingAnomalyAlert[];
  } {
    const today = getTodayWIBIso();
    const cutoff = addDaysWIBIso(today, -(params.days - 1));
    const studentMap = new Map(params.students.map((s) => [s.id, s]));
    const classMap = new Map(params.classes.map((c) => [c.id, c.name]));

    const inWindow = params.checkins.filter((c) => {
      if (c.checkin_date < cutoff) return false;
      if (params.filterClassId && params.filterClassId !== 'all') {
        const stu = studentMap.get(c.student_id);
        if (!stu || stu.class_id !== params.filterClassId) return false;
      }
      return true;
    });

    const total = inWindow.length;
    const round1 = (n: number) => Math.round(n * 10) / 10;
    const overall = {
      totalCheckins: total,
      avgMood:
        total > 0 ? round1(inWindow.reduce((s, c) => s + Number(c.mood), 0) / total) : 0,
      avgStress:
        total > 0 ? round1(inWindow.reduce((s, c) => s + Number(c.stress), 0) / total) : 0,
      avgSleepHours:
        total > 0
          ? round1(inWindow.reduce((s, c) => s + Number(c.sleep_hours), 0) / total)
          : 0,
      sharedCount: inWindow.filter((c) => !c.is_private).length,
    };

    // Per-class aggregates (strictly anonymized)
    const byClass = new Map<string, WellbeingCheckin[]>();
    for (const c of inWindow) {
      const stu = studentMap.get(c.student_id);
      if (!stu) continue;
      const list = byClass.get(stu.class_id) || [];
      list.push(c);
      byClass.set(stu.class_id, list);
    }

    const classAggregates: WellbeingClassAggregate[] = [];
    for (const [classId, rows] of byClass.entries()) {
      const cnt = rows.length;
      classAggregates.push({
        class_id: classId,
        class_name: classMap.get(classId) || 'Kelas',
        checkin_count: cnt,
        avg_mood: round1(rows.reduce((s, r) => s + Number(r.mood), 0) / cnt),
        avg_stress: round1(rows.reduce((s, r) => s + Number(r.stress), 0) / cnt),
        avg_sleep_hours: round1(rows.reduce((s, r) => s + Number(r.sleep_hours), 0) / cnt),
      });
    }
    classAggregates.sort((a, b) => a.avg_mood - b.avg_mood);

    // Daily trend
    const dailyMap = new Map<string, WellbeingCheckin[]>();
    for (const c of inWindow) {
      const d = c.checkin_date.slice(0, 10);
      const list = dailyMap.get(d) || [];
      list.push(c);
      dailyMap.set(d, list);
    }
    const dailyTrend: WellbeingDailyPoint[] = [];
    for (let i = params.days - 1; i >= 0; i -= 1) {
      const d = addDaysWIBIso(today, -i);
      const rows = dailyMap.get(d) || [];
      if (rows.length === 0) continue;
      const cnt = rows.length;
      dailyTrend.push({
        date: d,
        label: d.slice(5),
        avg_mood: round1(rows.reduce((s, r) => s + Number(r.mood), 0) / cnt),
        avg_stress: round1(rows.reduce((s, r) => s + Number(r.stress), 0) / cnt),
        avg_sleep_hours: round1(rows.reduce((s, r) => s + Number(r.sleep_hours), 0) / cnt),
        checkin_count: cnt,
      });
    }

    // Non-AI rule-based proactive anomaly detection per class (recent 7d vs prior baseline)
    const recentCutoff = addDaysWIBIso(today, -6);
    const anomalies: WellbeingAnomalyAlert[] = [];
    for (const [classId, rows] of byClass.entries()) {
      const className = classMap.get(classId) || 'Kelas';
      const recent = rows.filter((r) => r.checkin_date >= recentCutoff);
      const prior = rows.filter((r) => r.checkin_date < recentCutoff);
      if (recent.length === 0) continue;

      const recentMood = round1(
        recent.reduce((s, r) => s + Number(r.mood), 0) / recent.length
      );
      const recentStress = round1(
        recent.reduce((s, r) => s + Number(r.stress), 0) / recent.length
      );
      const recentSleep = round1(
        recent.reduce((s, r) => s + Number(r.sleep_hours), 0) / recent.length
      );
      const priorMood =
        prior.length > 0
          ? round1(prior.reduce((s, r) => s + Number(r.mood), 0) / prior.length)
          : null;
      const moodDrop = priorMood !== null ? round1(priorMood - recentMood) : 0;

      if (moodDrop >= 0.8 || recentMood <= 2.7 || recentStress >= 3.8 || recentSleep < 6.0) {
        const reasons: string[] = [];
        if (moodDrop >= 0.8 && priorMood !== null) {
          reasons.push(`penurunan mood ${moodDrop} poin (${priorMood} -> ${recentMood}/5)`);
        } else if (recentMood <= 2.7) {
          reasons.push(`rata-rata mood rendah (${recentMood}/5)`);
        }
        if (recentStress >= 3.8) {
          reasons.push(`tingkat stres tinggi (${recentStress}/5)`);
        }
        if (recentSleep < 6.0) {
          reasons.push(`durasi tidur kurang (${recentSleep} jam)`);
        }
        const high = recentMood <= 2.3 || recentStress >= 4.2 || moodDrop >= 1.2;
        anomalies.push({
          class_id: classId,
          class_name: className,
          severity: high ? 'high' : 'warning',
          title: `Indikasi Tekanan Wellbeing di ${className}`,
          detail: `Dalam 7 hari terakhir terdeteksi ${reasons.join(', ')} (${recent.length} check-in agregat).`,
          recommendation:
            'Jadwalkan sesi konseling klasikal / psikoedukasi manajemen stres tanpa menargetkan individu yang memilih privasi.',
        });
      }
    }

    return { overall, classAggregates, dailyTrend, anomalies };
  }

  app.get(
    '/api/wellbeing/my',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'siswa') {
        res.status(403).json({ error: 'Menu check-in pribadi hanya tersedia untuk akun Siswa.' });
        return;
      }

      const today = getTodayWIBIso();
      let studentId: string | null = null;
      let checkins: WellbeingCheckin[] = [];

      if (identity.isDemo) {
        const stu =
          INITIAL_STUDENTS.find((s) => s.profile_id === identity.userId) || INITIAL_STUDENTS[0];
        studentId = stu.id;
        checkins = demoWellbeingCheckinsStore
          .filter((c) => c.student_id === studentId)
          .sort((a, b) => b.checkin_date.localeCompare(a.checkin_date));
      } else {
        const userClient = createServerUserClient(identity.accessToken || '');
        if (!userClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const { data: stu } = await userClient
          .from('students')
          .select('id')
          .eq('profile_id', identity.userId)
          .maybeSingle();
        if (!stu) {
          res.status(404).json({ error: 'Profil siswa tidak ditemukan.' });
          return;
        }
        studentId = stu.id;
        const { data, error } = await userClient
          .from('wellbeing_checkins')
          .select('*')
          .eq('student_id', studentId)
          .order('checkin_date', { ascending: false })
          .limit(60);
        if (error) {
          // PGRST205 / schema cache: table may not be cached yet; show empty state
          if (error.message && (error.message.includes('PGRST205') || error.message.includes('schema cache'))) {
            checkins = [] as WellbeingCheckin[];
          } else {
            res.status(500).json({ error: error.message });
            return;
          }
        }
        checkins = (data || []) as WellbeingCheckin[];
      }

      const last30Cutoff = addDaysWIBIso(today, -29);
      const last30 = checkins.filter((c) => c.checkin_date >= last30Cutoff);
      const round1 = (n: number) => Math.round(n * 10) / 10;
      const avg30d = {
        count: last30.length,
        avgMood:
          last30.length > 0
            ? round1(last30.reduce((s, c) => s + Number(c.mood), 0) / last30.length)
            : 0,
        avgStress:
          last30.length > 0
            ? round1(last30.reduce((s, c) => s + Number(c.stress), 0) / last30.length)
            : 0,
        avgSleepHours:
          last30.length > 0
            ? round1(last30.reduce((s, c) => s + Number(c.sleep_hours), 0) / last30.length)
            : 0,
      };

      res.json({
        data: {
          studentId,
          today,
          todayCheckin: checkins.find((c) => c.checkin_date === today) || null,
          streak: computeWellbeingStreak(checkins),
          avg30d,
          checkins,
        },
      });
    })
  );

  app.post(
    '/api/wellbeing/checkin',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'siswa') {
        res.status(403).json({ error: 'Hanya Siswa yang dapat mengisi check-in wellbeing.' });
        return;
      }

      const parsed = WellbeingCheckinSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || 'Data check-in wellbeing tidak valid.' });
        return;
      }

      const today = getTodayWIBIso();
      const targetDate = parsed.data.checkin_date || today;
      if (targetDate > today) {
        res.status(400).json({ error: 'Tanggal check-in tidak boleh melewati hari ini.' });
        return;
      }

      // STRICT PRIVACY DEFAULT: Always private unless explicitly opted in (is_private === false)
      const isPrivate = parsed.data.is_private === false ? false : true;
      const cleanNotes = parsed.data.notes?.trim() ? parsed.data.notes.trim() : null;

      if (identity.isDemo) {
        const stu =
          INITIAL_STUDENTS.find((s) => s.profile_id === identity.userId) || INITIAL_STUDENTS[0];
        const existingIdx = demoWellbeingCheckinsStore.findIndex(
          (c) => c.student_id === stu.id && c.checkin_date === targetDate
        );
        if (existingIdx !== -1) {
          demoWellbeingCheckinsStore[existingIdx] = {
            ...demoWellbeingCheckinsStore[existingIdx],
            mood: parsed.data.mood,
            stress: parsed.data.stress,
            sleep_hours: parsed.data.sleep_hours,
            notes: cleanNotes,
            is_private: isPrivate,
          };
          res.json({ data: demoWellbeingCheckinsStore[existingIdx] });
          return;
        }
        const created: WellbeingCheckin = {
          id: crypto.randomUUID(),
          student_id: stu.id,
          checkin_date: targetDate,
          mood: parsed.data.mood,
          stress: parsed.data.stress,
          sleep_hours: parsed.data.sleep_hours,
          notes: cleanNotes,
          is_private: isPrivate,
          created_at: new Date().toISOString(),
        };
        demoWellbeingCheckinsStore.unshift(created);
        res.status(201).json({ data: created });
        return;
      }

      const userClient = createServerUserClient(identity.accessToken || '');
      if (!userClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: stu } = await userClient
        .from('students')
        .select('id')
        .eq('profile_id', identity.userId)
        .maybeSingle();
      if (!stu) {
        res.status(404).json({ error: 'Profil siswa tidak ditemukan.' });
        return;
      }

      const { data, error } = await userClient
        .from('wellbeing_checkins')
        .upsert(
          {
            student_id: stu.id,
            checkin_date: targetDate,
            mood: parsed.data.mood,
            stress: parsed.data.stress,
            sleep_hours: parsed.data.sleep_hours,
            notes: cleanNotes,
            is_private: isPrivate,
          },
          { onConflict: 'student_id,checkin_date' }
        )
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(201).json({ data });
    })
  );

  app.patch(
    '/api/wellbeing/checkin/:id/share',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'siswa') {
        res.status(403).json({ error: 'Hanya pemilik data siswa yang dapat mengatur privasi check-in.' });
        return;
      }
      const parsed = z.object({ is_private: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Nilai is_private wajib berupa boolean.' });
        return;
      }

      if (identity.isDemo) {
        const stu =
          INITIAL_STUDENTS.find((s) => s.profile_id === identity.userId) || INITIAL_STUDENTS[0];
        const idx = demoWellbeingCheckinsStore.findIndex(
          (c) => c.id === req.params.id && c.student_id === stu.id
        );
        if (idx === -1) {
          res.status(404).json({ error: 'Catatan check-in tidak ditemukan.' });
          return;
        }
        demoWellbeingCheckinsStore[idx] = {
          ...demoWellbeingCheckinsStore[idx],
          is_private: parsed.data.is_private,
        };
        res.json({ data: demoWellbeingCheckinsStore[idx] });
        return;
      }

      const userClient = createServerUserClient(identity.accessToken || '');
      if (!userClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: stu } = await userClient
        .from('students')
        .select('id')
        .eq('profile_id', identity.userId)
        .maybeSingle();
      if (!stu) {
        res.status(404).json({ error: 'Profil siswa tidak ditemukan.' });
        return;
      }

      const { data, error } = await userClient
        .from('wellbeing_checkins')
        .update({ is_private: parsed.data.is_private })
        .eq('id', req.params.id)
        .eq('student_id', stu.id)
        .select('*')
        .single();

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ data });
    })
  );

  app.get(
    '/api/wellbeing/bk',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      // STRICT PRIVACY: Only guru_bk may inspect BK wellbeing dashboard & shared notes
      if (identity.role !== 'guru_bk') {
        res.status(403).json({
          error: 'Akses ditolak. Hanya Guru BK yang dapat mengakses pemantauan wellbeing konseling.',
        });
        return;
      }

      const daysRaw = Number(req.query.days || 30);
      const days = Number.isFinite(daysRaw) ? Math.max(7, Math.min(90, Math.floor(daysRaw))) : 30;
      const filterClassId =
        typeof req.query.class_id === 'string' && req.query.class_id.trim()
          ? req.query.class_id.trim()
          : 'all';

      let checkins: WellbeingCheckin[] = [];
      let students: Array<{ id: string; profile_id: string; class_id: string }> = [];
      let profiles: Array<{ id: string; full_name: string }> = [];
      let classes: Array<{ id: string; name: string }> = [];

      if (identity.isDemo) {
        checkins = [...demoWellbeingCheckinsStore];
        students = INITIAL_STUDENTS;
        profiles = INITIAL_PROFILES.map((p) => ({ id: p.id, full_name: p.full_name }));
        classes = INITIAL_CLASSES.map((c) => ({ id: c.id, name: c.name }));
      } else {
        const adminClient = createServerAdminClient();
        const userClient = createServerUserClient(identity.accessToken || '');
        if (!adminClient || !userClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const cutoff = addDaysWIBIso(getTodayWIBIso(), -(days - 1));
        const [wbAggRes, sharedRes, stuRes, profRes, clsRes] = await Promise.all([
          // Read only non-PII numeric fields for aggregate computation
          adminClient
            .from('wellbeing_checkins')
            .select('id, student_id, checkin_date, mood, stress, sleep_hours, is_private, created_at')
            .gte('checkin_date', cutoff),
          // RLS-enforced query for explicitly shared notes (is_private = false)
          userClient
            .from('wellbeing_checkins')
            .select('*')
            .eq('is_private', false)
            .gte('checkin_date', cutoff)
            .order('checkin_date', { ascending: false })
            .limit(100),
          adminClient.from('students').select('id, profile_id, class_id').eq('is_active', true),
          adminClient.from('profiles').select('id, full_name'),
          adminClient.from('classes').select('id, name'),
        ]);

        if (wbAggRes.error) {
          res.status(500).json({ error: wbAggRes.error.message });
          return;
        }

        const sharedById = new Map(
          ((sharedRes.data || []) as WellbeingCheckin[]).map((s) => [s.id, s])
        );
        // Never carry private notes across
        checkins = ((wbAggRes.data || []) as Array<Omit<WellbeingCheckin, 'notes'>>).map(
          (row) => ({
            ...row,
            notes: !row.is_private ? sharedById.get(row.id)?.notes ?? null : null,
          })
        );
        students = (stuRes.data || []) as typeof students;
        profiles = (profRes.data || []) as typeof profiles;
        classes = (clsRes.data || []) as typeof classes;
      }

      const analytics = computeWellbeingAnalytics({
        checkins,
        students,
        classes,
        filterClassId,
        days,
      });

      const studentMap = new Map(students.map((s) => [s.id, s]));
      const profileMap = new Map(profiles.map((p) => [p.id, p.full_name]));
      const classMap = new Map(classes.map((c) => [c.id, c.name]));

      const cutoff = addDaysWIBIso(getTodayWIBIso(), -(days - 1));
      const sharedCheckins = checkins
        .filter((c) => !c.is_private && c.checkin_date >= cutoff)
        .filter((c) => {
          if (filterClassId === 'all') return true;
          return studentMap.get(c.student_id)?.class_id === filterClassId;
        })
        .sort((a, b) => b.checkin_date.localeCompare(a.checkin_date))
        .map((c) => {
          const stu = studentMap.get(c.student_id);
          return {
            id: c.id,
            checkin_date: c.checkin_date,
            mood: c.mood,
            stress: c.stress,
            sleep_hours: c.sleep_hours,
            notes: c.notes,
            student_name: stu ? profileMap.get(stu.profile_id) || 'Siswa' : 'Siswa',
            class_id: stu?.class_id || '',
            class_name: stu ? classMap.get(stu.class_id) || '-' : '-',
          };
        });

      res.json({
        data: {
          days,
          filterClassId,
          classes,
          overall: analytics.overall,
          classAggregates: analytics.classAggregates,
          dailyTrend: analytics.dailyTrend,
          anomalies: analytics.anomalies,
          sharedCheckins,
        },
      });
    })
  );

  app.post(
    '/api/wellbeing/bk/ai-insight',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (identity.role !== 'guru_bk' && identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error: 'Hanya Guru BK atau Kepala Sekolah yang dapat menghasilkan insight wellbeing.',
        });
        return;
      }

      if (!checkSlidingRateLimit(`wellbeing_ai:${identity.userId}`, 5, 60_000)) {
        res.status(429).json({ error: 'Terlalu banyak permintaan insight wellbeing. Coba lagi sebentar.' });
        return;
      }
      const dailyKey = `${identity.userId}:${getTodayWIBIso()}`;
      const usedToday = wellbeingAiDailyQuotaMap.get(dailyKey) || 0;
      if (usedToday >= 10) {
        res.status(429).json({
          error: 'Batas harian (10x/hari) Generate Insight Wellbeing telah tercapai.',
        });
        return;
      }
      wellbeingAiDailyQuotaMap.set(dailyKey, usedToday + 1);

      const daysRaw = Number(req.body?.days || 30);
      const days = Number.isFinite(daysRaw) ? Math.max(7, Math.min(90, Math.floor(daysRaw))) : 30;

      let checkins: WellbeingCheckin[] = [];
      let students: Array<{ id: string; profile_id: string; class_id: string }> = [];
      let classes: Array<{ id: string; name: string }> = [];

      if (identity.isDemo) {
        checkins = [...demoWellbeingCheckinsStore];
        students = INITIAL_STUDENTS;
        classes = INITIAL_CLASSES.map((c) => ({ id: c.id, name: c.name }));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const cutoff = addDaysWIBIso(getTodayWIBIso(), -(days - 1));
        const [wbRes, stuRes, clsRes] = await Promise.all([
          adminClient
            .from('wellbeing_checkins')
            .select('id, student_id, checkin_date, mood, stress, sleep_hours, is_private, created_at')
            .gte('checkin_date', cutoff),
          adminClient.from('students').select('id, profile_id, class_id').eq('is_active', true),
          adminClient.from('classes').select('id, name'),
        ]);
        checkins = ((wbRes.data || []) as Array<Omit<WellbeingCheckin, 'notes'>>).map((r) => ({
          ...r,
          notes: null,
        }));
        students = (stuRes.data || []) as typeof students;
        classes = (clsRes.data || []) as typeof classes;
      }

      const analytics = computeWellbeingAnalytics({
        checkins,
        students,
        classes,
        days,
      });

      const classAggMap = new Map(analytics.classAggregates.map((c) => [c.class_id, c]));
      const result = await generateWellbeingInsight({
        periodDays: days,
        totalCheckins: analytics.overall.totalCheckins,
        avgMood: analytics.overall.avgMood,
        avgStress: analytics.overall.avgStress,
        avgSleepHours: analytics.overall.avgSleepHours,
        anomalyClasses: analytics.anomalies.map((a) => {
          const agg = classAggMap.get(a.class_id);
          return {
            class_name: a.class_name,
            avg_mood: agg?.avg_mood ?? 0,
            avg_stress: agg?.avg_stress ?? 0,
            reason: a.detail,
          };
        }),
      });

      recordAiUsageMetric('wellbeing_insight', result.ai_fallback_used);
      res.json({
        data: {
          insight: result.insight,
          ai_fallback_used: result.ai_fallback_used,
          remainingDailyQuota: Math.max(0, 10 - (usedToday + 1)),
        },
      });
    })
  );

  app.get(
    '/api/wellbeing/executive',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      // STRICT PRIVACY: Only Kepala Sekolah & Super Admin (NEVER returns individual check-ins/PII/notes)
      if (identity.role !== 'kepala_sekolah' && identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Akses ditolak. Endpoint ini khusus ringkasan agregat eksekutif sekolah.',
        });
        return;
      }

      const daysRaw = Number(req.query.days || 30);
      const days = Number.isFinite(daysRaw) ? Math.max(7, Math.min(90, Math.floor(daysRaw))) : 30;

      let checkins: WellbeingCheckin[] = [];
      let students: Array<{ id: string; profile_id: string; class_id: string }> = [];
      let classes: Array<{ id: string; name: string }> = [];

      if (identity.isDemo) {
        checkins = demoWellbeingCheckinsStore.map((c) => ({ ...c, notes: null }));
        students = INITIAL_STUDENTS;
        classes = INITIAL_CLASSES.map((c) => ({ id: c.id, name: c.name }));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const cutoff = addDaysWIBIso(getTodayWIBIso(), -(days - 1));
        const [wbRes, stuRes, clsRes] = await Promise.all([
          // Only fetch numeric aggregate metrics + class mapping, never notes
          adminClient
            .from('wellbeing_checkins')
            .select('id, student_id, checkin_date, mood, stress, sleep_hours, is_private, created_at')
            .gte('checkin_date', cutoff),
          adminClient.from('students').select('id, profile_id, class_id').eq('is_active', true),
          adminClient.from('classes').select('id, name'),
        ]);
        if (wbRes.error) {
          res.status(500).json({ error: wbRes.error.message });
          return;
        }
        checkins = ((wbRes.data || []) as Array<Omit<WellbeingCheckin, 'notes'>>).map((r) => ({
          ...r,
          notes: null,
        }));
        students = (stuRes.data || []) as typeof students;
        classes = (clsRes.data || []) as typeof classes;
      }

      const analytics = computeWellbeingAnalytics({
        checkins,
        students,
        classes,
        days,
      });

      res.json({
        data: {
          days,
          overall: analytics.overall,
          classAggregates: analytics.classAggregates,
          dailyTrend: analytics.dailyTrend,
          anomalyCount: analytics.anomalies.length,
          anomalies: analytics.anomalies,
        },
      });
    })
  );

  // ==========================================================================
  // MODUL 9 — BUDGET & EXPENSE MANAGEMENT (super_admin & kepala_sekolah)
  // ==========================================================================
  const BudgetCategoryCreateSchema = z.object({
    name: z.string().trim().min(2).max(100),
    parent_id: z.string().uuid().nullable().optional(),
    is_active: z.boolean().optional(),
  });

  const BudgetCategoryPatchSchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    parent_id: z.string().uuid().nullable().optional(),
    is_active: z.boolean().optional(),
  });

  const BudgetUpsertSchema = z.object({
    category_id: z.string().min(1),
    fiscal_year: z.string().trim().min(4).max(20),
    period_month: z.number().int().min(1).max(12).nullable().optional(),
    planned_amount: z.number().min(0).max(1000000000000),
    notes: z.string().trim().max(500).nullable().optional(),
  });

  const ExpenseCreateSchema = z.object({
    category_id: z.string().min(1),
    fiscal_year: z.string().trim().min(4).max(20),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.number().positive().max(1000000000000),
    description: z.string().trim().min(3).max(500),
    vendor: z.string().trim().max(120).nullable().optional(),
    receipt_key: z.string().trim().max(512).nullable().optional(),
    procurement_request_id: z.string().min(1).nullable().optional(),
  });

  const ExpenseReviewSchema = z.object({
    decision: z.enum(['approve', 'reject']),
    rejection_reason: z.string().trim().max(500).optional(),
  });

  const ExpenseMarkPaidSchema = z.object({
    transfer_proof_key: z.string().trim().max(512).nullable().optional(),
  });

  function isBudgetExecRole(role: UserRole): boolean {
    return role === 'super_admin' || role === 'kepala_sekolah';
  }

  app.get(
    '/api/budget/overview',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (!isBudgetExecRole(identity.role)) {
        res.status(403).json({
          error: 'Akses ditolak. Modul anggaran hanya untuk Super Admin / TU dan Kepala Sekolah.',
        });
        return;
      }

      const fiscalYear =
        typeof req.query.fiscal_year === 'string' && req.query.fiscal_year.trim()
          ? req.query.fiscal_year.trim()
          : '2026/2027';
      const categoryFilter =
        typeof req.query.category_id === 'string' && req.query.category_id.trim()
          ? req.query.category_id.trim()
          : 'all';
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status.trim()
          ? req.query.status.trim()
          : 'all';

      let categories: BudgetCategoryRecord[] = [];
      let budgets: BudgetRecord[] = [];
      let expenses: ExpenseRecord[] = [];
      let profiles: Array<{ id: string; full_name: string }> = [];
      let procurementCandidates: ProcurementReceivedCandidate[] = [];

      if (identity.isDemo) {
        categories = demoBudgetCategoriesStore.map((c) => ({ ...c }));
        budgets = demoBudgetsStore.map((b) => ({ ...b }));
        expenses = demoExpensesStore.map((e) => ({ ...e }));
        profiles = INITIAL_PROFILES.map((p) => ({ id: p.id, full_name: p.full_name }));
        procurementCandidates = demoProcurementReceivedStore.map((pr) => ({ ...pr }));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const [catRes, budRes, expRes, profRes] = await Promise.all([
          adminClient.from('budget_categories').select('*').order('name', { ascending: true }),
          adminClient.from('budgets').select('*').order('created_at', { ascending: false }),
          adminClient.from('expenses').select('*').order('expense_date', { ascending: false }),
          adminClient.from('profiles').select('id, full_name'),
        ]);
        if (catRes.error) {
          res.status(500).json({ error: catRes.error.message });
          return;
        }
        if (budRes.error) {
          res.status(500).json({ error: budRes.error.message });
          return;
        }
        if (expRes.error) {
          res.status(500).json({ error: expRes.error.message });
          return;
        }

        categories = (catRes.data || []) as BudgetCategoryRecord[];
        budgets = ((budRes.data || []) as Array<Record<string, unknown>>).map((b) => ({
          id: String(b.id),
          category_id: String(b.category_id),
          fiscal_year: String(b.fiscal_year),
          period_month: b.period_month === null ? null : Number(b.period_month),
          planned_amount: Number(b.planned_amount || 0),
          notes: typeof b.notes === 'string' ? b.notes : null,
          created_by: String(b.created_by),
          created_at: String(b.created_at),
        }));
        expenses = ((expRes.data || []) as Array<Record<string, unknown>>).map((e) => ({
          id: String(e.id),
          category_id: String(e.category_id),
          fiscal_year: String(e.fiscal_year),
          expense_date: String(e.expense_date),
          amount: Number(e.amount || 0),
          description: String(e.description),
          vendor: typeof e.vendor === 'string' ? e.vendor : null,
          receipt_key: typeof e.receipt_key === 'string' ? e.receipt_key : null,
          transfer_proof_key:
            typeof e.transfer_proof_key === 'string' ? e.transfer_proof_key : null,
          procurement_request_id:
            typeof e.procurement_request_id === 'string' ? e.procurement_request_id : null,
          status: String(e.status) as ExpenseStatus,
          approved_by: typeof e.approved_by === 'string' ? e.approved_by : null,
          approved_at: typeof e.approved_at === 'string' ? e.approved_at : null,
          rejection_reason: typeof e.rejection_reason === 'string' ? e.rejection_reason : null,
          created_by: String(e.created_by),
          created_at: String(e.created_at),
        }));
        profiles = (profRes.data || []) as Array<{ id: string; full_name: string }>;

        // Opportunistic lookup for procurement_requests if present in external/earlier Supabase
        const procRes = await adminClient
          .from('procurement_requests')
          .select('id, item_name, vendor, total_amount, received_at, updated_at, created_at')
          .eq('status', 'received')
          .limit(30);
        if (!procRes.error && Array.isArray(procRes.data)) {
          const linkedMap = new Map<string, string>();
          for (const ex of expenses) {
            if (ex.procurement_request_id && ex.status !== 'rejected') {
              linkedMap.set(ex.procurement_request_id, ex.id);
            }
          }
          procurementCandidates = procRes.data.map((pr: Record<string, unknown>) => ({
            id: String(pr.id),
            item_name: String(pr.item_name || pr.title || 'Pengadaan Sarpras'),
            vendor: typeof pr.vendor === 'string' ? pr.vendor : null,
            total_amount: Number(pr.total_amount || pr.estimated_cost || 0),
            received_at: String(pr.received_at || pr.updated_at || pr.created_at || getTodayWIBIso()),
            linked_expense_id: linkedMap.get(String(pr.id)) || null,
          }));
        }
      }

      const categoryMap = new Map(categories.map((c) => [c.id, c]));
      const profileMap = new Map(profiles.map((p) => [p.id, p.full_name]));

      const yearBudgets = budgets.filter((b) =>
        fiscalYear === 'all' ? true : b.fiscal_year === fiscalYear
      );
      const yearExpenses = expenses.filter((e) =>
        fiscalYear === 'all' ? true : e.fiscal_year === fiscalYear
      );

      const childIdsByParent = new Map<string, string[]>();
      for (const c of categories) {
        if (c.parent_id) {
          const arr = childIdsByParent.get(c.parent_id) || [];
          arr.push(c.id);
          childIdsByParent.set(c.parent_id, arr);
        }
      }

      const matchesCategoryFilter = (catId: string): boolean => {
        if (categoryFilter === 'all') return true;
        if (catId === categoryFilter) return true;
        const children = childIdsByParent.get(categoryFilter) || [];
        return children.includes(catId);
      };

      const scopedBudgets = yearBudgets.filter((b) => matchesCategoryFilter(b.category_id));
      const scopedExpensesForSummary = yearExpenses.filter((e) =>
        matchesCategoryFilter(e.category_id)
      );

      const totalPlanned = scopedBudgets.reduce((s, b) => s + Number(b.planned_amount || 0), 0);
      const totalRealized = scopedExpensesForSummary
        .filter((e) => e.status === 'approved' || e.status === 'paid')
        .reduce((s, e) => s + Number(e.amount || 0), 0);
      const totalPaid = scopedExpensesForSummary
        .filter((e) => e.status === 'paid')
        .reduce((s, e) => s + Number(e.amount || 0), 0);
      const totalPending = scopedExpensesForSummary
        .filter((e) => e.status === 'pending')
        .reduce((s, e) => s + Number(e.amount || 0), 0);

      const filteredExpenses = scopedExpensesForSummary
        .filter((e) => (statusFilter === 'all' ? true : e.status === statusFilter))
        .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
        .map((e) => {
          const cat = categoryMap.get(e.category_id);
          const parentCat = cat?.parent_id ? categoryMap.get(cat.parent_id) : null;
          return {
            ...e,
            category_name: cat ? (parentCat ? `${parentCat.name} / ${cat.name}` : cat.name) : 'Kategori',
            created_by_name: profileMap.get(e.created_by) || 'TU',
            approved_by_name: e.approved_by ? profileMap.get(e.approved_by) || 'Kepala Sekolah' : null,
          };
        });

      const categoryBreakdown = categories
        .filter((c) => c.is_active)
        .map((cat) => {
          const relevantIds = new Set([cat.id, ...(childIdsByParent.get(cat.id) || [])]);
          const planned = yearBudgets
            .filter((b) =>
              cat.parent_id === null ? relevantIds.has(b.category_id) : b.category_id === cat.id
            )
            .reduce((s, b) => s + Number(b.planned_amount || 0), 0);
          const realized = yearExpenses
            .filter(
              (e) =>
                (cat.parent_id === null
                  ? relevantIds.has(e.category_id)
                  : e.category_id === cat.id) &&
                (e.status === 'approved' || e.status === 'paid')
            )
            .reduce((s, e) => s + Number(e.amount || 0), 0);
          const pending = yearExpenses
            .filter(
              (e) =>
                (cat.parent_id === null
                  ? relevantIds.has(e.category_id)
                  : e.category_id === cat.id) && e.status === 'pending'
            )
            .reduce((s, e) => s + Number(e.amount || 0), 0);
          return {
            category_id: cat.id,
            category_name: cat.name,
            parent_id: cat.parent_id,
            planned,
            realized,
            pending,
            remaining: planned - realized,
          };
        })
        .filter((row) => row.planned > 0 || row.realized > 0 || row.pending > 0);

      const yearSet = new Set<string>(['2025/2026', '2026/2027', '2027/2028']);
      for (const b of budgets) yearSet.add(b.fiscal_year);
      for (const e of expenses) yearSet.add(e.fiscal_year);

      res.json({
        data: {
          fiscalYear,
          availableFiscalYears: Array.from(yearSet).sort(),
          categories,
          budgets: scopedBudgets.map((b) => ({
            ...b,
            category_name: categoryMap.get(b.category_id)?.name || 'Kategori',
          })),
          expenses: filteredExpenses,
          summary: {
            totalPlanned,
            totalRealized,
            totalPaid,
            totalPending,
            remainingBudget: totalPlanned - totalRealized,
            pendingCount: scopedExpensesForSummary.filter((e) => e.status === 'pending').length,
          },
          categoryBreakdown,
          procurementCandidates,
        },
      });
    })
  );

  app.post(
    '/api/budget/categories',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang berwenang mengelola kategori anggaran.',
        });
        return;
      }
      const parsed = BudgetCategoryCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Nama kategori anggaran minimal 2 karakter.' });
        return;
      }

      const newCat: BudgetCategoryRecord = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        parent_id: parsed.data.parent_id ?? null,
        is_active: parsed.data.is_active ?? true,
        created_at: new Date().toISOString(),
      };

      if (identity.isDemo) {
        if (newCat.parent_id && !demoBudgetCategoriesStore.some((c) => c.id === newCat.parent_id)) {
          res.status(400).json({ error: 'Kategori induk tidak ditemukan.' });
          return;
        }
        demoBudgetCategoriesStore.push(newCat);
        res.status(201).json({ data: { category: newCat } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data, error } = await adminClient
        .from('budget_categories')
        .insert({
          name: newCat.name,
          parent_id: newCat.parent_id,
          is_active: newCat.is_active,
        })
        .select('*')
        .single();
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.status(201).json({ data: { category: data } });
    })
  );

  app.patch(
    '/api/budget/categories/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = BudgetCategoryPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pembaruan kategori tidak valid.' });
        return;
      }
      const categoryId = req.params.id;
      if (parsed.data.parent_id && parsed.data.parent_id === categoryId) {
        res.status(400).json({ error: 'Kategori tidak boleh menjadi induk dirinya sendiri.' });
        return;
      }

      if (identity.isDemo) {
        const target = demoBudgetCategoriesStore.find((c) => c.id === categoryId);
        if (!target) {
          res.status(404).json({ error: 'Kategori tidak ditemukan.' });
          return;
        }
        if (parsed.data.name !== undefined) target.name = parsed.data.name;
        if (parsed.data.parent_id !== undefined) target.parent_id = parsed.data.parent_id;
        if (parsed.data.is_active !== undefined) target.is_active = parsed.data.is_active;
        res.json({ data: { category: target } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data, error } = await adminClient
        .from('budget_categories')
        .update(parsed.data)
        .eq('id', categoryId)
        .select('*')
        .single();
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: { category: data } });
    })
  );

  app.delete(
    '/api/budget/categories/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const categoryId = req.params.id;

      if (identity.isDemo) {
        const inUse =
          demoBudgetCategoriesStore.some((c) => c.parent_id === categoryId) ||
          demoBudgetsStore.some((b) => b.category_id === categoryId) ||
          demoExpensesStore.some((e) => e.category_id === categoryId);
        if (inUse) {
          res.status(409).json({
            error:
              'Kategori sedang digunakan oleh sub-kategori, pagu anggaran, atau transaksi pengeluaran. Nonaktifkan alih-alih menghapus.',
          });
          return;
        }
        const idx = demoBudgetCategoriesStore.findIndex((c) => c.id === categoryId);
        if (idx === -1) {
          res.status(404).json({ error: 'Kategori tidak ditemukan.' });
          return;
        }
        demoBudgetCategoriesStore.splice(idx, 1);
        res.json({ data: { deleted: true } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { error } = await adminClient.from('budget_categories').delete().eq('id', categoryId);
      if (error) {
        res.status(409).json({
          error:
            'Kategori tidak dapat dihapus karena masih memiliki anggaran/pengeluaran terkait. Nonaktifkan kategori sebagai gantinya.',
        });
        return;
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/budget/budgets',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang dapat menetapkan pagu anggaran.',
        });
        return;
      }
      const parsed = BudgetUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data anggaran tidak valid.' });
        return;
      }

      const periodMonth = parsed.data.period_month ?? null;
      const nowIso = new Date().toISOString();

      if (identity.isDemo) {
        const cat = demoBudgetCategoriesStore.find((c) => c.id === parsed.data.category_id);
        if (!cat) {
          res.status(404).json({ error: 'Kategori anggaran tidak ditemukan.' });
          return;
        }
        const existing = demoBudgetsStore.find(
          (b) =>
            b.category_id === parsed.data.category_id &&
            b.fiscal_year === parsed.data.fiscal_year &&
            b.period_month === periodMonth
        );
        if (existing) {
          existing.planned_amount = parsed.data.planned_amount;
          existing.notes = parsed.data.notes ?? null;
          res.json({ data: { budget: existing, updated: true } });
          return;
        }
        const created: BudgetRecord = {
          id: crypto.randomUUID(),
          category_id: parsed.data.category_id,
          fiscal_year: parsed.data.fiscal_year,
          period_month: periodMonth,
          planned_amount: parsed.data.planned_amount,
          notes: parsed.data.notes ?? null,
          created_by: identity.userId,
          created_at: nowIso,
        };
        demoBudgetsStore.push(created);
        res.status(201).json({ data: { budget: created, updated: false } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      let existingQuery = adminClient
        .from('budgets')
        .select('id')
        .eq('category_id', parsed.data.category_id)
        .eq('fiscal_year', parsed.data.fiscal_year);
      existingQuery =
        periodMonth === null
          ? existingQuery.is('period_month', null)
          : existingQuery.eq('period_month', periodMonth);
      const { data: existingRow } = await existingQuery.maybeSingle();

      if (existingRow) {
        const { data: upd, error: updErr } = await adminClient
          .from('budgets')
          .update({
            planned_amount: parsed.data.planned_amount,
            notes: parsed.data.notes ?? null,
          })
          .eq('id', existingRow.id)
          .select('*')
          .single();
        if (updErr) {
          res.status(500).json({ error: updErr.message });
          return;
        }
        res.json({ data: { budget: upd, updated: true } });
        return;
      }

      const { data: ins, error: insErr } = await adminClient
        .from('budgets')
        .insert({
          category_id: parsed.data.category_id,
          fiscal_year: parsed.data.fiscal_year,
          period_month: periodMonth,
          planned_amount: parsed.data.planned_amount,
          notes: parsed.data.notes ?? null,
          created_by: identity.userId,
        })
        .select('*')
        .single();
      if (insErr) {
        res.status(500).json({ error: insErr.message });
        return;
      }
      res.status(201).json({ data: { budget: ins, updated: false } });
    })
  );

  app.delete(
    '/api/budget/budgets/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const budgetId = req.params.id;
      if (identity.isDemo) {
        const idx = demoBudgetsStore.findIndex((b) => b.id === budgetId);
        if (idx === -1) {
          res.status(404).json({ error: 'Baris anggaran tidak ditemukan.' });
          return;
        }
        demoBudgetsStore.splice(idx, 1);
        res.json({ data: { deleted: true } });
        return;
      }
      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { error } = await adminClient.from('budgets').delete().eq('id', budgetId);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/budget/expenses',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang dapat mencatat pengajuan pengeluaran.',
        });
        return;
      }
      const parsed = ExpenseCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengeluaran tidak valid atau nominal <= 0.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const procId = parsed.data.procurement_request_id ?? null;

      if (identity.isDemo) {
        const cat = demoBudgetCategoriesStore.find((c) => c.id === parsed.data.category_id);
        if (!cat) {
          res.status(404).json({ error: 'Kategori anggaran tidak ditemukan.' });
          return;
        }
        if (procId) {
          const alreadyLinked = demoExpensesStore.some(
            (e) => e.procurement_request_id === procId && e.status !== 'rejected'
          );
          if (alreadyLinked) {
            res.status(409).json({
              error: 'Pengadaan ini sudah dibuatkan transaksi pengeluaran aktif.',
            });
            return;
          }
        }
        // SECURITY: Always start as 'pending' — NEVER auto-approved (including procurement links)
        const created: ExpenseRecord = {
          id: crypto.randomUUID(),
          category_id: parsed.data.category_id,
          fiscal_year: parsed.data.fiscal_year,
          expense_date: parsed.data.expense_date,
          amount: parsed.data.amount,
          description: parsed.data.description,
          vendor: parsed.data.vendor ?? null,
          receipt_key: parsed.data.receipt_key ?? null,
          transfer_proof_key: null,
          procurement_request_id: procId,
          status: 'pending',
          approved_by: null,
          approved_at: null,
          rejection_reason: null,
          created_by: identity.userId,
          created_at: nowIso,
        };
        demoExpensesStore.unshift(created);
        if (procId) {
          const procItem = demoProcurementReceivedStore.find((p) => p.id === procId);
          if (procItem) procItem.linked_expense_id = created.id;
        }
        res.status(201).json({ data: { expense: created } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      if (procId) {
        const { data: dupProc } = await adminClient
          .from('expenses')
          .select('id, status')
          .eq('procurement_request_id', procId)
          .neq('status', 'rejected')
          .maybeSingle();
        if (dupProc) {
          res.status(409).json({
            error: 'Pengadaan ini sudah dibuatkan transaksi pengeluaran aktif.',
          });
          return;
        }
      }

      const { data: created, error } = await adminClient
        .from('expenses')
        .insert({
          category_id: parsed.data.category_id,
          fiscal_year: parsed.data.fiscal_year,
          expense_date: parsed.data.expense_date,
          amount: parsed.data.amount,
          description: parsed.data.description,
          vendor: parsed.data.vendor ?? null,
          receipt_key: parsed.data.receipt_key ?? null,
          procurement_request_id: procId,
          status: 'pending',
          created_by: identity.userId,
        })
        .select('*')
        .single();
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'CREATE_EXPENSE_PENDING',
        entity: 'expenses',
        entity_id: String(created.id),
        payload: {
          amount: parsed.data.amount,
          category_id: parsed.data.category_id,
          procurement_request_id: procId,
        },
      });
      res.status(201).json({ data: { expense: created } });
    })
  );

  app.post(
    '/api/budget/expenses/:id/review',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      // STRICT RBAC: Only Kepala Sekolah can approve/reject pending expenses
      if (!identity || identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error: 'Hanya Kepala Sekolah yang berwenang menyetujui atau menolak pengeluaran.',
        });
        return;
      }
      const parsed = ExpenseReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload keputusan persetujuan tidak valid.' });
        return;
      }
      if (
        parsed.data.decision === 'reject' &&
        (!parsed.data.rejection_reason || parsed.data.rejection_reason.trim().length < 3)
      ) {
        res.status(400).json({
          error: 'Alasan penolakan (minimal 3 karakter) wajib diisi saat menolak pengeluaran.',
        });
        return;
      }

      const expenseId = req.params.id;
      const nowIso = new Date().toISOString();
      const nextStatus: ExpenseStatus =
        parsed.data.decision === 'approve' ? 'approved' : 'rejected';

      if (identity.isDemo) {
        const exp = demoExpensesStore.find((e) => e.id === expenseId);
        if (!exp) {
          res.status(404).json({ error: 'Transaksi pengeluaran tidak ditemukan.' });
          return;
        }
        if (exp.status !== 'pending') {
          res.status(409).json({
            error: `Pengeluaran berstatus "${exp.status}" tidak dapat ditinjau ulang.`,
          });
          return;
        }
        exp.status = nextStatus;
        exp.approved_by = identity.userId;
        exp.approved_at = nowIso;
        exp.rejection_reason =
          nextStatus === 'rejected' ? parsed.data.rejection_reason!.trim() : null;
        if (nextStatus === 'rejected' && exp.procurement_request_id) {
          const proc = demoProcurementReceivedStore.find(
            (p) => p.id === exp.procurement_request_id
          );
          if (proc && proc.linked_expense_id === exp.id) {
            proc.linked_expense_id = null;
          }
        }
        res.json({ data: { expense: exp } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: existing, error: findErr } = await adminClient
        .from('expenses')
        .select('id, status')
        .eq('id', expenseId)
        .maybeSingle();
      if (findErr || !existing) {
        res.status(404).json({ error: 'Transaksi pengeluaran tidak ditemukan.' });
        return;
      }
      if (existing.status !== 'pending') {
        res.status(409).json({
          error: `Pengeluaran berstatus "${existing.status}" tidak dapat ditinjau ulang.`,
        });
        return;
      }

      const { data: updated, error: updErr } = await adminClient
        .from('expenses')
        .update({
          status: nextStatus,
          approved_by: identity.userId,
          approved_at: nowIso,
          rejection_reason:
            nextStatus === 'rejected' ? parsed.data.rejection_reason!.trim() : null,
        })
        .eq('id', expenseId)
        .select('*')
        .single();
      if (updErr) {
        res.status(500).json({ error: updErr.message });
        return;
      }
      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: nextStatus === 'approved' ? 'APPROVE_EXPENSE' : 'REJECT_EXPENSE',
        entity: 'expenses',
        entity_id: expenseId,
        payload: {
          status: nextStatus,
          rejection_reason: updated.rejection_reason,
        },
      });
      res.json({ data: { expense: updated } });
    })
  );

  app.post(
    '/api/budget/expenses/:id/mark-paid',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(403).json({
          error: 'Hanya Super Admin / TU yang berwenang menandai pengeluaran telah dibayar.',
        });
        return;
      }
      const parsed = ExpenseMarkPaidSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembayaran tidak valid.' });
        return;
      }

      const expenseId = req.params.id;
      const transferKey = parsed.data.transfer_proof_key ?? undefined;

      if (identity.isDemo) {
        const exp = demoExpensesStore.find((e) => e.id === expenseId);
        if (!exp) {
          res.status(404).json({ error: 'Transaksi pengeluaran tidak ditemukan.' });
          return;
        }
        if (exp.status !== 'approved') {
          res.status(409).json({
            error: 'Hanya pengeluaran berstatus Disetujui (approved) yang dapat ditandai Dibayar.',
          });
          return;
        }
        exp.status = 'paid';
        if (transferKey !== undefined) exp.transfer_proof_key = transferKey;
        res.json({ data: { expense: exp } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: existing, error: findErr } = await adminClient
        .from('expenses')
        .select('id, status')
        .eq('id', expenseId)
        .maybeSingle();
      if (findErr || !existing) {
        res.status(404).json({ error: 'Transaksi pengeluaran tidak ditemukan.' });
        return;
      }
      if (existing.status !== 'approved') {
        res.status(409).json({
          error: 'Hanya pengeluaran berstatus Disetujui (approved) yang dapat ditandai Dibayar.',
        });
        return;
      }

      const updateBody: Record<string, unknown> = { status: 'paid' };
      if (transferKey !== undefined) {
        updateBody.transfer_proof_key = transferKey;
      }

      const { data: updated, error: updErr } = await adminClient
        .from('expenses')
        .update(updateBody)
        .eq('id', expenseId)
        .select('*')
        .single();
      if (updErr) {
        res.status(500).json({ error: updErr.message });
        return;
      }
      await adminClient.from('audit_logs').insert({
        actor_id: identity.userId,
        action: 'MARK_EXPENSE_PAID',
        entity: 'expenses',
        entity_id: expenseId,
        payload: updateBody,
      });
      res.json({ data: { expense: updated } });
    })
  );

  // ==========================================================================
  // MODUL 10 — REAL-TIME COLLABORATIVE DOCUMENTS (Staff Only: Admin/Guru/BK/Kepsek)
  // ==========================================================================
  const STAFF_COLLAB_ROLES: UserRole[] = ['super_admin', 'guru', 'guru_bk', 'kepala_sekolah'];

  function isStaffCollabRole(role: UserRole): boolean {
    return STAFF_COLLAB_ROLES.includes(role);
  }

  const CollabDocCreateSchema = z.object({
    title: z.string().trim().min(2).max(160),
    doc_type: z.enum(['note', 'minutes', 'letter_draft', 'material_draft']).default('note'),
    content_markdown: z.string().max(100000).default(''),
    collaborators: z.array(z.string().min(1)).max(50).optional(),
    is_readonly: z.boolean().optional(),
  });

  const CollabDocPatchSchema = z.object({
    title: z.string().trim().min(2).max(160).optional(),
    doc_type: z.enum(['note', 'minutes', 'letter_draft', 'material_draft']).optional(),
    content_markdown: z.string().max(100000).optional(),
    collaborators: z.array(z.string().min(1)).max(50).optional(),
    is_readonly: z.boolean().optional(),
    base_updated_at: z.string().optional(),
  });

  const CollabExportSchema = z.object({
    target: z.enum(['material', 'letter', 'minutes']),
    class_id: z.string().min(1).optional(),
    subject: z.string().trim().min(2).max(100).optional(),
    recipient: z.string().trim().max(160).optional(),
    letter_number: z.string().trim().max(80).optional(),
    meeting_date: z.string().trim().max(40).optional(),
  });

  function canViewCollabDoc(doc: CollabDocumentRecord, identity: RequestIdentity): boolean {
    return (
      identity.role === 'super_admin' ||
      doc.created_by === identity.userId ||
      doc.collaborators.includes(identity.userId)
    );
  }

  function canEditCollabDoc(doc: CollabDocumentRecord, identity: RequestIdentity): boolean {
    if (doc.created_by === identity.userId) return true;
    if (doc.is_readonly) return false;
    return doc.collaborators.includes(identity.userId);
  }

  function formatPresenceActive(
    entries: CollabPresenceRecord[],
    profileMap: Map<string, { full_name: string; role: UserRole }>
  ): CollabPresenceRecord[] {
    const cutoff = Date.now() - 20_000;
    return entries
      .filter((p) => new Date(p.last_seen).getTime() >= cutoff)
      .map((p) => {
        const prof = profileMap.get(p.user_id);
        return {
          ...p,
          user_name: p.user_name || prof?.full_name || 'Staf',
          user_role: p.user_role || prof?.role,
        };
      })
      .sort((a, b) => b.last_seen.localeCompare(a.last_seen));
  }

  app.get(
    '/api/collab/documents',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
        return;
      }
      if (!isStaffCollabRole(identity.role)) {
        res.status(403).json({
          error:
            'Dokumen kolaboratif hanya tersedia untuk staf sekolah (Admin/TU, Guru, Guru BK, dan Kepala Sekolah).',
        });
        return;
      }

      let docs: CollabDocumentRecord[] = [];
      let staffUsers: Array<{ id: string; full_name: string; role: UserRole }> = [];

      if (identity.isDemo) {
        staffUsers = INITIAL_PROFILES.filter((p) => isStaffCollabRole(p.role)).map((p) => ({
          id: p.id,
          full_name: p.full_name,
          role: p.role,
        }));
        docs = demoCollabDocumentsStore
          .filter((d) => canViewCollabDoc(d, identity))
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const [docsRes, profRes] = await Promise.all([
          adminClient
            .from('collab_documents')
            .select('*')
            .order('updated_at', { ascending: false }),
          adminClient
            .from('profiles')
            .select('id, full_name, role')
            .in('role', STAFF_COLLAB_ROLES)
            .order('full_name', { ascending: true }),
        ]);
        if (docsRes.error) {
          res.status(500).json({ error: docsRes.error.message });
          return;
        }
        staffUsers = (profRes.data || []) as Array<{ id: string; full_name: string; role: UserRole }>;
        docs = ((docsRes.data || []) as CollabDocumentRecord[])
          .map((d) => ({
            ...d,
            collaborators: Array.isArray(d.collaborators) ? d.collaborators : [],
          }))
          .filter((d) => canViewCollabDoc(d, identity));
      }

      const staffMap = new Map(staffUsers.map((u) => [u.id, u]));
      const enriched = docs.map((d) => ({
        ...d,
        creator_name: staffMap.get(d.created_by)?.full_name || 'Staf',
        last_edited_by_name: d.last_edited_by
          ? staffMap.get(d.last_edited_by)?.full_name || 'Staf'
          : null,
        collaborator_names: d.collaborators.map((id) => staffMap.get(id)?.full_name || 'Staf'),
        is_owner: d.created_by === identity.userId,
        can_edit: canEditCollabDoc(d, identity),
      }));

      res.json({
        data: {
          documents: enriched,
          staffUsers,
        },
      });
    })
  );

  app.post(
    '/api/collab/documents',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Dokumen kolaboratif hanya tersedia untuk staf sekolah.' });
        return;
      }
      const parsed = CollabDocCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Judul dokumen minimal 2 karakter.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const collaborators = Array.from(
        new Set((parsed.data.collaborators || []).filter((id) => id !== identity.userId))
      );

      if (identity.isDemo) {
        const created: CollabDocumentRecord = {
          id: crypto.randomUUID(),
          title: parsed.data.title,
          doc_type: parsed.data.doc_type as CollabDocType,
          content_markdown: parsed.data.content_markdown,
          collaborators,
          is_readonly: parsed.data.is_readonly ?? false,
          last_edited_by: identity.userId,
          created_by: identity.userId,
          updated_at: nowIso,
          created_at: nowIso,
        };
        demoCollabDocumentsStore.unshift(created);
        res.status(201).json({ data: { document: created } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data, error } = await adminClient
        .from('collab_documents')
        .insert({
          title: parsed.data.title,
          doc_type: parsed.data.doc_type,
          content_markdown: parsed.data.content_markdown,
          collaborators,
          is_readonly: parsed.data.is_readonly ?? false,
          last_edited_by: identity.userId,
          created_by: identity.userId,
        })
        .select('*')
        .single();
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.status(201).json({ data: { document: data } });
    })
  );

  app.get(
    '/api/collab/documents/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Dokumen kolaboratif hanya tersedia untuk staf sekolah.' });
        return;
      }
      const docId = req.params.id;

      let doc: CollabDocumentRecord | null = null;
      let staffUsers: Array<{ id: string; full_name: string; role: UserRole }> = [];
      let rawPresence: CollabPresenceRecord[] = [];

      if (identity.isDemo) {
        doc = demoCollabDocumentsStore.find((d) => d.id === docId) || null;
        staffUsers = INITIAL_PROFILES.filter((p) => isStaffCollabRole(p.role)).map((p) => ({
          id: p.id,
          full_name: p.full_name,
          role: p.role,
        }));
        rawPresence = Array.from(demoCollabPresenceMap.values()).filter(
          (p) => p.document_id === docId
        );
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const [docRes, profRes, presRes] = await Promise.all([
          adminClient.from('collab_documents').select('*').eq('id', docId).maybeSingle(),
          adminClient
            .from('profiles')
            .select('id, full_name, role')
            .in('role', STAFF_COLLAB_ROLES),
          adminClient.from('collab_presence').select('*').eq('document_id', docId),
        ]);
        if (docRes.data) {
          const d = docRes.data as CollabDocumentRecord;
          doc = { ...d, collaborators: Array.isArray(d.collaborators) ? d.collaborators : [] };
        }
        staffUsers = (profRes.data || []) as Array<{ id: string; full_name: string; role: UserRole }>;
        rawPresence = (presRes.data || []) as CollabPresenceRecord[];
      }

      if (!doc) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }
      if (!canViewCollabDoc(doc, identity)) {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke dokumen ini.' });
        return;
      }

      const staffMap = new Map(
        staffUsers.map((u) => [u.id, { full_name: u.full_name, role: u.role }])
      );
      res.json({
        data: {
          document: {
            ...doc,
            creator_name: staffMap.get(doc.created_by)?.full_name || 'Staf',
            last_edited_by_name: doc.last_edited_by
              ? staffMap.get(doc.last_edited_by)?.full_name || 'Staf'
              : null,
            is_owner: doc.created_by === identity.userId,
            can_edit: canEditCollabDoc(doc, identity),
          },
          presence: formatPresenceActive(rawPresence, staffMap),
          canEdit: canEditCollabDoc(doc, identity),
          isOwner: doc.created_by === identity.userId,
          staffUsers,
        },
      });
    })
  );

  app.patch(
    '/api/collab/documents/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (!isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Dokumen kolaboratif hanya tersedia untuk staf sekolah.' });
        return;
      }
      const parsed = CollabDocPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Perubahan dokumen tidak valid.' });
        return;
      }

      const docId = req.params.id;
      const nowIso = new Date().toISOString();

      if (identity.isDemo) {
        const doc = demoCollabDocumentsStore.find((d) => d.id === docId);
        if (!doc) {
          res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
          return;
        }
        if (!canViewCollabDoc(doc, identity)) {
          res.status(403).json({ error: 'Akses dokumen ditolak.' });
          return;
        }
        if (!canEditCollabDoc(doc, identity)) {
          res.status(403).json({
            error: doc.is_readonly
              ? 'Dokumen berstatus hanya-baca (read-only) untuk kolaborator.'
              : 'Anda tidak memiliki izin mengedit dokumen ini.',
          });
          return;
        }
        const isOwner = doc.created_by === identity.userId;
        if (!isOwner && (parsed.data.collaborators !== undefined || parsed.data.is_readonly !== undefined)) {
          res.status(403).json({
            error: 'Hanya pemilik dokumen yang dapat mengubah daftar kolaborator atau mode hanya-baca.',
          });
          return;
        }

        let conflictWarning: string | null = null;
        if (
          parsed.data.base_updated_at &&
          new Date(doc.updated_at).getTime() > new Date(parsed.data.base_updated_at).getTime() &&
          doc.last_edited_by &&
          doc.last_edited_by !== identity.userId
        ) {
          const prevName =
            INITIAL_PROFILES.find((p) => p.id === doc.last_edited_by)?.full_name || 'Kolaborator';
          conflictWarning = `Dokumen diperbarui oleh ${prevName} sebelum sinkronisasi Anda (Last-Write-Wins diterapkan).`;
        }

        if (parsed.data.title !== undefined) doc.title = parsed.data.title;
        if (parsed.data.doc_type !== undefined) doc.doc_type = parsed.data.doc_type;
        if (parsed.data.content_markdown !== undefined) {
          doc.content_markdown = parsed.data.content_markdown;
        }
        if (isOwner && parsed.data.collaborators !== undefined) {
          doc.collaborators = Array.from(
            new Set(parsed.data.collaborators.filter((id) => id !== doc.created_by))
          );
        }
        if (isOwner && parsed.data.is_readonly !== undefined) {
          doc.is_readonly = parsed.data.is_readonly;
        }
        doc.last_edited_by = identity.userId;
        doc.updated_at = nowIso;

        res.json({
          data: {
            document: {
              ...doc,
              last_edited_by_name: identity.fullName,
              is_owner: isOwner,
              can_edit: true,
            },
            conflictWarning,
          },
        });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: docRaw, error: findErr } = await adminClient
        .from('collab_documents')
        .select('*')
        .eq('id', docId)
        .maybeSingle();
      if (findErr || !docRaw) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }
      const doc: CollabDocumentRecord = {
        ...(docRaw as CollabDocumentRecord),
        collaborators: Array.isArray(docRaw.collaborators) ? docRaw.collaborators : [],
      };
      if (!canViewCollabDoc(doc, identity)) {
        res.status(403).json({ error: 'Akses dokumen ditolak.' });
        return;
      }
      if (!canEditCollabDoc(doc, identity)) {
        res.status(403).json({
          error: doc.is_readonly
            ? 'Dokumen berstatus hanya-baca (read-only) untuk kolaborator.'
            : 'Anda tidak memiliki izin mengedit dokumen ini.',
        });
        return;
      }
      const isOwner = doc.created_by === identity.userId;
      if (!isOwner && (parsed.data.collaborators !== undefined || parsed.data.is_readonly !== undefined)) {
        res.status(403).json({
          error: 'Hanya pemilik dokumen yang dapat mengubah daftar kolaborator atau mode hanya-baca.',
        });
        return;
      }

      let conflictWarning: string | null = null;
      if (
        parsed.data.base_updated_at &&
        new Date(doc.updated_at).getTime() > new Date(parsed.data.base_updated_at).getTime() &&
        doc.last_edited_by &&
        doc.last_edited_by !== identity.userId
      ) {
        const { data: prevProf } = await adminClient
          .from('profiles')
          .select('full_name')
          .eq('id', doc.last_edited_by)
          .maybeSingle();
        const prevName = prevProf?.full_name || 'Kolaborator';
        conflictWarning = `Dokumen diperbarui oleh ${prevName} sebelum sinkronisasi Anda (Last-Write-Wins diterapkan).`;
      }

      const updates: Record<string, unknown> = {
        last_edited_by: identity.userId,
        updated_at: nowIso,
      };
      if (parsed.data.title !== undefined) updates.title = parsed.data.title;
      if (parsed.data.doc_type !== undefined) updates.doc_type = parsed.data.doc_type;
      if (parsed.data.content_markdown !== undefined) {
        updates.content_markdown = parsed.data.content_markdown;
      }
      if (isOwner && parsed.data.collaborators !== undefined) {
        updates.collaborators = Array.from(
          new Set(parsed.data.collaborators.filter((id) => id !== doc.created_by))
        );
      }
      if (isOwner && parsed.data.is_readonly !== undefined) {
        updates.is_readonly = parsed.data.is_readonly;
      }

      const { data: updated, error: updErr } = await adminClient
        .from('collab_documents')
        .update(updates)
        .eq('id', docId)
        .select('*')
        .single();
      if (updErr) {
        res.status(500).json({ error: updErr.message });
        return;
      }
      res.json({
        data: {
          document: {
            ...updated,
            last_edited_by_name: identity.fullName,
            is_owner: isOwner,
            can_edit: true,
          },
          conflictWarning,
        },
      });
    })
  );

  app.delete(
    '/api/collab/documents/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || !isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const docId = req.params.id;
      if (identity.isDemo) {
        const idx = demoCollabDocumentsStore.findIndex((d) => d.id === docId);
        if (idx === -1) {
          res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
          return;
        }
        const doc = demoCollabDocumentsStore[idx];
        if (doc.created_by !== identity.userId && identity.role !== 'super_admin') {
          res.status(403).json({ error: 'Hanya pemilik atau Super Admin yang dapat menghapus dokumen.' });
          return;
        }
        demoCollabDocumentsStore.splice(idx, 1);
        res.json({ data: { deleted: true } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: doc } = await adminClient
        .from('collab_documents')
        .select('id, created_by')
        .eq('id', docId)
        .maybeSingle();
      if (!doc) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }
      if (doc.created_by !== identity.userId && identity.role !== 'super_admin') {
        res.status(403).json({ error: 'Hanya pemilik atau Super Admin yang dapat menghapus dokumen.' });
        return;
      }
      const { error } = await adminClient.from('collab_documents').delete().eq('id', docId);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: { deleted: true } });
    })
  );

  app.post(
    '/api/collab/documents/:id/presence',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || !isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const docId = req.params.id;
      const nowIso = new Date().toISOString();

      if (identity.isDemo) {
        const doc = demoCollabDocumentsStore.find((d) => d.id === docId);
        if (!doc) {
          res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
          return;
        }
        if (!canViewCollabDoc(doc, identity)) {
          res.status(403).json({ error: 'Akses dokumen ditolak.' });
          return;
        }
        const key = `${docId}:${identity.userId}`;
        demoCollabPresenceMap.set(key, {
          id: key,
          document_id: docId,
          user_id: identity.userId,
          user_name: identity.fullName,
          user_role: identity.role,
          last_seen: nowIso,
        });
        const staffMap = new Map(
          INITIAL_PROFILES.filter((p) => isStaffCollabRole(p.role)).map((u) => [
            u.id,
            { full_name: u.full_name, role: u.role },
          ])
        );
        const raw = Array.from(demoCollabPresenceMap.values()).filter(
          (p) => p.document_id === docId
        );
        res.json({
          data: {
            presence: formatPresenceActive(raw, staffMap),
            updated_at: doc.updated_at,
          },
        });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
        return;
      }
      const { data: doc } = await adminClient
        .from('collab_documents')
        .select('id, created_by, collaborators, updated_at')
        .eq('id', docId)
        .maybeSingle();
      if (!doc) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }
      const typedDoc = {
        id: String(doc.id),
        created_by: String(doc.created_by),
        collaborators: Array.isArray(doc.collaborators) ? (doc.collaborators as string[]) : [],
      };
      if (
        identity.role !== 'super_admin' &&
        typedDoc.created_by !== identity.userId &&
        !typedDoc.collaborators.includes(identity.userId)
      ) {
        res.status(403).json({ error: 'Akses dokumen ditolak.' });
        return;
      }

      await adminClient.from('collab_presence').upsert(
        {
          document_id: docId,
          user_id: identity.userId,
          last_seen: nowIso,
        },
        { onConflict: 'document_id,user_id' }
      );

      const [presRes, profRes] = await Promise.all([
        adminClient.from('collab_presence').select('*').eq('document_id', docId),
        adminClient
          .from('profiles')
          .select('id, full_name, role')
          .in('role', STAFF_COLLAB_ROLES),
      ]);
      const staffMap = new Map(
        ((profRes.data || []) as Array<{ id: string; full_name: string; role: UserRole }>).map(
          (u) => [u.id, { full_name: u.full_name, role: u.role }]
        )
      );
      res.json({
        data: {
          presence: formatPresenceActive((presRes.data || []) as CollabPresenceRecord[], staffMap),
          updated_at: String(doc.updated_at),
        },
      });
    })
  );

  app.post(
    '/api/collab/documents/:id/export',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || !isStaffCollabRole(identity.role)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const parsed = CollabExportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Parameter ekspor dokumen tidak valid.' });
        return;
      }
      const docId = req.params.id;
      let doc: CollabDocumentRecord | null = null;
      if (identity.isDemo) {
        doc = demoCollabDocumentsStore.find((d) => d.id === docId) || null;
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Konfigurasi Supabase belum lengkap.' });
          return;
        }
        const { data } = await adminClient
          .from('collab_documents')
          .select('*')
          .eq('id', docId)
          .maybeSingle();
        if (data) {
          doc = {
            ...(data as CollabDocumentRecord),
            collaborators: Array.isArray(data.collaborators) ? data.collaborators : [],
          };
        }
      }

      if (!doc) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }
      if (!canViewCollabDoc(doc, identity)) {
        res.status(403).json({ error: 'Akses dokumen ditolak.' });
        return;
      }

      const { target, class_id, subject, recipient, letter_number, meeting_date } = parsed.data;
      let createdRecordId: string | null = null;
      let persistedTable: string | null = null;

      if (target === 'material' && class_id) {
        if (!identity.isDemo) {
          const adminClient = createServerAdminClient();
          if (adminClient) {
            const { data: mat, error: matErr } = await adminClient
              .from('materials')
              .insert({
                class_id,
                teacher_id: identity.userId,
                subject: subject || 'Umum',
                title: doc.title,
                description: doc.content_markdown.slice(0, 4000),
              })
              .select('id')
              .single();
            if (!matErr && mat) {
              createdRecordId = String(mat.id);
              persistedTable = 'materials';
            }
          }
        } else {
          createdRecordId = crypto.randomUUID();
          persistedTable = 'materials_demo';
        }
      } else if (target === 'letter' && !identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const letterInsert = await adminClient
            .from('letters')
            .insert({
              subject: doc.title,
              letter_number: letter_number || `421.3/${Date.now().toString().slice(-4)}/SAKUSEKOLAH`,
              recipient: recipient || 'Wali Murid / Umum',
              body: doc.content_markdown,
              created_by: identity.userId,
            })
            .select('id')
            .maybeSingle();
          if (!letterInsert.error && letterInsert.data) {
            createdRecordId = String(letterInsert.data.id);
            persistedTable = 'letters';
          }
        }
      } else if (target === 'minutes' && !identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          const minInsert = await adminClient
            .from('meeting_minutes')
            .insert({
              title: doc.title,
              meeting_date: meeting_date || getTodayWIBIso(),
              notes_markdown: doc.content_markdown,
              created_by: identity.userId,
            })
            .select('id')
            .maybeSingle();
          if (!minInsert.error && minInsert.data) {
            createdRecordId = String(minInsert.data.id);
            persistedTable = 'meeting_minutes';
          }
        }
      }

      if (!identity.isDemo) {
        const adminClient = createServerAdminClient();
        if (adminClient) {
          await adminClient.from('audit_logs').insert({
            actor_id: identity.userId,
            action: `EXPORT_COLLAB_${target.toUpperCase()}`,
            entity: 'collab_documents',
            entity_id: doc.id,
            payload: { target, createdRecordId, persistedTable },
          });
        }
      }

      res.json({
        data: {
          exported: true,
          target,
          createdRecordId,
          persistedTable,
          draftMaterialUrl:
            identity.role === 'guru'
              ? `/dashboard/guru/materi?draftTitle=${encodeURIComponent(doc.title)}&draftContent=${encodeURIComponent(doc.content_markdown.slice(0, 1500))}`
              : null,
          formattedMeta: {
            title: doc.title,
            letter_number: letter_number || '421.3/DRAFT/SAKUSEKOLAH',
            recipient: recipient || 'Pihak Terkait',
            meeting_date: meeting_date || getTodayWIBIso(),
            author: identity.fullName,
          },
        },
      });
    })
  );

  // ==========================================================================
  // MODUL 11 — Predictive Risk Alerts (Rule-Based, Non-AI)
  // ==========================================================================
  const RISK_SEVERITY_WEIGHT: Record<RiskSeverity, number> = {
    high: 3,
    medium: 2,
    low: 1,
  };

  function buildParentSafeGuidance(riskType: RiskType, severity: RiskSeverity): string {
    const urgency =
      severity === 'high'
        ? 'memerlukan perhatian segera'
        : severity === 'medium'
          ? 'perlu pemantauan intensif'
          : 'disarankan untuk dipantau bersama';
    switch (riskType) {
      case 'attendance':
        return `Ananda ${urgency} pada kedisiplinan kehadiran di sekolah dalam beberapa hari terakhir. Mohon dukungan orang tua dan koordinasi dengan wali kelas / Guru BK.`;
      case 'academic':
        return `Ananda ${urgency} dalam capaian evaluasi akademik terkini. Diharapkan pendampingan belajar di rumah serta konsultasi dengan guru mata pelajaran.`;
      case 'financial':
        return `Terdapat informasi administrasi kewajiban SPP yang ${urgency}. Silakan cek menu Pembayaran SPP atau hubungi Tata Usaha sekolah.`;
      case 'wellbeing':
        return `Ananda ${urgency} pada keseimbangan istirahat dan kesejahteraan keseharian. Guru BK siap mendampingi melalui layanan konsultasi yang aman dan suportif.`;
      case 'discipline':
        return `Ananda ${urgency} pada pembinaan tata tertib sekolah. Mohon kerja sama orang tua untuk mengingatkan komitmen kedisiplinan harian.`;
    }
  }

  function recordAuditLogSafe(params: {
    isDemo: boolean;
    actorId: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    payload?: Record<string, unknown> | null;
  }): Promise<void> {
    if (params.isDemo) {
      demoAuditLogsStore.unshift({
        id: demoAuditLogSeq++,
        actor_id: params.actorId || '11111111-1111-4111-8111-111111111101',
        action: params.action,
        entity: params.entity,
        entity_id: params.entityId || null,
        payload: params.payload || null,
        created_at: new Date().toISOString(),
      });
      return Promise.resolve();
    }
    const adminClient = createServerAdminClient();
    if (!adminClient) return Promise.resolve();
    return Promise.resolve(
      adminClient
        .from('audit_logs')
        .insert({
          actor_id: params.actorId,
          action: params.action,
          entity: params.entity,
          entity_id: params.entityId || null,
          payload: params.payload || null,
        })
        .then(() => undefined)
    ).catch(() => undefined);
  }

  app.post(
    '/api/risk-alerts/evaluate',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const cronAuth = authorizeAdminOrCronSecret(req, identity);
      const isRoleAllowed =
        identity &&
        (identity.role === 'super_admin' ||
          identity.role === 'guru_bk' ||
          identity.role === 'kepala_sekolah');

      if (!isRoleAllowed && !cronAuth.authorized) {
        res.status(identity ? 403 : 401).json({
          error:
            'Hanya Super Admin, Guru BK, Kepala Sekolah, atau cron terjadwal yang dapat menjalankan evaluasi risiko.',
        });
        return;
      }
      const riskRlKey = `risk_eval:${identity?.userId || getClientIp(req) || 'cron'}`;
      if (!checkSlidingRateLimit(riskRlKey, 10, 60 * 60 * 1000)) {
        res.status(429).json({
          error: 'Batas evaluasi peringatan dini (maks 10 kali/jam) telah tercapai.',
        });
        return;
      }

      const isDemo = identity ? identity.isDemo : cronAuth.isDemo;
      const todayIso = getTodayWIBIso();
      const [curYearStr, curMonthStr] = todayIso.split('-');
      const currentYearMonth = Number(curYearStr) * 12 + Number(curMonthStr);
      const sevenDaysAgoIso = addDaysWIBIso(todayIso, -7);
      const threeDaysAgoIso = addDaysWIBIso(todayIso, -3);

      type EvalCandidate = {
        student_id: string;
        risk_type: RiskType;
        severity: RiskSeverity;
        reason: string;
        indicators: Record<string, unknown>;
      };

      let studentsList: Array<{ id: string; is_active?: boolean }> = [];
      let attendancesList: Array<{ student_id: string; date: string; status: string }> = [];
      let gradeEntriesList: Array<{
        student_id: string;
        subject: string;
        score: number;
        created_at: string;
      }> = [];
      let invoicesList: Array<{
        student_id: string;
        status: string;
        period_month: number;
        period_year: number;
      }> = [];
      let wellbeingList: Array<{
        student_id: string;
        checkin_date: string;
        mood: number;
        stress: number;
      }> = [];
      let disciplineList: Array<{
        student_id: string;
        record_type: string;
        points: number;
      }> = [];

      if (isDemo) {
        studentsList = INITIAL_STUDENTS.filter((s) => s.is_active !== false);
        attendancesList = INITIAL_ATTENDANCES.map((a) => ({
          student_id: a.student_id,
          date: a.date,
          status: a.status,
        }));
        gradeEntriesList = INITIAL_GRADE_ENTRIES.map((g) => ({
          student_id: g.student_id,
          subject: g.subject,
          score: Number(g.score || 0),
          created_at: g.created_at,
        }));
        invoicesList = INITIAL_INVOICES.map((i) => ({
          student_id: i.student_id,
          status: i.status,
          period_month: i.period_month,
          period_year: i.period_year,
        }));
        wellbeingList = demoWellbeingCheckinsStore.map((w) => ({
          student_id: w.student_id,
          checkin_date: w.checkin_date,
          mood: Number(w.mood || 0),
          stress: Number(w.stress || 0),
        }));
        disciplineList = INITIAL_STUDENT_RECORDS.map((r) => ({
          student_id: r.student_id,
          record_type: r.record_type,
          points: Number(r.points || 0),
        }));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const [stuRes, attRes, grRes, invRes, wbRes, recRes] = await Promise.all([
          adminClient.from('students').select('id, is_active').eq('is_active', true),
          adminClient.from('attendances').select('student_id, date, status').limit(5000),
          adminClient
            .from('grade_entries')
            .select('student_id, subject, score, created_at')
            .order('created_at', { ascending: true })
            .limit(5000),
          adminClient
            .from('invoices')
            .select('student_id, status, period_month, period_year')
            .limit(5000),
          adminClient
            .from('wellbeing_checkins')
            .select('student_id, checkin_date, mood, stress')
            .gte('checkin_date', sevenDaysAgoIso)
            .limit(5000),
          adminClient
            .from('student_records')
            .select('student_id, record_type, points')
            .eq('record_type', 'pelanggaran')
            .limit(5000),
        ]);
        studentsList = (stuRes.data || []) as typeof studentsList;
        attendancesList = (attRes.data || []) as typeof attendancesList;
        gradeEntriesList = (grRes.data || []) as typeof gradeEntriesList;
        invoicesList = (invRes.data || []) as typeof invoicesList;
        wellbeingList = (wbRes.data || []) as typeof wellbeingList;
        disciplineList = (recRes.data || []) as typeof disciplineList;
      }

      const candidates: EvalCandidate[] = [];

      for (const stu of studentsList) {
        // 1. Attendance rule
        const stuAtt = attendancesList.filter(
          (a) => a.student_id === stu.id && a.status === 'alpha'
        );
        const alpha7d = stuAtt.filter((a) => a.date >= sevenDaysAgoIso).length;
        const priorAlpha = stuAtt.filter((a) => a.date < sevenDaysAgoIso).length;
        if (alpha7d >= 3) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'attendance',
            severity: 'high',
            reason: `Tercatat ${alpha7d} alpha dalam 7 hari terakhir (ambang >= 3).`,
            indicators: { alpha_7d: alpha7d, prior_alpha: priorAlpha },
          });
        } else if (alpha7d === 2) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'attendance',
            severity: 'medium',
            reason: 'Tercatat 2 alpha dalam 7 hari terakhir.',
            indicators: { alpha_7d: alpha7d, prior_alpha: priorAlpha },
          });
        } else if (alpha7d === 1 && priorAlpha >= 1) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'attendance',
            severity: 'low',
            reason: `Tercatat 1 alpha dalam 7 hari terakhir dengan ${priorAlpha} riwayat alpha sebelumnya.`,
            indicators: { alpha_7d: alpha7d, prior_alpha: priorAlpha },
          });
        }

        // 2. Academic rule
        const stuGrades = gradeEntriesList
          .filter((g) => g.student_id === stu.id)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        if (stuGrades.length > 0) {
          const avgScore =
            stuGrades.reduce((sum, g) => sum + Number(g.score || 0), 0) / stuGrades.length;
          if (avgScore < 65) {
            candidates.push({
              student_id: stu.id,
              risk_type: 'academic',
              severity: 'high',
              reason: `Rata-rata nilai akademik ${avgScore.toFixed(1)} di bawah ambang batas 65.`,
              indicators: { avg_grade: Number(avgScore.toFixed(1)), grade_count: stuGrades.length },
            });
          } else if (avgScore <= 75) {
            candidates.push({
              student_id: stu.id,
              risk_type: 'academic',
              severity: 'medium',
              reason: `Rata-rata nilai akademik ${avgScore.toFixed(1)} berada pada rentang pantau (65–75).`,
              indicators: { avg_grade: Number(avgScore.toFixed(1)), grade_count: stuGrades.length },
            });
          } else if (stuGrades.length >= 3) {
            const last3 = stuGrades.slice(-3);
            const declining =
              last3[0].score > last3[1].score && last3[1].score > last3[2].score;
            if (declining) {
              candidates.push({
                student_id: stu.id,
                risk_type: 'academic',
                severity: 'low',
                reason: `Tren penurunan nilai berturut-turut (${last3.map((x) => x.score).join(' → ')}).`,
                indicators: {
                  avg_grade: Number(avgScore.toFixed(1)),
                  trend_scores: last3.map((x) => x.score),
                },
              });
            }
          }
        }

        // 3. Financial rule
        const stuUnpaid = invoicesList.filter(
          (inv) => inv.student_id === stu.id && inv.status !== 'paid'
        );
        const overdueInvoices = stuUnpaid.filter(
          (inv) => Number(inv.period_year) * 12 + Number(inv.period_month) < currentYearMonth
        );
        if (stuUnpaid.length >= 3) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'financial',
            severity: 'high',
            reason: `Tunggakan SPP tercatat ${stuUnpaid.length} bulan belum lunas (ambang >= 3).`,
            indicators: { unpaid_months: stuUnpaid.length, overdue_count: overdueInvoices.length },
          });
        } else if (stuUnpaid.length >= 1 && overdueInvoices.length >= 1) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'financial',
            severity: 'medium',
            reason: `Terdapat ${stuUnpaid.length} tagihan belum lunas (${overdueInvoices.length} lewat jatuh tempo).`,
            indicators: { unpaid_months: stuUnpaid.length, overdue_count: overdueInvoices.length },
          });
        }

        // 4. Wellbeing rule (server-side check, NEVER expose notes!)
        const wb7d = wellbeingList.filter(
          (w) => w.student_id === stu.id && w.checkin_date >= sevenDaysAgoIso
        );
        const wb3d = wb7d.filter((w) => w.checkin_date >= threeDaysAgoIso);
        if (wb7d.length > 0) {
          const avgMood7d = wb7d.reduce((s, w) => s + w.mood, 0) / wb7d.length;
          const maxStress3d = wb3d.reduce((m, w) => Math.max(m, w.stress), 0);
          if (avgMood7d < 2) {
            candidates.push({
              student_id: stu.id,
              risk_type: 'wellbeing',
              severity: 'high',
              reason: `Rata-rata suasana hati 7 hari tercatat ${avgMood7d.toFixed(1)} (< 2.0).`,
              indicators: {
                avg_mood_7d: Number(avgMood7d.toFixed(2)),
                max_stress_3d: maxStress3d,
                checkins_7d: wb7d.length,
              },
            });
          } else if (maxStress3d >= 4) {
            candidates.push({
              student_id: stu.id,
              risk_type: 'wellbeing',
              severity: 'medium',
              reason: `Indeks stres tinggi (${maxStress3d}/5) terdeteksi dalam 3 hari terakhir.`,
              indicators: {
                avg_mood_7d: Number(avgMood7d.toFixed(2)),
                max_stress_3d: maxStress3d,
                checkins_3d: wb3d.length,
              },
            });
          }
        }

        // 5. Discipline rule
        const violationPoints = disciplineList
          .filter((d) => d.student_id === stu.id && d.record_type === 'pelanggaran')
          .reduce((sum, d) => sum + Number(d.points || 0), 0);
        if (violationPoints >= 50) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'discipline',
            severity: 'high',
            reason: `Akumulasi poin pelanggaran mencapai ${violationPoints} poin (ambang >= 50).`,
            indicators: { violation_points: violationPoints },
          });
        } else if (violationPoints >= 25) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'discipline',
            severity: 'medium',
            reason: `Akumulasi poin pelanggaran mencapai ${violationPoints} poin (ambang 25–49).`,
            indicators: { violation_points: violationPoints },
          });
        } else if (violationPoints >= 10) {
          candidates.push({
            student_id: stu.id,
            risk_type: 'discipline',
            severity: 'low',
            reason: `Akumulasi poin pelanggaran mencapai ${violationPoints} poin (ambang >= 10).`,
            indicators: { violation_points: violationPoints },
          });
        }
      }

      let createdCount = 0;
      let updatedCount = 0;
      let activeAlertsCount = 0;

      if (isDemo) {
        for (const cand of candidates) {
          const existing = demoRiskAlertsStore.find(
            (a) =>
              a.student_id === cand.student_id &&
              a.risk_type === cand.risk_type &&
              (a.status === 'open' || a.status === 'acknowledged')
          );
          if (existing) {
            existing.severity = cand.severity;
            existing.reason = cand.reason;
            existing.indicators = cand.indicators;
            updatedCount += 1;
          } else {
            demoRiskAlertsStore.unshift({
              id: crypto.randomUUID(),
              student_id: cand.student_id,
              risk_type: cand.risk_type,
              severity: cand.severity,
              reason: cand.reason,
              indicators: cand.indicators,
              status: 'open',
              assigned_to: null,
              resolved_by: null,
              resolved_at: null,
              resolution_notes: null,
              created_at: new Date().toISOString(),
            });
            createdCount += 1;
          }
        }
        activeAlertsCount = demoRiskAlertsStore.filter(
          (a) => a.status === 'open' || a.status === 'acknowledged'
        ).length;
      } else {
        const adminClient = createServerAdminClient()!;
        const { data: existingRows } = await adminClient
          .from('risk_alerts')
          .select('id, student_id, risk_type, status')
          .in('status', ['open', 'acknowledged']);
        const existingMap = new Map<string, { id: string }>();
        for (const row of existingRows || []) {
          existingMap.set(`${row.student_id}:${row.risk_type}`, { id: String(row.id) });
        }

        for (const cand of candidates) {
          const existing = existingMap.get(`${cand.student_id}:${cand.risk_type}`);
          if (existing) {
            await adminClient
              .from('risk_alerts')
              .update({
                severity: cand.severity,
                reason: cand.reason,
                indicators: cand.indicators,
              })
              .eq('id', existing.id);
            updatedCount += 1;
          } else {
            await adminClient.from('risk_alerts').insert({
              student_id: cand.student_id,
              risk_type: cand.risk_type,
              severity: cand.severity,
              reason: cand.reason,
              indicators: cand.indicators,
              status: 'open',
            });
            createdCount += 1;
          }
        }
        const { count } = await adminClient
          .from('risk_alerts')
          .select('id', { count: 'exact', head: true })
          .in('status', ['open', 'acknowledged']);
        activeAlertsCount = Number(count || 0);
      }

      await recordAuditLogSafe({
        isDemo,
        actorId: identity?.userId || cronAuth.actorId,
        action: 'EVALUATE_RISK_ALERTS',
        entity: 'risk_alerts',
        payload: {
          evaluatedStudents: studentsList.length,
          createdCount,
          updatedCount,
          activeAlertsCount,
        },
      });

      res.json({
        data: {
          evaluatedStudents: studentsList.length,
          matchedRules: candidates.length,
          createdCount,
          updatedCount,
          activeAlertsCount,
        },
      });
    })
  );

  app.get(
    '/api/risk-alerts',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const allowedRoles: UserRole[] = [
        'guru_bk',
        'super_admin',
        'kepala_sekolah',
        'wali_murid',
        'siswa',
      ];
      if (!allowedRoles.includes(identity.role)) {
        res.status(403).json({ error: 'Role Anda tidak memiliki akses ke peringatan risiko siswa.' });
        return;
      }

      const filterSeverity =
        typeof req.query.severity === 'string' && req.query.severity !== 'all'
          ? req.query.severity
          : '';
      const filterType =
        typeof req.query.risk_type === 'string' && req.query.risk_type !== 'all'
          ? req.query.risk_type
          : '';
      const filterStatus =
        typeof req.query.status === 'string' && req.query.status !== 'all'
          ? req.query.status
          : '';

      let rawAlerts: RiskAlertRecord[] = [];
      let studentsMeta: Array<{
        id: string;
        profile_id: string;
        guardian_id: string | null;
        nisn: string;
        class_id: string | null;
        full_name: string;
        class_name: string;
      }> = [];
      let staffAssignees: Array<{ id: string; full_name: string; role: UserRole }> = [];
      const profileNameMap = new Map<string, string>();
      const profileNisnMap = new Map<string, string>();

      if (identity.isDemo) {
        for (const p of INITIAL_PROFILES) {
          profileNameMap.set(p.id, p.full_name);
          profileNisnMap.set(p.id, p.nisn || '');
        }
        const classMap = new Map(INITIAL_CLASSES.map((c) => [c.id, c.name]));
        studentsMeta = INITIAL_STUDENTS.map((s) => ({
          id: s.id,
          profile_id: s.profile_id,
          guardian_id: s.guardian_id,
          nisn: profileNisnMap.get(s.profile_id) || '',
          class_id: s.class_id,
          full_name: profileNameMap.get(s.profile_id) || 'Siswa',
          class_name: (s.class_id && classMap.get(s.class_id)) || '-',
        }));
        staffAssignees = INITIAL_PROFILES.filter(
          (p) => p.role === 'guru_bk' || p.role === 'kepala_sekolah'
        ).map((p) => ({ id: p.id, full_name: p.full_name, role: p.role }));
        rawAlerts = demoRiskAlertsStore.map((a) => ({ ...a }));
      } else {
        const userClient = identity.accessToken
          ? createServerUserClient(identity.accessToken)
          : null;
        const adminClient = createServerAdminClient();
        const readClient = userClient || adminClient;
        if (!readClient || !adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase belum tersedia.' });
          return;
        }
        const [alertsRes, stuRes, profRes, clsRes] = await Promise.all([
          readClient.from('risk_alerts').select('*').order('created_at', { ascending: false }).limit(500),
          adminClient.from('students').select('id, profile_id, guardian_id, class_id'),
          adminClient.from('profiles').select('id, full_name, role, nisn'),
          adminClient.from('classes').select('id, name'),
        ]);
        if (alertsRes.error) {
          res.status(500).json({ error: alertsRes.error.message });
          return;
        }
        for (const p of profRes.data || []) {
          profileNameMap.set(String(p.id), String(p.full_name || 'Pengguna'));
          profileNisnMap.set(String(p.id), p.nisn ? String(p.nisn) : '');
          if (p.role === 'guru_bk' || p.role === 'kepala_sekolah') {
            staffAssignees.push({
              id: String(p.id),
              full_name: String(p.full_name),
              role: p.role as UserRole,
            });
          }
        }
        const classMap = new Map<string, string>(
          (clsRes.data || []).map((c) => [String(c.id), String(c.name)])
        );
        studentsMeta = (stuRes.data || []).map((s) => ({
          id: String(s.id),
          profile_id: String(s.profile_id),
          guardian_id: s.guardian_id ? String(s.guardian_id) : null,
          nisn: profileNisnMap.get(String(s.profile_id)) || '',
          class_id: s.class_id ? String(s.class_id) : null,
          full_name: profileNameMap.get(String(s.profile_id)) || 'Siswa',
          class_name: (s.class_id && classMap.get(String(s.class_id))) || '-',
        }));
        rawAlerts = (alertsRes.data || []) as RiskAlertRecord[];
      }

      const studentMap = new Map(studentsMeta.map((s) => [s.id, s]));

      // Role isolation for wali_murid & siswa: strictly sanitized subset!
      if (identity.role === 'wali_murid' || identity.role === 'siswa') {
        const allowedStudentIds = new Set(
          studentsMeta
            .filter((s) =>
              identity.role === 'wali_murid'
                ? s.guardian_id === identity.userId
                : s.profile_id === identity.userId
            )
            .map((s) => s.id)
        );
        const sanitizedItems = rawAlerts
          .filter(
            (a) =>
              allowedStudentIds.has(a.student_id) &&
              a.status !== 'dismissed'
          )
          .sort(
            (a, b) =>
              RISK_SEVERITY_WEIGHT[b.severity] - RISK_SEVERITY_WEIGHT[a.severity] ||
              b.created_at.localeCompare(a.created_at)
          )
          .map((a) => {
            const stu = studentMap.get(a.student_id);
            return {
              id: a.id,
              student_id: a.student_id,
              student_name: stu?.full_name || 'Ananda',
              class_name: stu?.class_name || '-',
              risk_type: a.risk_type,
              severity: a.severity,
              status: a.status,
              created_at: a.created_at,
              guidance_message: buildParentSafeGuidance(a.risk_type, a.severity),
            };
          });

        res.json({
          data: {
            items: sanitizedItems,
            canReview: false,
            isSanitizedView: true,
          },
        });
        return;
      }

      // Apply filters for BK / Kepsek / Admin
      const filtered = rawAlerts
        .filter((a) => (!filterSeverity ? true : a.severity === filterSeverity))
        .filter((a) => (!filterType ? true : a.risk_type === filterType))
        .filter((a) => (!filterStatus ? true : a.status === filterStatus))
        .sort(
          (a, b) =>
            RISK_SEVERITY_WEIGHT[b.severity] - RISK_SEVERITY_WEIGHT[a.severity] ||
            b.created_at.localeCompare(a.created_at)
        );

      const enrichedItems = filtered.map((a) => {
        const stu = studentMap.get(a.student_id);
        return {
          ...a,
          student_name: stu?.full_name || 'Siswa',
          student_nisn: stu?.nisn || '-',
          class_name: stu?.class_name || '-',
          assigned_to_name: a.assigned_to ? profileNameMap.get(a.assigned_to) || 'Staf' : null,
          resolved_by_name: a.resolved_by ? profileNameMap.get(a.resolved_by) || 'Staf' : null,
        };
      });

      // Summary KPIs on full rawAlerts set
      const activeAlerts = rawAlerts.filter(
        (a) => a.status === 'open' || a.status === 'acknowledged'
      );
      const byType: Record<RiskType, number> = {
        attendance: 0,
        academic: 0,
        financial: 0,
        wellbeing: 0,
        discipline: 0,
      };
      const studentRiskAgg = new Map<
        string,
        {
          student_id: string;
          student_name: string;
          class_name: string;
          risk_score: number;
          high_count: number;
          active_alerts: number;
          risk_types: Set<RiskType>;
        }
      >();

      for (const a of activeAlerts) {
        byType[a.risk_type] = (byType[a.risk_type] || 0) + 1;
        const stu = studentMap.get(a.student_id);
        const curr = studentRiskAgg.get(a.student_id) || {
          student_id: a.student_id,
          student_name: stu?.full_name || 'Siswa',
          class_name: stu?.class_name || '-',
          risk_score: 0,
          high_count: 0,
          active_alerts: 0,
          risk_types: new Set<RiskType>(),
        };
        curr.risk_score += RISK_SEVERITY_WEIGHT[a.severity];
        if (a.severity === 'high') curr.high_count += 1;
        curr.active_alerts += 1;
        curr.risk_types.add(a.risk_type);
        studentRiskAgg.set(a.student_id, curr);
      }

      const top10Students = Array.from(studentRiskAgg.values())
        .sort((a, b) => b.risk_score - a.risk_score || b.high_count - a.high_count)
        .slice(0, 10)
        .map((row) => ({
          ...row,
          risk_types: Array.from(row.risk_types),
        }));

      const todayIso = getTodayWIBIso();
      const trend30d: Array<{ date: string; total: number; high: number }> = [];
      for (let offset = -29; offset <= 0; offset += 1) {
        const dIso = addDaysWIBIso(todayIso, offset);
        const dayAlerts = rawAlerts.filter((a) => a.created_at.slice(0, 10) === dIso);
        trend30d.push({
          date: dIso,
          total: dayAlerts.length,
          high: dayAlerts.filter((a) => a.severity === 'high').length,
        });
      }

      res.json({
        data: {
          items: enrichedItems,
          summary: {
            totalActive: activeAlerts.length,
            openCount: rawAlerts.filter((a) => a.status === 'open').length,
            highOpenCount: rawAlerts.filter(
              (a) => a.status === 'open' && a.severity === 'high'
            ).length,
            acknowledgedCount: rawAlerts.filter((a) => a.status === 'acknowledged').length,
            resolvedCount: rawAlerts.filter((a) => a.status === 'resolved').length,
            byType,
          },
          top10Students,
          trend30d,
          staffAssignees,
          canReview: identity.role === 'guru_bk' || identity.role === 'kepala_sekolah',
          isSanitizedView: false,
        },
      });
    })
  );

  const RiskAlertPatchSchema = z.object({
    action: z.enum(['acknowledge', 'resolve', 'dismiss', 'assign']),
    assigned_to: z.string().nullable().optional(),
    resolution_notes: z.string().trim().max(1000).optional(),
  });

  app.patch(
    '/api/risk-alerts/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (identity.role !== 'guru_bk' && identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error:
            identity.role === 'super_admin'
              ? 'Super Admin hanya memiliki akses baca pada peringatan risiko siswa.'
              : 'Hanya Guru BK atau Kepala Sekolah yang dapat menindaklanjuti peringatan risiko.',
        });
        return;
      }

      const parsed = RiskAlertPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload tindak lanjut peringatan risiko tidak valid.' });
        return;
      }

      const alertId = req.params.id;
      const { action, assigned_to, resolution_notes } = parsed.data;
      const nowIso = new Date().toISOString();

      let updated: RiskAlertRecord | null = null;
      if (identity.isDemo) {
        const target = demoRiskAlertsStore.find((a) => a.id === alertId);
        if (!target) {
          res.status(404).json({ error: 'Peringatan risiko tidak ditemukan.' });
          return;
        }
        if (action === 'acknowledge') {
          target.status = 'acknowledged';
          if (!target.assigned_to) target.assigned_to = identity.userId;
        } else if (action === 'resolve') {
          target.status = 'resolved';
          target.resolved_by = identity.userId;
          target.resolved_at = nowIso;
          target.resolution_notes = resolution_notes || target.resolution_notes || null;
        } else if (action === 'dismiss') {
          target.status = 'dismissed';
          target.resolved_by = identity.userId;
          target.resolved_at = nowIso;
          target.resolution_notes = resolution_notes || 'Ditutup setelah verifikasi.';
        } else if (action === 'assign') {
          target.assigned_to = assigned_to === undefined ? identity.userId : assigned_to;
        }
        updated = { ...target };
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const updatePatch: Record<string, unknown> = {};
        if (action === 'acknowledge') {
          updatePatch.status = 'acknowledged';
          updatePatch.assigned_to = assigned_to ?? identity.userId;
        } else if (action === 'resolve') {
          updatePatch.status = 'resolved';
          updatePatch.resolved_by = identity.userId;
          updatePatch.resolved_at = nowIso;
          if (resolution_notes !== undefined) updatePatch.resolution_notes = resolution_notes || null;
        } else if (action === 'dismiss') {
          updatePatch.status = 'dismissed';
          updatePatch.resolved_by = identity.userId;
          updatePatch.resolved_at = nowIso;
          updatePatch.resolution_notes = resolution_notes || 'Ditutup setelah verifikasi.';
        } else if (action === 'assign') {
          updatePatch.assigned_to = assigned_to === undefined ? identity.userId : assigned_to;
        }
        const { data, error } = await adminClient
          .from('risk_alerts')
          .update(updatePatch)
          .eq('id', alertId)
          .select('*')
          .maybeSingle();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        if (!data) {
          res.status(404).json({ error: 'Peringatan risiko tidak ditemukan.' });
          return;
        }
        updated = data as RiskAlertRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: `RISK_ALERT_${action.toUpperCase()}`,
        entity: 'risk_alerts',
        entityId: alertId,
        payload: { action, assigned_to: assigned_to ?? null },
      });

      res.json({ data: updated });
    })
  );

  // ==========================================================================
  // MODUL 12 — Compliance & Data Governance Dashboard
  // ==========================================================================
  const ALLOWED_RETENTION_TABLES = [
    'audit_logs',
    'copilot_messages',
    'notifications_read',
    'live_quiz_answers',
    'comments',
  ] as const;

  app.get(
    '/api/admin/compliance/overview',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (identity.role !== 'super_admin' && identity.role !== 'kepala_sekolah') {
        res.status(403).json({
          error: 'Hanya Super Admin atau Kepala Sekolah yang berwenang membuka dasbor kepatuhan data.',
        });
        return;
      }

      const actorId = typeof req.query.actor_id === 'string' ? req.query.actor_id.trim() : '';
      const entity = typeof req.query.entity === 'string' ? req.query.entity.trim() : '';
      const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from.trim() : '';
      const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to.trim() : '';
      const limit = Math.min(500, Math.max(20, Number(req.query.limit || 200)));

      let allLogs: AuditLog[] = [];
      let retentionPolicies: RetentionPolicyRecord[] = [];
      let dataRequests: DataRequestRecord[] = [];
      let profilesList: Array<{ id: string; full_name: string; role: UserRole }> = [];

      if (identity.isDemo) {
        allLogs = demoAuditLogsStore.map((l) => ({ ...l }));
        retentionPolicies = demoRetentionPoliciesStore.map((p) => ({ ...p }));
        dataRequests = demoDataRequestsStore.map((d) => ({ ...d }));
        profilesList = INITIAL_PROFILES.map((p) => {
          const ov = demoAnonymizedProfileOverrides.get(p.id);
          return {
            id: p.id,
            full_name: ov?.full_name || p.full_name,
            role: p.role,
          };
        });
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const [logsRes, polRes, drRes, profRes] = await Promise.all([
          adminClient
            .from('audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(1000),
          adminClient.from('retention_policies').select('*').order('table_name', { ascending: true }),
          adminClient
            .from('data_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
          adminClient.from('profiles').select('id, full_name, role').order('full_name'),
        ]);
        allLogs = (logsRes.data || []) as AuditLog[];
        retentionPolicies = (polRes.data || []) as RetentionPolicyRecord[];
        dataRequests = (drRes.data || []) as DataRequestRecord[];
        profilesList = (profRes.data || []) as typeof profilesList;
      }

      const profileMap = new Map(profilesList.map((p) => [p.id, p]));

      const filteredLogs = allLogs
        .filter((l) => (!actorId ? true : l.actor_id === actorId))
        .filter((l) => (!entity ? true : l.entity === entity))
        .filter((l) => (!dateFrom ? true : l.created_at.slice(0, 10) >= dateFrom))
        .filter((l) => (!dateTo ? true : l.created_at.slice(0, 10) <= dateTo))
        .slice(0, limit)
        .map((l) => {
          const actor = l.actor_id ? profileMap.get(l.actor_id) : undefined;
          return {
            ...l,
            actor_name: actor?.full_name || (l.actor_id ? 'Sistem / Staf' : 'Cron Sistem'),
            actor_role: actor?.role || 'sistem',
          };
        });

      const processingBuckets = new Map<
        string,
        { month: string; role: string; entity: string; count: number; latest_at: string }
      >();
      for (const l of allLogs) {
        const month = l.created_at.slice(0, 7);
        const actor = l.actor_id ? profileMap.get(l.actor_id) : undefined;
        const role = actor?.role || 'sistem';
        const key = `${month}|${role}|${l.entity}`;
        const existing = processingBuckets.get(key);
        if (!existing) {
          processingBuckets.set(key, {
            month,
            role,
            entity: l.entity,
            count: 1,
            latest_at: l.created_at,
          });
        } else {
          existing.count += 1;
          if (l.created_at > existing.latest_at) existing.latest_at = l.created_at;
        }
      }

      const dataProcessingSummary = Array.from(processingBuckets.values()).sort(
        (a, b) => b.month.localeCompare(a.month) || b.count - a.count
      );

      const enrichedRequests = dataRequests.map((dr) => {
        const subject = profileMap.get(dr.subject_id);
        const requester = profileMap.get(dr.requested_by);
        const handler = dr.handled_by ? profileMap.get(dr.handled_by) : undefined;
        return {
          ...dr,
          subject_name: subject?.full_name || dr.subject_id,
          requester_name: requester?.full_name || dr.requested_by,
          handler_name: handler?.full_name || null,
        };
      });

      const entityOptions = Array.from(new Set(allLogs.map((l) => l.entity))).sort();

      res.json({
        data: {
          auditLogs: filteredLogs,
          retentionPolicies,
          dataRequests: enrichedRequests,
          dataProcessingSummary,
          actorOptions: profilesList.map((p) => ({
            id: p.id,
            full_name: p.full_name,
            role: p.role,
          })),
          entityOptions,
          subjectOptions: profilesList.map((p) => ({
            id: p.id,
            full_name: p.full_name,
            role: p.role,
          })),
          canManage: identity.role === 'super_admin',
        },
      });
    })
  );

  const RetentionPolicyUpdateSchema = z.object({
    retention_days: z.number().int().min(1).max(3650).optional(),
    action: z.enum(['delete', 'anonymize']).optional(),
    is_active: z.boolean().optional(),
  });

  app.patch(
    '/api/admin/compliance/retention/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Super Admin yang berwenang mengubah kebijakan retensi data.',
        });
        return;
      }

      const parsed = RetentionPolicyUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Konfigurasi kebijakan retensi tidak valid.' });
        return;
      }

      const policyId = req.params.id;
      let updated: RetentionPolicyRecord | null = null;

      if (identity.isDemo) {
        const target = demoRetentionPoliciesStore.find((p) => p.id === policyId);
        if (!target) {
          res.status(404).json({ error: 'Kebijakan retensi tidak ditemukan.' });
          return;
        }
        if (parsed.data.retention_days !== undefined) {
          target.retention_days = parsed.data.retention_days;
        }
        if (parsed.data.action !== undefined) target.action = parsed.data.action;
        if (parsed.data.is_active !== undefined) target.is_active = parsed.data.is_active;
        updated = { ...target };
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('retention_policies')
          .update(parsed.data)
          .eq('id', policyId)
          .select('*')
          .maybeSingle();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        if (!data) {
          res.status(404).json({ error: 'Kebijakan retensi tidak ditemukan.' });
          return;
        }
        updated = data as RetentionPolicyRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'UPDATE_RETENTION_POLICY',
        entity: 'retention_policies',
        entityId: policyId,
        payload: parsed.data,
      });

      res.json({ data: updated });
    })
  );

  app.post(
    '/api/admin/compliance/retention/run',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const auth = authorizeAdminOrCronSecret(req, identity);
      if (!auth.authorized) {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Super Admin atau cron secret yang dapat menjalankan retensi data.',
        });
        return;
      }
      const retRlKey = `retention_run:${auth.actorId || getClientIp(req) || 'cron'}`;
      if (!checkSlidingRateLimit(retRlKey, 2, 60 * 60 * 1000)) {
        res.status(429).json({
          error: 'Batas eksekusi retensi data otomatis (maks 2 kali/jam) telah tercapai.',
        });
        return;
      }

      const executedAt = new Date().toISOString();
      const results: Array<{
        id: string;
        table_name: string;
        action: 'delete' | 'anonymize';
        retention_days: number;
        affected_rows: number;
        status: 'executed' | 'skipped';
        note?: string;
      }> = [];

      if (auth.isDemo) {
        for (const pol of demoRetentionPoliciesStore) {
          if (!pol.is_active) continue;
          const cutoffMs = Date.now() - pol.retention_days * 24 * 60 * 60 * 1000;
          let affected = 0;
          if (pol.table_name === 'audit_logs') {
            const before = demoAuditLogsStore.length;
            const kept = demoAuditLogsStore.filter(
              (l) => new Date(l.created_at).getTime() >= cutoffMs
            );
            affected = before - kept.length;
            demoAuditLogsStore.length = 0;
            demoAuditLogsStore.push(...kept);
          }
          pol.last_run_at = executedAt;
          results.push({
            id: pol.id,
            table_name: pol.table_name,
            action: pol.action,
            retention_days: pol.retention_days,
            affected_rows: affected,
            status: 'executed',
          });
        }
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data: policies, error: polErr } = await adminClient
          .from('retention_policies')
          .select('*')
          .eq('is_active', true);
        if (polErr) {
          res.status(500).json({ error: polErr.message });
          return;
        }

        for (const pol of (policies || []) as RetentionPolicyRecord[]) {
          if (
            !ALLOWED_RETENTION_TABLES.includes(
              pol.table_name as (typeof ALLOWED_RETENTION_TABLES)[number]
            )
          ) {
            results.push({
              id: pol.id,
              table_name: pol.table_name,
              action: pol.action,
              retention_days: pol.retention_days,
              affected_rows: 0,
              status: 'skipped',
              note: 'Tabel di luar daftar putih retensi.',
            });
            continue;
          }

          const cutoffIso = new Date(
            Date.now() - pol.retention_days * 24 * 60 * 60 * 1000
          ).toISOString();
          let affected = 0;
          let status: 'executed' | 'skipped' = 'executed';
          let note: string | undefined;

          try {
            if (pol.action === 'delete') {
              const delRes = await adminClient
                .from(pol.table_name)
                .delete({ count: 'exact' })
                .lt('created_at', cutoffIso);
              if (delRes.error) {
                status = 'skipped';
                note = delRes.error.message;
              } else {
                affected = Number(delRes.count || 0);
              }
            } else {
              // Anonymize comments safely without dropping rows
              const updRes = await adminClient
                .from(pol.table_name)
                .update({ content: '[Komentar dianonimkan oleh kebijakan retensi]', author_id: null })
                .lt('created_at', cutoffIso)
                .select('id');
              if (updRes.error) {
                status = 'skipped';
                note = updRes.error.message;
              } else {
                affected = (updRes.data || []).length;
              }
            }
          } catch (err) {
            status = 'skipped';
            note = err instanceof Error ? err.message : 'Tabel opsional belum tersedia.';
          }

          await adminClient
            .from('retention_policies')
            .update({ last_run_at: executedAt })
            .eq('id', pol.id);

          results.push({
            id: pol.id,
            table_name: pol.table_name,
            action: pol.action,
            retention_days: pol.retention_days,
            affected_rows: affected,
            status,
            note,
          });
        }
      }

      await recordAuditLogSafe({
        isDemo: auth.isDemo,
        actorId: identity?.userId || auth.actorId,
        action: 'RUN_RETENTION_POLICIES',
        entity: 'retention_policies',
        payload: { executedAt, results },
      });

      res.json({ data: { executedAt, results } });
    })
  );

  app.get(
    '/api/compliance/my-requests',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const mine = demoDataRequestsStore.filter(
          (r) => r.requested_by === identity.userId || r.subject_id === identity.userId
        );
        res.json({ data: mine });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
        return;
      }
      const { data, error } = await adminClient
        .from('data_requests')
        .select('*')
        .or(`requested_by.eq.${identity.userId},subject_id.eq.${identity.userId}`)
        .order('created_at', { ascending: false });
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: data || [] });
    })
  );

  const CreateDataRequestSchema = z.object({
    request_type: z.enum(['access', 'delete', 'rectify', 'portability']),
    subject_type: z.enum(['siswa', 'wali_murid', 'guru', 'guru_bk', 'staff']),
    subject_id: z.string().min(1).max(128),
    reason: z.string().trim().max(1000).optional(),
  });

  app.post(
    '/api/admin/compliance/data-requests',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const parsed = CreateDataRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload permintaan data tidak valid.' });
        return;
      }

      const { request_type, subject_type, subject_id, reason } = parsed.data;
      if (identity.role !== 'super_admin' && subject_id !== identity.userId) {
        let isOwnChild = false;
        if (identity.role === 'wali_murid') {
          if (identity.isDemo) {
            isOwnChild = INITIAL_STUDENTS.some(
              (s) =>
                s.guardian_id === identity.userId &&
                (s.profile_id === subject_id || s.id === subject_id)
            );
          } else {
            const adminClient = createServerAdminClient();
            if (adminClient) {
              const { data: child } = await adminClient
                .from('students')
                .select('id')
                .eq('guardian_id', identity.userId)
                .or(`profile_id.eq.${subject_id},id.eq.${subject_id}`)
                .maybeSingle();
              isOwnChild = Boolean(child);
            }
          }
        }
        if (!isOwnChild) {
          res.status(403).json({
            error: 'Anda hanya dapat mengajukan permintaan data untuk diri sendiri atau anak perwalian Anda.',
          });
          return;
        }
      }

      const created: DataRequestRecord = {
        id: crypto.randomUUID(),
        request_type: request_type as DataRequestType,
        subject_type: subject_type as DataSubjectType,
        subject_id,
        requested_by: identity.userId,
        reason: reason || null,
        status: 'pending',
        response_notes: null,
        export_object_key: null,
        fulfilled_at: null,
        rejection_reason: null,
        handled_by: null,
        created_at: new Date().toISOString(),
      };

      if (identity.isDemo) {
        demoDataRequestsStore.unshift(created);
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('data_requests')
          .insert({
            request_type: created.request_type,
            subject_type: created.subject_type,
            subject_id: created.subject_id,
            requested_by: created.requested_by,
            reason: created.reason,
            status: 'pending',
          })
          .select('*')
          .single();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        Object.assign(created, data);
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'CREATE_DATA_REQUEST',
        entity: 'data_requests',
        entityId: created.id,
        payload: { request_type, subject_type, subject_id },
      });

      res.status(201).json({ data: created });
    })
  );

  const ProcessDataRequestSchema = z.object({
    action: z.enum(['processing', 'fulfill', 'reject']),
    response_notes: z.string().trim().max(1000).optional(),
    rejection_reason: z.string().trim().max(1000).optional(),
  });

  app.post(
    '/api/admin/compliance/data-requests/:id/process',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Super Admin yang berwenang memproses permintaan data subjek.',
        });
        return;
      }

      const parsed = ProcessDataRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pemrosesan permintaan data tidak valid.' });
        return;
      }

      const reqId = req.params.id;
      const { action, response_notes, rejection_reason } = parsed.data;
      if (action === 'reject' && (!rejection_reason || rejection_reason.length < 3)) {
        res.status(400).json({ error: 'Alasan penolakan wajib diisi minimal 3 karakter.' });
        return;
      }

      let targetReq: DataRequestRecord | null = null;
      if (identity.isDemo) {
        targetReq = demoDataRequestsStore.find((r) => r.id === reqId) || null;
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data } = await adminClient
          .from('data_requests')
          .select('*')
          .eq('id', reqId)
          .maybeSingle();
        targetReq = (data as DataRequestRecord | null) || null;
      }

      if (!targetReq) {
        res.status(404).json({ error: 'Permintaan data tidak ditemukan.' });
        return;
      }

      const nowIso = new Date().toISOString();
      let exportObjectKey: string | null = targetReq.export_object_key || null;
      let nextStatus: DataRequestStatus = targetReq.status;
      let nextNotes = response_notes || targetReq.response_notes || null;
      let nextFulfilledAt = targetReq.fulfilled_at;
      let nextRejection = targetReq.rejection_reason;

      if (action === 'processing') {
        nextStatus = 'processing';
        nextNotes = response_notes || 'Sedang diverifikasi oleh tim tata usaha.';
      } else if (action === 'reject') {
        nextStatus = 'rejected';
        nextRejection = rejection_reason || 'Ditolak oleh admin.';
        nextNotes = response_notes || nextNotes;
      } else if (action === 'fulfill') {
        nextStatus = 'fulfilled';
        nextFulfilledAt = nowIso;

        if (targetReq.request_type === 'access' || targetReq.request_type === 'portability') {
          let bundlePayload: Record<string, unknown> = {};
          if (identity.isDemo) {
            const prof = INITIAL_PROFILES.find((p) => p.id === targetReq!.subject_id);
            const stu = INITIAL_STUDENTS.find(
              (s) => s.profile_id === targetReq!.subject_id || s.id === targetReq!.subject_id
            );
            bundlePayload = {
              exported_at: nowIso,
              schema: 'sakusekolah.compliance.subject_export.v1',
              subject: {
                subject_id: targetReq.subject_id,
                subject_type: targetReq.subject_type,
                profile: prof || null,
                student: stu || null,
              },
              records: {
                attendances: stu
                  ? INITIAL_ATTENDANCES.filter((a) => a.student_id === stu.id)
                  : [],
                grades: stu
                  ? INITIAL_GRADE_ENTRIES.filter((g) => g.student_id === stu.id)
                  : [],
                invoices: stu
                  ? INITIAL_INVOICES.filter((i) => i.student_id === stu.id)
                  : [],
                certifications: demoCertificationsStore.filter(
                  (c) => c.teacher_id === targetReq!.subject_id
                ),
                professional_development: demoPdStore.filter(
                  (p) => p.teacher_id === targetReq!.subject_id
                ),
                audit_logs: demoAuditLogsStore
                  .filter((l) => l.actor_id === targetReq!.subject_id)
                  .slice(0, 50),
              },
            };
          } else {
            const adminClient = createServerAdminClient()!;
            const [profRes, stuRes, logsRes, certRes, pdRes] = await Promise.all([
              adminClient
                .from('profiles')
                .select('id, full_name, role, nisn, nip, phone, created_at')
                .eq('id', targetReq.subject_id)
                .maybeSingle(),
              adminClient
                .from('students')
                .select('*')
                .or(`profile_id.eq.${targetReq.subject_id},id.eq.${targetReq.subject_id}`)
                .maybeSingle(),
              adminClient
                .from('audit_logs')
                .select('id, action, entity, entity_id, created_at')
                .eq('actor_id', targetReq.subject_id)
                .order('created_at', { ascending: false })
                .limit(100),
              adminClient
                .from('certifications')
                .select('*')
                .eq('teacher_id', targetReq.subject_id),
              adminClient
                .from('professional_development')
                .select('*')
                .eq('teacher_id', targetReq.subject_id),
            ]);

            const stuId = stuRes.data?.id ? String(stuRes.data.id) : null;
            let attRows: unknown[] = [];
            let gradeRows: unknown[] = [];
            let invRows: unknown[] = [];
            if (stuId) {
              const [aRes, gRes, iRes] = await Promise.all([
                adminClient.from('attendances').select('*').eq('student_id', stuId).limit(200),
                adminClient.from('grade_entries').select('*').eq('student_id', stuId).limit(200),
                adminClient.from('invoices').select('*').eq('student_id', stuId).limit(200),
              ]);
              attRows = aRes.data || [];
              gradeRows = gRes.data || [];
              invRows = iRes.data || [];
            }

            bundlePayload = {
              exported_at: nowIso,
              schema: 'sakusekolah.compliance.subject_export.v1',
              subject: {
                subject_id: targetReq.subject_id,
                subject_type: targetReq.subject_type,
                profile: profRes.data || null,
                student: stuRes.data || null,
              },
              records: {
                attendances: attRows,
                grades: gradeRows,
                invoices: invRows,
                certifications: certRes.data || [],
                professional_development: pdRes.data || [],
                audit_logs: logsRes.data || [],
              },
            };
          }

          const jsonBuffer = Buffer.from(JSON.stringify(bundlePayload, null, 2), 'utf8');
          const safeAdmin = identity.userId.replace(/[^a-zA-Z0-9_-]/g, '');
          exportObjectKey = `users/${safeAdmin}/compliance_export/${targetReq.id}.json`;
          const stored = await putObjectBuffer({
            objectKey: exportObjectKey,
            body: jsonBuffer,
            contentType: 'application/json',
          });
          if (stored.mode === 'preview_local') {
            setLocalPreviewObject(exportObjectKey, {
              buffer: jsonBuffer,
              contentType: 'application/json',
              uploadedBy: identity.userId,
              createdAt: Date.now(),
            });
          }
          nextNotes =
            response_notes ||
            'Paket data JSON berhasil dibuat dan tautan unduhan terenkripsi telah disiapkan.';
        } else if (targetReq.request_type === 'delete') {
          const shortTag = targetReq.subject_id.slice(0, 6);
          if (identity.isDemo) {
            demoAnonymizedProfileOverrides.set(targetReq.subject_id, {
              full_name: `Pengguna Dianonimkan #${shortTag}`,
            });
          } else {
            const adminClient = createServerAdminClient()!;
            await adminClient
              .from('profiles')
              .update({
                full_name: `Pengguna Dianonimkan #${shortTag}`,
                phone: null,
                nisn: null,
                nip: null,
              })
              .eq('id', targetReq.subject_id);
          }
          nextNotes =
            response_notes ||
            `Data identitas pribadi subjek #${shortTag} telah dianonimkan sesuai kebijakan penghapusan data.`;
        } else {
          nextNotes =
            response_notes || 'Permintaan perbaikan (rectification) data telah ditindaklanjuti.';
        }
      }

      if (identity.isDemo) {
        targetReq.status = nextStatus;
        targetReq.response_notes = nextNotes;
        targetReq.export_object_key = exportObjectKey;
        targetReq.fulfilled_at = nextFulfilledAt;
        targetReq.rejection_reason = nextRejection;
        targetReq.handled_by = identity.userId;
      } else {
        const adminClient = createServerAdminClient()!;
        const { data: upd, error: updErr } = await adminClient
          .from('data_requests')
          .update({
            status: nextStatus,
            response_notes: nextNotes,
            export_object_key: exportObjectKey,
            fulfilled_at: nextFulfilledAt,
            rejection_reason: nextRejection,
            handled_by: identity.userId,
          })
          .eq('id', reqId)
          .select('*')
          .single();
        if (updErr) {
          res.status(500).json({ error: updErr.message });
          return;
        }
        targetReq = upd as DataRequestRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: `DATA_REQUEST_${action.toUpperCase()}`,
        entity: 'data_requests',
        entityId: reqId,
        payload: {
          request_type: targetReq.request_type,
          status: nextStatus,
          export_object_key: exportObjectKey,
        },
      });

      res.json({ data: targetReq });
    })
  );

  // ==========================================================================
  // MODUL 13 — Teacher Certification & Professional Development
  // ==========================================================================
  function computeCertDerivedStatus(cert: CertificationRecord, todayIso: string, plus30Iso: string) {
    let effectiveStatus: CertificationStatus = cert.status;
    let daysUntilExpiry: number | null = null;
    let isExpiringSoon = false;

    if (cert.expires_at) {
      const expMs = new Date(`${cert.expires_at}T00:00:00Z`).getTime();
      const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
      daysUntilExpiry = Math.ceil((expMs - todayMs) / (24 * 60 * 60 * 1000));
      if (cert.status !== 'revoked') {
        if (cert.expires_at < todayIso) {
          effectiveStatus = 'expired';
        } else {
          effectiveStatus = 'active';
          if (cert.expires_at <= plus30Iso) {
            isExpiringSoon = true;
          }
        }
      }
    }

    return { effectiveStatus, daysUntilExpiry, isExpiringSoon };
  }

  app.get(
    '/api/certifications/overview',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const allowed: UserRole[] = ['super_admin', 'kepala_sekolah', 'guru', 'guru_bk'];
      if (!allowed.includes(identity.role)) {
        res.status(403).json({
          error: 'Role Anda tidak memiliki akses ke modul sertifikasi & pengembangan profesi guru.',
        });
        return;
      }

      const todayIso = getTodayWIBIso();
      const plus30Iso = addDaysWIBIso(todayIso, 30);
      const currentYear = todayIso.slice(0, 4);
      const filterTeacherId =
        typeof req.query.teacher_id === 'string' && req.query.teacher_id !== 'all'
          ? req.query.teacher_id
          : '';
      const filterStatus =
        typeof req.query.status === 'string' && req.query.status !== 'all'
          ? req.query.status
          : '';

      let rawCerts: CertificationRecord[] = [];
      let rawPd: ProfessionalDevelopmentRecord[] = [];
      let teachers: Array<{ id: string; full_name: string; role: UserRole }> = [];

      if (identity.isDemo) {
        rawCerts = demoCertificationsStore.map((c) => ({ ...c }));
        rawPd = demoPdStore.map((p) => ({ ...p }));
        teachers = INITIAL_PROFILES.filter(
          (p) => p.role === 'guru' || p.role === 'guru_bk'
        ).map((p) => ({ id: p.id, full_name: p.full_name, role: p.role }));
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const [certRes, pdRes, profRes] = await Promise.all([
          adminClient.from('certifications').select('*').order('created_at', { ascending: false }),
          adminClient
            .from('professional_development')
            .select('*')
            .order('created_at', { ascending: false }),
          adminClient
            .from('profiles')
            .select('id, full_name, role')
            .in('role', ['guru', 'guru_bk'])
            .order('full_name'),
        ]);
        if (certRes.error) {
          res.status(500).json({ error: certRes.error.message });
          return;
        }
        if (pdRes.error) {
          res.status(500).json({ error: pdRes.error.message });
          return;
        }
        rawCerts = (certRes.data || []) as CertificationRecord[];
        rawPd = (pdRes.data || []) as ProfessionalDevelopmentRecord[];
        teachers = (profRes.data || []) as typeof teachers;
      }

      const isSelfOnly = identity.role === 'guru' || identity.role === 'guru_bk';
      const scopedTeachers = isSelfOnly
        ? teachers.filter((t) => t.id === identity.userId)
        : teachers;
      const teacherMap = new Map(teachers.map((t) => [t.id, t]));

      const scopedCerts = rawCerts
        .filter((c) => (isSelfOnly ? c.teacher_id === identity.userId : true))
        .filter((c) => (!filterTeacherId || isSelfOnly ? true : c.teacher_id === filterTeacherId))
        .map((c) => {
          const derived = computeCertDerivedStatus(c, todayIso, plus30Iso);
          const teacher = teacherMap.get(c.teacher_id);
          return {
            ...c,
            approval_status: (c.approval_status || 'approved') as TeacherApprovalStatus,
            effective_status: derived.effectiveStatus,
            days_until_expiry: derived.daysUntilExpiry,
            is_expiring_soon: derived.isExpiringSoon,
            teacher_name: teacher?.full_name || 'Guru',
            teacher_role: teacher?.role || 'guru',
          };
        })
        .filter((c) => {
          if (!filterStatus) return true;
          if (filterStatus === 'expiring_soon') return c.is_expiring_soon;
          if (filterStatus === 'pending') return c.approval_status === 'pending';
          return c.effective_status === filterStatus;
        });

      const scopedPd = rawPd
        .filter((p) => (isSelfOnly ? p.teacher_id === identity.userId : true))
        .filter((p) => (!filterTeacherId || isSelfOnly ? true : p.teacher_id === filterTeacherId))
        .map((p) => {
          const teacher = teacherMap.get(p.teacher_id);
          return {
            ...p,
            approval_status: (p.approval_status || 'approved') as TeacherApprovalStatus,
            teacher_name: teacher?.full_name || 'Guru',
            teacher_role: teacher?.role || 'guru',
          };
        });

      const teacherSummary = scopedTeachers.map((t) => {
        const tCerts = rawCerts
          .filter((c) => c.teacher_id === t.id && (c.approval_status || 'approved') === 'approved')
          .map((c) => computeCertDerivedStatus(c, todayIso, plus30Iso));
        const tPdApproved = rawPd.filter(
          (p) => p.teacher_id === t.id && (p.approval_status || 'approved') === 'approved'
        );
        const totalPdHoursThisYear = tPdApproved
          .filter((p) => (p.completed_at || '').startsWith(currentYear))
          .reduce((sum, p) => sum + Number(p.hours || 0), 0);
        const totalPdHoursAllTime = tPdApproved.reduce(
          (sum, p) => sum + Number(p.hours || 0),
          0
        );
        const pendingSubmissionsCount =
          rawCerts.filter((c) => c.teacher_id === t.id && c.approval_status === 'pending').length +
          rawPd.filter((p) => p.teacher_id === t.id && p.approval_status === 'pending').length;

        return {
          teacher_id: t.id,
          teacher_name: t.full_name,
          teacher_role: t.role,
          totalCerts: tCerts.length,
          activeCount: tCerts.filter((c) => c.effectiveStatus === 'active').length,
          expiringSoonCount: tCerts.filter((c) => c.isExpiringSoon).length,
          expiredCount: tCerts.filter((c) => c.effectiveStatus === 'expired').length,
          totalPdHoursThisYear,
          totalPdHoursAllTime,
          pendingSubmissionsCount,
        };
      });

      const stats = {
        totalCerts: scopedCerts.length,
        activeCount: scopedCerts.filter((c) => c.effective_status === 'active').length,
        expiringSoonCount: scopedCerts.filter((c) => c.is_expiring_soon).length,
        expiredCount: scopedCerts.filter((c) => c.effective_status === 'expired').length,
        pendingApprovalsCount:
          scopedCerts.filter((c) => c.approval_status === 'pending').length +
          scopedPd.filter((p) => p.approval_status === 'pending').length,
        totalPdHoursThisYear: teacherSummary.reduce((sum, s) => sum + s.totalPdHoursThisYear, 0),
      };

      res.json({
        data: {
          certifications: scopedCerts,
          professionalDevelopment: scopedPd,
          teacherSummary,
          teachers: scopedTeachers,
          stats,
          canManageAll: identity.role === 'super_admin',
          isReadOnly: identity.role === 'kepala_sekolah',
        },
      });
    })
  );

  const CreateCertificationSchema = z.object({
    teacher_id: z.string().min(1).max(128).optional(),
    name: z.string().trim().min(3).max(200),
    issuer: z.string().trim().min(2).max(200),
    issued_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    document_key: z.string().max(512).nullable().optional(),
    status: z.enum(['active', 'expired', 'revoked']).optional(),
  });

  app.post(
    '/api/certifications',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (
        identity.role !== 'super_admin' &&
        identity.role !== 'guru' &&
        identity.role !== 'guru_bk'
      ) {
        res.status(403).json({ error: 'Anda tidak memiliki izin menambah data sertifikasi.' });
        return;
      }

      const parsed = CreateCertificationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data sertifikasi tidak valid. Periksa nama, penerbit, dan tanggal.' });
        return;
      }

      const todayIso = getTodayWIBIso();
      const targetTeacherId =
        identity.role === 'super_admin'
          ? parsed.data.teacher_id || identity.userId
          : identity.userId;
      const approvalStatus: TeacherApprovalStatus =
        identity.role === 'super_admin' ? 'approved' : 'pending';
      const computedStatus: CertificationStatus =
        parsed.data.status === 'revoked'
          ? 'revoked'
          : parsed.data.expires_at && parsed.data.expires_at < todayIso
            ? 'expired'
            : parsed.data.status || 'active';

      const created: CertificationRecord = {
        id: crypto.randomUUID(),
        teacher_id: targetTeacherId,
        name: parsed.data.name,
        issuer: parsed.data.issuer,
        issued_date: parsed.data.issued_date,
        expires_at: parsed.data.expires_at || null,
        document_key: parsed.data.document_key || null,
        status: computedStatus,
        approval_status: approvalStatus,
        created_at: new Date().toISOString(),
      };

      if (identity.isDemo) {
        demoCertificationsStore.unshift(created);
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('certifications')
          .insert({
            teacher_id: created.teacher_id,
            name: created.name,
            issuer: created.issuer,
            issued_date: created.issued_date,
            expires_at: created.expires_at,
            document_key: created.document_key,
            status: created.status,
            approval_status: created.approval_status,
          })
          .select('*')
          .single();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        Object.assign(created, data);
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'CREATE_CERTIFICATION',
        entity: 'certifications',
        entityId: created.id,
        payload: { teacher_id: targetTeacherId, approval_status: approvalStatus },
      });

      res.status(201).json({ data: created });
    })
  );

  const UpdateCertificationSchema = z.object({
    name: z.string().trim().min(3).max(200).optional(),
    issuer: z.string().trim().min(2).max(200).optional(),
    issued_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    status: z.enum(['active', 'expired', 'revoked']).optional(),
    approval_status: z.enum(['pending', 'approved', 'rejected']).optional(),
  });

  app.patch(
    '/api/certifications/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Super Admin yang berwenang memverifikasi atau mengubah sertifikasi.',
        });
        return;
      }

      const parsed = UpdateCertificationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan sertifikasi tidak valid.' });
        return;
      }

      const certId = req.params.id;
      let updated: CertificationRecord | null = null;

      if (identity.isDemo) {
        const target = demoCertificationsStore.find((c) => c.id === certId);
        if (!target) {
          res.status(404).json({ error: 'Data sertifikasi tidak ditemukan.' });
          return;
        }
        Object.assign(target, parsed.data);
        updated = { ...target };
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('certifications')
          .update(parsed.data)
          .eq('id', certId)
          .select('*')
          .maybeSingle();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        if (!data) {
          res.status(404).json({ error: 'Data sertifikasi tidak ditemukan.' });
          return;
        }
        updated = data as CertificationRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'UPDATE_CERTIFICATION',
        entity: 'certifications',
        entityId: certId,
        payload: parsed.data,
      });

      res.json({ data: updated });
    })
  );

  app.delete(
    '/api/certifications/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const certId = req.params.id;

      if (identity.isDemo) {
        const idx = demoCertificationsStore.findIndex((c) => c.id === certId);
        if (idx === -1) {
          res.status(404).json({ error: 'Data sertifikasi tidak ditemukan.' });
          return;
        }
        const target = demoCertificationsStore[idx];
        const canOwnerDeletePending =
          (identity.role === 'guru' || identity.role === 'guru_bk') &&
          target.teacher_id === identity.userId &&
          target.approval_status === 'pending';
        if (identity.role !== 'super_admin' && !canOwnerDeletePending) {
          res.status(403).json({ error: 'Anda tidak berwenang menghapus sertifikasi ini.' });
          return;
        }
        demoCertificationsStore.splice(idx, 1);
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('certifications')
          .select('id, teacher_id, approval_status')
          .eq('id', certId)
          .maybeSingle();
        if (!existing) {
          res.status(404).json({ error: 'Data sertifikasi tidak ditemukan.' });
          return;
        }
        const canOwnerDeletePending =
          (identity.role === 'guru' || identity.role === 'guru_bk') &&
          existing.teacher_id === identity.userId &&
          existing.approval_status === 'pending';
        if (identity.role !== 'super_admin' && !canOwnerDeletePending) {
          res.status(403).json({ error: 'Anda tidak berwenang menghapus sertifikasi ini.' });
          return;
        }
        await adminClient.from('certifications').delete().eq('id', certId);
      }

      res.json({ data: { deleted: true, id: certId } });
    })
  );

  const CreatePdSchema = z.object({
    teacher_id: z.string().min(1).max(128).optional(),
    title: z.string().trim().min(3).max(200),
    provider: z.string().trim().max(200).nullable().optional(),
    hours: z.number().int().min(1).max(1000).nullable().optional(),
    completed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    document_key: z.string().max(512).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  });

  app.post(
    '/api/pd',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (
        identity.role !== 'super_admin' &&
        identity.role !== 'guru' &&
        identity.role !== 'guru_bk'
      ) {
        res.status(403).json({ error: 'Anda tidak memiliki izin menambah catatan PD.' });
        return;
      }

      const parsed = CreatePdSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data pengembangan profesi tidak valid.' });
        return;
      }

      const targetTeacherId =
        identity.role === 'super_admin'
          ? parsed.data.teacher_id || identity.userId
          : identity.userId;
      const approvalStatus: TeacherApprovalStatus =
        identity.role === 'super_admin' ? 'approved' : 'pending';

      const created: ProfessionalDevelopmentRecord = {
        id: crypto.randomUUID(),
        teacher_id: targetTeacherId,
        title: parsed.data.title,
        provider: parsed.data.provider || null,
        hours: parsed.data.hours ?? null,
        completed_at: parsed.data.completed_at || getTodayWIBIso(),
        document_key: parsed.data.document_key || null,
        notes: parsed.data.notes || null,
        approval_status: approvalStatus,
        created_at: new Date().toISOString(),
      };

      if (identity.isDemo) {
        demoPdStore.unshift(created);
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('professional_development')
          .insert({
            teacher_id: created.teacher_id,
            title: created.title,
            provider: created.provider,
            hours: created.hours,
            completed_at: created.completed_at,
            document_key: created.document_key,
            notes: created.notes,
            approval_status: created.approval_status,
          })
          .select('*')
          .single();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        Object.assign(created, data);
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'CREATE_PD_RECORD',
        entity: 'professional_development',
        entityId: created.id,
        payload: { teacher_id: targetTeacherId, hours: created.hours, approval_status: approvalStatus },
      });

      res.status(201).json({ data: created });
    })
  );

  const UpdatePdSchema = z.object({
    title: z.string().trim().min(3).max(200).optional(),
    provider: z.string().trim().max(200).nullable().optional(),
    hours: z.number().int().min(1).max(1000).nullable().optional(),
    completed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    approval_status: z.enum(['pending', 'approved', 'rejected']).optional(),
  });

  app.patch(
    '/api/pd/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity || identity.role !== 'super_admin') {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Super Admin yang berwenang memverifikasi atau mengubah catatan PD.',
        });
        return;
      }

      const parsed = UpdatePdSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload pembaruan catatan PD tidak valid.' });
        return;
      }

      const pdId = req.params.id;
      let updated: ProfessionalDevelopmentRecord | null = null;
      if (identity.isDemo) {
        const target = demoPdStore.find((p) => p.id === pdId);
        if (!target) {
          res.status(404).json({ error: 'Catatan PD tidak ditemukan.' });
          return;
        }
        Object.assign(target, parsed.data);
        updated = { ...target };
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('professional_development')
          .update(parsed.data)
          .eq('id', pdId)
          .select('*')
          .maybeSingle();
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        if (!data) {
          res.status(404).json({ error: 'Catatan PD tidak ditemukan.' });
          return;
        }
        updated = data as ProfessionalDevelopmentRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'UPDATE_PD_RECORD',
        entity: 'professional_development',
        entityId: pdId,
        payload: parsed.data,
      });

      res.json({ data: updated });
    })
  );

  app.delete(
    '/api/pd/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const pdId = req.params.id;

      if (identity.isDemo) {
        const idx = demoPdStore.findIndex((p) => p.id === pdId);
        if (idx === -1) {
          res.status(404).json({ error: 'Catatan PD tidak ditemukan.' });
          return;
        }
        const target = demoPdStore[idx];
        const canOwnerDeletePending =
          (identity.role === 'guru' || identity.role === 'guru_bk') &&
          target.teacher_id === identity.userId &&
          target.approval_status === 'pending';
        if (identity.role !== 'super_admin' && !canOwnerDeletePending) {
          res.status(403).json({ error: 'Anda tidak berwenang menghapus catatan PD ini.' });
          return;
        }
        demoPdStore.splice(idx, 1);
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data: existing } = await adminClient
          .from('professional_development')
          .select('id, teacher_id, approval_status')
          .eq('id', pdId)
          .maybeSingle();
        if (!existing) {
          res.status(404).json({ error: 'Catatan PD tidak ditemukan.' });
          return;
        }
        const canOwnerDeletePending =
          (identity.role === 'guru' || identity.role === 'guru_bk') &&
          existing.teacher_id === identity.userId &&
          existing.approval_status === 'pending';
        if (identity.role !== 'super_admin' && !canOwnerDeletePending) {
          res.status(403).json({ error: 'Anda tidak berwenang menghapus catatan PD ini.' });
          return;
        }
        await adminClient.from('professional_development').delete().eq('id', pdId);
      }

      res.json({ data: { deleted: true, id: pdId } });
    })
  );

  // ==========================================================================
  // MODUL 14 — MULTI-LANGUAGE CONTENT TRANSLATIONS
  // ==========================================================================
  app.get(
    '/api/translations',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      const isStaff =
        identity &&
        (identity.role === 'super_admin' ||
          identity.role === 'kepala_sekolah' ||
          identity.role === 'guru');
      const entityType =
        typeof req.query.entity_type === 'string' ? req.query.entity_type : null;
      const entityId =
        typeof req.query.entity_id === 'string' ? req.query.entity_id : null;
      const localeFilter =
        typeof req.query.locale === 'string' ? req.query.locale : null;

      if (!identity || identity.isDemo) {
        const items = demoTranslationsStore.filter((t) => {
          if (!isStaff && t.status !== 'published') return false;
          if (entityType && t.entity_type !== entityType) return false;
          if (entityId && t.entity_id !== entityId) return false;
          if (localeFilter && t.locale !== localeFilter) return false;
          return true;
        });
        res.json({ data: { items } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
        return;
      }
      let query = adminClient.from('content_translations').select('*');
      if (!isStaff) query = query.eq('status', 'published');
      if (entityType) query = query.eq('entity_type', entityType);
      if (entityId) query = query.eq('entity_id', entityId);
      if (localeFilter) query = query.eq('locale', localeFilter);
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: { items: data || [] } });
    })
  );

  app.put(
    '/api/translations',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' &&
          identity.role !== 'kepala_sekolah' &&
          identity.role !== 'guru')
      ) {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Guru, Kepala Sekolah, atau Super Admin yang dapat mengelola terjemahan.',
        });
        return;
      }

      const parsed = ContentTranslationUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload terjemahan konten tidak valid.' });
        return;
      }

      const nowIso = new Date().toISOString();
      let saved: ContentTranslationRecord;

      if (identity.isDemo) {
        const idx = demoTranslationsStore.findIndex(
          (t) =>
            t.entity_type === parsed.data.entity_type &&
            t.entity_id === parsed.data.entity_id &&
            t.locale === parsed.data.locale
        );
        if (idx >= 0) {
          demoTranslationsStore[idx] = {
            ...demoTranslationsStore[idx],
            title: parsed.data.title,
            content: parsed.data.content,
            status: parsed.data.status,
            translated_by: identity.userId,
          };
          saved = { ...demoTranslationsStore[idx] };
        } else {
          saved = {
            id: crypto.randomUUID(),
            entity_type: parsed.data.entity_type,
            entity_id: parsed.data.entity_id,
            locale: parsed.data.locale,
            title: parsed.data.title,
            content: parsed.data.content,
            status: parsed.data.status,
            translated_by: identity.userId,
            created_at: nowIso,
          };
          demoTranslationsStore.unshift(saved);
        }
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('content_translations')
          .upsert(
            {
              entity_type: parsed.data.entity_type,
              entity_id: parsed.data.entity_id,
              locale: parsed.data.locale,
              title: parsed.data.title,
              content: parsed.data.content,
              status: parsed.data.status,
              translated_by: identity.userId,
            },
            { onConflict: 'entity_type,entity_id,locale' }
          )
          .select('*')
          .single();
        if (error || !data) {
          res.status(500).json({ error: error?.message || 'Gagal menyimpan terjemahan.' });
          return;
        }
        saved = data as ContentTranslationRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'UPSERT_TRANSLATION',
        entity: 'content_translations',
        entityId: saved.id,
        payload: {
          entity_type: saved.entity_type,
          entity_id: saved.entity_id,
          locale: saved.locale,
          status: saved.status,
        },
      });

      res.json({ data: saved });
    })
  );

  app.post(
    '/api/translations/ai-draft',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (
        !identity ||
        (identity.role !== 'super_admin' &&
          identity.role !== 'kepala_sekolah' &&
          identity.role !== 'guru')
      ) {
        res.status(identity ? 403 : 401).json({
          error: 'Hanya Guru, Kepala Sekolah, atau Super Admin yang dapat menggunakan asisten terjemahan AI.',
        });
        return;
      }

      if (!checkSlidingRateLimit(`ai_translate:${identity.userId}`, 15, 60 * 60 * 1000)) {
        res.status(429).json({
          error: 'Batas permintaan terjemahan AI (maks 15 kali/jam) telah tercapai.',
        });
        return;
      }

      const parsed = AiTranslationDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input terjemahan AI tidak valid.' });
        return;
      }

      let translated: { title: string; content: string };
      let usedFallback = false;
      try {
        translated = await translateContentWithGemini({
          title: parsed.data.title,
          content: parsed.data.content,
          targetLocale: parsed.data.target_locale,
          entityType: parsed.data.entity_type,
        });
      } catch (err) {
        if (err instanceof GeminiUnavailableError && identity.isDemo) {
          usedFallback = true;
          translated = {
            title: `[EN Draft] ${parsed.data.title}`,
            content: `[English Draft Review Needed]\n\n${parsed.data.content}`,
          };
        } else if (err instanceof GeminiUnavailableError) {
          res.status(503).json({ error: err.message });
          return;
        } else {
          res.status(422).json({
            error: err instanceof Error ? err.message : 'Gagal menerjemahkan konten.',
          });
          return;
        }
      }

      recordAiUsageMetric('content_translation', usedFallback);

      const entityId = parsed.data.entity_id || crypto.randomUUID();
      const nowIso = new Date().toISOString();
      let draftRecord: ContentTranslationRecord = {
        id: crypto.randomUUID(),
        entity_type: parsed.data.entity_type,
        entity_id: entityId,
        locale: parsed.data.target_locale,
        title: translated.title,
        content: translated.content,
        status: 'draft',
        translated_by: identity.userId,
        created_at: nowIso,
      };

      if (parsed.data.save_draft && parsed.data.entity_id) {
        if (identity.isDemo) {
          const idx = demoTranslationsStore.findIndex(
            (t) =>
              t.entity_type === draftRecord.entity_type &&
              t.entity_id === draftRecord.entity_id &&
              t.locale === draftRecord.locale
          );
          if (idx >= 0) {
            demoTranslationsStore[idx] = {
              ...demoTranslationsStore[idx],
              title: draftRecord.title,
              content: draftRecord.content,
              status: 'draft',
              translated_by: identity.userId,
            };
            draftRecord = { ...demoTranslationsStore[idx] };
          } else {
            demoTranslationsStore.unshift(draftRecord);
          }
        } else {
          const adminClient = createServerAdminClient();
          if (adminClient) {
            const { data } = await adminClient
              .from('content_translations')
              .upsert(
                {
                  entity_type: draftRecord.entity_type,
                  entity_id: draftRecord.entity_id,
                  locale: draftRecord.locale,
                  title: draftRecord.title,
                  content: draftRecord.content,
                  status: 'draft',
                  translated_by: identity.userId,
                },
                { onConflict: 'entity_type,entity_id,locale' }
              )
              .select('*')
              .maybeSingle();
            if (data) draftRecord = data as ContentTranslationRecord;
          }
        }
      }

      res.json({ data: draftRecord });
    })
  );

  // ==========================================================================
  // MODUL 15C — USER CONSENTS (PRIVACY & WELLBEING CONSENT)
  // ==========================================================================
  app.get(
    '/api/consents',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }

      if (identity.isDemo) {
        const items = demoUserConsentsStore.filter((c) => c.user_id === identity.userId);
        res.json({ data: { items } });
        return;
      }

      const adminClient = createServerAdminClient();
      if (!adminClient) {
        res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
        return;
      }
      const { data, error } = await adminClient
        .from('user_consents')
        .select('*')
        .eq('user_id', identity.userId);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ data: { items: data || [] } });
    })
  );

  app.post(
    '/api/consents',
    asyncHandler(async (req: Request, res: Response) => {
      const identity = await resolveRequestIdentity(req);
      if (!identity) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      const parsed = UserConsentUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload persetujuan tidak valid.' });
        return;
      }

      const consented =
        typeof parsed.data.consented === 'boolean'
          ? parsed.data.consented
          : Boolean(parsed.data.accepted);
      const policyVersion = parsed.data.policy_version || '2026-12-10';
      const nowIso = new Date().toISOString();
      let saved: UserConsentRecord;

      if (identity.isDemo) {
        const idx = demoUserConsentsStore.findIndex(
          (c) =>
            c.user_id === identity.userId &&
            c.consent_type === parsed.data.consent_type
        );
        if (idx >= 0) {
          demoUserConsentsStore[idx] = {
            ...demoUserConsentsStore[idx],
            consented,
            policy_version: policyVersion,
            consented_at: nowIso,
          };
          saved = { ...demoUserConsentsStore[idx] };
        } else {
          saved = {
            id: crypto.randomUUID(),
            user_id: identity.userId,
            consent_type: parsed.data.consent_type,
            consented,
            policy_version: policyVersion,
            consented_at: nowIso,
          };
          demoUserConsentsStore.unshift(saved);
        }
      } else {
        const adminClient = createServerAdminClient();
        if (!adminClient) {
          res.status(503).json({ error: 'Koneksi Supabase admin belum tersedia.' });
          return;
        }
        const { data, error } = await adminClient
          .from('user_consents')
          .upsert(
            {
              user_id: identity.userId,
              consent_type: parsed.data.consent_type,
              consented,
              policy_version: policyVersion,
              consented_at: nowIso,
            },
            { onConflict: 'user_id,consent_type' }
          )
          .select('*')
          .single();
        if (error || !data) {
          res.status(500).json({ error: error?.message || 'Gagal menyimpan persetujuan.' });
          return;
        }
        saved = data as UserConsentRecord;
      }

      await recordAuditLogSafe({
        isDemo: identity.isDemo,
        actorId: identity.userId,
        action: 'UPDATE_USER_CONSENT',
        entity: 'user_consents',
        entityId: saved.id,
        payload: {
          consent_type: saved.consent_type,
          consented: saved.consented,
          policy_version: saved.policy_version,
        },
      });

      res.json({ data: saved });
    })
  );

  // Unknown API route guard
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Global Express Error Handler
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      serverErrorTimestamps.push(Date.now());
      console.error('[SakuSekolah API Error]', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan internal pada server.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}
