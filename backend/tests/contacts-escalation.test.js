import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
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

function setupInMemoryBackend() {
  const user1Id = new mongoose.Types.ObjectId();
  const user2Id = new mongoose.Types.ObjectId();
  const users = [
    { _id: user1Id, language: 'en', anonymousCode: 'USER-1111' },
    { _id: user2Id, language: 'en', anonymousCode: 'USER-2222' },
  ];

  const contacts = [];
  const escalations = [];
  const checkIns = [];
  const alerts = [];
  const audits = [];

  User.findById = async (id) => users.find((u) => String(u._id) === String(id)) || null;

  Contact.find = (query) => {
    const matches = contacts.filter((c) => {
      if (query.userId && String(c.userId) !== String(query.userId)) return false;
      if (query.status && c.status !== query.status) return false;
      if (query.muted !== undefined && c.muted !== query.muted) return false;
      return true;
    });
    const result = [...matches];
    result.sort = () => result;
    return result;
  };
  Contact.exists = async (query) =>
    contacts.some(
      (c) => String(c.userId) === String(query.userId) && c.phoneHash === query.phoneHash
    )
      ? { _id: '1' }
      : null;
  Contact.create = async (data) => {
    const doc = new Contact(data);
    await doc.validate();
    const origSave = doc.save?.bind(doc);
    doc.save = async () => {
      await doc.validate();
      return origSave ? doc : doc;
    };
    contacts.push(doc);
    return doc;
  };
  Contact.findOne = async (query) => {
    const found =
      contacts.find(
        (c) =>
          String(c._id) === String(query._id) && String(c.userId) === String(query.userId)
      ) || null;
    if (found) {
      found.save = async () => {
        await found.validate();
        return found;
      };
    }
    return found;
  };
  Contact.findOneAndDelete = async (query) => {
    const idx = contacts.findIndex(
      (c) => String(c._id) === String(query._id) && String(c.userId) === String(query.userId)
    );
    if (idx < 0) return null;
    const [removed] = contacts.splice(idx, 1);
    return removed;
  };

  function wrapEscalation(doc) {
    doc.save = async () => {
      await doc.validate();
      if (!escalations.includes(doc)) {
        escalations.push(doc);
      }
      return doc;
    };
    return doc;
  }

  EscalationPref.findOne = (query) => {
    const found = escalations.find((e) => String(e.userId) === String(query.userId)) || null;
    const result = found ? Promise.resolve(wrapEscalation(found)) : Promise.resolve(null);
    result.select = async () => (found ? wrapEscalation(found) : null);
    return result;
  };

  // Also ensure `new EscalationPref(...)` save works via prototype patch in test
  EscalationPref.prototype.save = async function savePref() {
    await this.validate();
    const idx = escalations.findIndex((e) => String(e.userId) === String(this.userId));
    if (idx >= 0) {
      escalations[idx] = this;
    } else {
      escalations.push(this);
    }
    return this;
  };

  CheckIn.find = async (query) => {
    return checkIns.filter((ci) => {
      if (query.status?.$in && !query.status.$in.includes(ci.status)) return false;
      if (query.dueAt?.$lte && ci.dueAt > query.dueAt.$lte) return false;
      return true;
    });
  };

  Alert.create = async (data) => {
    const doc = new Alert(data);
    await doc.validate();
    alerts.push(doc);
    return doc;
  };

  SimSms.create = async (data) => {
    const doc = new SimSms(data);
    await doc.validate();
    return doc;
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
    escalations,
    checkIns,
    alerts,
    audits,
    reset() {
      contacts.length = 0;
      escalations.length = 0;
      checkIns.length = 0;
      alerts.length = 0;
      audits.length = 0;
    },
  };
}

