// NOTE: Pattern-based PII redaction is best-effort and imperfect.
// It cannot guarantee catching every name, informal address, or obfuscated number.

const COORD_PAIR_RE = /(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})/g;
const LABELED_COORD_RE = /\b(?:lat(?:itude)?|lng|lon(?:gitude)?)\s*[:=]\s*-?\d+(?:\.\d+)?/gi;
const PHONE_RE = /(?:\+?\d[\d\s\-().]{6,}\d|\b0\d{8,12}\b)/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

const EN_ADDRESS_RE =
  /\b(?:\d{1,5}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,3}\s+(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|way)|(?:kebele|woreda|wereda|sub-?city|house\s*no\.?|p\.?o\.?\s*box)\s*[A-Za-z0-9\-/]+)\b/gi;
const AM_ADDRESS_RE =
  /(?:ቀበሌ|ወረዳ|ክፍለ\s*ከተማ|የቤት\s*ቁጥር)\s*[\u1200-\u137FA-Za-z0-9\-/]+/g;

const EN_NAME_INTRO_RE =
  /\b(my name is|i am called|call me|his name is|her name is|their name is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}|[a-z]{2,20})/gi;
const AM_NAME_INTRO_RE =
  /(ስሜ|ስሙ|ስሟ)\s+([\u1200-\u137F]{2,20}(?:\s+[\u1200-\u137F]{2,20})?)/g;

export function redactPii(input) {
  if (typeof input !== 'string') {
    return '';
  }

  return input
    .replace(COORD_PAIR_RE, '[REDACTED_LOCATION]')
    .replace(LABELED_COORD_RE, '[REDACTED_LOCATION]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(PHONE_RE, '[REDACTED_PHONE]')
    .replace(EN_ADDRESS_RE, '[REDACTED_ADDRESS]')
    .replace(AM_ADDRESS_RE, '[REDACTED_ADDRESS]')
    .replace(EN_NAME_INTRO_RE, '$1 [REDACTED_NAME]')
    .replace(AM_NAME_INTRO_RE, '$1 [REDACTED_NAME]');
}

export function redactHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }
  return history.map((turn) => ({
    role: turn.role,
    text: redactPii(turn.text),
  }));
}
