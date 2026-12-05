import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import {
  createAuthLimiter,
  createChatLimiter,
  createReportsLimiter,
  createSimSmsLimiter,
} from './middleware/rateLimit.js';
import alertsRoutes from './routes/alerts.js';
import analyticsRoutes from './routes/analytics.js';
import areasRoutes from './routes/areas.js';
import authRoutes from './routes/auth.js';
import chatRoutes from './routes/chat.js';
import checkinsRoutes from './routes/checkins.js';
import consentsRoutes from './routes/consents.js';
import contactsRoutes from './routes/contacts.js';
import devRoutes from './routes/dev.js';
import escalationRoutes from './routes/escalation.js';
import healthRoutes from './routes/health.js';
import meRoutes from './routes/me.js';
import referralsRoutes from './routes/referrals.js';
import reportsRoutes from './routes/reports.js';
import servicesRoutes from './routes/services.js';
import simSmsRoutes from './routes/simSms.js';

const DEPLOYED_FRONTEND_ORIGIN = 'https://sorora-orcin.vercel.app';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        if (
          origin === DEPLOYED_FRONTEND_ORIGIN ||
          env.frontendOrigins.includes(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error('CORS_NOT_ALLOWED'));
      },
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      optionsSuccessStatus: 204,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/api/auth', createAuthLimiter());
  app.use('/api/chat', createChatLimiter());
  app.use('/api/reports', createReportsLimiter());
  app.use('/api/sim-sms', createSimSmsLimiter());

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/contacts', contactsRoutes);
  app.use('/api/escalation', escalationRoutes);
  app.use('/api/alerts', alertsRoutes);
  app.use('/api/checkins', checkinsRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/services', servicesRoutes);
  app.use('/api/referrals', referralsRoutes);
  app.use('/api/consents', consentsRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/areas', areasRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/sim-sms', simSmsRoutes);
  app.use('/api/dev', devRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
