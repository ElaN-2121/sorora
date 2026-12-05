import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import {
  Alert,
  AreaStat,
  Contact,
  EscalationPref,
  LoginAttempt,
  Referral,
  Service,
  User,
} from '../src/models/index.js';
import { DEMO_USER_PIN } from '../src/seed/seedData.js';

function invokeApp(app, path, options = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = options.method || 'GET';
    req.url = path;
    req.headers = { 'content-type': 'application/json' };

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
    queueMicrotask(() => req.push(null));
  });
}

function setupSeedStubs() {
  const state = {
    users: [],
    contacts: [],
    escalations: [],
    services: [],
    areas: [],
    referrals: [],
    alerts: [],
  };

  User.findOne = async ({ phoneHash }) => state.users.find((u) => u.phoneHash === phoneHash) || null;
  User.exists = async ({ anonymousCode }) =>
    state.users.some((u) => u.anonymousCode === anonymousCode) ? { _id: '1' } : null;
  User.create = async (data) => {
    const doc = {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      async save() {
        return this;
      },
    };
    state.users.push(doc);
    return doc;
  };

  LoginAttempt.deleteOne = async () => ({ deletedCount: 1 });
  EscalationPref.deleteMany = async ({ userId }) => {
    state.escalations = state.escalations.filter((e) => String(e.userId) !== String(userId));
  };

  Contact.deleteMany = async ({ userId }) => {
    state.contacts = state.contacts.filter((c) => String(c.userId) !== String(userId));
  };
  Contact.create = async (data) => {
    const doc = new Contact(data);
    await doc.validate();
    state.contacts.push(doc);
    return doc;
  };

  Service.deleteMany = async ({ sample }) => {
    state.services = state.services.filter((s) => s.sample !== sample);
  };
  Service.insertMany = async (docs) => {
    const created = await Promise.all(
      docs.map(async (d) => {
        const doc = new Service(d);
        await doc.validate();
        return doc;
      })
    );
    state.services.push(...created);
    return created;
  };

  AreaStat.deleteMany = async ({ sample }) => {
    state.areas = state.areas.filter((a) => a.sample !== sample);
  };
  AreaStat.insertMany = async (docs) => {
    const created = await Promise.all(
      docs.map(async (d) => {
        const doc = new AreaStat(d);
        await doc.validate();
        return doc;
      })
    );
    state.areas.push(...created);
    return created;
  };

  Referral.deleteMany = async ({ userId }) => {
    state.referrals = state.referrals.filter((r) => String(r.userId) !== String(userId));
  };
  Referral.insertMany = async (docs) => {
    const created = await Promise.all(
      docs.map(async (d) => {
        const doc = new Referral(d);
        await doc.validate();
        return doc;
      })
    );
    state.referrals.push(...created);
    return created;
  };

  Alert.deleteMany = async ({ userId }) => {
    state.alerts = state.alerts.filter((a) => String(a.userId) !== String(userId));
  };
  Alert.create = async (data) => {
    const doc = new Alert(data);
    await doc.validate();
    state.alerts.push(doc);
    return doc;
  };

  return state;
}

describe('POST /api/dev/seed and seedDatabase', () => {
  let app;
  let state;

  before(() => {
    state = setupSeedStubs();
    app = createApp();
  });

  beforeEach(() => {
    state.users = [];
    state.contacts = [];
    state.escalations = [{ userId: 'stale' }];
    state.services = [];
    state.areas = [];
    state.referrals = [];
    state.alerts = [];
  });

  it('seeds demo user (PIN 1234), 2 accepted contacts, no escalation pref, 8 sample services, 6 areas, referrals, and alerts', async () => {
    const res = await invokeApp(app, '/api/dev/seed', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.deepEqual(res.data.seeded, {
      users: 1,
      contacts: 2,
      services: 8,
      areas: 6,
      referrals: 6,
      alerts: 4,
    });

    assert.equal(state.users.length, 1);
    assert.equal(await bcrypt.compare(DEMO_USER_PIN, state.users[0].pinHash), true);

    assert.equal(state.contacts.length, 2);
    assert.ok(state.contacts.every((c) => c.status === 'accepted'));

    const userEscalations = state.escalations.filter(
      (e) => String(e.userId) === String(state.users[0]._id)
    );
    assert.equal(userEscalations.length, 0);

    assert.equal(state.services.length, 8);
    assert.ok(state.services.every((s) => s.sample === true && s.verified === false));
    assert.ok(state.services.every((s) => s.name && s.nameAm));
    assert.deepEqual(
      [...new Set(state.services.map((s) => s.type))].sort(),
      ['hospital', 'legal', 'one-stop-center', 'psychosocial']
    );

    assert.equal(state.areas.length, 6);
    assert.ok(state.areas.every((a) => a.sample === true && typeof a.reportCount === 'number'));

    assert.equal(state.referrals.length, 6);
    assert.ok(state.referrals.some((r) => r.status === 'completed'));
    assert.ok(state.referrals.some((r) => r.status === 'pending'));

    assert.equal(state.alerts.length, 4);
    assert.ok(state.alerts.some((a) => a.status === 'sent'));
    assert.ok(state.alerts.some((a) => a.status === 'failed'));
    assert.ok(state.alerts.some((a) => a.status === 'partial'));

    // Idempotent re-seed
    const res2 = await invokeApp(app, '/api/dev/seed', { method: 'POST' });
    assert.equal(res2.status, 200);
    assert.equal(state.users.length, 1);
    assert.equal(state.contacts.length, 2);
    assert.equal(state.services.length, 8);
    assert.equal(state.areas.length, 6);
    assert.equal(state.referrals.length, 6);
    assert.equal(state.alerts.length, 4);
  });
});
