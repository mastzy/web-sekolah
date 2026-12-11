import { describe, expect, it } from 'vitest';
import { addDaysWIBIso, daysDiffWIB, getTodayWIBIso } from '../../src/lib/datetime';
import {
  calculateInstallmentRemaining,
  calculateLateFee,
  formatRupiah,
  parseRupiah,
} from '../../src/lib/currency';
import { computeWeightedFinalScore, getPredikat } from '../../src/lib/grading';
import { computeTierLevel, evaluateCriterionProgress } from '../../src/lib/gamification';
import {
  canAccessScope,
  canManageAnnouncementsOrMaterials,
  isRouteAllowedForRole,
  isStaffRole,
} from '../../src/lib/permissions';
import {
  ApiKeyCreateSchema,
  ContentTranslationUpsertSchema,
  ExpenseCreateSchema,
  UserConsentUpsertSchema,
  WebhookCreateSchema,
} from '../../src/lib/schemas';
import {
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
  hashApiKeySha256,
  maskPii,
  signWebhookBody,
  verifySha256ConstantTime,
  verifyWebhookSignature,
} from '../../src/lib/security';
import { evaluateStudentRiskCandidates } from '../../src/lib/riskRules';
import { escapeIcsText, generateAcademicCalendarIcs } from '../../src/lib/ics';
import { CircuitBreakerRegistry, CircuitOpenError } from '../../src/lib/resilience';

