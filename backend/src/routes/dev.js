import { Router } from 'express';
import { env } from '../config/env.js';
import { CheckIn } from '../models/CheckIn.js';
import { seedDatabase } from '../seed/seedData.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

function ensureDevEnabled() {
  if (env.nodeEnv === 'production' && process.env.ALLOW_DEV_ROUTES !== 'true') {
    throw new AppError(403, 'FORBIDDEN', 'Development endpoints are disabled in production');
  }
}

router.post(
  '/seed',
  asyncHandler(async (_req, res) => {
    ensureDevEnabled();
    const result = await seedDatabase();
    res.json(result);
  })
);

router.post(
  '/fast-forward',
  asyncHandler(async (req, res) => {
    ensureDevEnabled();

    const minutes = req.body?.minutes;
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'minutes must be a positive number');
    }

    const shiftMs = minutes * 60 * 1000;
    const activeCheckIns = await CheckIn.find({
      status: { $in: ['pending', 'snoozed'] },
    });

    for (const checkIn of activeCheckIns) {
      checkIn.dueAt = new Date(checkIn.dueAt.getTime() - shiftMs);
      await checkIn.save();
    }

    res.json({
      ok: true,
      minutes,
      shiftedCount: activeCheckIns.length,
    });
  })
);

export default router;
