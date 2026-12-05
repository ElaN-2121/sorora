import crypto from 'node:crypto';
import { decrypt, decryptJson, encrypt, encryptJson, hmacDigest } from './encryption.js';

const ANON_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export { encrypt, decrypt, encryptJson, decryptJson, hmacDigest };
export { encrypt as encryptValue, decrypt as decryptValue };

export function normalizePhone(rawPhone) {
  if (typeof rawPhone !== 'string') {
    return null;
  }
  const cleaned = rawPhone.trim().replace(/[\s\-().]/g, '');
  if (!/^\+?\d{7,15}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function hashPhone(normalizedPhone) {
  return hmacDigest(normalizedPhone);
}

export function generateAnonymousCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    if (i === 4) {
      code += '-';
    }
    code += ANON_ALPHABET[crypto.randomInt(ANON_ALPHABET.length)];
  }
  return code;
}
