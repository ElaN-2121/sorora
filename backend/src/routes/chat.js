import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { SUPPORTED_LANGUAGES } from '../models/User.js';
import { processChatMessage } from '../services/chat.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();
const VALID_CHECKIN_TYPES = ['daily', 'home-safe'];
const VALID_ROLES = ['user', 'assistant', 'model'];

router.use(requireAuth);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const { message, history = [], language, checkinType } = body;

    if (typeof message !== 'string' || message.trim().length === 0 || message.length > 2000) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid message text is required');
    }

    if (!Array.isArray(history)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'history must be an array');
    }

    for (const turn of history) {
      if (
        !turn ||
        typeof turn !== 'object' ||
        !VALID_ROLES.includes(turn.role) ||
        typeof turn.text !== 'string'
      ) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Each history entry requires role and text');
      }
    }

    const chosenLanguage = language === undefined ? req.user?.language || 'en' : language;
    if (!SUPPORTED_LANGUAGES.includes(chosenLanguage)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported language');
    }

    if (
      checkinType !== undefined &&
      checkinType !== null &&
      !VALID_CHECKIN_TYPES.includes(checkinType)
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid checkinType');
    }

    const result = await processChatMessage({
      message,
      history,
      language: chosenLanguage,
      checkinType: checkinType ?? undefined,
    });

    res.json(result);
  })
);

export default router;
