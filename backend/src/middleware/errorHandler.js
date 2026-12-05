import { AppError } from '../utils/errors.js';

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Route not found'));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    if (err.extra?.retryAfterSeconds !== undefined) {
      res.set('Retry-After', String(err.extra.retryAfterSeconds));
    }
    const errorPayload = {
      code: err.code,
      message: err.message,
      ...(err.extra || {}),
    };
    return res.status(err.status).json({ error: errorPayload });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Invalid JSON payload' },
    });
  }

  if (err?.message === 'CORS_NOT_ALLOWED') {
    return res.status(403).json({
      error: { code: 'CORS_FORBIDDEN', message: 'Origin not allowed' },
    });
  }

  if (err?.name === 'ValidationError' || err?.name === 'CastError') {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data' },
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      error: { code: 'CONFLICT', message: 'Resource already exists' },
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
    });
  }

  console.error('Unhandled request error:', err?.name || 'Error');
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
}