describe('Contacts, Escalation, and Escalation Worker', () => {
  let app;
  let state;
  let token1;
  let token2;

  before(() => {
    state = setupInMemoryBackend();
    app = createApp();
    token1 = signAuthToken(state.user1Id);
    token2 = signAuthToken(state.user2Id);
  });

  beforeEach(() => {
    state.reset();
  });

  it('supports contacts list, create as invited, mute, demo accept, delete, validation, and audit logs', async () => {
    const unauth = await invokeApp(app, '/api/contacts', { method: 'GET' });
    assert.equal(unauth.status, 401);

    const badCreate = await invokeApp(app, '/api/contacts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ name: '', phone: 'bad' }),
    });
    assert.equal(badCreate.status, 400);
    assert.equal(badCreate.data.error.code, 'VALIDATION_ERROR');

    const created = await invokeApp(app, '/api/contacts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ name: 'Hanna', phone: '+251911223344' }),
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.name, 'Hanna');
    assert.equal(created.data.phone, '+251911223344');
    assert.equal(created.data.status, 'invited');
    assert.equal(created.data.muted, false);

    // Ensure stored fields are encrypted
    assert.ok(!state.contacts[0].nameEncrypted.includes('Hanna'));
    assert.ok(!state.contacts[0].phoneEncrypted.includes('251911223344'));

    // Duplicate phone for same user rejected
    const dup = await invokeApp(app, '/api/contacts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ name: 'Hanna Duplicate', phone: '+251911223344' }),
    });
    assert.equal(dup.status, 409);

    // User 2 cannot see User 1's contacts
    const listUser2 = await invokeApp(app, '/api/contacts', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(listUser2.status, 200);
    assert.equal(listUser2.data.length, 0);

    // Mute contact
    const muted = await invokeApp(app, `/api/contacts/${created.data.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({ muted: true }),
    });
    assert.equal(muted.status, 200);
    assert.equal(muted.data.muted, true);

    // Demo accept contact
    const accepted = await invokeApp(app, `/api/contacts/${created.data.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.status, 'accepted');

    // List user 1 contacts
    const listUser1 = await invokeApp(app, '/api/contacts', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(listUser1.status, 200);
    assert.equal(listUser1.data.length, 1);
    assert.equal(listUser1.data[0].status, 'accepted');

    // User 2 cannot delete User 1's contact
    const wrongDelete = await invokeApp(app, `/api/contacts/${created.data.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(wrongDelete.status, 404);

    // Delete contact
    const deleted = await invokeApp(app, `/api/contacts/${created.data.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(deleted.status, 200);
    assert.equal(state.contacts.length, 0);

    assert.deepEqual(
      state.audits.map((a) => a.action),
      ['contact.created', 'contact.muted_updated', 'contact.accepted', 'contact.deleted']
    );
    const serializedAudit = JSON.stringify(state.audits.map((a) => a.toObject()));
    assert.ok(!serializedAudit.includes('Hanna'));
    assert.ok(!serializedAudit.includes('+251911223344'));
  });

  it('implements GET/PUT /escalation, hashes duressCode, validates input, and writes audit logs', async () => {
    const initial = await invokeApp(app, '/api/escalation', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(initial.status, 200);
    assert.deepEqual(initial.data, { configured: false });

    const invalid = await invokeApp(app, '/api/escalation', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        firstContact: 'police',
        policeOptIn: true,
        graceMinutes: 0,
      }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');

    const badDuress = await invokeApp(app, '/api/escalation', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        firstContact: 'contacts',
        policeOptIn: false,
        graceMinutes: 15,
        duressCode: 'abc',
      }),
    });
    assert.equal(badDuress.status, 400);

    const saved = await invokeApp(app, '/api/escalation', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token1}` },
      body: JSON.stringify({
        firstContact: 'contacts',
        policeOptIn: true,
        graceMinutes: 15,
        duressCode: '9110',
      }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data, {
      configured: true,
      firstContact: 'contacts',
      policeOptIn: true,
      graceMinutes: 15,
    });
    assert.equal(saved.data.duressCode, undefined);
    assert.equal(saved.data.duressCodeHash, undefined);

    assert.equal(state.escalations.length, 1);
    assert.match(state.escalations[0].duressCodeHash, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare('9110', state.escalations[0].duressCodeHash), true);

    const fetched = await invokeApp(app, '/api/escalation', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(fetched.status, 200);
    assert.deepEqual(fetched.data, saved.data);

    assert.equal(state.audits.length, 1);
    assert.equal(state.audits[0].action, 'escalation.saved');
    assert.ok(!JSON.stringify(state.audits[0].toObject()).includes('9110'));
  });

  it('escalation worker does nothing for unconfigured users and escalates only after grace period when configured', async () => {
    const dueTime = new Date('2026-12-05T10:00:00.000Z');
    const afterGrace = new Date('2026-12-05T10:20:00.000Z');
    const beforeGrace = new Date('2026-12-05T10:05:00.000Z');

    // User 1 has NO EscalationPref configured, User 2 has configured: false
    state.escalations.push(
      new EscalationPref({
        userId: state.user2Id,
        configured: false,
      })
    );

    const ci1 = {
      _id: new mongoose.Types.ObjectId(),
      userId: state.user1Id,
      type: 'home-safe',
      dueAt: dueTime,
      status: 'pending',
      async save() {
        return this;
      },
    };
    const ci2 = {
      _id: new mongoose.Types.ObjectId(),
      userId: state.user2Id,
      type: 'daily',
      dueAt: dueTime,
      status: 'pending',
      async save() {
        return this;
      },
    };
    state.checkIns.push(ci1, ci2);

    // Add an accepted contact for user1 so if it escalated, we'd see an alert
    await Contact.create({
      userId: state.user1Id,
      name: 'Selam',
      phone: '+251911000011',
      status: 'accepted',
      muted: false,
    });
    await Contact.create({
      userId: state.user1Id,
      name: 'Muted Friend',
      phone: '+251911000022',
      status: 'accepted',
      muted: true,
    });

    const sweepUnconfigured = await runEscalationSweep({ now: afterGrace });
    assert.equal(sweepUnconfigured.escalated, 0);
    assert.equal(state.alerts.length, 0);
    assert.equal(ci1.status, 'pending');
    assert.equal(ci2.status, 'pending');

    // Now configure User 1 with 15-minute grace period
    state.escalations.push(
      new EscalationPref({
        userId: state.user1Id,
        configured: true,
        firstContact: 'contacts',
        policeOptIn: true,
        graceMinutes: 15,
      })
    );

    // Within grace period -> nothing escalated yet
    const sweepWithinGrace = await runEscalationSweep({ now: beforeGrace });
    assert.equal(sweepWithinGrace.escalated, 0);
    assert.equal(state.alerts.length, 0);

    // Past grace period -> User 1 escalates (only unmuted accepted contact + responder), User 2 still skipped
    const sweepAfterGrace = await runEscalationSweep({ now: afterGrace });
    assert.equal(sweepAfterGrace.escalated, 1);
    assert.equal(state.alerts.length, 1);
    assert.equal(state.alerts[0].recipients.length, 1);
    assert.equal(state.alerts[0].recipients[0].simulated, true);
    assert.equal(state.alerts[0].responder.simulated, true);
    assert.equal(ci1.status, 'escalated');
    assert.equal(ci2.status, 'pending');
  });
});
