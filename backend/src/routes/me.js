import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { SUPPORTED_LANGUAGES } from '../models/User.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  res.json(req.user.toUserDTO());
});

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const {
      language,
      disguise,
      onboarded,
      offlineSmsFallback,
      offlineSave,
      reminderEnabled,
      reminderTime,
    } = body;

    if (language !== undefined) {
      if (!SUPPORTED_LANGUAGES.includes(language)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported language');
      }
      req.user.language = language;
    }

    if (disguise !== undefined) {
      if (typeof disguise !== 'object' || disguise === null || Array.isArray(disguise)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid disguise configuration');
      }

      const nextDisguise = {
        name: req.user.disguise?.name ?? 'Notes',
        icon: req.user.disguise?.icon ?? 'notes',
      };

      if (disguise.name !== undefined) {
        if (typeof disguise.name !== 'string' || disguise.name.trim().length > 40) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid disguise name');
        }
        nextDisguise.name = disguise.name.trim();
      }

      if (disguise.icon !== undefined) {
        if (typeof disguise.icon !== 'string' || disguise.icon.trim().length > 40) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid disguise icon');
        }
        nextDisguise.icon = disguise.icon.trim();
      }

      req.user.disguise = nextDisguise;
    }

    if (onboarded !== undefined) {
      if (typeof onboarded !== 'boolean') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid onboarded flag');
      }
      req.user.onboarded = onboarded;
    }

    if (offlineSmsFallback !== undefined) {
      if (typeof offlineSmsFallback !== 'boolean') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid offlineSmsFallback flag');
      }
      req.user.offlineSmsFallback = offlineSmsFallback;
    }

    if (offlineSave !== undefined) {
      if (typeof offlineSave !== 'boolean') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid offlineSave flag');
      }
      req.user.offlineSave = offlineSave;
    }

    if (reminderEnabled !== undefined) {
      if (typeof reminderEnabled !== 'boolean') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reminderEnabled flag');
      }
      req.user.reminderEnabled = reminderEnabled;
    }

    if (reminderTime !== undefined) {
      if (
        reminderTime !== null &&
        (typeof reminderTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime))
      ) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reminderTime format');
      }
      req.user.reminderTime = reminderTime;
    }

    await req.user.save();
    res.json(req.user.toUserDTO());
  })
);

export default router;
