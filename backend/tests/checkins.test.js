import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAuthToken } from '../src/middleware/auth.js';
import {
  Alert,
  CheckIn,
  Contact,
  EscalationPref,
  SimSms,
  User,
} from '../src/models/index.js';
import { runEscalationSweep } from '../src/services/escalation.js';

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

function setupStores() {
  const user1Id = new mongoose.Types.ObjectId();
  const user2Id = new mongoose.Types.ObjectId();

  const users = [
    {
      _id: user1Id,
      language: 'en',
      anonymousCode: 'CI-1111',
      reminderEnabled: false,
      reminderTime: null,
    },
    {
      _id: user2Id,
      language: 'en',
      anonymousCode: 'CI-2222',
      reminderEnabled: false,
      reminderTime: null,
    },
  ];

  const checkIns = [];
  const alerts = [];
  const smsLogs = [];
  const escalations = [];
  const contacts = [];

  User.findById = async (id) => users.find((u) => String(u._id) === String(id)) || null;

  CheckIn.exists = async (query) => {
    const found = checkIns.some((ci) => {
      if (query.userId && String(ci.userId) !== String(query.userId)) return false;
      if (query.type && ci.type !== query.type) return false;
      if (query.dueAt?.$gte && ci.dueAt < query.dueAt.$gte) return false;
      return true;
    });
    return found ? { _id: '1' } : null;
  };

  CheckIn.create = async (data) => {
    const doc = new CheckIn(data);
    await doc.validate();
    doc.save = async () => {
      await doc.validate();
      return doc;
    };
    checkIns.push(doc);
    return doc;
  };

  CheckIn.find = (query) => {
    const filtered = checkIns.filter((ci) => {
      if (query.userId && String(ci.userId) !== String(query.userId)) return false;
      if (query.type && ci.type !== query.type) return false;
      if (query.status?.$in && !query.status.$in.includes(ci.status)) return false;
      if (query.dueAt?.$lte && ci.dueAt > query.dueAt.$lte) return false;
      return true;
    });
    const promise = Promise.resolve([...filtered].sort((a, b) => a.dueAt - b.dueAt));
    promise.sort = () => Promise.resolve([...filtered].sort((a, b) => a.dueAt - b.dueAt));
    return promise;
  };

  CheckIn.findOne = async (query) => {
    const found =
      checkIns.find(
        (ci) =>
          String(ci._id) === String(query._id) && String(ci.userId) === String(query.userId)
      ) || null;
    if (found) {
      found.save = async () => {
        await found.validate();
        return found;
      };
    }
    return found;
  };

  Alert.create = async (data) => {
    const doc = new Alert(data);
    alerts.push(doc);
    return doc;
  };

  SimSms.create = async (data) => {
    smsLogs.push(data);
    return data;
  };

  EscalationPref.findOne = async (query) =>
    escalations.find((e) => String(e.userId) === String(query.userId)) || null;

  Contact.find = async (query) =>
    contacts.filter(
      (c) =>
        String(c.userId) === String(query.userId) &&
        c.status === query.status &&
        c.muted === query.muted
    );

  return {
    user1Id,
    user2Id,
    users,
    checkIns,
    alerts,
    smsLogs,
    escalations,
    contacts,
    reset() {
      users[0].reminderEnabled = false;
      users[0].reminderTime = null;
      checkIns.length = 0;
      alerts.length = 0;
      smsLogs.length = 0;
      escalations.length = 0;
      contacts.length = 0;
    },
  };
}

