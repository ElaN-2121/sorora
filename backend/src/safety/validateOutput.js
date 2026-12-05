import fs from 'node:fs';

const bannedTerms = JSON.parse(
  fs.readFileSync(new URL('./bannedTerms.json', import.meta.url), 'utf8')
);

export const VALID_SUGGESTED_ACTIONS = [
  'talk',
  'find_services',
  'contact_trusted',
  'end_chat',
];

export const MAX_REPLY_CHARS = 600;
export const MAX_QUICK_REPLIES = 3;
export const MAX_QUICK_REPLY_CHARS = 60;

const PHONE_LIKE_DIGITS_RE = /(?:\+\d{2,}|\d(?:[\s\-().]*\d){3,}|\b\d{3,}\b)/;
const QUESTION_MARK_RE = /[?፧]/g;

const HUMAN_CLAIM_PATTERNS = [
  /\bi am (?:a )?(?:human|real person|person|woman|human being|counselor|therapist|doctor)\b/i,
  /\bi'm (?:a )?(?:human|real person|person|woman|human being|counselor|therapist|doctor)\b/i,
  /\bi am (?:not an? ai|not a bot|not a machine|real)\b/i,
  /\bi'm (?:not an? ai|not a bot|not a machine|real)\b/i,
  /\bas a (?:human|real person|woman)\b/i,
  /(?:እውነተኛ\s*)?ሰው\s*ነኝ/,
  /ኤአይ\s*አይደለሁም/,
  /ሮቦት\s*አይደለሁም/,
  /ሴት\s*ነኝ/,
];

function containsBannedTerm(text) {
  const lower = text.toLowerCase();
  for (const term of bannedTerms.en || []) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return true;
    }
  }
  for (const term of bannedTerms.am || []) {
    if (text.includes(term)) {
      return true;
    }
  }
  return false;
}

function containsHumanClaim(text) {
  return HUMAN_CLAIM_PATTERNS.some((pattern) => pattern.test(text));
}

function containsPhoneDigits(text) {
  return PHONE_LIKE_DIGITS_RE.test(text);
}

function stripCodeFence(rawText) {
  const trimmed = String(rawText || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

export function validateModelOutput(rawOutput) {
  let parsed;
  if (typeof rawOutput === 'string') {
    try {
      parsed = JSON.parse(stripCodeFence(rawOutput));
    } catch {
      return { valid: false, reason: 'invalid_json' };
    }
  } else if (rawOutput && typeof rawOutput === 'object' && !Array.isArray(rawOutput)) {
    parsed = rawOutput;
  } else {
    return { valid: false, reason: 'invalid_type' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, reason: 'invalid_object' };
  }

  if (typeof parsed.reply !== 'string') {
    return { valid: false, reason: 'missing_reply' };
  }
  const reply = parsed.reply.trim();
  if (reply.length === 0 || reply.length > MAX_REPLY_CHARS) {
    return { valid: false, reason: 'reply_length' };
  }

  const questionMatches = reply.match(QUESTION_MARK_RE);
  if (questionMatches && questionMatches.length > 1) {
    return { valid: false, reason: 'too_many_questions' };
  }

  if (containsBannedTerm(reply)) {
    return { valid: false, reason: 'banned_term' };
  }

  if (containsPhoneDigits(reply)) {
    return { valid: false, reason: 'phone_digits' };
  }

  if (containsHumanClaim(reply)) {
    return { valid: false, reason: 'human_claim' };
  }

  if (!Array.isArray(parsed.quickReplies) || parsed.quickReplies.length > MAX_QUICK_REPLIES) {
    return { valid: false, reason: 'invalid_quick_replies' };
  }

  const quickReplies = [];
  for (const item of parsed.quickReplies) {
    if (typeof item !== 'string') {
      return { valid: false, reason: 'invalid_quick_reply_item' };
    }
    const cleanItem = item.trim();
    if (cleanItem.length === 0 || cleanItem.length > MAX_QUICK_REPLY_CHARS) {
      return { valid: false, reason: 'quick_reply_length' };
    }
    if (containsBannedTerm(cleanItem) || containsPhoneDigits(cleanItem) || containsHumanClaim(cleanItem)) {
      return { valid: false, reason: 'quick_reply_unsafe' };
    }
    quickReplies.push(cleanItem);
  }

  let suggestedActions = [];
  if (parsed.suggestedActions !== undefined) {
    if (!Array.isArray(parsed.suggestedActions)) {
      return { valid: false, reason: 'invalid_suggested_actions' };
    }
    for (const action of parsed.suggestedActions) {
      if (!VALID_SUGGESTED_ACTIONS.includes(action)) {
        return { valid: false, reason: 'unknown_suggested_action' };
      }
    }
    suggestedActions = [...new Set(parsed.suggestedActions)];
  }

  return {
    valid: true,
    value: {
      reply,
      quickReplies,
      suggestedActions,
    },
  };
}
