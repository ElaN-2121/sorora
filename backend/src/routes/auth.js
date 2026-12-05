import { Router } from 'express';
import { loginUser, registerUser } from '../services/authService.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { phone, pin, language } = req.body || {};
    const result = await registerUser({ phone, pin, language });
    res.status(201).json(result);
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { phone, pin } = req.body || {};
    const result = await loginUser({ phone, pin });
    res.json(result);
  })
);

export default router;
