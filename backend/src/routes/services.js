import { Router } from 'express';
import mongoose from 'mongoose';
import { Service } from '../models/Service.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = {};
    const { type, q } = req.query;

    if (typeof type === 'string' && type.trim().length > 0) {
      query.type = type.trim();
    }

    if (typeof q === 'string' && q.trim().length > 0) {
      const regex = new RegExp(escapeRegex(q.trim()), 'i');
      query.$or = [
        { name: regex },
        { nameAm: regex },
        { type: regex },
        { address: regex },
      ];
    }

    const services = await Service.find(query).sort({ verified: -1, name: 1 });
    res.json(services.map((service) => service.toServiceDTO()));
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid service identifier');
    }

    const service = await Service.findById(req.params.id);
    if (!service) {
      throw new AppError(404, 'NOT_FOUND', 'Service not found');
    }

    res.json(service.toServiceDTO());
  })
);

export default router;
