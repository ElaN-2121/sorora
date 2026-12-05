import rateLimit from 'express-rate-limit';

export function createRateLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.',
        },
      });
    },
  });
}

export function createAuthLimiter() {
  return createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
  });
}

export function createChatLimiter() {
  return createRateLimiter({
    windowMs: 60 * 1000,
    limit: 30,
  });
}

export function createReportsLimiter() {
  return createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
  });
}

export function createSimSmsLimiter() {
  return createRateLimiter({
    windowMs: 60 * 1000,
    limit: 30,
  });
}
