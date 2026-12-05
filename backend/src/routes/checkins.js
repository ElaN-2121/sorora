import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { CheckIn } from '../models/CheckIn.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();
const VALID_RESPONSES = ['ok', 'hard', 'help', 'safe', 'snooze'];
const DEFAULT_SNOOZE_MINUTES = 15;

router.use(requireAuth);

function parseDailyReminderDate(reminderTime, now = new Date()) {
  if (typeof reminderTime !== 'string') {
    return null;
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(reminderTime);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
}

async function ensureDailyReminderCheckIn(user, now = new Date()) {
  if (!user?.reminderEnabled || !user?.reminderTime) {
    return;
  }

  const reminderAt = parseDailyReminderDate(user.reminderTime, now);
  if (!reminderAt || now.getTime() < reminderAt.getTime()) {
    return;
  }

  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const existingToday = await CheckIn.exists({
    userId: user._id,
    type: 'daily',
    dueAt: { $gte: startOfDay },
  });

  if (!existingToday) {
    await CheckIn.create({
      userId: user._id,
      type: 'daily',
      dueAt: reminderAt,
      status: 'pending',
    });
  }
}

router.get(
  '/pending',
  asyncHandler(async (req, res) => {
    await ensureDailyReminderCheckIn(req.user);

    const pending = await CheckIn.find({
      userId: req.userId,
      status: { $in: ['pending', 'snoozed'] },
    }).sort({ dueAt: 1 });

    res.json(pending.map((checkIn) => checkIn.toCheckInDTO()));
  })
);

router.post(
  '/home-safe',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const { dueInMinutes } = body;
    if (
      typeof dueInMinutes !== 'number' ||
      !Number.isFinite(dueInMinutes) ||
      dueInMinutes <= 0 ||
      dueInMinutes > 1440
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'dueInMinutes must be a positive number up to 1440'
      );
    }

    const dueAt = new Date(Date.now() + dueInMinutes * 60 * 1000);
    const checkIn = await CheckIn.create({
      userId: req.userId,
      type: 'home-safe',
      dueAt,
      status: 'pending',
    });

    res.status(201).json(checkIn.toCheckInDTO());
  })
);

router.post(
  '/:id/respond',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid check-in identifier');
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const { response, snoozeMinutes } = body;
    if (!VALID_RESPONSES.includes(response)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        "response must be one of 'ok', 'hard', 'help', 'safe', or 'snooze'"
      );
    }

    const checkIn = await CheckIn.findOne({ _id: req.params.id, userId: req.userId });
    if (!checkIn) {
      throw new AppError(404, 'NOT_FOUND', 'Check-in not found');
    }

    const now = new Date();

    if (response === 'snooze') {
      const mins = snoozeMinutes === undefined ? DEFAULT_SNOOZE_MINUTES : snoozeMinutes;
      if (typeof mins !== 'number' || !Number.isFinite(mins) || mins <= 0 || mins > 240) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'snoozeMinutes must be a positive number up to 240'
        );
      }

      const baseMs = Math.max(now.getTime(), checkIn.dueAt.getTime());
      checkIn.dueAt = new Date(baseMs + mins * 60 * 1000);
      checkIn.status = 'snoozed';
      checkIn.response = 'snooze';
      checkIn.respondedAt = now;
      await checkIn.save();

      return res.json({
        ...checkIn.toCheckInDTO(),
        response: 'snooze',
      });
    }

    checkIn.status = 'responded';
    checkIn.response = response;
    checkIn.respondedAt = now;
    await checkIn.save();

    if (response === 'help') {
      return res.json({
        ...checkIn.toCheckInDTO(),
        response: 'help',
        autoAlerted: false,
        supportOptions: [
          { action: 'talk', label: 'Talk through what is happening' },
          { action: 'find_services', label: 'Browse support services' },
          { action: 'contact_trusted', label: 'Choose whether to reach out to a trusted contact' },
        ],
        suggestedActions: ['talk', 'find_services', 'contact_trusted'],
      });
    }

    if (response === 'hard') {
      return res.json({
        ...checkIn.toCheckInDTO(),
        response: 'hard',
        autoAlerted: false,
        suggestedActions: ['talk', 'find_services', 'end_chat'],
      });
    }

    return res.json({
      ...checkIn.toCheckInDTO(),
      response,
    });
  })
);

export default router;
