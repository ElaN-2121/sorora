import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Alert, Contact } from '../models/index.js';
import { logAlertEvent } from '../services/auditLogger.js';
import { sendSms } from '../services/sms.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const alerts = await Alert.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(20);
    res.json(alerts.map((alert) => alert.toAlertDTO()));
  })
);

function computeAlertStatus(recipients, responder) {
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

function parseLocation(location) {
  if (location === undefined || location === null) {
    return null;
  }
  if (typeof location !== 'object' || Array.isArray(location)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid location object');
  }
  const lat = Number(location.lat);
  const lng = Number(location.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid location coordinates are required');
  }
  return { lat, lng };
}

function buildNeutralAlertMessage(location) {
  if (location) {
    return `Check-in update: please reach out when you can. Location: ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
  }
  return 'Check-in update: please reach out when you can.';
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const location = parseLocation(body.location);

    const recipientIds = body.recipientIds === undefined ? [] : body.recipientIds;
    if (!Array.isArray(recipientIds)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'recipientIds must be an array');
    }
    for (const id of recipientIds) {
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid recipient contact identifier');
      }
    }

    const includeResponder =
      body.includeResponder === undefined ? false : body.includeResponder;
    if (typeof includeResponder !== 'boolean') {
      throw new AppError(400, 'VALIDATION_ERROR', 'includeResponder must be a boolean');
    }

    const uniqueRecipientIds = [...new Set(recipientIds.map((id) => String(id)))];
    const eligibleContacts =
      uniqueRecipientIds.length > 0
        ? await Contact.find({
            _id: { $in: uniqueRecipientIds },
            userId: req.userId,
            status: 'accepted',
            muted: false,
          })
        : [];

    if (eligibleContacts.length === 0 && !includeResponder) {
      throw new AppError(
        400,
        'NO_ELIGIBLE_RECIPIENTS',
        'At least one accepted, unmuted contact or responder is required'
      );
    }

    const text = buildNeutralAlertMessage(location);
    const recipients = [];

    for (const contact of eligibleContacts) {
      const smsResult = await sendSms(contact.phone, text, { headers: req.headers });
      recipients.push({
        contactId: contact._id,
        state: smsResult.state,
        simulated: true,
      });
    }

    let responder;
    if (includeResponder) {
      const responderResult = await sendSms('responder-sim', text, { headers: req.headers });
      responder = {
        state: responderResult.state,
        simulated: true,
      };
    }

    const status = computeAlertStatus(recipients, responder);

    const alert = await Alert.create({
      userId: req.userId,
      location,
      status,
      includeResponder,
      recipients,
      ...(responder ? { responder } : {}),
    });

    await logAlertEvent({
      actor: req.userId,
      action: 'alert.created',
      alertId: alert._id.toString(),
      metadata: {
        status,
        recipientCount: recipients.length,
        includeResponder,
      },
    });

    res.status(201).json(alert.toAlertDTO());
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid alert identifier');
    }

    const alert = await Alert.findOne({ _id: req.params.id, userId: req.userId });
    if (!alert) {
      throw new AppError(404, 'NOT_FOUND', 'Alert not found');
    }

    res.json(alert.toAlertDTO());
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid alert identifier');
    }

    const alert = await Alert.findOne({ _id: req.params.id, userId: req.userId });
    if (!alert) {
      throw new AppError(404, 'NOT_FOUND', 'Alert not found');
    }

    alert.status = 'cancelled';
    alert.cancelledAt = new Date();
    await alert.save();

    await logAlertEvent({
      actor: req.userId,
      action: 'alert.cancelled',
      alertId: alert._id.toString(),
      metadata: { status: 'cancelled' },
    });

    res.json(alert.toAlertDTO());
  })
);

export default router;
