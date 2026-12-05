import bcrypt from 'bcrypt';
import {
  Alert,
  AreaStat,
  Contact,
  EscalationPref,
  LoginAttempt,
  Referral,
  Service,
  User,
} from '../models/index.js';
import { BCRYPT_ROUNDS } from '../services/authService.js';
import { encrypt, generateAnonymousCode, hashPhone } from '../utils/crypto.js';

// Synthetic demo credentials (not a real phone number)
export const DEMO_USER_PHONE = '+251000000100';
export const DEMO_USER_PIN = '1234';

// TODO: Replace all placeholder sample services below with verified directory data before release.
export const SAMPLE_SERVICES = [
  {
    name: 'Sample One-Stop Center North',
    nameAm: 'ናሙና አንድ-ማዕከል ሰሜን',
    type: 'one-stop-center',
    address: 'Placeholder Zone North (unverified)',
    hours: '',
    phone: '',
    lat: 9.045,
    lng: 38.745,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample One-Stop Center South',
    nameAm: 'ናሙና አንድ-ማዕከል ደቡብ',
    type: 'one-stop-center',
    address: 'Placeholder Zone South (unverified)',
    hours: '',
    phone: '',
    lat: 8.985,
    lng: 38.755,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Hospital Care Unit East',
    nameAm: 'ናሙና ሆስፒታል ድጋፍ ክፍል ምስራቅ',
    type: 'hospital',
    address: 'Placeholder Zone East (unverified)',
    hours: '',
    phone: '',
    lat: 9.015,
    lng: 38.805,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Hospital Care Unit West',
    nameAm: 'ናሙና ሆስፒታል ድጋፍ ክፍል ምዕራብ',
    type: 'hospital',
    address: 'Placeholder Zone West (unverified)',
    hours: '',
    phone: '',
    lat: 9.012,
    lng: 38.705,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Legal Support Desk Central',
    nameAm: 'ናሙና የህግ ድጋፍ ቢሮ መካከለኛ',
    type: 'legal',
    address: 'Placeholder Zone Central (unverified)',
    hours: '',
    phone: '',
    lat: 9.022,
    lng: 38.752,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Legal Support Desk North',
    nameAm: 'ናሙና የህግ ድጋፍ ቢሮ ሰሜን',
    type: 'legal',
    address: 'Placeholder Zone North (unverified)',
    hours: '',
    phone: '',
    lat: 9.051,
    lng: 38.738,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Psychosocial Support Hub East',
    nameAm: 'ናሙና የስነ-ልቦና ድጋፍ ማዕከል ምስራቅ',
    type: 'psychosocial',
    address: 'Placeholder Zone East (unverified)',
    hours: '',
    phone: '',
    lat: 9.008,
    lng: 38.792,
    verified: false,
    sample: true,
  },
  {
    name: 'Sample Psychosocial Support Hub West',
    nameAm: 'ናሙና የስነ-ልቦና ድጋፍ ማዕከል ምዕራብ',
    type: 'psychosocial',
    address: 'Placeholder Zone West (unverified)',
    hours: '',
    phone: '',
    lat: 9.019,
    lng: 38.712,
    verified: false,
    sample: true,
  },
];

export const SAMPLE_AREAS = [
  {
    zoneId: 'zone-north',
    name: 'North Sector',
    center: { lat: 9.052, lng: 38.748 },
    reportCount: 14,
    level: 'medium',
    sample: true,
  },
  {
    zoneId: 'zone-south',
    name: 'South Sector',
    center: { lat: 8.982, lng: 38.756 },
    reportCount: 6,
    level: 'low',
    sample: true,
  },
  {
    zoneId: 'zone-east',
    name: 'East Sector',
    center: { lat: 9.014, lng: 38.808 },
    reportCount: 24,
    level: 'high',
    sample: true,
  },
  {
    zoneId: 'zone-west',
    name: 'West Sector',
    center: { lat: 9.016, lng: 38.704 },
    reportCount: 2,
    level: 'insufficient',
    sample: true,
  },
  {
    zoneId: 'zone-central',
    name: 'Central Sector',
    center: { lat: 9.024, lng: 38.753 },
    reportCount: 11,
    level: 'medium',
    sample: true,
  },
  {
    zoneId: 'zone-outer',
    name: 'Outer Ring',
    center: { lat: 8.958, lng: 38.792 },
    reportCount: 1,
    level: 'insufficient',
    sample: true,
  },
];

