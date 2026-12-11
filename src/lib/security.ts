import crypto from 'crypto';

export function maskPii(input: string): string {
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_DISENSOR]')
    .replace(/(?:\+62|62|0)8[1-9][0-9\s-]{6,12}/g, '[NO_HP_DISENSOR]')
    .replace(/\b\d{16}\b/g, '[NIK_DISENSOR]')
    .replace(/\b00\d{8}\b/g, '[NISN_DISENSOR]');
}

export function hashApiKeySha256(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function verifySha256ConstantTime(expectedHex: string, candidateHex: string): boolean {
  if (!expectedHex || !candidateHex) return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(candidateHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signWebhookBody(bodyJson: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(bodyJson, 'utf8').digest('hex')}`;
}

export function verifyWebhookSignature(
  bodyJson: string,
  secret: string,
  signatureHeader: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = signWebhookBody(bodyJson, secret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptBufferAes256Gcm(plain: Buffer, rawKeySecret: string): Buffer {
  const key = crypto.createHash('sha256').update(rawKeySecret, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const header = Buffer.from('ECBK1', 'ascii');
  return Buffer.concat([header, iv, authTag, ciphertext]);
}

export function decryptBufferAes256Gcm(encryptedPayload: Buffer, rawKeySecret: string): Buffer {
  if (encryptedPayload.length < 5 + 12 + 16) {
    throw new Error('Payload terenkripsi tidak valid atau terlalu pendek.');
  }
  const magic = encryptedPayload.subarray(0, 5).toString('ascii');
  if (magic !== 'ECBK1') {
    throw new Error('Header format enkripsi backup tidak dikenali.');
  }
  const key = crypto.createHash('sha256').update(rawKeySecret, 'utf8').digest();
  const iv = encryptedPayload.subarray(5, 17);
  const authTag = encryptedPayload.subarray(17, 33);
  const ciphertext = encryptedPayload.subarray(33);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
