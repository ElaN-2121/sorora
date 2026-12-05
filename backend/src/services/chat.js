import fs from 'node:fs';
import { env } from '../config/env.js';
import { detectDanger } from '../safety/danger.js';
import { redactHistory, redactPii } from '../safety/redact.js';
import { validateModelOutput } from '../safety/validateOutput.js';

const SYSTEM_PROMPT = fs
  .readFileSync(new URL('../prompts/sora.system.md', import.meta.url), 'utf8')
  .trim();

const SCRIPTED = JSON.parse(
  fs.readFileSync(new URL('../prompts/scripted.json', import.meta.url), 'utf8')
);

const MAX_HISTORY_TURNS = 10;
const GEMINI_TIMEOUT_MS = 15000;

async function defaultGeminiClient({ systemInstruction, contents, apiKey, model }) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents,
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 250,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GEMINI_HTTP_${response.status}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') {
    throw new Error('GEMINI_EMPTY_RESPONSE');
  }
  return text;
}

let geminiClient = defaultGeminiClient;

export function setGeminiClient(client) {
  geminiClient = client || defaultGeminiClient;
}

export function getLoadedSystemPrompt() {
  return SYSTEM_PROMPT;
}

export function getScriptedCatalog() {
  return SCRIPTED;
}

function resolveEffectiveLanguage(language) {
  return language === 'am' ? 'am' : 'en';
}

function pickScriptedReply({ lang, checkinType, history }) {
  const pool = SCRIPTED[lang] || SCRIPTED.en;
  const lastAssistantTurn = [...history]
    .reverse()
    .find((turn) => turn.role === 'assistant' || turn.role === 'model');
  const lastReplyText = lastAssistantTurn?.text || '';

  let preferredIndex = 0;
  if (checkinType === 'daily') {
    preferredIndex = 1;
  } else if (checkinType === 'home-safe') {
    preferredIndex = 2;
  } else {
    preferredIndex = history.length % pool.length;
  }

  let candidate = pool[preferredIndex];
  if (candidate.reply === lastReplyText) {
    candidate = pool[(preferredIndex + 1) % pool.length];
  }

  return {
    reply: candidate.reply,
    quickReplies: [...candidate.quickReplies],
    suggestedActions: [...candidate.suggestedActions],
  };
}

function buildSystemInstruction(effectiveLang, checkinType) {
  const checkinLabel = checkinType === 'daily' || checkinType === 'home-safe' ? checkinType : 'none';
  return `${SYSTEM_PROMPT}\n\n# CONTEXT\nlanguage: ${effectiveLang}\ncheckinType: ${checkinLabel}`;
}

function toGeminiContents(redactedHistory, redactedMessage) {
  const recentTurns = redactedHistory.slice(-MAX_HISTORY_TURNS);
  const contents = recentTurns.map((turn) => ({
    role: turn.role === 'assistant' || turn.role === 'model' ? 'model' : 'user',
    parts: [{ text: turn.text }],
  }));

  contents.push({
    role: 'user',
    parts: [{ text: redactedMessage }],
  });

  return contents;
}

export async function processChatMessage({
  message,
  history = [],
  language = 'en',
  checkinType = undefined,
}) {
  const redactedMessage = redactPii(message);
  const redactedHistory = redactHistory(history);
  const effectiveLang = resolveEffectiveLanguage(language);

  const danger = detectDanger(redactedMessage);
  if (danger.matched) {
    const handoffTemplate = SCRIPTED.handoff[effectiveLang] || SCRIPTED.handoff.en;
    return {
      reply: handoffTemplate.reply,
      quickReplies: [...handoffTemplate.quickReplies],
      suggestedActions: [...handoffTemplate.suggestedActions],
      handoff: true,
      source: 'scripted',
    };
  }

  // Chat model supports am and en; om and ti return the English scripted reply
  if (language === 'om' || language === 'ti') {
    const fallback = pickScriptedReply({
      lang: 'en',
      checkinType,
      history: redactedHistory,
    });
    return {
      ...fallback,
      handoff: false,
      source: 'scripted',
    };
  }

  const systemInstruction = buildSystemInstruction(effectiveLang, checkinType);
  const contents = toGeminiContents(redactedHistory, redactedMessage);
  const apiKey = process.env.GEMINI_API_KEY ?? env.geminiApiKey;
  const model = process.env.GEMINI_MODEL || env.geminiModel;

  try {
    const rawOutput = await geminiClient({
      systemInstruction,
      contents,
      apiKey,
      model,
    });
    const validation = validateModelOutput(rawOutput);
    if (!validation.valid) {
      const fallback = pickScriptedReply({
        lang: effectiveLang,
        checkinType,
        history: redactedHistory,
      });
      return {
        ...fallback,
        handoff: false,
        source: 'scripted',
      };
    }

    return {
      reply: validation.value.reply,
      quickReplies: validation.value.quickReplies,
      suggestedActions: validation.value.suggestedActions,
      handoff: false,
      source: 'ai',
    };
  } catch {
    const fallback = pickScriptedReply({
      lang: effectiveLang,
      checkinType,
      history: redactedHistory,
    });
    return {
      ...fallback,
      handoff: false,
      source: 'scripted',
    };
  }
}
