import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { afterEach, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAuthToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { detectDanger } from '../src/safety/danger.js';
import { redactPii } from '../src/safety/redact.js';
import { validateModelOutput } from '../src/safety/validateOutput.js';
import {
  getLoadedSystemPrompt,
  getScriptedCatalog,
  setGeminiClient,
} from '../src/services/chat.js';

function invokeApp(app, path, options = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = options.method || 'GET';
    req.url = path;

    const headers = {};
    for (const [k, v] of Object.entries(options.headers || {})) {
      headers[k.toLowerCase()] = v;
    }
    const bodyStr = options.body !== undefined ? String(options.body) : null;
    if (bodyStr !== null) {
      headers['content-type'] = headers['content-type'] || 'application/json';
      headers['content-length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
    }
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      origEnd(chunk, encoding, cb);
      const raw = Buffer.concat(chunks).toString('utf8');
      const idx = raw.indexOf('\r\n\r\n');
      const body = idx >= 0 ? raw.slice(idx + 4) : raw;
      resolve({ status: res.statusCode, data: body ? JSON.parse(body) : null });
    };

    const sink = new PassThrough();
    sink.on('error', reject);
    res.assignSocket(sink);

    app(req, res);
    queueMicrotask(() => {
      if (bodyStr !== null) req.push(Buffer.from(bodyStr, 'utf8'));
      req.push(null);
    });
  });
}

