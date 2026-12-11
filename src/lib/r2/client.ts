import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import { circuitBreakers } from '../resilience';

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_MATERIAL_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export type UploadPurpose =
  | 'invoice_proof'
  | 'question_image'
  | 'ticket_attachment'
  | 'material_file'
  | 'asset_photo'
  | 'school_logo'
  | 'expense_receipt'
  | 'expense_transfer_proof'
  | 'certification_doc'
  | 'pd_doc'
  | 'compliance_export';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function getBucketName(): string {
  return (process.env.R2_BUCKET_NAME || 'educore-uploads').trim();
}

function isRealR2Value(value: string | undefined): boolean {
  const trimmed = (value || '').trim();
  if (!trimmed) return false;
  if (/^(MY_|dummy_|your_|test_)/i.test(trimmed)) return false;
  if (trimmed.toLowerCase().includes('placeholder')) return false;
  if (trimmed === '1x0000000000000000000000000000000aa') return false;
  return true;
}

export function isR2Configured(): boolean {
  return Boolean(
    isRealR2Value(process.env.R2_ACCOUNT_ID) &&
      isRealR2Value(process.env.R2_ACCESS_KEY_ID) &&
      isRealR2Value(process.env.R2_SECRET_ACCESS_KEY) &&
      getBucketName()
  );
}

function getR2Client(): S3Client {
  const accountId = process.env.R2_ACCOUNT_ID!.trim();
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!.trim(),
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!.trim(),
    },
  });
}

export function buildUserScopedObjectKey(params: {
  userId: string;
  purpose: UploadPurpose;
  entityId: string;
  contentType: string;
}): string {
  const safeUser = params.userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeEntity = params.entityId.replace(/[^a-zA-Z0-9_-]/g, '');
  const ext = MIME_TO_EXT[params.contentType] || 'webp';
  return `users/${safeUser}/${params.purpose}/${safeEntity}/${crypto.randomUUID()}.${ext}`;
}

const EPHEMERAL_PREVIEW_SECRET = crypto.randomBytes(32).toString('hex');

function getPreviewSigningSecret(): string {
  const configured =
    process.env.PREVIEW_UPLOAD_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  return configured.trim() || EPHEMERAL_PREVIEW_SECRET;
}

export function signLocalPreviewSignature(params: {
  key: string;
  op: 'put' | 'get';
  exp: number;
}): string {
  const payload = `${params.op}:${params.key}:${params.exp}`;
  return crypto
    .createHmac('sha256', getPreviewSigningSecret())
    .update(payload)
    .digest('hex');
}

export function verifyLocalPreviewSignature(params: {
  key: string;
  op: 'put' | 'get';
  exp: number;
  sig: string;
}): boolean {
  if (!params.key || !params.sig || !Number.isFinite(params.exp)) return false;
  if (Date.now() > params.exp) return false;
  const expected = signLocalPreviewSignature({
    key: params.key,
    op: params.op,
    exp: params.exp,
  });
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(params.sig, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function detectBufferMimeType(
  buf: Buffer
): (typeof ALLOWED_MATERIAL_MIME_TYPES)[number] | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export async function createPresignedPutUrl(params: {
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
}): Promise<{ uploadUrl: string; mode: 'r2' | 'preview_local' }> {
  if (!isR2Configured()) {
    const exp = Date.now() + 5 * 60 * 1000;
    const sig = signLocalPreviewSignature({
      key: params.objectKey,
      op: 'put',
      exp,
    });
    return {
      uploadUrl: `/api/upload/local-put?key=${encodeURIComponent(params.objectKey)}&exp=${exp}&sig=${sig}`,
      mode: 'preview_local',
    };
  }

  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: params.objectKey,
    ContentType: params.contentType,
    ContentLength: params.fileSizeBytes,
  });

  const uploadUrl = await circuitBreakers.execute('r2', () =>
    getSignedUrl(client, command, { expiresIn: 300 })
  );
  return { uploadUrl, mode: 'r2' };
}

export async function createPresignedGetUrl(
  objectKey: string
): Promise<{ viewUrl: string; mode: 'r2' | 'preview_local' }> {
  if (!isR2Configured()) {
    const exp = Date.now() + 5 * 60 * 1000;
    const sig = signLocalPreviewSignature({
      key: objectKey,
      op: 'get',
      exp,
    });
    return {
      viewUrl: `/api/upload/local-get?key=${encodeURIComponent(objectKey)}&exp=${exp}&sig=${sig}`,
      mode: 'preview_local',
    };
  }

  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: objectKey,
  });

  const viewUrl = await circuitBreakers.execute('r2', () =>
    getSignedUrl(client, command, { expiresIn: 300 })
  );
  return { viewUrl, mode: 'r2' };
}

export async function putObjectBuffer(params: {
  objectKey: string;
  body: Buffer;
  contentType: string;
}): Promise<{ mode: 'r2' | 'preview_local' }> {
  if (!isR2Configured()) {
    return { mode: 'preview_local' };
  }
  const client = getR2Client();
  await circuitBreakers.execute('r2', () =>
    client.send(
      new PutObjectCommand({
        Bucket: getBucketName(),
        Key: params.objectKey,
        Body: params.body,
        ContentType: params.contentType,
        ContentLength: params.body.length,
      })
    )
  );
  return { mode: 'r2' };
}

export async function deleteObjectKey(objectKey: string): Promise<void> {
  if (!isR2Configured()) return;
  const client = getR2Client();
  await circuitBreakers.execute('r2', () =>
    client.send(
      new DeleteObjectCommand({
        Bucket: getBucketName(),
        Key: objectKey,
      })
    )
  );
}

export async function getR2UsageSummary(): Promise<{
  configured: boolean;
  totalObjects: number;
  totalBytes: number;
  backupObjects: number;
  backupBytes: number;
}> {
  if (!isR2Configured()) {
    return {
      configured: false,
      totalObjects: 0,
      totalBytes: 0,
      backupObjects: 0,
      backupBytes: 0,
    };
  }
  try {
    const client = getR2Client();
    const res = await circuitBreakers.execute('r2', () =>
      client.send(
        new ListObjectsV2Command({
          Bucket: getBucketName(),
          MaxKeys: 1000,
        })
      )
    );
    const items = res.Contents || [];
    let totalBytes = 0;
    let backupObjects = 0;
    let backupBytes = 0;
    for (const obj of items) {
      const sz = Number(obj.Size || 0);
      totalBytes += sz;
      if ((obj.Key || '').startsWith('backups/')) {
        backupObjects += 1;
        backupBytes += sz;
      }
    }
    return {
      configured: true,
      totalObjects: items.length,
      totalBytes,
      backupObjects,
      backupBytes,
    };
  } catch {
    return {
      configured: true,
      totalObjects: 0,
      totalBytes: 0,
      backupObjects: 0,
      backupBytes: 0,
    };
  }
}

