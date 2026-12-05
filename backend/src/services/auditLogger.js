import { AUDIT_CATEGORIES, AuditLog } from '../models/AuditLog.js';

const SENSITIVE_KEYS = new Set([
  'name',
  'phone',
  'phonenumber',
  'address',
  'location',
  'lat',
  'lng',
  'description',
  'pin',
  'pinhash',
  'duresscode',
  'text',
  'message',
  'from',
  'token',
  'secret',
  'password',
]);

function sanitizeMetadata(value) {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item)).filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        continue;
      }
      const sanitizedVal = sanitizeMetadata(val);
      if (sanitizedVal !== undefined) {
        clean[key] = sanitizedVal;
      }
    }
    return Object.keys(clean).length > 0 ? clean : undefined;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}

function resolveCategory(category, action) {
  if (category && AUDIT_CATEGORIES.includes(category)) {
    return category;
  }
  const prefix = String(action || '').split('.')[0];
  if (AUDIT_CATEGORIES.includes(prefix)) {
    return prefix;
  }
  throw new Error(`Unsupported audit category: ${category || action}`);
}

export async function recordAuditEvent({
  actor,
  action,
  category,
  targetType,
  targetId,
  time = new Date(),
  metadata,
}) {
  const resolvedCategory = resolveCategory(category, action);
  const safeActor = actor ? String(actor).trim() : 'anonymous';
  const safeMetadata = sanitizeMetadata(metadata);

  return AuditLog.create({
    actor: safeActor,
    action: String(action).trim(),
    category: resolvedCategory,
    target: {
      type: String(targetType).trim(),
      id: String(targetId).trim(),
    },
    time: time instanceof Date ? time : new Date(time),
    ...(safeMetadata !== undefined ? { metadata: safeMetadata } : {}),
  });
}

export function logConsentChange({ actor, action, consentId, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'consent',
    targetType: 'consent',
    targetId: consentId,
    time,
    metadata,
  });
}

export function logReferralEvent({ actor, action, referralId, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'referral',
    targetType: 'referral',
    targetId: referralId,
    time,
    metadata,
  });
}

export function logReportEvent({ actor = 'anonymous', action, caseCode, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'report',
    targetType: 'report',
    targetId: caseCode,
    time,
    metadata,
  });
}

export function logAlertEvent({ actor, action, alertId, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'alert',
    targetType: 'alert',
    targetId: alertId,
    time,
    metadata,
  });
}

export function logContactEvent({ actor, action, contactId, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'contact',
    targetType: 'contact',
    targetId: contactId,
    time,
    metadata,
  });
}

export function logEscalationEvent({ actor, action, targetId, time, metadata }) {
  return recordAuditEvent({
    actor,
    action,
    category: 'escalation',
    targetType: 'escalation',
    targetId,
    time,
    metadata,
  });
}
