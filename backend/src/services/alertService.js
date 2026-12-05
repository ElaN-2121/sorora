import { Alert, Contact } from '../models/index.js';
import { logAlertEvent } from './auditLogger.js';

export async function recordLatestContactReply({ phoneHash }) {
  const contact = await Contact.findOne({ phoneHash, status: 'accepted' });
  if (!contact) return false;

  const alerts = await Alert.find({ userId: contact.userId });
  alerts.sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));

  for (const alert of alerts) {
    const recipient = (alert.recipients || []).find(
      (entry) =>
        String(entry.contactId) === String(contact._id) &&
        entry.state === 'sent' &&
        entry.replyState !== 'answered'
    );
    if (!recipient) continue;

    const now = new Date();
    recipient.replyState = 'answered';
    recipient.repliedAt = now;
    recipient.replySimulated = true;
    await alert.save();

    await logAlertEvent({
      actor: String(contact.userId),
      action: 'alert.contact_replied',
      alertId: alert._id.toString(),
      time: now,
      metadata: {
        contactId: contact._id.toString(),
        replySimulated: true,
      },
    });
    return true;
  }

  return false;
}