describe('EduCore Domain Utilities — Unit Tests (Modul 16)', () => {
  it('datetime helpers compute WIB ISO dates cleanly without drift', () => {
    const today = getTodayWIBIso(new Date('2026-12-10T18:00:00Z')); // 2026-12-11 01:00 WIB
    expect(today).toBe('2026-12-11');
    expect(addDaysWIBIso('2026-12-10', -7)).toBe('2026-12-03');
    expect(addDaysWIBIso('2026-12-10', 3)).toBe('2026-12-13');
    expect(daysDiffWIB('2026-12-01', '2026-12-10')).toBe(9);
  });

  it('currency helpers format, parse, compute late fee caps and installments', () => {
    const formatted = formatRupiah(450000);
    expect(formatted).toContain('450.000');
    expect(parseRupiah('Rp 450.000')).toBe(450000);
    expect(calculateLateFee({ principalAmount: 500000, daysLate: 10 })).toBe(25000);
    expect(calculateLateFee({ principalAmount: 500000, daysLate: 90, maxCapPct: 20 })).toBe(100000);
    expect(
      calculateInstallmentRemaining({ totalAmount: 600000, paidAmounts: [200000, 150000] })
    ).toBe(250000);
  });

  it('grading formula applies 30/30/40 weights and returns predikat', () => {
    expect(computeWeightedFinalScore({ tugas: 80, uts: 90, uas: 85 })).toBe(85);
    expect(computeWeightedFinalScore({ tugas: 70, uts: 75, uas: 80 })).toBe(75.5);
    expect(computeWeightedFinalScore({})).toBeNull();
    expect(getPredikat(88).grade).toBe('A');
    expect(getPredikat(78).grade).toBe('B');
    expect(getPredikat(67).grade).toBe('C');
    expect(getPredikat(50).grade).toBe('D');
  });

  it('gamification criterion evaluation and tiers behave deterministically', () => {
    const res = evaluateCriterionProgress({
      type: 'attendance_pct',
      currentValue: 96,
      threshold: 95,
    });
    expect(res.achieved).toBe(true);
    expect(res.pct).toBe(100);
    expect(computeTierLevel(40).level).toBe(1);
    expect(computeTierLevel(180).level).toBe(3);
    expect(computeTierLevel(520).label).toBe('Teladan Utama');
  });

  it('RBAC permission helpers isolate roles and scopes strictly', () => {
    expect(isRouteAllowedForRole('/dashboard/admin/webhooks', 'super_admin')).toBe(true);
    expect(isRouteAllowedForRole('/dashboard/admin/webhooks', 'siswa')).toBe(false);
    expect(isRouteAllowedForRole('/search', 'wali_murid')).toBe(true);
    expect(isStaffRole('guru_bk')).toBe(true);
    expect(isStaffRole('siswa')).toBe(false);
    expect(canAccessScope(['read:students'], 'read:students')).toBe(true);
    expect(canAccessScope(['read:students'], 'read:invoices')).toBe(false);
    expect(canManageAnnouncementsOrMaterials('guru')).toBe(true);
    expect(canManageAnnouncementsOrMaterials('wali_murid')).toBe(false);
  });

  it('Zod validation schemas accept valid payloads and reject invalid ones', () => {
    expect(
      ApiKeyCreateSchema.safeParse({
        name: 'Partner Integrasi',
        scopes: ['read:students'],
        rate_limit_per_hour: 500,
      }).success
    ).toBe(true);
    expect(
      ApiKeyCreateSchema.safeParse({ name: 'X', scopes: [] }).success
    ).toBe(false);
    expect(
      WebhookCreateSchema.safeParse({
        name: 'Hook Yayasan',
        url: 'https://example.com/hook',
        events: ['invoice.paid'],
      }).success
    ).toBe(true);
    expect(
      ExpenseCreateSchema.safeParse({
        category_id: 'cat-1',
        fiscal_year: '2026/2027',
        expense_date: '2026-12-10',
        amount: -100,
        vendor: 'CV Maju',
        description: 'Belanja ATK',
      }).success
    ).toBe(false);
    expect(
      ContentTranslationUpsertSchema.safeParse({
        entity_type: 'announcement',
        entity_id: 'ann-1',
        locale: 'en',
        title: 'Holiday Notice',
        content: 'School closed next Friday.',
        status: 'published',
      }).success
    ).toBe(true);
    expect(
      UserConsentUpsertSchema.safeParse({
        consent_type: 'wellbeing_tracker',
        consented: true,
      }).success
    ).toBe(true);
  });

  it('security helpers redact PII, verify hashes/HMAC timing-safe, and roundtrip AES-256-GCM', () => {
    const masked = maskPii(
      'Hubungi ahmad@sekolah.id atau 081234567890 NIK 3275010101010001 NISN 0094812301'
    );
    expect(masked).toContain('[EMAIL_DISENSOR]');
    expect(masked).toContain('[NO_HP_DISENSOR]');
    expect(masked).toContain('[NIK_DISENSOR]');
    expect(masked).toContain('[NISN_DISENSOR]');
    expect(masked).not.toContain('ahmad@sekolah.id');

    const digest = hashApiKeySha256('ec_test_123');
    expect(verifySha256ConstantTime(digest, hashApiKeySha256('ec_test_123'))).toBe(true);
    expect(verifySha256ConstantTime(digest, hashApiKeySha256('ec_wrong'))).toBe(false);

    const sig = signWebhookBody('{"event":"invoice.paid"}', 'whsec_test');
    expect(verifyWebhookSignature('{"event":"invoice.paid"}', 'whsec_test', sig)).toBe(true);
    expect(verifyWebhookSignature('{"event":"tampered"}', 'whsec_test', sig)).toBe(false);

    const encrypted = encryptBufferAes256Gcm(Buffer.from('rahasia-backup-csv'), 'master-secret');
    expect(encrypted.subarray(0, 5).toString('ascii')).toBe('ECBK1');
    const decrypted = decryptBufferAes256Gcm(encrypted, 'master-secret');
    expect(decrypted.toString('utf8')).toBe('rahasia-backup-csv');
  });

  it('rule-based risk engine flags attendance/academic/financial/discipline and ignores PRIVATE wellbeing checkins', () => {
    const candidates = evaluateStudentRiskCandidates({
      todayIso: '2026-12-10',
      sevenDaysAgoIso: '2026-12-03',
      threeDaysAgoIso: '2026-12-07',
      students: [{ id: 'stu-1', is_active: true }, { id: 'stu-2', is_active: true }],
      attendances: [
        { student_id: 'stu-1', date: '2026-12-07', status: 'alpha' },
        { student_id: 'stu-1', date: '2026-12-08', status: 'alpha' },
        { student_id: 'stu-1', date: '2026-12-09', status: 'alpha' },
      ],
      gradeEntries: [
        { student_id: 'stu-1', subject: 'Matematika', score: 50, created_at: '2026-12-01' },
        { student_id: 'stu-1', subject: 'Fisika', score: 55, created_at: '2026-12-02' },
      ],
      invoices: [
        { student_id: 'stu-1', status: 'unpaid', period_month: 10, period_year: 2026 },
        { student_id: 'stu-1', status: 'unpaid', period_month: 11, period_year: 2026 },
      ],
      studentRecords: [
        { student_id: 'stu-1', record_type: 'pelanggaran', points: 25 },
      ],
      wellbeingCheckins: [
        // stu-1 is_private = true -> MUST BE IGNORED
        { student_id: 'stu-1', checkin_date: '2026-12-08', mood: 1, stress: 5, is_private: true },
        { student_id: 'stu-1', checkin_date: '2026-12-09', mood: 1, stress: 5, is_private: true },
        { student_id: 'stu-1', checkin_date: '2026-12-10', mood: 1, stress: 5, is_private: true },
        // stu-2 explicitly shared -> triggers wellbeing risk
        { student_id: 'stu-2', checkin_date: '2026-12-08', mood: 2, stress: 4, is_private: false },
        { student_id: 'stu-2', checkin_date: '2026-12-09', mood: 1, stress: 5, is_private: false },
        { student_id: 'stu-2', checkin_date: '2026-12-10', mood: 2, stress: 5, is_private: false },
      ],
    });

    const stu1Types = candidates.filter((c) => c.student_id === 'stu-1').map((c) => c.risk_type);
    expect(stu1Types).toEqual(
      expect.arrayContaining(['attendance', 'academic', 'financial', 'discipline'])
    );
    expect(stu1Types).not.toContain('wellbeing');

    const stu2Wellbeing = candidates.find(
      (c) => c.student_id === 'stu-2' && c.risk_type === 'wellbeing'
    );
    expect(stu2Wellbeing?.severity).toBe('high');
  });

  it('ICS generator escapes special characters and produces RFC5545 VCALENDAR', () => {
    expect(escapeIcsText('Rapat; Guru, Staf\nRuang 1')).toBe('Rapat\\; Guru\\, Staf\\nRuang 1');
    const ics = generateAcademicCalendarIcs([
      {
        id: 'ev-1',
        title: 'PAS Ganjil; Sesi 1',
        description: 'Ujian akhir semester, hadir tepat waktu',
        event_type: 'ujian',
        start_date: '2026-12-10',
        end_date: '2026-12-12',
        target_roles: ['siswa', 'guru'],
        created_by: 'admin',
        created_at: '2026-12-01T00:00:00Z',
      },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261210');
    expect(ics).toContain('DTEND;VALUE=DATE:20261213'); // exclusive end date
    expect(ics).toContain('SUMMARY:PAS Ganjil\\; Sesi 1');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('CircuitBreakerRegistry opens after 5 consecutive failures and recovers via half-open after cooldown', async () => {
    const registry = new CircuitBreakerRegistry({ failureThreshold: 5, resetTimeoutMs: 200 });
    for (let i = 0; i < 5; i += 1) {
      await expect(
        registry.execute('gemini', async () => {
          throw new Error('Upstream timeout');
        })
      ).rejects.toThrow('Upstream timeout');
    }
    expect(registry.getSnapshot().gemini.state).toBe('open');
    await expect(registry.execute('gemini', async () => 'ok')).rejects.toBeInstanceOf(
      CircuitOpenError
    );

    const futureMs = Date.now() + 300;
    const gate = registry.canExecute('gemini', futureMs);
    expect(gate.allowed).toBe(true);
    expect(gate.state).toBe('half-open');

    const recovered = await registry.execute('gemini', async () => 'healthy', futureMs);
    expect(recovered).toBe('healthy');
    expect(registry.getSnapshot().gemini.state).toBe('closed');
  });
});
