import { z } from 'zod';
import { API_SCOPES, WEBHOOK_EVENTS } from '../types/educore';

export const ApiKeyCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(z.enum(API_SCOPES)).min(1),
  rate_limit_per_hour: z.number().int().min(10).max(50000).default(100),
  expires_at: z.string().datetime().nullable().optional(),
});

export const WebhookCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  url: z.string().trim().url().max(500),
  secret: z.string().trim().min(8).max(160).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  is_active: z.boolean().default(true),
});

export const GamificationCriteriaSchema = z.object({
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

export const WellbeingCheckinInputSchema = z.object({
  mood: z.number().int().min(1).max(5),
  stress: z.number().int().min(1).max(5),
  sleep_hours: z.number().min(0).max(24),
  notes: z.string().trim().max(500).nullable().optional(),
  is_private: z.boolean().default(true),
});

export const BudgetUpsertSchema = z.object({
  category_id: z.string().min(1).max(128),
  fiscal_year: z.string().trim().regex(/^\d{4}\/\d{4}$/),
  period_month: z.number().int().min(1).max(12).nullable().optional(),
  planned_amount: z.number().min(0).max(100_000_000_000),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const ExpenseCreateSchema = z.object({
  category_id: z.string().min(1).max(128),
  fiscal_year: z.string().trim().regex(/^\d{4}\/\d{4}$/),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().positive().max(100_000_000_000),
  vendor: z.string().trim().min(2).max(200),
  description: z.string().trim().min(3).max(1000),
  receipt_key: z.string().max(512).nullable().optional(),
  procurement_id: z.string().max(128).nullable().optional(),
});

export const CollabDocCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  doc_type: z.enum(['rpp', 'notulen', 'sop', 'kurikulum', 'lainnya']),
  content: z.string().max(100_000).default(''),
  collaborators: z.array(z.string().min(1).max(128)).max(50).optional(),
  is_public_to_staff: z.boolean().default(true),
});

export const ContentTranslationUpsertSchema = z.object({
  entity_type: z.enum([
    'news_article',
    'announcement',
    'course',
    'lesson',
    'career_resource',
    'survey',
    'material',
  ]),
  entity_id: z.string().trim().min(1).max(128),
  locale: z.enum(['id', 'en']).default('en'),
  title: z.string().trim().min(1).max(400),
  content: z.string().trim().min(1).max(20000),
  status: z.enum(['draft', 'published']).default('draft'),
});

export const AiTranslationDraftSchema = z.object({
  entity_type: z.enum([
    'news_article',
    'announcement',
    'course',
    'lesson',
    'career_resource',
    'survey',
    'material',
  ]),
  entity_id: z.string().trim().max(128).optional(),
  target_locale: z.enum(['id', 'en']).default('en'),
  title: z.string().trim().min(1).max(400),
  content: z.string().trim().min(1).max(8000),
  save_draft: z.boolean().default(true),
});

export const UserConsentUpsertSchema = z
  .object({
    consent_type: z.enum([
      'privacy_terms',
      'wellbeing_tracker',
      'ai_processing',
      'data_export',
    ]),
    consented: z.boolean().optional(),
    accepted: z.boolean().optional(),
    policy_version: z.string().trim().min(1).max(40).optional(),
  })
  .refine((v) => typeof v.consented === 'boolean' || typeof v.accepted === 'boolean', {
    message: 'Nilai consented wajib diisi.',
  });

export const RiskAlertPatchSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'resolved', 'dismissed']),
  assigned_to: z.string().max(128).nullable().optional(),
  resolution_notes: z.string().trim().max(1000).nullable().optional(),
});

export const DataRequestCreateSchema = z.object({
  subject_type: z.enum(['student', 'teacher', 'guardian']),
  subject_id: z.string().min(1).max(128),
  request_type: z.enum(['export', 'anonymize', 'delete']),
  notes: z.string().trim().max(1000).nullable().optional(),
});
