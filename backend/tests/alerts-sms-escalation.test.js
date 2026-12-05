import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAuthToken } from '../src/middleware/auth.js';
import {
  Alert,
  AuditLog,
  CheckIn,
  Contact,
  EscalationPref,
  SimSms,
  User,
} from '../src/models/index.js';
import { ESCALATION_INTERVAL_MS, runEscalationSweep } from '../src/services/escalation.js';
import {
  SimulatedSmsProvider,
  sendSms,
  setSmsProvider,
} from '../src/services/sms.js';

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

function makeQuery(items) {
  let results = [...items];
  const query = {
    sort() {
      results.sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
      return query;
    },
    limit(size) {
      results = results.slice(0, size);
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve(results).then(resolve, reject);
    },
  };
  return query;
}

function setupStores() {
  const user1Id = new mongoose.Types.ObjectId();
  const user2Id = new mongoose.Types.ObjectId();
  const users = [
    { _id: user1Id, language: 'en', anonymousCode: 'U1-CODE' },
    { _id: user2Id, language: 'en', anonymousCode: 'U2-CODE' },
  ];

  const contacts = [];
  const alerts = [];
  const smsLogs = [];
  const checkIns = [];
  const escalations = [];
  const audits = [];

  User.findById = async (id) => users.find((u) => String(u._id) === String(id)) || null;
  User.findOne = async () => null;

  Contact.find = async (query) => {
    return contacts.filter((c) => {
      if (query.userId && String(c.userId) !== String(query.userId)) return false;
      if (query.status && c.status !== query.status) return false;
      if (query.muted !== undefined && c.muted !== query.muted) return false;
      if (query._id?.$in && !query._id.$in.map(String).includes(String(c._id))) return false;
      return true;
    });
  };
  Contact.findOne = async (query = {}) =>
    contacts.find((contact) => {
      if (query.phoneHash && contact.phoneHash !== query.phoneHash) return false;
      if (query.status && contact.status !== query.status) return false;
      return true;
    }) || null;

  Alert.create = async (data) => {
    const doc = new Alert(data);
    await doc.validate();
    doc.save = async () => {
      await doc.validate();
      return doc;
    };
    alerts.push(doc);
    return doc;
  };
  Alert.findOne = async (query) => {
    const found =
      alerts.find(
        (a) =>
          String(a._id) === String(query._id) && String(a.userId) === String(query.userId)
      ) || null;
    if (found) {
      found.save = async () => {
        await found.validate();
        return found;
      };
    }
    return found;
  };
  Alert.find = (query = {}) =>
    makeQuery(
      alerts.filter((alert) => !query.userId || String(alert.userId) === String(query.userId))
    );

  SimSms.create = async (data) => {
    const doc = new SimSms(data);
    await doc.validate();
    smsLogs.push(doc);
    return doc;
  };
  SimSms.findOne = async ({ fromHash, direction }) =>
    smsLogs.find((sms) => sms.fromHash === fromHash && sms.direction === direction) || null;

  CheckIn.find = async (query) => {
    return checkIns.filter((ci) => {
      if (query.type && ci.type !== query.type) return false;
      if (query.status?.$in && !query.status.$in.includes(ci.status)) return false;
      if (query.dueAt?.$lte && ci.dueAt > query.dueAt.$lte) return false;
      return true;
    });
  };

  EscalationPref.findOne = async (query) => {
    return escalations.find((e) => String(e.userId) === String(query.userId)) || null;
  };

  AuditLog.create = async (data) => {
    const doc = new AuditLog(data);
    await doc.validate();
    audits.push(doc);
    return doc;
  };

  return {
    user1Id,
    user2Id,
    contacts,
    alerts,
    smsLogs,
    checkIns,
    escalations,
    audits,
    reset() {
      contacts.length = 0;
      alerts.length = 0;
      smsLogs.length = 0;
      checkIns.length = 0;
      escalations.length = 0;
      audits.length = 0;
    },
  };
}