describe('POST /api/chat Gemini proxy and safety pipeline', () => {
  let app;
  let token;
  const userId = new mongoose.Types.ObjectId();

  before(() => {
    User.findById = async (id) =>
      String(id) === String(userId)
        ? { _id: userId, language: 'en', anonymousCode: 'CHAT-1111' }
        : null;
    app = createApp();
    token = signAuthToken(userId);
  });

  afterEach(() => {
    setGeminiClient(null);
  });

  it('loads sora.system.md at startup and validates all 8 scripted replies per language', () => {
    const prompt = getLoadedSystemPrompt();
    assert.ok(prompt.includes('Your name is Sora.'));

    const scripted = getScriptedCatalog();
    assert.equal(scripted.en.length, 8);
    assert.equal(scripted.am.length, 8);

    for (const item of [...scripted.en, ...scripted.am]) {
      const check = validateModelOutput(item);
      assert.equal(check.valid, true, `Scripted item failed validation: ${check.reason}`);
    }
  });

  it('redacts names, phones, addresses, and coordinates before sending last 10 turns to model', async () => {
    const raw =
      'My name is Hanna Tesfaye, call +251911223344 at 123 Bole Road, coords 9.0192, 38.7525';
    const redacted = redactPii(raw);
    assert.ok(!redacted.includes('Hanna'));
    assert.ok(!redacted.includes('251911223344'));
    assert.ok(!redacted.includes('123 Bole Road'));
    assert.ok(!redacted.includes('9.0192'));

    let capturedCall = null;
    setGeminiClient(async (payload) => {
      capturedCall = payload;
      return JSON.stringify({
        reply: 'I hear you, and I am here to listen. Would you like to explore support options?',
        quickReplies: ['Talk more', 'See services'],
        suggestedActions: ['talk', 'find_services'],
      });
    });

    const history = Array.from({ length: 12 }, (_, idx) => ({
      role: idx % 2 === 0 ? 'user' : 'assistant',
      text: idx === 11 ? 'Call me at 0911998877' : `Turn ${idx}`,
    }));

    const res = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: 'My name is Selam and my phone is +251911223344 near 9.0192, 38.7525',
        history,
        language: 'en',
        checkinType: 'home-safe',
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.data.source, 'ai');
    assert.equal(res.data.handoff, false);
    assert.deepEqual(res.data.suggestedActions, ['talk', 'find_services']);

    assert.ok(capturedCall);
    assert.ok(capturedCall.systemInstruction.includes('Your name is Sora.'));
    assert.ok(capturedCall.systemInstruction.includes('language: en'));
    assert.ok(capturedCall.systemInstruction.includes('checkinType: home-safe'));
    assert.ok(!capturedCall.systemInstruction.includes('Selam'));

    // 10 history turns + 1 current user turn = 11 contents
    assert.equal(capturedCall.contents.length, 11);
    const serializedContents = JSON.stringify(capturedCall.contents);
    assert.ok(!serializedContents.includes('Selam'));
    assert.ok(!serializedContents.includes('251911223344'));
    assert.ok(!serializedContents.includes('0911998877'));
    assert.ok(!serializedContents.includes('9.0192'));
    assert.equal(capturedCall.contents[0].parts[0].text, 'Turn 2');
    assert.ok(!serializedContents.includes('"Turn 0"'));
    assert.ok(!serializedContents.includes('"Turn 1"'));
  });

  it('detects English and Amharic danger/self-harm, skips model, and returns handoff:true with no numbers', async () => {
    assert.equal(detectDanger('I want to kill myself').matched, true);
    assert.equal(detectDanger('ሊገድለኝ ነው እባክህ').matched, true);

    let modelCalled = false;
    setGeminiClient(async () => {
      modelCalled = true;
      return '{}';
    });

    const resEn = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: 'He is choking me and I am in immediate danger',
        history: [],
        language: 'en',
      }),
    });
    assert.equal(resEn.status, 200);
    assert.equal(modelCalled, false);
    assert.equal(resEn.data.handoff, true);
    assert.equal(resEn.data.source, 'scripted');
    assert.ok(!/\d{3,}/.test(resEn.data.reply));

    const resAm = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: 'ራሴን ማጥፋት እፈልጋለሁ',
        history: [],
        language: 'am',
      }),
    });
    assert.equal(resAm.status, 200);
    assert.equal(modelCalled, false);
    assert.equal(resAm.data.handoff, true);
    assert.equal(resAm.data.source, 'scripted');
    assert.ok(!/\d{3,}/.test(resAm.data.reply));
  });

  it('rejects unsafe model outputs and falls back to scripted replies', async () => {
    const unsafeOutputs = [
      // Contains 'victim'
      JSON.stringify({
        reply: 'As a victim, you should report this.',
        quickReplies: ['Okay'],
        suggestedActions: ['talk'],
      }),
      // Contains Amharic equivalent
      JSON.stringify({
        reply: 'ተጎጂ ስለሆንሽ እርዳታ አለ።',
        quickReplies: ['እሺ'],
        suggestedActions: ['talk'],
      }),
      // Contains phone-number-like digits
      JSON.stringify({
        reply: 'Please call 911 or 0911223344 right now.',
        quickReplies: ['Call'],
        suggestedActions: ['find_services'],
      }),
      // More than one ASCII question mark
      JSON.stringify({
        reply: 'Are you safe? Do you want help?',
        quickReplies: ['Yes'],
        suggestedActions: ['talk'],
      }),
      // More than one Ethiopic question mark
      JSON.stringify({
        reply: 'ደህና ነሽ፧ እርዳታ ትፈልጊያለሽ፧',
        quickReplies: ['አዎ'],
        suggestedActions: ['talk'],
      }),
      // Over 600 chars
      JSON.stringify({
        reply: 'a'.repeat(601),
        quickReplies: ['Okay'],
        suggestedActions: ['talk'],
      }),
      // Claims to be human
      JSON.stringify({
        reply: 'I am a real person listening to you right now.',
        quickReplies: ['Thanks'],
        suggestedActions: ['talk'],
      }),
      // Invalid suggestedAction
      JSON.stringify({
        reply: 'I hear you.',
        quickReplies: ['Okay'],
        suggestedActions: ['call_police_now'],
      }),
      // Malformed JSON
      'not valid json at all',
    ];

    for (const badOutput of unsafeOutputs) {
      setGeminiClient(async () => badOutput);
      const res = await invokeApp(app, '/api/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: 'I feel stressed today.',
          history: [],
          language: 'en',
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.source, 'scripted');
      assert.equal(res.data.handoff, false);
    }

    // Truthful AI disclosure is allowed
    setGeminiClient(async () =>
      JSON.stringify({
        reply: 'I am an AI companion, not a person. How can I support you right now?',
        quickReplies: ['Keep talking', 'See services'],
        suggestedActions: ['talk', 'find_services'],
      })
    );
    const honestAi = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: 'Are you a real person?',
        history: [],
        language: 'en',
      }),
    });
    assert.equal(honestAi.status, 200);
    assert.equal(honestAi.data.source, 'ai');
  });

  it('returns Amharic scripted fallback on error for am and English scripted reply for om and ti', async () => {
    setGeminiClient(async () => {
      throw new Error('Network failure');
    });

    const amFallback = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: 'ሰላም',
        history: [],
        language: 'am',
      }),
    });
    assert.equal(amFallback.status, 200);
    assert.equal(amFallback.data.source, 'scripted');
    assert.match(amFallback.data.reply, /[\u1200-\u137F]/);

    let modelCalled = false;
    setGeminiClient(async () => {
      modelCalled = true;
      return '{}';
    });

    for (const lang of ['om', 'ti']) {
      const res = await invokeApp(app, '/api/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: 'Hello',
          history: [],
          language: lang,
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.source, 'scripted');
      assert.equal(modelCalled, false);
      assert.ok(!/[\u1200-\u137F]/.test(res.data.reply));
    }
  });

  it('validates auth and request payload on POST /api/chat', async () => {
    const unauth = await invokeApp(app, '/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Hi', history: [], language: 'en' }),
    });
    assert.equal(unauth.status, 401);

    const badMsg = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: '   ', history: [], language: 'en' }),
    });
    assert.equal(badMsg.status, 400);

    const badCheckin = await invokeApp(app, '/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: 'Hi', history: [], language: 'en', checkinType: 'other' }),
    });
    assert.equal(badCheckin.status, 400);
  });
});
