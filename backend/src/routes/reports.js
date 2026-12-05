import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  createReport,
  forwardReport,
  getReportByCaseCode,
} from '../services/reportService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

function getOptionalUserId(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  try {
    const payload = jwt.verify(authHeader.slice(7).trim(), env.jwtSecret);
    return payload?.sub || null;
  } catch {
    return null;
  }
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    }

    const userId = getOptionalUserId(req);
    const result = await createReport({
      category: body.category,
      description: body.description,
      zoneId: body.zoneId,
      shareWithServiceId: body.shareWithServiceId,
      contactChannel: body.contactChannel,
      userId,
    });

    res.status(201).json(result);
  })
);

router.get(
  '/:caseCode',
  asyncHandler(async (req, res) => {
    const status = await getReportByCaseCode(req.params.caseCode);
    res.json(status);
  })
);

router.post(
  '/:caseCode/forward',
  asyncHandler(async (req, res) => {
    const actor = getOptionalUserId(req) || 'anonymous';
    const result = await forwardReport({
      caseCode: req.params.caseCode,
      serviceId: req.body?.serviceId,
      actor,
    });
    res.json(result);
  })
);

export default router;
