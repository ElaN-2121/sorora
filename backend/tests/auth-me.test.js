import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { LoginAttempt } from '../src/models/LoginAttempt.js';
import { User } from '../src/models/User.js';

function createInMemoryStores() {
  const usersById = new Map();
  const attemptsByPhoneHash = new Map();

  function wrapUser(doc) {
    return {
      ...doc,
      toUserDTO() {
        return {
          id: doc._id.toString(),
          language: this.language,
          anonymousCode: this.anonymousCode,
          disguise: {
            name: this.disguise?.name ?? 'Notes',
            icon: this.disguise?.icon ?? 'notes',
          },
          onboarded: Boolean(this.onboarded),
          offlineSmsFallback: Boolean(this.offlineSmsFallback),
          offlineSave: Boolean(this.offlineSave),
          reminderEnabled: Boolean(this.reminderEnabled),
          reminderTime: this.reminderTime ?? null,
        };
      },
      async save() {
        Object.assign(doc, {
          language: this.language,
          disguise: { ...this.disguise },
          onboarded: this.onboarded,
          offlineSmsFallback: this.offlineSmsFallback,
          offlineSave: this.offlineSave,
          reminderEnabled: this.reminderEnabled,
          reminderTime: this.reminderTime ?? null,
        });
        usersById.set(doc._id.toString(), doc);
        return this;
      },
    };
  }

  User.exists = async (query) => {
    for (const user of usersById.values()) {
      if (query.phoneHash && user.phoneHash === query.phoneHash) return { _id: user._id };
      if (query.anonymousCode && user.anonymousCode === query.anonymousCode) return { _id: user._id };
    }
    return null;
  };

  User.create = async (data) => {
    const _id = new mongoose.Types.ObjectId();
    const record = {
      _id,
      phoneHash: data.phoneHash,
      phoneEncrypted: data.phoneEncrypted,
      pinHash: data.pinHash,
      language: data.language ?? 'en',
      anonymousCode: data.anonymousCode,
      disguise: data.disguise ?? { name: 'Notes', icon: 'notes' },
      onboarded: Boolean(data.onboarded),
      offlineSmsFallback: Boolean(data.offlineSmsFallback),
      offlineSave: Boolean(data.offlineSave),
      reminderEnabled: Boolean(data.reminderEnabled),
      reminderTime: data.reminderTime ?? null,
    };
    usersById.set(_id.toString(), record);
    return wrapUser(record);
  };

  User.findOne = (query) => ({
    select: async () => {
      for (const user of usersById.values()) {
        if (query.phoneHash && user.phoneHash === query.phoneHash) {
          return wrapUser(user);
        }
      }
      return null;
    },
  });

  User.findById = async (id) => {
    const user = usersById.get(String(id));
    return user ? wrapUser(user) : null;
  };

  User.updateOne = async (query, update) => {
    const user = usersById.get(String(query._id));
    if (user && update?.$set) {
      Object.assign(user, update.$set);
    }
    return { modifiedCount: user ? 1 : 0 };
  };

  LoginAttempt.findOne = async ({ phoneHash }) => {
    return attemptsByPhoneHash.get(phoneHash) || null;
  };

  LoginAttempt.findOneAndUpdate = async ({ phoneHash }, update) => {
    const current = attemptsByPhoneHash.get(phoneHash) || { phoneHash };
    const next = { ...current, ...(update.$set || {}) };
    attemptsByPhoneHash.set(phoneHash, next);
    return next;
  };

  LoginAttempt.deleteOne = async ({ phoneHash }) => {
    attemptsByPhoneHash.delete(phoneHash);
    return { deletedCount: 1 };
  };

  return {
    reset() {
      usersById.clear();
      attemptsByPhoneHash.clear();
    },
    getRawUsers() {
      return [...usersById.values()];
    },
  };
}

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
      if (!headers['content-type']) {
        headers['content-type'] = 'application/json';
      }
      headers['content-length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
    }
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      origEnd(chunk, encoding, cb);
      const rawText = Buffer.concat(chunks).toString('utf8');
      const headerPartEnd = rawText.indexOf('\r\n\r\n');
      const bodyText = headerPartEnd >= 0 ? rawText.slice(headerPartEnd + 4) : rawText;
      let data = null;
      try {
        data = bodyText ? JSON.parse(bodyText) : null;
      } catch {
        data = bodyText;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        data,
      });
    };

    const sink = new PassThrough();
    sink.on('error', reject);
    res.assignSocket(sink);

    app(req, res);

    queueMicrotask(() => {
      if (bodyStr !== null) {
        req.push(Buffer.from(bodyStr, 'utf8'));
      }
      req.push(null);
    });
  });
}

