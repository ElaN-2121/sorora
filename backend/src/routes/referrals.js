import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  createReferral,
  listReferrals,
  updateReferralStatus,
  withdrawReferral,
} from '../services/referralService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const referrals = await listReferrals(req.userId);
    res.json(referrals);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const result = await createReferral({
      userId: req.userId,
      serviceId: body.serviceId,
      consent: body.consent,
      contactChannel: body.contactChannel,
    });

    res.status(201).json(result);
  })
);

router.post(
  '/:id/withdraw',
  asyncHandler(async (req, res) => {
    const result = await withdrawReferral({
      userId: req.userId,
      referralId: req.params.id,
    });
    res.json(result);
  })
);

router.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const status = req.body?.status;
    const updated = await updateReferralStatus({
      userId: req.userId,
      referralId: req.params.id,
      status,
    });
    res.json(updated);
  })
);

export default router;
