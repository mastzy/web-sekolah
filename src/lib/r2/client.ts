import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';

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
  | 'school_logo';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function getBucketName(): string {
  return (process.env.R2_BUCKET_NAME || 'educore-uploads').trim();
}

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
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

export async function createPresignedPutUrl(params: {
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
}): Promise<{ uploadUrl: string; mode: 'r2' | 'preview_local' }> {
  if (!isR2Configured()) {
    return {
      uploadUrl: `/api/upload/local-put?key=${encodeURIComponent(params.objectKey)}`,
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

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });
  return { uploadUrl, mode: 'r2' };
}

export async function createPresignedGetUrl(
  objectKey: string
): Promise<{ viewUrl: string; mode: 'r2' | 'preview_local' }> {
  if (!isR2Configured()) {
    return {
      viewUrl: `/api/upload/local-get?key=${encodeURIComponent(objectKey)}`,
      mode: 'preview_local',
    };
  }

  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: objectKey,
  });

  const viewUrl = await getSignedUrl(client, command, { expiresIn: 300 });
  return { viewUrl, mode: 'r2' };
}