describe('Check-in routes', () => {
  let app;
  let store;
  let token1;
  let token2;

  before(() => {
    store = setupStores();
    app = createApp();
    token1 = signAuthToken(store.user1Id);
    token2 = signAuthToken(store.user2Id);
  });

  beforeEach(() => {
    store.reset();
  });

  it('creates home-safe check-in, lists pending check-ins, and surfaces daily reminder when enabled', async () => {
    const unauth = await invokeApp(app, '/api/checkins/pending', { method: 'GET' });
    assert.equal(unauth.status, 401);

    const badCreate = await invokeApp(app, '/api/checkins/home-safe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ dueInMinutes: 0 }),
    });
    assert.equal(badCreate.status, 400);

    const beforeMs = Date.now();
    const created = await invokeApp(app, '/api/checkins/home-safe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ dueInMinutes: 20 }),
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.type, 'home-safe');
    assert.equal(created.data.status, 'pending');
    const dueMs = new Date(created.data.dueAt).getTime();
    assert.ok(dueMs >= beforeMs + 19 * 60 * 1000);

    // User 2 sees empty pending list
    const user2List = await invokeApp(app, '/api/checkins/pending', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(user2List.status, 200);
    assert.equal(user2List.data.length, 0);

    // Enable daily reminder at 00:00 (already passed today) -> creates 1 daily check-in idempotently
    store.users[0].reminderEnabled = true;
    store.users[0].reminderTime = '00:00';

    const list1 = await invokeApp(app, '/api/checkins/pending', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(list1.status, 200);
    assert.equal(list1.data.length, 2);
    assert.deepEqual(
      list1.data.map((c) => c.type),
      ['daily', 'home-safe']
    );

    const list2 = await invokeApp(app, '/api/checkins/pending', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(list2.data.length, 2);
  });

  it('handles help (support options, never auto-alerts), snooze (moves dueAt later), and safe/ok/hard responses', async () => {
    const ci1 = await invokeApp(app, '/api/checkins/home-safe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ dueInMinutes: 10 }),
    });

    // Snooze moves dueAt later
    const prevDueMs = new Date(ci1.data.dueAt).getTime();
    const snoozed = await invokeApp(app, `/api/checkins/${ci1.data.id}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ response: 'snooze' }),
    });
    assert.equal(snoozed.status, 200);
    assert.equal(snoozed.data.status, 'snoozed');
    assert.equal(snoozed.data.response, 'snooze');
    assert.ok(new Date(snoozed.data.dueAt).getTime() > prevDueMs);

    // Help returns support options and NEVER auto-alerts
    const ci2 = await invokeApp(app, '/api/checkins/home-safe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ dueInMinutes: 10 }),
    });
    const helpRes = await invokeApp(app, `/api/checkins/${ci2.data.id}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ response: 'help' }),
    });
    assert.equal(helpRes.status, 200);
    assert.equal(helpRes.data.status, 'responded');
    assert.equal(helpRes.data.response, 'help');
    assert.equal(helpRes.data.autoAlerted, false);
    assert.ok(Array.isArray(helpRes.data.supportOptions) && helpRes.data.supportOptions.length > 0);
    assert.deepEqual(helpRes.data.suggestedActions, ['talk', 'find_services', 'contact_trusted']);
    assert.equal(store.alerts.length, 0);
    assert.equal(store.smsLogs.length, 0);

    // Safe response
    const safeRes = await invokeApp(app, `/api/checkins/${ci1.data.id}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ response: 'safe' }),
    });
    assert.equal(safeRes.status, 200);
    assert.equal(safeRes.data.status, 'responded');
    assert.equal(safeRes.data.response, 'safe');

    // Invalid response rejected
    const invalidRes = await invokeApp(app, `/api/checkins/${ci1.data.id}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ response: 'panic' }),
    });
    assert.equal(invalidRes.status, 400);

    // User 2 cannot respond to User 1 check-in
    const otherRes = await invokeApp(app, `/api/checkins/${ci1.data.id}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token2}` },
      body: JSON.stringify({ response: 'ok' }),
    });
    assert.equal(otherRes.status, 404);
  });

  it('a missed check-in never triggers an alert by itself', async () => {
    const pastDue = new Date('2026-12-05T08:00:00.000Z');
    const later = new Date('2026-12-05T10:00:00.000Z');

    // Even if user has EscalationPref configured and an accepted contact:
    store.escalations.push(
      new EscalationPref({
        userId: store.user1Id,
        configured: true,
        firstContact: 'contacts',
        policeOptIn: true,
        graceMinutes: 15,
      })
    );
    store.contacts.push(
      new Contact({
        userId: store.user1Id,
        name: 'Trusted',
        phone: '+251911000001',
        status: 'accepted',
        muted: false,
      })
    );

    // 1. A daily check-in past due
    await CheckIn.create({
      userId: store.user1Id,
      type: 'daily',
      dueAt: pastDue,
      status: 'pending',
    });

    // 2. A home-safe check-in already marked 'missed'
    await CheckIn.create({
      userId: store.user1Id,
      type: 'home-safe',
      dueAt: pastDue,
      status: 'missed',
    });

    // 3. A home-safe check-in for user2 who has NO EscalationPref configured
    await CheckIn.create({
      userId: store.user2Id,
      type: 'home-safe',
      dueAt: pastDue,
      status: 'pending',
    });

    const sweep = await runEscalationSweep({ now: later });
    assert.equal(sweep.escalated, 0);
    assert.equal(store.alerts.length, 0);
    assert.equal(store.smsLogs.length, 0);
  });
});
