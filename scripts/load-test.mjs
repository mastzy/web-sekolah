#!/usr/bin/env node
/**
 * EduCore SIM — Native Node.js Load Test Script (Zero External Dependencies)
 *
 * Target: Mengukur baseline latensi (p50, p95, p99) & error rate pada endpoint ringan:
 *   1) GET /api/health
 *   2) GET /
 *   3) GET /api/v1/students (dengan TEST_API_KEY atau --auto-demo-key)
 *
 * Default: 100 request disebar paralel dalam jendela ~10 detik (10 gelombang x 10 paralel / ~1 detik).
 *
 * BATASAN PENTING:
 * - Script ini berjalan dari 1 proses Node.js lokal sebagai sanity-check baseline performa.
 * - BUKAN pengganti load-testing terdistribusi seperti k6, Artillery, atau Grafana Cloud k6
 *   (tidak mensimulasikan ribuan koneksi simultan multi-region, TCP TLS handshakes skala besar,
 *   atau skenario browser penuh).
 *
 * Cara pakai:
 *   node scripts/load-test.mjs
 *   BASE_URL=https://sekolah.toikzakiyudin.my.id TEST_API_KEY=ec_xxx node scripts/load-test.mjs
 *   node scripts/load-test.mjs --auto-demo-key
 */

import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const TOTAL_REQUESTS = Math.max(10, Number(process.env.LOAD_TOTAL || 100));
const DURATION_MS = Math.max(1000, Number(process.env.LOAD_DURATION_MS || 10_000));
const AUTO_DEMO_KEY = args.includes('--auto-demo-key');
let TEST_API_KEY = (process.env.TEST_API_KEY || '').trim();

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function formatMs(val) {
  return `${val.toFixed(1)} ms`;
}

function pad(str, len, alignRight = false) {
  const s = String(str);
  if (s.length >= len) return s;
  return alignRight ? s.padStart(len, ' ') : s.padEnd(len, ' ');
}

async function resolveApiKeyIfNeeded() {
  if (TEST_API_KEY) return TEST_API_KEY;
  if (!AUTO_DEMO_KEY) return '';
  try {
    const res = await fetch(`${BASE_URL}/api/admin/api-keys`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo:super_admin',
        'x-demo-user-id': '11111111-1111-4111-8111-111111111101',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `load-test-${Date.now()}`,
        scopes: ['read:students'],
        rate_limit_per_hour: 1000,
      }),
    });
    if (!res.ok) return '';
    const json = await res.json();
    return json?.data?.key || json?.data?.raw_key || '';
  } catch {
    return '';
  }
}

async function run() {
  TEST_API_KEY = await resolveApiKeyIfNeeded();

  const targets = [
    { name: '/api/health', path: '/api/health', headers: {} },
    { name: '/', path: '/', headers: {} },
  ];

  if (TEST_API_KEY) {
    targets.push({
      name: '/api/v1/students',
      path: '/api/v1/students?limit=10',
      headers: { Authorization: `Bearer ${TEST_API_KEY}` },
    });
  } else {
    console.log(
      '[INFO] TEST_API_KEY tidak disetel — /api/v1/students dilewati (jalankan dengan TEST_API_KEY=ec_... atau --auto-demo-key untuk menyertakannya).\n'
    );
  }

  // Warmup 1 request per target
  for (const t of targets) {
    try {
      await fetch(`${BASE_URL}${t.path}`, { headers: t.headers });
    } catch {
      // Ignore warmup error; measured below
    }
  }

  const waves = 10;
  const perWave = Math.max(1, Math.ceil(TOTAL_REQUESTS / waves));
  const waveIntervalMs = Math.floor(DURATION_MS / waves);

  console.log(
    `Menjalankan Load Test ke ${BASE_URL}: ${TOTAL_REQUESTS} requests (~${waves} gelombang x ${perWave} paralel dalam ${(DURATION_MS / 1000).toFixed(1)}s)...`
  );

  const startedAt = performance.now();
  const records = [];
  let seq = 0;

  for (let w = 0; w < waves; w += 1) {
    const waveStart = performance.now();
    const wavePromises = [];

    for (let j = 0; j < perWave && seq < TOTAL_REQUESTS; j += 1) {
      const target = targets[seq % targets.length];
      seq += 1;
      wavePromises.push(
        (async () => {
          const reqStart = performance.now();
          let ok = false;
          let status = 0;
          try {
            const resp = await fetch(`${BASE_URL}${target.path}`, {
              headers: target.headers,
              signal: AbortSignal.timeout(8000),
            });
            status = resp.status;
            await resp.arrayBuffer();
            ok = resp.status >= 200 && resp.status < 400;
          } catch {
            ok = false;
          }
          const durationMs = performance.now() - reqStart;
          records.push({ endpoint: target.name, ok, status, durationMs });
        })()
      );
    }

    await Promise.all(wavePromises);

    const elapsedWave = performance.now() - waveStart;
    if (w < waves - 1 && elapsedWave < waveIntervalMs) {
      await new Promise((r) => setTimeout(r, waveIntervalMs - elapsedWave));
    }
  }

  const totalElapsedMs = performance.now() - startedAt;

  const summarize = (name, rows) => {
    const durations = rows.map((r) => r.durationMs).sort((a, b) => a - b);
    const errors = rows.filter((r) => !r.ok).length;
    const errRate = rows.length > 0 ? (errors / rows.length) * 100 : 0;
    return {
      endpoint: name,
      count: rows.length,
      okCount: rows.length - errors,
      errRate: `${errRate.toFixed(1)}%`,
      p50: formatMs(percentile(durations, 50)),
      p95: formatMs(percentile(durations, 95)),
      p99: formatMs(percentile(durations, 99)),
      max: formatMs(durations[durations.length - 1] || 0),
    };
  };

  const summaryRows = [
    ...targets.map((t) => summarize(t.name, records.filter((r) => r.endpoint === t.name))),
    summarize('TOTAL', records),
  ];

  console.log(`\nSelesai dalam ${(totalElapsedMs / 1000).toFixed(2)}s (${records.length} requests total)\n`);
  const cols = [
    ['Endpoint', 18, false],
    ['Req', 5, true],
    ['2xx', 5, true],
    ['Err%', 7, true],
    ['p50', 10, true],
    ['p95', 10, true],
    ['p99', 10, true],
    ['Max', 10, true],
  ];
  const header = cols.map(([label, w, r]) => pad(label, w, r)).join(' | ');
  const sep = cols.map(([, w]) => '-'.repeat(w)).join('-|-');
  console.log(header);
  console.log(sep);
  for (const row of summaryRows) {
    console.log(
      [
        pad(row.endpoint, 18, false),
        pad(row.count, 5, true),
        pad(row.okCount, 5, true),
        pad(row.errRate, 7, true),
        pad(row.p50, 10, true),
        pad(row.p95, 10, true),
        pad(row.p99, 10, true),
        pad(row.max, 10, true),
      ].join(' | ')
    );
  }

  console.log(
    '\nCatatan Batasan: Hasil di atas adalah baseline single-node lokal; gunakan k6 atau Artillery untuk pengujian skala terdistribusi.'
  );
}

await run();
