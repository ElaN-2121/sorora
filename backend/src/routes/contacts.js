import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Contact } from '../models/Contact.js';
import { logContactEvent } from '../services/auditLogger.js';
import { hashPhone, normalizePhone } from '../utils/crypto.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

function validateObjectId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid contact identifier');
  }
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const contacts = await Contact.find({ userId: req.userId }).sort({ createdAt: 1 });
    res.json(contacts.map((contact) => contact.toContactDTO()));
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const rawName = body.name;
    if (typeof rawName !== 'string' || rawName.trim().length === 0 || rawName.trim().length > 80) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid contact name is required');
    }

    const normalizedPhone = normalizePhone(body.phone);
    if (!normalizedPhone) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid phone number is required');
    }

    const phoneHash = hashPhone(normalizedPhone);
    const existing = await Contact.exists({ userId: req.userId, phoneHash });
    if (existing) {
      throw new AppError(409, 'CONFLICT', 'Contact already exists');
    }

    const contact = await Contact.create({
      userId: req.userId,
      name: rawName.trim(),
      phone: normalizedPhone,
      phoneHash,
      status: 'invited',
      muted: false,
    });

    await logContactEvent({
      actor: req.userId,
      action: 'contact.created',
      contactId: contact._id.toString(),
      metadata: { status: contact.status, muted: contact.muted },
    });

    res.status(201).json(contact.toContactDTO());
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.muted !== 'boolean') {
      throw new AppError(400, 'VALIDATION_ERROR', 'muted boolean is required');
    }

    const contact = await Contact.findOne({ _id: req.params.id, userId: req.userId });
    if (!contact) {
      throw new AppError(404, 'NOT_FOUND', 'Contact not found');
    }

    contact.muted = body.muted;
    await contact.save();

    await logContactEvent({
      actor: req.userId,
      action: 'contact.muted_updated',
      contactId: contact._id.toString(),
      metadata: { muted: contact.muted },
    });

    res.json(contact.toContactDTO());
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);

    const deleted = await Contact.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Contact not found');
    }

    await logContactEvent({
      actor: req.userId,
      action: 'contact.deleted',
      contactId: req.params.id,
    });

    res.json({ deleted: true, id: req.params.id });
  })
);

// Demo-only endpoint to simulate a trusted contact accepting the invitation
router.post(
  '/:id/accept',
  asyncHandler(async (req, res) => {
    validateObjectId(req.params.id);

    const contact = await Contact.findOne({ _id: req.params.id, userId: req.userId });
    if (!contact) {
      throw new AppError(404, 'NOT_FOUND', 'Contact not found');
    }

    contact.status = 'accepted';
    await contact.save();

    await logContactEvent({
      actor: req.userId,
      action: 'contact.accepted',
      contactId: contact._id.toString(),
      metadata: { status: contact.status },
    });

    res.json(contact.toContactDTO());
  })
);

export default router;
