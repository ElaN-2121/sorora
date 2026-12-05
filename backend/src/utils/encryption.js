import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKey() {
  if (!env.encKey) {
    throw new Error('ENC_KEY is not configured');
  }
  return crypto.createHash('sha256').update(String(env.encKey), 'utf8').digest();
}

export function encrypt(plaintext) {
  if (plaintext === null || plaintext === undefined) {
    return null;
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(payload) {
  if (payload === null || payload === undefined) {
    return null;
  }
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format');
  }
  const [ivHex, authTagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function encryptJson(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return encrypt(JSON.stringify(value));
}

export function decryptJson(payload) {
  if (payload === null || payload === undefined) {
    return null;
  }
  return JSON.parse(decrypt(payload));
}

export function hmacDigest(value) {
  return crypto
    .createHmac('sha256', getEncryptionKey())
    .update(String(value), 'utf8')
    .digest('hex');
}
