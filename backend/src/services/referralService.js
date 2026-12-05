import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Consent, Referral, Service, User } from '../models/index.js';
import { decrypt } from '../utils/encryption.js';
import { AppError } from '../utils/errors.js';
import { logConsentChange, logReferralEvent } from './auditLogger.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_SHARE_FIELDS = ['anonymousCode', 'phone', 'language'];
const VALID_CONTACT_CHANNELS = ['none', 'sms'];
const VALID_REFERRAL_STATUSES = ['pending', 'accepted', 'completed', 'withdrawn', 'declined'];

function generateCode(prefix) {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  }
  return `${prefix}-${suffix}`;
}

async function createUniqueReferralCaseCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateCode('REF');
    const exists = await Referral.exists({ caseCode: code });
    if (!exists) {
      return code;
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Unable to allocate referral case code');
}

function buildSharedPayload({ user, shareFields, anonymous, contactChannel }) {
  if (anonymous || contactChannel === 'none') {
    // Provider side must never see a phone number when anonymous or contactChannel is 'none'
    const nonPhoneFields = shareFields.filter((field) => field !== 'phone');
    if (anonymous || nonPhoneFields.length === 0) {
      return null;
    }
    const payload = {};
    if (nonPhoneFields.includes('anonymousCode') && user?.anonymousCode) {
      payload.anonymousCode = user.anonymousCode;
    }
    if (nonPhoneFields.includes('language') && user?.language) {
      payload.language = user.language;
    }
    return Object.keys(payload).length > 0 ? payload : null;
  }

  const payload = {};
  if (shareFields.includes('anonymousCode') && user?.anonymousCode) {
    payload.anonymousCode = user.anonymousCode;
  }
  if (shareFields.includes('language') && user?.language) {
    payload.language = user.language;
  }
  if (shareFields.includes('phone') && user?.phoneEncrypted) {
    payload.phone = decrypt(user.phoneEncrypted);
  }
  return Object.keys(payload).length > 0 ? payload : null;
}

export async function createReferral({ userId, serviceId, consent, contactChannel }) {
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid serviceId is required');
  }

  if (!consent || typeof consent !== 'object' || Array.isArray(consent)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'consent object is required');
  }
  if (typeof consent.anonymous !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'consent.anonymous boolean is required');
  }
  if (!Array.isArray(consent.shareFields)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'consent.shareFields must be an array');
  }
  for (const field of consent.shareFields) {
    if (typeof field !== 'string' || !ALLOWED_SHARE_FIELDS.includes(field)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported shareFields entry');
    }
  }

  if (!VALID_CONTACT_CHANNELS.includes(contactChannel)) {
    throw new AppError(400, 'VALIDATION_ERROR', "contactChannel must be 'none' or 'sms'");
  }

  const service = await Service.findById(serviceId);
  if (!service) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found');
  }

  const effectiveShareFields =
    consent.anonymous || contactChannel === 'none'
      ? consent.shareFields.filter((field) => field !== 'phone')
      : [...new Set(consent.shareFields)];

  const user = await User.findById(userId).select('+phoneEncrypted');
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const sharedPayload = buildSharedPayload({
    user,
    shareFields: effectiveShareFields,
    anonymous: consent.anonymous,
    contactChannel,
  });

  const caseCode = await createUniqueReferralCaseCode();
  const referral = await Referral.create({
    userId,
    serviceId: service._id,
    consent: {
      shareFields: effectiveShareFields,
      anonymous: consent.anonymous,
    },
    contactChannel,
    status: 'pending',
    caseCode,
    sharedPayload,
  });

  const purposes = ['referral_share'];
  if (contactChannel === 'sms') {
    purposes.push('sms_contact');
  }
  if (effectiveShareFields.length > 0 && !consent.anonymous) {
    for (const field of effectiveShareFields) {
      purposes.push(`share_${field}`);
    }
  }

  const uniquePurposes = [...new Set(purposes)];
  const now = new Date();

  for (const purpose of uniquePurposes) {
    const consentDoc = await Consent.create({
      userId,
      purpose,
      recipient: service.name,
      referenceId: referral._id.toString(),
      grantedAt: now,
    });

    await logConsentChange({
      actor: String(userId),
      action: 'consent.granted',
      consentId: consentDoc._id.toString(),
      time: now,
      metadata: {
        purpose,
        recipient: service.name,
        referralId: referral._id.toString(),
      },
    });
  }

  await logReferralEvent({
    actor: String(userId),
    action: 'referral.created',
    referralId: referral._id.toString(),
    time: now,
    metadata: {
      serviceId: service._id.toString(),
      contactChannel,
      anonymous: consent.anonymous,
      caseCode,
    },
  });

  return {
    id: referral._id.toString(),
    status: referral.status,
    caseCode: referral.caseCode,
  };
}

export async function listReferrals(userId) {
  const referrals = await Referral.find({ userId }).sort({ createdAt: -1 });
  return referrals.map((referral) => referral.toReferralDTO());
}

export async function withdrawReferral({ userId, referralId }) {
  if (!mongoose.isValidObjectId(referralId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid referral identifier');
  }

  const referral = await Referral.findOne({ _id: referralId, userId });
  if (!referral) {
    throw new AppError(404, 'NOT_FOUND', 'Referral not found');
  }

  const now = new Date();
  referral.status = 'withdrawn';
  referral.withdrawnAt = now;
  referral.sharedPayload = null;
  referral.consent = {
    shareFields: [],
    anonymous: true,
  };
  await referral.save();

  const activeConsents = await Consent.find({
    userId,
    referenceId: referral._id.toString(),
    revokedAt: null,
  });

  for (const consentDoc of activeConsents) {
    consentDoc.revokedAt = now;
    await consentDoc.save();

    await logConsentChange({
      actor: String(userId),
      action: 'consent.revoked',
      consentId: consentDoc._id.toString(),
      time: now,
      metadata: {
        purpose: consentDoc.purpose,
        recipient: consentDoc.recipient,
        referralId: referral._id.toString(),
      },
    });
  }

  await logReferralEvent({
    actor: String(userId),
    action: 'referral.withdrawn',
    referralId: referral._id.toString(),
    time: now,
    metadata: {
      status: 'withdrawn',
      revokedConsents: activeConsents.length,
    },
  });

  return { status: 'withdrawn' };
}

export async function updateReferralStatus({ userId, referralId, status }) {
  if (!mongoose.isValidObjectId(referralId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid referral identifier');
  }
  if (!VALID_REFERRAL_STATUSES.includes(status)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid referral status');
  }

  if (status === 'withdrawn') {
    await withdrawReferral({ userId, referralId });
    const updated = await Referral.findOne({ _id: referralId, userId });
    return updated.toReferralDTO();
  }

  const referral = await Referral.findOne({ _id: referralId, userId });
  if (!referral) {
    throw new AppError(404, 'NOT_FOUND', 'Referral not found');
  }

  referral.status = status;
  await referral.save();

  await logReferralEvent({
    actor: String(userId),
    action: 'referral.status_updated',
    referralId: referral._id.toString(),
    metadata: { status },
  });

  return referral.toReferralDTO();
}
