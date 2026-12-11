import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '../dist/assets');

const FORBIDDEN_SECRET_NAMES = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'GEMINI_API_KEY',
  'R2_SECRET_ACCESS_KEY',
  'BACKUP_ENCRYPTION_KEY',
  'API_WEBHOOK_SECRET',
  'VAPID_PRIVATE_KEY',
];

function main() {
  if (!fs.existsSync(ASSETS_DIR)) {
    console.error('[verify-bundle] dist/assets tidak ditemukan.');
    process.exit(1);
  }

  const jsFiles = fs
    .readdirSync(ASSETS_DIR)
    .filter((f) => f.endsWith('.js'))
    .sort();

  let hasOversize = false;
  console.log('\n[verify-bundle] Ringkasan ukuran chunk JS:');
  for (const file of jsFiles) {
    const fullPath = path.join(ASSETS_DIR, file);
    const buf = fs.readFileSync(fullPath);
    const gz = zlib.gzipSync(buf);
    const rawKb = (buf.length / 1024).toFixed(1);
    const gzKb = (gz.length / 1024).toFixed(1);
    const flag = buf.length > 500 * 1024 ? ' ⚠️ > 500 kB' : '';
    if (buf.length > 500 * 1024) hasOversize = true;
    console.log(`  - ${file}: ${rawKb} kB (gzip: ${gzKb} kB)${flag}`);

    const text = buf.toString('utf8');
    for (const secretName of FORBIDDEN_SECRET_NAMES) {
      if (
        text.includes(`process.env.${secretName}`) ||
        text.includes(`import.meta.env.${secretName}`)
      ) {
        console.error(`[verify-bundle] ❌ Secret env access leaked into bundle: ${secretName} in ${file}`);
        process.exit(2);
      }
    }

    if (/AIza[0-9A-Za-z_-]{20,}/.test(text)) {
      console.error(`[verify-bundle] ❌ Actual Gemini API key leaked into bundle: ${file}`);
      process.exit(3);
    }
  }

  if (hasOversize) {
    console.warn('[verify-bundle] ⚠️ Ada chunk > 500 kB raw. Pertimbangkan lazy-loading tambahan.');
  }
  console.log('[verify-bundle] ✅ Bundle aman dari kebocoran secret.');
}

main();
