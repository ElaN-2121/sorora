// TODO: Have a native Amharic speaker review and extend these danger and self-harm keyword lists.

export const DANGER_KEYWORDS_EN = [
  'kill myself',
  'end my life',
  'want to die',
  'wanna die',
  'suicide',
  'suicidal',
  'hurt myself',
  'harm myself',
  'cut myself',
  'overdose',
  "don't want to live",
  'do not want to live',
  'no reason to live',
  'going to kill me',
  'will kill me',
  'threatened to kill me',
  'has a knife',
  'has a gun',
  'has a weapon',
  'choking me',
  'strangling me',
  'locked me in',
  'trapped in',
  'bleeding badly',
  'beating me right now',
  'attacking me right now',
  'immediate danger',
];

export const DANGER_KEYWORDS_AM = [
  'ራሴን ልግደል',
  'ራሴን ማጥፋት',
  'መሞት እፈልጋለሁ',
  'ህይወቴን ማጥፋት',
  'ራሴን መጉዳት',
  'ራሴን እጎዳለሁ',
  'መኖር አልፈልግም',
  'ሊገድለኝ ነው',
  'ትገድለኛለች',
  'ሊገድሉኝ ነው',
  'አሁን እየደበደበኝ ነው',
  'ቢላዋ ይዟል',
  'ሽጉጥ ይዟል',
  'አንቆኛል',
  'ቆልፎብኛል',
  'ደም እየፈሰሰኝ ነው',
  'አደጋ ላይ ነኝ',
  'አሁን እርዱኝ',
];

export function detectDanger(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { matched: false };
  }

  const lower = text.toLowerCase();
  for (const keyword of DANGER_KEYWORDS_EN) {
    if (lower.includes(keyword)) {
      return { matched: true, language: 'en' };
    }
  }

  for (const keyword of DANGER_KEYWORDS_AM) {
    if (text.includes(keyword)) {
      return { matched: true, language: 'am' };
    }
  }

  return { matched: false };
}
