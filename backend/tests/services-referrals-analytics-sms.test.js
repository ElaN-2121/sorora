import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAuthToken } from '../src/middleware/auth.js';
import {
  Alert,
  AreaStat,
  AuditLog,
  Consent,
  Referral,
  Report,
  Service,
  SimSms,
  User,
} from '../src/models/index.js';
import { encrypt, hashPhone } from '../src/utils/crypto.js';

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

function makeQuery(items, { sortFn } = {}) {
  let list = [...items];
  const q = {
    sort(spec) {
      if (sortFn) list = sortFn(list, spec);
      return q;
    },
    limit(n) {
      list = list.slice(0, n);
      return q;
    },
    select() {
      return q;
    },
    then(resolve, reject) {
      return Promise.resolve(list).then(resolve, reject);
    },
  };
  return q;
}

function setupStores() {
  const userId = new mongoose.Types.ObjectId();
  const userPhone = '+251911223344';
  const userRecord = {
    _id: userId,
    phoneHash: hashPhone(userPhone),
    phoneEncrypted: encrypt(userPhone),
    language: 'en',
    anonymousCode: 'ANON-7788',
  };

  const services = [];
  const referrals = [];
  const consents = [];
  const reports = [];
  const alerts = [];
  const areas = [];
  const simSmsSessions = [];
  const audits = [];

  User.findById = (id) => {
    const found = String(id) === String(userId) ? userRecord : null;
    const p = Promise.resolve(found);
    p.select = async () => found;
    return p;
  };
  User.findOne = async ({ phoneHash }) => (phoneHash === userRecord.phoneHash ? userRecord : null);

  Service.find = (query = {}) => {
    const filtered = services.filter((s) => {
      if (query.type && s.type !== query.type) return false;
      if (query.verified !== undefined && s.verified !== query.verified) return false;
      if (query.$or) {
        const matched = query.$or.some((cond) => {
          const [field, regex] = Object.entries(cond)[0];
          return regex.test(s[field] || '');
        });
        if (!matched) return false;
      }
      return true;
    });
    return makeQuery(filtered);
  };
  Service.findById = async (id) => services.find((s) => String(s._id) === String(id)) || null;

  Referral.exists = async ({ caseCode }) =>
    referrals.some((r) => r.caseCode === caseCode) ? { _id: '1' } : null;
  Referral.create = async (data) => {
    const doc = new Referral(data);
    doc.createdAt = new Date();
    await doc.validate();
    doc.save = async () => {
      await doc.validate();
      return doc;
    };
    referrals.push(doc);
    return doc;
  };
  Referral.find = (query = {}) => {
    const filtered = referrals.filter((r) => {
      if (query.userId && String(r.userId) !== String(query.userId)) return false;
      return true;
    });
    return makeQuery(filtered);
  };
  Referral.findOne = (query = {}) => {
    const filtered = referrals.filter((r) => {
      if (query._id && String(r._id) !== String(query._id)) return false;
      if (query.userId && String(r.userId) !== String(query.userId)) return false;
      if (query.status?.$ne && r.status === query.status.$ne) return false;
      return true;
    });
    const pickLatest = () => filtered[filtered.length - 1] || null;
    const result = Promise.resolve(pickLatest());
    result.sort = () => Promise.resolve(pickLatest());
    return result;
  };

  Consent.create = async (data) => {
    const doc = new Consent(data);
    await doc.validate();
    doc.save = async () => {
      await doc.validate();
      return doc;
    };
    consents.push(doc);
    return doc;
  };
  Consent.find = (query = {}) => {
    const filtered = consents.filter((c) => {
      if (query.userId && String(c.userId) !== String(query.userId)) return false;
      if (query.referenceId && c.referenceId !== query.referenceId) return false;
      if (query.revokedAt === null && c.revokedAt !== null) return false;
      return true;
    });
    return makeQuery(filtered);
  };

  Report.exists = async ({ caseCode }) =>
    reports.some((r) => r.caseCode === caseCode) ? { _id: '1' } : null;
  Report.create = async (data) => {
    const doc = new Report(data);
    await doc.validate();
    doc.save = async () => {
      await doc.validate();
      return doc;
    };
    reports.push(doc);
    return doc;
  };
  Report.findOne = async ({ caseCode }) => reports.find((r) => r.caseCode === caseCode) || null;

  Alert.find = async (query = {}) =>
    alerts.filter((a) => (query.status?.$ne ? a.status !== query.status.$ne : true));

  AreaStat.find = () => makeQuery(areas);
  AreaStat.findOne = async ({ zoneId }) => areas.find((a) => a.zoneId === zoneId) || null;

  SimSms.findOne = async ({ fromHash, direction }) => {
    const found =
      simSmsSessions.find((s) => s.fromHash === fromHash && s.direction === direction) || null;
    if (found) {
      found.save = async () => found;
    }
    return found;
  };
  SimSms.create = async (data) => {
    const doc = new SimSms(data);
    await doc.validate();
    doc.save = async () => doc;
    simSmsSessions.push(doc);
    return doc;
  };

  AuditLog.create = async (data) => {
    const doc = new AuditLog(data);
    await doc.validate();
    audits.push(doc);
    return doc;
  };

  return {
    userId,
    userPhone,
    services,
    referrals,
    consents,
    reports,
    alerts,
    areas,
    simSmsSessions,
    audits,
    reset() {
      services.length = 0;
      referrals.length = 0;
      consents.length = 0;
      reports.length = 0;
      alerts.length = 0;
      areas.length = 0;
      simSmsSessions.length = 0;
      audits.length = 0;
    },
  };
}

