import bcrypt from 'bcrypt';
import { LoginAttempt } from '../models/LoginAttempt.js';
import { SUPPORTED_LANGUAGES, User } from '../models/User.js';
import { signAuthToken } from '../middleware/auth.js';
import {
  encryptValue,
  generateAnonymousCode,
  hashPhone,
  normalizePhone,
} from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export const BCRYPT_ROUNDS = 10;
export const MAX_FAILED_ATTEMPTS = 5;
export const BASE_LOCKOUT_MS = 15 * 60 * 1000;

const DUMMY_PIN_HASH = bcrypt.hashSync('0000', BCRYPT_ROUNDS);

function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}

async function createUniqueAnonymousCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateAnonymousCode();
    const existing = await User.exists({ anonymousCode: code });
    if (!existing) {
      return code;
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Unable to allocate user code');
}

export async function registerUser({ phone, pin, language }) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid phone number is required');
  }

  if (!isValidPin(pin)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'PIN must be 4 to 8 digits');
  }

  const chosenLanguage = language === undefined ? 'en' : language;
  if (!SUPPORTED_LANGUAGES.includes(chosenLanguage)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported language');
  }

  const phoneHash = hashPhone(normalizedPhone);
  const existing = await User.exists({ phoneHash });
  if (existing) {
    throw new AppError(409, 'ACCOUNT_EXISTS', 'Unable to register with this phone number');
  }

  const pinHash = await bcrypt.hash(pin, BCRYPT_ROUNDS);
  const phoneEncrypted = encryptValue(normalizedPhone);
  const anonymousCode = await createUniqueAnonymousCode();

  const user = await User.create({
    phoneHash,
    phoneEncrypted,
    pinHash,
    language: chosenLanguage,
    anonymousCode,
    disguise: { name: 'Notes', icon: 'notes' },
    onboarded: false,
    offlineSmsFallback: false,
    offlineSave: false,
  });

  await LoginAttempt.deleteOne({ phoneHash });

  const token = signAuthToken(user._id);
  return {
    token,
    user: user.toUserDTO(),
  };
}

export async function loginUser({ phone, pin, now = new Date() }) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid phone number is required');
  }

  if (typeof pin !== 'string' || pin.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'PIN is required');
  }

  const phoneHash = hashPhone(normalizedPhone);
  const [attempt, user] = await Promise.all([
    LoginAttempt.findOne({ phoneHash }),
    User.findOne({ phoneHash }).select('+pinHash'),
  ]);

  const nowMs = now.getTime();
  if (attempt?.lockedUntil && attempt.lockedUntil.getTime() > nowMs) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((attempt.lockedUntil.getTime() - nowMs) / 1000)
    );
    throw new AppError(429, 'LOCKED', 'Too many failed attempts. Please try again later.', {
      retryAfterSeconds,
    });
  }

  const pinMatches = await bcrypt.compare(pin, user ? user.pinHash : DUMMY_PIN_HASH);

  if (!user || !pinMatches) {
    const failedAttempts = (attempt?.failedAttempts || 0) + 1;

    if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
      const lockoutCount = (attempt?.lockoutCount || 0) + 1;
      const exponent = Math.min(lockoutCount - 1, 10);
      const lockDurationMs = BASE_LOCKOUT_MS * 2 ** exponent;
      const lockedUntil = new Date(nowMs + lockDurationMs);

      await Promise.all([
        LoginAttempt.findOneAndUpdate(
          { phoneHash },
          {
            $set: {
              failedAttempts,
              lockoutCount,
              lockedUntil,
            },
          },
          { upsert: true, new: true }
        ),
        user
          ? User.updateOne(
              { _id: user._id },
              { $set: { failedAttempts, lockoutCount, lockedUntil } }
            )
          : Promise.resolve(),
      ]);

      const retryAfterSeconds = Math.ceil(lockDurationMs / 1000);
      throw new AppError(429, 'LOCKED', 'Too many failed attempts. Please try again later.', {
        retryAfterSeconds,
      });
    }

    const nextLockoutCount = attempt?.lockoutCount || 0;
    await Promise.all([
      LoginAttempt.findOneAndUpdate(
        { phoneHash },
        {
          $set: {
            failedAttempts,
            lockoutCount: nextLockoutCount,
            lockedUntil: null,
          },
        },
        { upsert: true, new: true }
      ),
      user
        ? User.updateOne(
            { _id: user._id },
            { $set: { failedAttempts, lockoutCount: nextLockoutCount, lockedUntil: null } }
          )
        : Promise.resolve(),
    ]);

    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid phone or PIN');
  }

  await Promise.all([
    LoginAttempt.deleteOne({ phoneHash }),
    User.updateOne(
      { _id: user._id },
      { $set: { failedAttempts: 0, lockoutCount: 0, lockedUntil: null } }
    ),
  ]);

  const token = signAuthToken(user._id);
  return {
    token,
    user: user.toUserDTO(),
  };
}
