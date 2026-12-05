import { Alert, CheckIn, Contact, EscalationPref } from '../models/index.js';
import { logAlertEvent, logEscalationEvent } from './auditLogger.js';
import { sendSms } from './sms.js';

export const ESCALATION_INTERVAL_MS = 5000;

const ESCALATION_TEXT =
  "Check-in update: we haven't heard back after the expected time. Please reach out when you can.";

let workerTimer = null;

function resolveAlertStatus(recipients, responder) {
  const states = recipients.map((r) => r.state);
  if (responder) {
    states.push(responder.state);
  }
  if (states.length === 0) {
    return 'failed';
  }
  const sentCount = states.filter((state) => state === 'sent').length;
  if (sentCount === 0) {
    return 'failed';
  }
  if (sentCount === states.length) {
    return 'sent';
  }
  return 'partial';
}

export async function runEscalationSweep({ now = new Date() } = {}) {
  const dueCheckIns = await CheckIn.find({
    type: 'home-safe',
    status: { $in: ['pending', 'snoozed'] },
    dueAt: { $lte: now },
  });

  const escalatedAlertIds = [];

  for (const checkIn of dueCheckIns) {
    const pref = await EscalationPref.findOne({ userId: checkIn.userId });

    // Never escalate for users who have not explicitly configured escalation preferences
    if (!pref || !pref.configured) {
      continue;
    }

    const escalateAtMs = checkIn.dueAt.getTime() + pref.graceMinutes * 60 * 1000;
    if (now.getTime() < escalateAtMs) {
      continue;
    }

    const recipients = [];
    if (pref.firstContact === 'contacts') {
      const acceptedContacts = await Contact.find({
        userId: checkIn.userId,
        status: 'accepted',
        muted: false,
      });

      for (const contact of acceptedContacts) {
        const smsResult = await sendSms(contact.phone, ESCALATION_TEXT);
        recipients.push({
          contactId: contact._id,
          state: smsResult.state,
          simulated: true,
        });
      }
    }

    let responder;
    if (pref.policeOptIn) {
      const responderResult = await sendSms('responder-sim', ESCALATION_TEXT);
      responder = {
        state: responderResult.state,
        simulated: true,
      };
    }

    // If she opted into neither contacts nor responder (or no active contacts exist), do nothing
    if (recipients.length === 0 && !responder) {
      continue;
    }

    const status = resolveAlertStatus(recipients, responder);
    const alert = await Alert.create({
      userId: checkIn.userId,
      location: null,
      status,
      includeResponder: Boolean(pref.policeOptIn),
      recipients,
      ...(responder ? { responder } : {}),
    });

    checkIn.status = 'escalated';
    await checkIn.save();

    await Promise.all([
      logAlertEvent({
        actor: 'escalation-worker',
        action: 'alert.created',
        alertId: alert._id.toString(),
        time: now,
        metadata: {
          status,
          recipientCount: recipients.length,
          includeResponder: Boolean(pref.policeOptIn),
          checkInId: checkIn._id.toString(),
        },
      }),
      logEscalationEvent({
        actor: 'escalation-worker',
        action: 'escalation.triggered',
        targetId: checkIn._id.toString(),
        time: now,
        metadata: {
          alertId: alert._id.toString(),
          firstContact: pref.firstContact,
          policeOptIn: Boolean(pref.policeOptIn),
        },
      }),
    ]);

    escalatedAlertIds.push(alert._id.toString());
  }

  return {
    checked: dueCheckIns.length,
    escalated: escalatedAlertIds.length,
    alertIds: escalatedAlertIds,
  };
}

export function startEscalationWorker({ intervalMs = ESCALATION_INTERVAL_MS } = {}) {
  if (workerTimer) {
    return workerTimer;
  }
  workerTimer = setInterval(() => {
    runEscalationSweep().catch((err) => {
      console.error('Escalation sweep error:', err?.name || 'Error');
    });
  }, intervalMs);
  if (typeof workerTimer.unref === 'function') {
    workerTimer.unref();
  }
  return workerTimer;
}

export function stopEscalationWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