describe('Services, Referrals, Consents, Reports, Areas, Analytics, and SimSMS', () => {
  let app;
  let store;
  let token;

  before(() => {
    store = setupStores();
    app = createApp();
    token = signAuthToken(store.userId);
  });

  beforeEach(() => {
    store.reset();
    store.services.push(
      new Service({
        name: 'Sample One-Stop Center',
        nameAm: 'ናሙና አንድ-ማዕከል',
        type: 'one-stop-center',
        address: 'North Zone',
        hours: '',
        phone: '',
        lat: 9.04,
        lng: 38.74,
        verified: false,
        sample: true,
      }),
      new Service({
        name: 'Sample Legal Aid',
        nameAm: 'ናሙና የህግ ድጋፍ',
        type: 'legal',
        address: 'Central Zone',
        hours: '',
        phone: '',
        lat: 9.02,
        lng: 38.75,
        verified: false,
        sample: true,
      })
    );
    store.areas.push(
      new AreaStat({
        zoneId: 'zone-north',
        name: 'North Sector',
        center: { lat: 9.05, lng: 38.74 },
        reportCount: 2,
        level: 'insufficient',
        sample: true,
      })
    );
  });

  it('filters services by type and text (English/Amharic) and gets service by ID', async () => {
    const all = await invokeApp(app, '/api/services', { method: 'GET' });
    assert.equal(all.status, 200);
    assert.equal(all.data.length, 2);

    const byType = await invokeApp(app, '/api/services?type=legal', { method: 'GET' });
    assert.equal(byType.status, 200);
    assert.equal(byType.data.length, 1);
    assert.equal(byType.data[0].type, 'legal');

    const byAmharic = await invokeApp(
      app,
      `/api/services?q=${encodeURIComponent('የህግ')}`,
      { method: 'GET' }
    );
    assert.equal(byAmharic.status, 200);
    assert.equal(byAmharic.data.length, 1);
    assert.equal(byAmharic.data[0].name, 'Sample Legal Aid');

    const byId = await invokeApp(app, `/api/services/${store.services[0]._id}`, {
      method: 'GET',
    });
    assert.equal(byId.status, 200);
    assert.equal(byId.data.name, 'Sample One-Stop Center');
  });

  it('creates referrals with Consent records, hides phone when none/anonymous, supports withdraw & status update', async () => {
    const serviceId = store.services[0]._id.toString();

    // 1. Anonymous or contactChannel:'none' NEVER stores/exposes phone even if requested
    const refAnon = await invokeApp(app, '/api/referrals', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        serviceId,
        consent: { shareFields: ['phone', 'anonymousCode'], anonymous: true },
        contactChannel: 'sms',
      }),
    });
    assert.equal(refAnon.status, 201);
    assert.equal(refAnon.data.status, 'pending');
    assert.match(refAnon.data.caseCode, /^REF-/);
    assert.equal(store.referrals[0].sharedPayload, null);
    assert.ok(!store.referrals[0].consent.shareFields.includes('phone'));

    const refNoneChannel = await invokeApp(app, '/api/referrals', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        serviceId,
        consent: { shareFields: ['phone', 'anonymousCode'], anonymous: false },
        contactChannel: 'none',
      }),
    });
    assert.equal(refNoneChannel.status, 201);
    assert.equal(store.referrals[1].sharedPayload?.phone, undefined);
    assert.equal(store.referrals[1].sharedPayload?.anonymousCode, 'ANON-7788');

    // 2. Non-anonymous + sms + phone shared -> stored encrypted, decryptable for provider
    const refSms = await invokeApp(app, '/api/referrals', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        serviceId,
        consent: { shareFields: ['phone'], anonymous: false },
        contactChannel: 'sms',
      }),
    });
    assert.equal(refSms.status, 201);
    assert.ok(store.referrals[2].sharedPayloadEncrypted);
    assert.ok(!store.referrals[2].sharedPayloadEncrypted.includes('251911223344'));
    assert.equal(store.referrals[2].sharedPayload.phone, store.userPhone);

    // GET /consents shows granted Consent records
    const consentsRes = await invokeApp(app, '/api/consents', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(consentsRes.status, 200);
    assert.ok(consentsRes.data.length >= 4);
    assert.ok(consentsRes.data.every((c) => c.revokedAt === null));

    // PATCH /referrals/:id/status
    const patched = await invokeApp(app, `/api/referrals/${refAnon.data.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.status, 'completed');

    // POST /referrals/:id/withdraw sets revokedAt, clears shared data, writes audit
    const withdrawn = await invokeApp(app, `/api/referrals/${refSms.data.id}/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(withdrawn.status, 200);
    assert.deepEqual(withdrawn.data, { status: 'withdrawn' });
    assert.equal(store.referrals[2].sharedPayloadEncrypted, null);

    const consentsAfter = await invokeApp(app, '/api/consents', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const revokedForSms = consentsAfter.data.filter(
      (c) => c.revokedAt !== null
    );
    assert.ok(revokedForSms.length >= 2);
    assert.ok(store.audits.some((a) => a.action === 'referral.withdrawn'));
    assert.ok(store.audits.some((a) => a.action === 'consent.revoked'));
  });

  it('computes analytics with sample:true and suppressed:true when counts are below 3', async () => {
    const sid1 = store.services[0]._id;
    const sid2 = store.services[1]._id;

    // Below threshold (2 referrals, 2 alerts) -> suppressed: true
    store.referrals.push(
      new Referral({
        userId: store.userId,
        serviceId: sid1,
        consent: { shareFields: [], anonymous: true },
        contactChannel: 'none',
        status: 'completed',
        caseCode: 'R1',
      }),
      new Referral({
        userId: store.userId,
        serviceId: sid2,
        consent: { shareFields: [], anonymous: true },
        contactChannel: 'none',
        status: 'pending',
        caseCode: 'R2',
      })
    );
    store.alerts.push(
      new Alert({
        userId: store.userId,
        status: 'sent',
        recipients: [{ contactId: new mongoose.Types.ObjectId(), state: 'sent', simulated: true }],
      }),
      new Alert({
        userId: store.userId,
        status: 'failed',
        recipients: [{ contactId: new mongoose.Types.ObjectId(), state: 'failed', simulated: true }],
      })
    );

    const suppressedRes = await invokeApp(app, '/api/analytics/referrals', { method: 'GET' });
    assert.equal(suppressedRes.status, 200);
    assert.equal(suppressedRes.data.sample, true);
    assert.equal(suppressedRes.data.suppressed, true);
    assert.deepEqual(suppressedRes.data.byService, []);
    assert.equal(suppressedRes.data.completionRate, 0);
    assert.equal(suppressedRes.data.alertDeliveryRate, 0);

    // Add 2 more referrals (total 4, 2 completed -> 0.5) and 2 more alerts (total 4, 3 reached -> 0.75)
    store.referrals.push(
      new Referral({
        userId: store.userId,
        serviceId: sid1,
        consent: { shareFields: [], anonymous: true },
        contactChannel: 'none',
        status: 'completed',
        caseCode: 'R3',
      }),
      new Referral({
        userId: store.userId,
        serviceId: sid1,
        consent: { shareFields: [], anonymous: true },
        contactChannel: 'none',
        status: 'pending',
        caseCode: 'R4',
      })
    );
    store.alerts.push(
      new Alert({
        userId: store.userId,
        status: 'partial',
        recipients: [
          { contactId: new mongoose.Types.ObjectId(), state: 'sent', simulated: true },
          { contactId: new mongoose.Types.ObjectId(), state: 'failed', simulated: true },
        ],
      }),
      new Alert({
        userId: store.userId,
        status: 'sent',
        recipients: [{ contactId: new mongoose.Types.ObjectId(), state: 'sent', simulated: true }],
      })
    );

    const unsuppressedRes = await invokeApp(app, '/api/analytics/referrals', { method: 'GET' });
    assert.equal(unsuppressedRes.status, 200);
    assert.equal(unsuppressedRes.data.sample, true);
    assert.equal(unsuppressedRes.data.suppressed, false);
    assert.equal(unsuppressedRes.data.completionRate, 0.5);
    assert.equal(unsuppressedRes.data.alertDeliveryRate, 0.75);
    assert.equal(unsuppressedRes.data.byService.length, 2);
  });

  it('lists areas and runs POST /sim-sms bilingual menu state machine reusing referral and report logic', async () => {
    const areasRes = await invokeApp(app, '/api/areas', { method: 'GET' });
    assert.equal(areasRes.status, 200);
    assert.equal(areasRes.data.length, 1);
    assert.equal(areasRes.data[0].sample, true);

    // 1. Initial contact -> MAIN menu
    const m1 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: 'hi' }),
    });
    assert.equal(m1.status, 200);
    assert.equal(m1.data.menuState, 'MAIN');
    assert.match(m1.data.replies[0], /1\. Get help/);

    // 2. Option 1 -> Get help
    const h1 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '1' }),
    });
    assert.equal(h1.data.menuState, 'HELP_OPTIONS');

    // Back to MAIN -> Option 2 -> Find a center -> select center 1 -> creates referral
    await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '0' }),
    });
    const f1 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '2' }),
    });
    assert.equal(f1.data.menuState, 'FIND_CENTER');
    assert.match(f1.data.replies[0], /Sample One-Stop Center/);

    const f2 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '1' }),
    });
    assert.equal(f2.data.menuState, 'MAIN');
    assert.match(f2.data.replies[0], /REF-/);
    assert.equal(store.referrals.length, 1);

    // Option 3 -> Stop sharing / withdraw consent
    const w1 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '3' }),
    });
    assert.equal(w1.data.menuState, 'WITHDRAW_CONFIRM');

    const w2 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '1' }),
    });
    assert.equal(w2.data.menuState, 'MAIN');
    assert.equal(store.referrals[0].status, 'withdrawn');
    assert.ok(store.consents.every((c) => c.revokedAt !== null));

    // Switch to Amharic -> Option 4 -> Make an anonymous report
    const amSwitch = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: 'AM' }),
    });
    assert.equal(amSwitch.data.menuState, 'MAIN');
    assert.match(amSwitch.data.replies[0], /በቁጥር ይመልሱ/);

    const r1 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '4' }),
    });
    assert.equal(r1.data.menuState, 'REPORT_CATEGORY');
    assert.match(r1.data.replies[0], /የሪፖርት አይነት/);

    const r2 = await invokeApp(app, '/api/sim-sms', {
      method: 'POST',
      body: JSON.stringify({ from: store.userPhone, text: '3' }),
    });
    assert.equal(r2.data.menuState, 'MAIN');
    assert.match(r2.data.replies[0], /RPT-/);
    assert.equal(store.reports.length, 1);
    assert.equal(store.reports[0].category, 'emotional');
  });

  it('supports anonymous reports create, status lookup, and forward', async () => {
    const created = await invokeApp(app, '/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        category: 'online',
        description: 'Harassment message',
        zoneId: 'zone-north',
        contactChannel: 'none',
      }),
    });
    assert.equal(created.status, 201);
    assert.match(created.data.caseCode, /^RPT-/);
    assert.equal(store.areas[0].reportCount, 2);
    assert.equal(store.areas[0].level, 'insufficient');

    const forwarded = await invokeApp(app, `/api/reports/${created.data.caseCode}/forward`, {
      method: 'POST',
      body: JSON.stringify({ serviceId: store.services[1]._id }),
    });
    assert.equal(forwarded.status, 200);
    assert.deepEqual(forwarded.data, {
      status: 'forwarded',
      forwardedTo: { name: 'Sample Legal Aid', simulated: true },
    });

    const fetched = await invokeApp(app, `/api/reports/${created.data.caseCode}`, {
      method: 'GET',
    });
    assert.equal(fetched.status, 200);
    assert.deepEqual(fetched.data, forwarded.data);
  });
});
