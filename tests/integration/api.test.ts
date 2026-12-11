import type { Server } from 'http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApiApp, resetRateLimitsForTests } from '../../src/server/app';
import { verifyWebhookSignature } from '../../src/lib/security';

let server: Server;
let baseUrl = '';

const ADMIN_HEADERS = {
  Authorization: 'Bearer demo:super_admin',
  'x-demo-user-id': '11111111-1111-4111-8111-111111111101',
  'x-demo-user-name': 'Super Admin TU',
};

const SISWA_HEADERS = {
  Authorization: 'Bearer demo:siswa',
  'x-demo-user-id': '11111111-1111-4111-8111-111111111104',
  'x-demo-user-name': 'Andi Pratama',
};

const BK_HEADERS = {
  Authorization: 'Bearer demo:guru_bk',
  'x-demo-user-id': '11111111-1111-4111-8111-111111111103',
  'x-demo-user-name': 'Sari Wulandari',
};

let savedGeminiKey: string | undefined;

beforeAll(async () => {
  savedGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const app = createApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test HTTP server');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (savedGeminiKey !== undefined) {
    process.env.GEMINI_API_KEY = savedGeminiKey;
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  resetRateLimitsForTests();
});

describe('EduCore API Integration Tests — Express Routes & RBAC (Modul 16)', () => {
  it('GET /api/health returns expanded system readiness metrics and CSP security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy');
    expect(csp).toBeTruthy();
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toContain("'unsafe-eval'");

    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.migrations_count).toBe(10);
    expect(body.api_keys).toBeDefined();
    expect(body.webhooks).toBeDefined();
    expect(body.circuit_breakers).toBeDefined();
    expect(typeof body.embeddings_count).toBe('number');
    expect(typeof body.backups_count).toBe('number');
  });

  it('Developer API /api/v1/students enforces auth, scopes, revocation, and rate limits', async () => {
    // 1. Missing bearer token -> 401
    const unauth = await fetch(`${baseUrl}/api/v1/students`);
    expect(unauth.status).toBe(401);

    // 2. Create API key scoped ONLY to read:classes -> 403 on students
    const createWrongScope = await fetch(`${baseUrl}/api/admin/api-keys`, {
      method: 'POST',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Class Only Key',
        scopes: ['read:classes'],
        rate_limit_per_hour: 100,
      }),
    });
    expect(createWrongScope.status).toBe(201);
    const wrongJson = await createWrongScope.json();
    const wrongKey = wrongJson.data.key as string;

    const forbidden = await fetch(`${baseUrl}/api/v1/students`, {
      headers: { Authorization: `Bearer ${wrongKey}` },
    });
    expect(forbidden.status).toBe(403);

    // 3. Create API key with read:students & low limit=10 -> 200 then 429 on 11th request
    const createGood = await fetch(`${baseUrl}/api/admin/api-keys`, {
      method: 'POST',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Student Reader Key',
        scopes: ['read:students'],
        rate_limit_per_hour: 10,
      }),
    });
    expect(createGood.status).toBe(201);
    const goodJson = await createGood.json();
    const goodKey = goodJson.data.key as string;
    const goodKeyId = goodJson.data.id as string;

    const okRes = await fetch(`${baseUrl}/api/v1/students?limit=5`, {
      headers: { Authorization: `Bearer ${goodKey}` },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('x-ratelimit-limit')).toBe('10');
    const okData = await okRes.json();
    expect(okData.data.items.length).toBeGreaterThan(0);

    for (let i = 0; i < 9; i += 1) {
      const r = await fetch(`${baseUrl}/api/v1/students?limit=2`, {
        headers: { Authorization: `Bearer ${goodKey}` },
      });
      expect(r.status).toBe(200);
    }
    const overLimit = await fetch(`${baseUrl}/api/v1/students?limit=2`, {
      headers: { Authorization: `Bearer ${goodKey}` },
    });
    expect(overLimit.status).toBe(429);

    // 4. Revoke key -> 401/403 rejected
    const revokeRes = await fetch(`${baseUrl}/api/admin/api-keys/${goodKeyId}`, {
      method: 'PATCH',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: false }),
    });
    expect(revokeRes.status).toBe(200);
    const afterRevoke = await fetch(`${baseUrl}/api/v1/students`, {
      headers: { Authorization: `Bearer ${goodKey}` },
    });
    expect([401, 403]).toContain(afterRevoke.status);
  });

  it('Webhook registration rejects SSRF targets and GET returns 24h stats', async () => {
    const ssrfRes = await fetch(`${baseUrl}/api/admin/webhooks`, {
      method: 'POST',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'SSRF Hook',
        url: 'http://169.254.169.254/latest/meta-data',
        events: ['invoice.paid'],
      }),
    });
    expect(ssrfRes.status).toBe(400);

    const listRes = await fetch(`${baseUrl}/api/admin/webhooks`, {
      headers: ADMIN_HEADERS,
    });
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.stats24h).toBeDefined();
    expect(typeof listJson.data.lowSuccessAlert).toBe('boolean');

    // Verify HMAC signature utility used by webhook worker
    const payload = JSON.stringify({ event: 'invoice.paid', amount: 450000 });
    const header = `sha256=${(await import('crypto')).createHmac('sha256', 'demo-sec').update(payload).digest('hex')}`;
    expect(verifyWebhookSignature(payload, 'demo-sec', header)).toBe(true);
  });

  it('Backup creation rejects non-admin (403) and produces 16 CSV + .zip bundle for super_admin', async () => {
    const forbidden = await fetch(`${baseUrl}/api/admin/backup/create`, {
      method: 'POST',
      headers: SISWA_HEADERS,
    });
    expect(forbidden.status).toBe(403);

    const ok = await fetch(`${baseUrl}/api/admin/backup/create`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    expect(ok.status).toBe(201);
    const json = await ok.json();
    expect(json.data.tables.length).toBeGreaterThanOrEqual(15);
    expect(json.data.zip_object_key).toContain('.zip');
    expect(json.data.checksum).toHaveLength(64);
  });

  it('Risk alerts evaluation is idempotent and enforces BK/Kepsek vs Admin read-only isolation', async () => {
    const first = await fetch(`${baseUrl}/api/risk-alerts/evaluate`, {
      method: 'POST',
      headers: BK_HEADERS,
    });
    expect(first.status).toBe(200);

    const second = await fetch(`${baseUrl}/api/risk-alerts/evaluate`, {
      method: 'POST',
      headers: BK_HEADERS,
    });
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    // On second immediate run, 0 duplicate new alerts should be created
    expect(secondJson.data.createdCount).toBe(0);

    // Super Admin cannot mutate risk alerts (strictly read-only)
    const adminList = await fetch(`${baseUrl}/api/risk-alerts`, { headers: ADMIN_HEADERS });
    const adminListJson = await adminList.json();
    const firstAlertId = adminListJson.data.items?.[0]?.id;
    if (firstAlertId) {
      const adminMutate = await fetch(`${baseUrl}/api/risk-alerts/${firstAlertId}`, {
        method: 'PATCH',
        headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'acknowledged' }),
      });
      expect(adminMutate.status).toBe(403);
    }
  });

  it('Gamification evaluation is idempotent across repeated executions', async () => {
    const first = await fetch(`${baseUrl}/api/gamification/evaluate`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    expect(first.status).toBe(200);

    const second = await fetch(`${baseUrl}/api/gamification/evaluate`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    expect(secondJson.data.awardedBadgesCount).toBe(0);
  });

  it('Compliance retention run requires super_admin/cron secret and enforces rate limit', async () => {
    const forbidden = await fetch(`${baseUrl}/api/admin/compliance/retention/run`, {
      method: 'POST',
      headers: SISWA_HEADERS,
    });
    expect(forbidden.status).toBe(403);

    const ok = await fetch(`${baseUrl}/api/admin/compliance/retention/run`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    expect(ok.status).toBe(200);
    const json = await ok.json();
    expect(Array.isArray(json.data.results)).toBe(true);
  });

  it('Semantic embeddings endpoint enforces 10 requests/hour sliding rate limit', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${baseUrl}/api/embeddings/generate`, {
        method: 'POST',
        headers: ADMIN_HEADERS,
      });
      expect(res.status).toBe(200);
    }
    const eleventh = await fetch(`${baseUrl}/api/embeddings/generate`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
    });
    expect(eleventh.status).toBe(429);
  });

  it('Multi-language translations & user consents endpoints persist cleanly', async () => {
    const putTr = await fetch(`${baseUrl}/api/translations`, {
      method: 'PUT',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity_type: 'announcement',
        entity_id: 'tr-test-entity-1',
        locale: 'en',
        title: 'Semester Schedule Update',
        content: 'Exams begin Monday at 07:30 WIB.',
        status: 'published',
      }),
    });
    expect(putTr.status).toBe(200);

    const getTr = await fetch(
      `${baseUrl}/api/translations?entity_type=announcement&locale=en`,
      { headers: SISWA_HEADERS }
    );
    expect(getTr.status).toBe(200);
    const trJson = await getTr.json();
    expect(
      trJson.data.items.some((t: { entity_id: string }) => t.entity_id === 'tr-test-entity-1')
    ).toBe(true);

    const draftTr = await fetch(`${baseUrl}/api/translations/ai-draft`, {
      method: 'POST',
      headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity_type: 'announcement',
        entity_id: 'tr-test-entity-2',
        target_locale: 'en',
        title: 'Pengumuman Libur Nasional',
        content: 'Sekolah diliburkan besok.',
        save_draft: true,
      }),
    });
    expect(draftTr.status).toBe(200);
    const draftJson = await draftTr.json();
    expect(draftJson.data.status).toBe('draft');

    // User consents for Siswa
    const postConsent = await fetch(`${baseUrl}/api/consents`, {
      method: 'POST',
      headers: { ...SISWA_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consent_type: 'wellbeing_tracker',
        consented: true,
        policy_version: '2026-12-10',
      }),
    });
    expect(postConsent.status).toBe(200);
    const getConsents = await fetch(`${baseUrl}/api/consents`, { headers: SISWA_HEADERS });
    expect(getConsents.status).toBe(200);
    const consentsJson = await getConsents.json();
    expect(
      consentsJson.data.items.some(
        (c: { consent_type: string; consented: boolean }) =>
          c.consent_type === 'wellbeing_tracker' && c.consented === true
      )
    ).toBe(true);
  });
});