describe('Backend API core, auth, lockout, and /me', () => {
  let app;
  let stores;

  before(() => {
    stores = createInMemoryStores();
    app = createApp();
  });

  beforeEach(() => {
    stores.reset();
  });

  async function api(path, options = {}) {
    return invokeApp(app, path, {
      ...options,
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
    });
  }

  it('returns health check with ISO timestamp', async () => {
    const res = await api('/api/health', { method: 'GET' });
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.match(res.data.timestamp, /^\d{4}-\d{2}-\d{2}T/);
  });

  it('enforces CORS limited to FRONTEND_ORIGIN and returns JSON errors', async () => {
    const configuredOrigin = env.frontendOrigins[0];
    const allowed = await api('/api/health', {
      method: 'GET',
      headers: { Origin: configuredOrigin },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers['access-control-allow-origin'], configuredOrigin);

    const preflight = await api('/api/auth/register', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://sorora-orcin.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers['access-control-allow-origin'],
      'https://sorora-orcin.vercel.app'
    );
    assert.match(preflight.headers['access-control-allow-methods'], /POST/);
    assert.match(preflight.headers['access-control-allow-methods'], /OPTIONS/);
    assert.match(preflight.headers['access-control-allow-headers'], /Content-Type/i);
    assert.match(preflight.headers['access-control-allow-headers'], /Authorization/i);
    assert.equal(preflight.headers['access-control-allow-credentials'], 'true');

    const denied = await api('/api/health', {
      method: 'GET',
      headers: { Origin: 'https://untrusted.example' },
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.data.error.code, 'CORS_FORBIDDEN');

    const notFound = await api('/api/does-not-exist', { method: 'GET' });
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.error.code, 'NOT_FOUND');

    const badJson = await api('/api/auth/login', {
      method: 'POST',
      body: '{invalid-json',
    });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.data.error.code, 'INVALID_JSON');
  });

  it('registers with bcrypt-hashed PIN, random anonymousCode, and safe defaults', async () => {
    const res1 = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phone: '+251911223344', pin: '4829', language: 'am' }),
    });
    assert.equal(res1.status, 201);
    assert.ok(res1.data.token);
    assert.equal(res1.data.user.language, 'am');
    assert.match(res1.data.user.anonymousCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(res1.data.user.onboarded, false);
    assert.equal(res1.data.user.offlineSmsFallback, false);
    assert.equal(res1.data.user.offlineSave, false);
    assert.equal(res1.data.user.phone, undefined);
    assert.equal(res1.data.user.pinHash, undefined);

    const rawUsers = stores.getRawUsers();
    assert.equal(rawUsers.length, 1);
    assert.match(rawUsers[0].pinHash, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare('4829', rawUsers[0].pinHash), true);

    const dup = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phone: '+251911223344', pin: '4829', language: 'am' }),
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.error.code, 'ACCOUNT_EXISTS');

    const res2 = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phone: '+251911223355', pin: '1234', language: 'en' }),
    });
    assert.equal(res2.status, 201);
    assert.notEqual(res2.data.user.anonymousCode, res1.data.user.anonymousCode);
  });

  it('requires JWT for /api/me and supports GET and PATCH /api/me', async () => {
    const unauth = await api('/api/me', { method: 'GET' });
    assert.equal(unauth.status, 401);
    assert.equal(unauth.data.error.code, 'UNAUTHORIZED');

    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phone: '+251922001122', pin: '5566', language: 'en' }),
    });

    const getMe = await api('/api/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${reg.data.token}` },
    });
    assert.equal(getMe.status, 200);
    assert.equal(getMe.data.id, reg.data.user.id);
    assert.equal(getMe.data.language, 'en');
    assert.equal(getMe.data.reminderEnabled, false);
    assert.equal(getMe.data.reminderTime, null);

    const patchMe = await api('/api/me', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${reg.data.token}` },
      body: JSON.stringify({
        language: 'om',
        disguise: { name: 'Weather', icon: 'cloud' },
        onboarded: true,
        offlineSmsFallback: true,
        offlineSave: true,
        reminderEnabled: true,
        reminderTime: '20:30',
      }),
    });
    assert.equal(patchMe.status, 200);
    assert.equal(patchMe.data.language, 'om');
    assert.deepEqual(patchMe.data.disguise, { name: 'Weather', icon: 'cloud' });
    assert.equal(patchMe.data.onboarded, true);
    assert.equal(patchMe.data.offlineSmsFallback, true);
    assert.equal(patchMe.data.offlineSave, true);
    assert.equal(patchMe.data.reminderEnabled, true);
    assert.equal(patchMe.data.reminderTime, '20:30');

    const getMeAfter = await api('/api/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${reg.data.token}` },
    });
    assert.equal(getMeAfter.status, 200);
    assert.deepEqual(getMeAfter.data, patchMe.data);

    const invalidTime = await api('/api/me', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${reg.data.token}` },
      body: JSON.stringify({ reminderTime: '25:99' }),
    });
    assert.equal(invalidTime.status, 400);
    assert.equal(invalidTime.data.error.code, 'VALIDATION_ERROR');

    const invalidPatch = await api('/api/me', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${reg.data.token}` },
      body: JSON.stringify({ offlineSave: 'yes' }),
    });
    assert.equal(invalidPatch.status, 400);
    assert.equal(invalidPatch.data.error.code, 'VALIDATION_ERROR');
  });

  it('locks account after 5 failed PINs for 15m, doubles duration, and hides phone existence', async (t) => {
    t.mock.timers.enable({ apis: ['Date'] });

    await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phone: '+251933445566', pin: '9988', language: 'en' }),
    });

    const existingPhone = '+251933445566';
    const unknownPhone = '+251999999999';

    for (let i = 0; i < 4; i += 1) {
      const r1 = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: existingPhone, pin: '0000' }),
      });
      const r2 = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: unknownPhone, pin: '0000' }),
      });
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.deepEqual(r1.data, r2.data);
    }

    const lock1Existing = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '0000' }),
    });
    const lock1Unknown = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: unknownPhone, pin: '0000' }),
    });
    assert.equal(lock1Existing.status, 429);
    assert.equal(lock1Existing.data.error.code, 'LOCKED');
    assert.equal(lock1Existing.data.error.retryAfterSeconds, 900);
    assert.equal(lock1Unknown.status, 429);
    assert.equal(lock1Unknown.data.error.code, 'LOCKED');
    assert.equal(lock1Unknown.data.error.retryAfterSeconds, 900);

    const duringLock = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '9988' }),
    });
    assert.equal(duringLock.status, 429);
    assert.equal(duringLock.data.error.code, 'LOCKED');

    t.mock.timers.tick(15 * 60 * 1000);
    const lock2Existing = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '0000' }),
    });
    const lock2Unknown = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: unknownPhone, pin: '0000' }),
    });
    assert.equal(lock2Existing.status, 429);
    assert.equal(lock2Existing.data.error.retryAfterSeconds, 1800);
    assert.equal(lock2Unknown.status, 429);
    assert.equal(lock2Unknown.data.error.retryAfterSeconds, 1800);

    t.mock.timers.tick(30 * 60 * 1000);
    const lock3 = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '0000' }),
    });
    assert.equal(lock3.status, 429);
    assert.equal(lock3.data.error.retryAfterSeconds, 3600);

    t.mock.timers.tick(60 * 60 * 1000);
    const success = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '9988' }),
    });
    assert.equal(success.status, 200);
    assert.ok(success.data.token);

    const postResetFail = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone: existingPhone, pin: '0000' }),
    });
    assert.equal(postResetFail.status, 401);
  });

  it('enforces express-rate-limit on /api/auth, /api/chat, /api/reports, and /api/sim-sms', async () => {
    const rateLimitedApp = createApp();
    const cases = [
      { path: '/api/reports', method: 'GET', limit: 20, expectedStatus: 404 },
      { path: '/api/chat', method: 'POST', limit: 30, expectedStatus: 401 },
      { path: '/api/sim-sms', method: 'POST', limit: 30, expectedStatus: 400 },
      { path: '/api/auth/unknown', method: 'GET', limit: 30, expectedStatus: 404 },
    ];

    for (const testCase of cases) {
      for (let i = 0; i < testCase.limit; i += 1) {
        const res = await invokeApp(rateLimitedApp, testCase.path, { method: testCase.method });
        assert.equal(res.status, testCase.expectedStatus);
      }
      const blocked = await invokeApp(rateLimitedApp, testCase.path, { method: testCase.method });
      assert.equal(blocked.status, 429);
      assert.equal(blocked.data.error.code, 'RATE_LIMITED');
    }
  });
});