describe('Simulated SMS, Alerts, 5s Home-Safe Escalation, and Fast-Forward', () => {
  let app;
  let store;
  let token1;
  let token2;
  const origSimFail = process.env.SIM_FAIL;

  before(() => {
    store = setupStores();
    app = createApp();
    token1 = signAuthToken(store.user1Id);
    token2 = signAuthToken(store.user2Id);
  });

  beforeEach(() => {
    store.reset();
    delete process.env.SIM_FAIL;
    setSmsProvider(new SimulatedSmsProvider());
  });

  afterEach(() => {
    if (origSimFail === undefined) {
      delete process.env.SIM_FAIL;
    } else {
      process.env.SIM_FAIL = origSimFail;
    }
    setSmsProvider(new SimulatedSmsProvider());
  });

  it('sendSms stores encrypted message in SimSms and fails on SIM_FAIL or x-sim-fail header', async () => {
    const ok = await sendSms('+251911000001', 'Neutral update');
    assert.deepEqual(ok, { state: 'sent', simulated: true });
    assert.equal(store.smsLogs.length, 1);
    assert.equal(store.smsLogs[0].direction, 'outbound');
    assert.equal(store.smsLogs[0].state, 'sent');
    assert.equal(store.smsLogs[0].text, 'Neutral update');

    process.env.SIM_FAIL = 'true';
    const failEnv = await sendSms('+251911000001', 'Neutral update 2');
    assert.deepEqual(failEnv, { state: 'failed', simulated: true });

    delete process.env.SIM_FAIL;
    const failHeader = await sendSms('+251911000001', 'Neutral update 3', {
      headers: { 'x-sim-fail': 'true' },
    });
    assert.deepEqual(failHeader, { state: 'failed', simulated: true });
  });

  it('POST /alerts filters accepted unmuted contacts, respects includeResponder, supports partial/failed status, GET, and cancel', async () => {
    const cAccepted = new Contact({
      userId: store.user1Id,
      name: 'Accepted Contact',
      phone: '+251911111111',
      status: 'accepted',
      muted: false,
    });
    const cAccepted2 = new Contact({
      userId: store.user1Id,
      name: 'Second Contact',
      phone: '+251922222222',
      status: 'accepted',
      muted: false,
    });
    const cMuted = new Contact({
      userId: store.user1Id,
      name: 'Muted Contact',
      phone: '+251933333333',
      status: 'accepted',
      muted: true,
    });
    const cInvited = new Contact({
      userId: store.user1Id,
      name: 'Invited Contact',
      phone: '+251944444444',
      status: 'invited',
      muted: false,
    });
    store.contacts.push(cAccepted, cAccepted2, cMuted, cInvited);

    // 1. Sent to accepted unmuted contact only, no responder
    const res1 = await invokeApp(app, '/api/alerts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        location: { lat: 9.0192, lng: 38.7525 },
        recipientIds: [cAccepted._id, cMuted._id, cInvited._id],
        includeResponder: false,
      }),
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.data.status, 'sent');
    assert.equal(res1.data.recipients.length, 1);
    assert.equal(res1.data.recipients[0].contactId, cAccepted._id.toString());
    assert.equal(res1.data.recipients[0].state, 'sent');
    assert.equal(res1.data.recipients[0].replyState, 'unanswered');
    assert.equal(res1.data.recipients[0].simulated, true);
    assert.equal(res1.data.responder, undefined);

    // SMS text includes live coordinates and neutral wording
    assert.match(store.smsLogs[0].text, /9\.01920, 38\.75250/);
    assert.ok(!store.smsLogs[0].text.toLowerCase().includes('danger'));
    assert.ok(!store.smsLogs[0].text.toLowerCase().includes('victim'));

    // Alert location stored encrypted
    assert.ok(store.alerts[0].locationEncrypted);
    assert.ok(!store.alerts[0].locationEncrypted.includes('9.0192'));

    const listed = await invokeApp(app, '/api/alerts', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(listed.status, 200);
    assert.equal(listed.data.length, 1);
    assert.equal(listed.data[0].id, res1.data.id);

    const reply = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: cAccepted.phone, text: 'I have received your message' }),
    });
    assert.equal(reply.status, 200);
    assert.equal(reply.data.menuState, 'ALERT_REPLY');
    assert.equal(store.alerts[0].recipients[0].replyState, 'answered');
    assert.equal(store.alerts[0].recipients[0].replySimulated, true);
    assert.equal(store.alerts[0].recipients[0].repliedAt instanceof Date, true);
    const inboundReply = store.smsLogs.find((item) => item.direction === 'inbound');
    assert.equal(inboundReply.lastInboundText, '');
    assert.equal(inboundReply.text, 'I have received your message');
    assert.ok(!inboundReply.textEncrypted.includes('I have received your message'));

    // 2. x-sim-fail with includeResponder:true -> status 'failed' and responder included
    const resFail = await invokeApp(app, '/api/alerts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token1}`,
        'x-sim-fail': 'true',
      },
      body: JSON.stringify({
        location: { lat: 9.02, lng: 38.75 },
        recipientIds: [cAccepted._id],
        includeResponder: true,
      }),
    });
    assert.equal(resFail.status, 201);
    assert.equal(resFail.data.status, 'failed');
    assert.equal(resFail.data.recipients[0].state, 'failed');
    assert.deepEqual(resFail.data.responder, { state: 'failed', simulated: true });

    // 3. Partial failure -> status 'partial', never 'sent' falsely
    let callIdx = 0;
    setSmsProvider({
      async sendSms() {
        callIdx += 1;
        return { state: callIdx === 1 ? 'sent' : 'failed', simulated: true };
      },
    });
    const resPartial = await invokeApp(app, '/api/alerts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        location: { lat: 9.02, lng: 38.75 },
        recipientIds: [cAccepted._id, cAccepted2._id],
        includeResponder: false,
      }),
    });
    assert.equal(resPartial.status, 201);
    assert.equal(resPartial.data.status, 'partial');

    // 4. GET /alerts/:id (owner vs other user)
    const getOwned = await invokeApp(app, `/api/alerts/${res1.data.id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(getOwned.status, 200);
    assert.equal(getOwned.data.id, res1.data.id);

    const getOther = await invokeApp(app, `/api/alerts/${res1.data.id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(getOther.status, 404);

    // 5. POST /alerts/:id/cancel
    const cancelled = await invokeApp(app, `/api/alerts/${res1.data.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, 'cancelled');
  });

  it('escalation worker runs every 5s, escalates only home-safe check-ins after grace, uses neutral wording', async () => {
    assert.equal(ESCALATION_INTERVAL_MS, 5000);

    const contact = new Contact({
      userId: store.user1Id,
      name: 'Selam',
      phone: '+251911555555',
      status: 'accepted',
      muted: false,
    });
    store.contacts.push(contact);

    store.escalations.push(
      new EscalationPref({
        userId: store.user1Id,
        configured: true,
        firstContact: 'contacts',
        policeOptIn: false,
        graceMinutes: 10,
      })
    );

    const dueAt = new Date('2026-12-05T10:00:00.000Z');
    const dailyCheckIn = {
      _id: new mongoose.Types.ObjectId(),
      userId: store.user1Id,
      type: 'daily',
      dueAt,
      status: 'pending',
      async save() {
        return this;
      },
    };
    const homeSafeCheckIn = {
      _id: new mongoose.Types.ObjectId(),
      userId: store.user1Id,
      type: 'home-safe',
      dueAt,
      status: 'pending',
      async save() {
        return this;
      },
    };
    store.checkIns.push(dailyCheckIn, homeSafeCheckIn);

    const result = await runEscalationSweep({
      now: new Date('2026-12-05T10:12:00.000Z'),
    });

    assert.equal(result.escalated, 1);
    assert.equal(dailyCheckIn.status, 'pending');
    assert.equal(homeSafeCheckIn.status, 'escalated');
    assert.equal(store.alerts.length, 1);
    assert.equal(store.alerts[0].includeResponder, false);
    assert.equal(store.alerts[0].responder, undefined);
    assert.equal(store.smsLogs.length, 1);
    assert.match(store.smsLogs[0].text, /we haven't heard back/i);
    assert.ok(!store.smsLogs[0].text.toLowerCase().includes('danger'));
  });

  it('POST /dev/fast-forward shifts dueAt by N minutes for active check-ins', async () => {
    const originalDue = new Date('2026-12-05T12:00:00.000Z');
    const ci = {
      _id: new mongoose.Types.ObjectId(),
      userId: store.user1Id,
      type: 'home-safe',
      dueAt: originalDue,
      status: 'pending',
      async save() {
        return this;
      },
    };
    store.checkIns.push(ci);

    const bad = await invokeApp(app, '/api/dev/fast-forward', {
      method: 'POST',
      body: JSON.stringify({ minutes: -5 }),
    });
    assert.equal(bad.status, 400);

    const res = await invokeApp(app, '/api/dev/fast-forward', {
      method: 'POST',
      body: JSON.stringify({ minutes: 30 }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.minutes, 30);
    assert.equal(res.data.shiftedCount, 1);
    assert.equal(ci.dueAt.toISOString(), '2026-12-05T11:30:00.000Z');
  });
});
