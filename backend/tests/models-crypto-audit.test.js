import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  Alert,
  AreaStat,
  AuditLog,
  CheckIn,
  Consent,
  Contact,
  EscalationPref,
  Referral,
  Report,
  Service,
  SimSms,
  User,
} from '../src/models/index.js';
import {
  logAlertEvent,
  logConsentChange,
  logReferralEvent,
  logReportEvent,
} from '../src/services/auditLogger.js';
import { decrypt, decryptJson, encrypt, encryptJson } from '../src/utils/encryption.js';

describe('Encryption helper, Mongoose models, and audit logger', () => {
  it('encrypts and decrypts strings and JSON using AES-256-GCM with unique IVs', () => {
    const c1 = encrypt('Hanna Tesfaye');
    const c2 = encrypt('Hanna Tesfaye');
    assert.notEqual(c1, c2);
    assert.ok(!c1.includes('Hanna'));
    assert.equal(decrypt(c1), 'Hanna Tesfaye');
    assert.equal(decrypt(c2), 'Hanna Tesfaye');

    const locCipher = encryptJson({ lat: 9.0192, lng: 38.7525 });
    assert.ok(!locCipher.includes('9.0192'));
    assert.deepEqual(decryptJson(locCipher), { lat: 9.0192, lng: 38.7525 });

    const parts = c1.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2].slice(0, -2)}00`;
    assert.throws(() => decrypt(tampered));
  });

  it('validates User defaults including failedAttempts, lockedUntil, offlineSmsFallback, offlineSave', async () => {
    const user = new User({
      phoneHash: 'hash-1',
      phoneEncrypted: encrypt('+251911000001'),
      pinHash: '$2b$10$abcdefghijklmnopqrstuv',
      anonymousCode: 'ABCD-2345',
    });
    await user.validate();

    assert.equal(user.failedAttempts, 0);
    assert.equal(user.lockedUntil, null);
    assert.equal(user.offlineSmsFallback, false);
    assert.equal(user.offlineSave, false);
    assert.equal(user.reminderEnabled, false);
    assert.equal(user.reminderTime, null);
  });

  it('encrypts Contact name and phone while exposing decrypted DTO', async () => {
    const userId = new mongoose.Types.ObjectId();
    const contact = new Contact({
      userId,
      name: 'Selam',
      phone: '+251911223344',
    });
    await contact.validate();

    assert.ok(contact.nameEncrypted);
    assert.ok(contact.phoneEncrypted);
    assert.ok(!contact.nameEncrypted.includes('Selam'));
    assert.ok(!contact.phoneEncrypted.includes('251911223344'));
    assert.deepEqual(contact.toContactDTO(), {
      id: contact._id.toString(),
      name: 'Selam',
      phone: '+251911223344',
      status: 'invited',
      muted: false,
    });
  });

  it('defaults EscalationPref configured to false until saved', async () => {
    const userId = new mongoose.Types.ObjectId();
    const pref = new EscalationPref({ userId });
    await pref.validate();

    assert.equal(pref.configured, false);
    assert.deepEqual(pref.toEscalationDTO(), { configured: false });

    pref.configured = true;
    pref.firstContact = 'contacts';
    pref.policeOptIn = false;
    pref.graceMinutes = 15;
    await pref.validate();

    assert.deepEqual(pref.toEscalationDTO(), {
      configured: true,
      firstContact: 'contacts',
      policeOptIn: false,
      graceMinutes: 15,
    });
  });

  it('encrypts Alert location and preserves simulated flags in DTO', async () => {
    const userId = new mongoose.Types.ObjectId();
    const contactId = new mongoose.Types.ObjectId();
    const alert = new Alert({
      userId,
      location: { lat: 9.03, lng: 38.74 },
      status: 'sent',
      includeResponder: true,
      recipients: [{ contactId, state: 'sent', simulated: true }],
      responder: { state: 'sent', simulated: true },
    });
    await alert.validate();

    assert.ok(alert.locationEncrypted);
    assert.ok(!alert.locationEncrypted.includes('9.03'));
    assert.deepEqual(alert.location, { lat: 9.03, lng: 38.74 });
    assert.deepEqual(alert.toAlertDTO(), {
      id: alert._id.toString(),
      status: 'sent',
      createdAt: null,
      recipients: [{
        contactId: contactId.toString(),
        state: 'sent',
        replyState: 'unanswered',
        repliedAt: null,
        replySimulated: true,
        simulated: true,
      }],
      responder: { state: 'sent', simulated: true },
    });
  });

  it('encrypts Report description and validates CheckIn, Service, Referral, Consent, SimSms, AreaStat', async () => {
    const userId = new mongoose.Types.ObjectId();
    const serviceId = new mongoose.Types.ObjectId();

    const checkIn = new CheckIn({
      userId,
      type: 'home-safe',
      dueAt: new Date('2026-12-05T12:00:00.000Z'),
    });
    await checkIn.validate();
    assert.equal(checkIn.status, 'pending');
    assert.equal(checkIn.toCheckInDTO().dueAt, '2026-12-05T12:00:00.000Z');

    const service = new Service({
      name: 'Support Center',
      nameAm: 'ድጋፍ ማዕከል',
      type: 'counseling',
      address: 'Bole',
      hours: '24/7',
      phone: '8000',
      lat: 9.01,
      lng: 38.76,
      verified: true,
      sample: true,
    });
    await service.validate();
    assert.equal(service.toServiceDTO().verified, true);
    assert.equal(service.toServiceDTO().sample, true);

    const referral = new Referral({
      userId,
      serviceId,
      consent: { shareFields: ['anonymousCode'], anonymous: true },
      contactChannel: 'sms',
      caseCode: 'CASE-1001',
    });
    await referral.validate();
    assert.equal(referral.contactChannel, 'sms');
    assert.equal(referral.status, 'pending');

    const report = new Report({
      caseCode: 'RPT-2002',
      category: 'emotional',
      zoneId: 'bole',
      description: 'Sensitive incident narrative',
      contactChannel: 'none',
      forwardedServiceId: serviceId,
      status: 'forwarded',
    });
    await report.validate();
    assert.ok(report.descriptionEncrypted);
    assert.ok(!report.descriptionEncrypted.includes('Sensitive'));
    assert.equal(report.description, 'Sensitive incident narrative');
    assert.deepEqual(report.toReportStatusDTO('Support Center'), {
      status: 'forwarded',
      forwardedTo: { name: 'Support Center', simulated: true },
    });

    const consent = new Consent({
      userId,
      purpose: 'referral_share',
      recipient: 'Support Center',
    });
    await consent.validate();
    assert.equal(consent.toConsentDTO().revokedAt, null);

    const simSms = new SimSms({
      from: '+251911223344',
      menuState: 'HELP',
      language: 'am',
    });
    await simSms.validate();
    assert.ok(simSms.fromHash);
    assert.ok(!simSms.fromEncrypted.includes('251911223344'));
    assert.equal(simSms.simulated, true);

    const area = new AreaStat({
      zoneId: 'bole',
      name: 'Bole',
      center: { lat: 9.0, lng: 38.78 },
      reportCount: 4,
      level: 'insufficient',
    });
    await area.validate();
    assert.equal(area.toAreaDTO().sample, true);
  });

  it('records audit logs for consent, referral, report, and alert events without sensitive plaintext', async () => {
    const captured = [];
    const origCreate = AuditLog.create;
    AuditLog.create = async (payload) => {
      const doc = new AuditLog(payload);
      await doc.validate();
      captured.push(doc);
      return doc;
    };

    try {
      await logConsentChange({
        actor: 'user-123',
        action: 'consent.granted',
        consentId: 'consent-1',
        metadata: {
          purpose: 'referral_share',
          name: 'DO NOT LOG',
          phone: '+251911223344',
        },
      });
      await logReferralEvent({
        actor: 'user-123',
        action: 'referral.created',
        referralId: 'ref-1',
        metadata: { contactChannel: 'none', address: 'DO NOT LOG' },
      });
      await logReportEvent({
        actor: 'anonymous',
        action: 'report.created',
        caseCode: 'RPT-999',
        metadata: { category: 'online', description: 'DO NOT LOG' },
      });
      await logAlertEvent({
        actor: 'user-123',
        action: 'alert.created',
        alertId: 'alert-1',
        metadata: { status: 'sent', location: { lat: 9, lng: 38 } },
      });

      assert.equal(captured.length, 4);
      assert.deepEqual(
        captured.map((e) => e.category),
        ['consent', 'referral', 'report', 'alert']
      );
      assert.equal(captured[0].actor, 'user-123');
      assert.equal(captured[0].action, 'consent.granted');
      assert.deepEqual(captured[0].target.toObject(), { type: 'consent', id: 'consent-1' });
      assert.ok(captured[0].time instanceof Date);

      const serialized = JSON.stringify(captured.map((d) => d.toObject()));
      assert.ok(!serialized.includes('DO NOT LOG'));
      assert.ok(!serialized.includes('+251911223344'));
      assert.ok(!serialized.includes('"location"'));
    } finally {
      AuditLog.create = origCreate;
    }
  });
});