async function upsertDemoUser() {
  const phoneHash = hashPhone(DEMO_USER_PHONE);
  const pinHash = await bcrypt.hash(DEMO_USER_PIN, BCRYPT_ROUNDS);
  const phoneEncrypted = encrypt(DEMO_USER_PHONE);

  let user = await User.findOne({ phoneHash });
  if (!user) {
    let anonymousCode = generateAnonymousCode();
    while (await User.exists({ anonymousCode })) {
      anonymousCode = generateAnonymousCode();
    }
    user = await User.create({
      phoneHash,
      phoneEncrypted,
      pinHash,
      language: 'en',
      anonymousCode,
      disguise: { name: 'Notes', icon: 'notes' },
      onboarded: true,
      offlineSmsFallback: false,
      offlineSave: false,
      reminderEnabled: false,
      reminderTime: null,
      failedAttempts: 0,
      lockoutCount: 0,
      lockedUntil: null,
    });
  } else {
    user.phoneEncrypted = phoneEncrypted;
    user.pinHash = pinHash;
    user.onboarded = true;
    user.offlineSmsFallback = false;
    user.offlineSave = false;
    user.reminderEnabled = false;
    user.reminderTime = null;
    user.failedAttempts = 0;
    user.lockoutCount = 0;
    user.lockedUntil = null;
    await user.save();
  }

  await LoginAttempt.deleteOne({ phoneHash });
  return user;
}

export async function seedDatabase() {
  const demoUser = await upsertDemoUser();

  // Keep escalation preference unset (configured:false behavior) until she chooses and saves
  await Promise.all([
    EscalationPref.deleteMany({ userId: demoUser._id }),
    Contact.deleteMany({ userId: demoUser._id }),
    Referral.deleteMany({ userId: demoUser._id }),
    Alert.deleteMany({ userId: demoUser._id }),
    Service.deleteMany({ sample: true }),
    AreaStat.deleteMany({ sample: true }),
  ]);

  const contacts = await Promise.all([
    Contact.create({
      userId: demoUser._id,
      name: 'Trusted Contact One',
      phone: '+251000000101',
      status: 'accepted',
      muted: false,
    }),
    Contact.create({
      userId: demoUser._id,
      name: 'Trusted Contact Two',
      phone: '+251000000102',
      status: 'accepted',
      muted: false,
    }),
  ]);

  const services = await Service.insertMany(SAMPLE_SERVICES);

  const now = new Date();
  const areas = await AreaStat.insertMany(
    SAMPLE_AREAS.map((area) => ({
      ...area,
      lastUpdated: now,
    }))
  );

  const referralSpecs = [
    { serviceIndex: 0, status: 'completed', contactChannel: 'none', caseCode: 'CASE-SAMPLE-001' },
    { serviceIndex: 0, status: 'pending', contactChannel: 'sms', caseCode: 'CASE-SAMPLE-002' },
    { serviceIndex: 2, status: 'completed', contactChannel: 'none', caseCode: 'CASE-SAMPLE-003' },
    { serviceIndex: 4, status: 'completed', contactChannel: 'sms', caseCode: 'CASE-SAMPLE-004' },
    { serviceIndex: 4, status: 'accepted', contactChannel: 'none', caseCode: 'CASE-SAMPLE-005' },
    { serviceIndex: 6, status: 'pending', contactChannel: 'none', caseCode: 'CASE-SAMPLE-006' },
  ];

  const referrals = await Referral.insertMany(
    referralSpecs.map((spec) => ({
      userId: demoUser._id,
      serviceId: services[spec.serviceIndex]._id,
      consent: {
        shareFields: ['anonymousCode'],
        anonymous: true,
      },
      contactChannel: spec.contactChannel,
      status: spec.status,
      caseCode: spec.caseCode,
    }))
  );

  const alertSpecs = [
    {
      status: 'sent',
      recipients: [
        { contactId: contacts[0]._id, state: 'sent', simulated: true },
        { contactId: contacts[1]._id, state: 'sent', simulated: true },
      ],
      location: { lat: 9.02, lng: 38.75 },
    },
    {
      status: 'partial',
      recipients: [
        { contactId: contacts[0]._id, state: 'sent', simulated: true },
        { contactId: contacts[1]._id, state: 'failed', simulated: true },
      ],
      location: { lat: 9.03, lng: 38.76 },
    },
    {
      status: 'failed',
      recipients: [
        { contactId: contacts[0]._id, state: 'failed', simulated: true },
        { contactId: contacts[1]._id, state: 'failed', simulated: true },
      ],
      location: { lat: 9.01, lng: 38.74 },
    },
    {
      status: 'sent',
      recipients: [
        { contactId: contacts[0]._id, state: 'sent', simulated: true },
        { contactId: contacts[1]._id, state: 'sent', simulated: true },
      ],
      location: { lat: 9.025, lng: 38.755 },
    },
  ];

  const alerts = [];
  for (const spec of alertSpecs) {
    const alert = await Alert.create({
      userId: demoUser._id,
      location: spec.location,
      status: spec.status,
      includeResponder: false,
      recipients: spec.recipients,
    });
    alerts.push(alert);
  }

  return {
    ok: true,
    seeded: {
      users: 1,
      contacts: contacts.length,
      services: services.length,
      areas: areas.length,
      referrals: referrals.length,
      alerts: alerts.length,
    },
    demoUser: {
      anonymousCode: demoUser.anonymousCode,
      language: demoUser.language,
    },
  };
}
