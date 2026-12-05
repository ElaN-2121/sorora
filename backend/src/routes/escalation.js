import bcrypt from 'bcrypt';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { EscalationPref } from '../models/EscalationPref.js';
import { logEscalationEvent } from '../services/auditLogger.js';
import { BCRYPT_ROUNDS } from '../services/authService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();
const VALID_FIRST_CONTACTS = ['contacts', 'none'];

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pref = await EscalationPref.findOne({ userId: req.userId });
    if (!pref || !pref.configured) {
      return res.json({ configured: false });
    }
    return res.json(pref.toEscalationDTO());
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const { firstContact, policeOptIn, graceMinutes, duressCode } = body;

    if (!VALID_FIRST_CONTACTS.includes(firstContact)) {
      throw new AppError(400, 'VALIDATION_ERROR', "firstContact must be 'contacts' or 'none'");
    }

    if (typeof policeOptIn !== 'boolean') {
      throw new AppError(400, 'VALIDATION_ERROR', 'policeOptIn must be a boolean');
    }

    if (
      typeof graceMinutes !== 'number' ||
      !Number.isInteger(graceMinutes) ||
      graceMinutes < 1 ||
      graceMinutes > 1440
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'graceMinutes must be an integer between 1 and 1440'
      );
    }

    let nextDuressHash;
    let shouldUpdateDuress = false;

    if (duressCode !== undefined) {
      if (duressCode === null || duressCode === '') {
        nextDuressHash = null;
        shouldUpdateDuress = true;
      } else if (typeof duressCode === 'string' && /^\d{4,8}$/.test(duressCode)) {
        nextDuressHash = await bcrypt.hash(duressCode, BCRYPT_ROUNDS);
        shouldUpdateDuress = true;
      } else {
        throw new AppError(400, 'VALIDATION_ERROR', 'duressCode must be 4 to 8 digits');
      }
    }

    let pref = await EscalationPref.findOne({ userId: req.userId }).select('+duressCodeHash');
    if (!pref) {
      pref = new EscalationPref({ userId: req.userId });
    }

    pref.configured = true;
    pref.firstContact = firstContact;
    pref.policeOptIn = policeOptIn;
    pref.graceMinutes = graceMinutes;
    if (shouldUpdateDuress) {
      pref.duressCodeHash = nextDuressHash;
    }

    await pref.save();

    await logEscalationEvent({
      actor: req.userId,
      action: 'escalation.saved',
      targetId: pref._id.toString(),
      metadata: {
        configured: true,
        firstContact: pref.firstContact,
        policeOptIn: pref.policeOptIn,
        graceMinutes: pref.graceMinutes,
        duressCodeConfigured: Boolean(pref.duressCodeHash),
      },
    });

    res.json(pref.toEscalationDTO());
  })
);

export default router;
