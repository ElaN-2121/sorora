import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Consent } from '../models/Consent.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const consents = await Consent.find({ userId: req.userId }).sort({ grantedAt: -1 });
    res.json(consents.map((consent) => consent.toConsentDTO()));
  })
);

export default router;
