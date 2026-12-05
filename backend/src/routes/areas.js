import { Router } from 'express';
import { AreaStat } from '../models/AreaStat.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const areas = await AreaStat.find({}).sort({ name: 1 });
    res.json(areas.map((area) => area.toAreaDTO()));
  })
);

export default router;
