import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';

import { env } from './config/env.js';
import { apiLimiter, webhookLimiter } from './middleware/rateLimit.js';
import { authenticate, optionalAuthenticate } from './middleware/auth.js';
import { requireTrustedContext } from './middleware/trustedContext.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { getPlans, razorpayWebhook } from './controllers/payment.controller.js';
import { isTranslationConfigured } from './services/translation.service.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import videoRoutes from './routes/video.routes.js';
import commentRoutes from './routes/comment.routes.js';
import downloadRoutes from './routes/download.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import partyRoutes from './routes/party.routes.js';

export const app = express();

app.set('trust proxy', env.TRUST_PROXY ? 1 : false);
app.disable('x-powered-by');

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  }),
);

app.use(
  cors({
    origin: env.CLIENT_ORIGIN.length ? env.CLIENT_ORIGIN : false,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Device-Id',
      'X-Device-Label',
      'X-City',
      'X-State',
      'X-Country',
      'X-Location-Signature',
    ],
  }),
);

app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buffer) => {
      // Razorpay signs the exact raw bytes, so keep them before parsing.
      if (req.url?.startsWith('/api/v1/payments/webhook')) req.rawBody = buffer.toString('utf8');
    },
  }),
);
app.use(cookieParser());

app.get('/health', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    success: ready,
    status: ready ? 'ok' : 'degraded',
    dbState: mongoose.connection.readyState,
    uptime: process.uptime(),
  });
});

// Public endpoints and provider callbacks must not be blocked by login/OTP.
app.get('/api/v1/plans', getPlans);
app.get('/api/v1/translation-config', (_req, res) => {
  res.json({ success: true, data: { enabled: isTranslationConfigured() } });
});
app.post('/api/v1/payments/webhook', webhookLimiter, razorpayWebhook);

app.use('/api/v1', apiLimiter);

app.use('/api/v1/auth', authRoutes);

app.use('/api/v1/users', authenticate, requireTrustedContext, userRoutes);
app.use('/api/v1/videos', videoRoutes);
app.use('/api/v1', optionalAuthenticate, commentRoutes);
app.use('/api/v1/downloads', authenticate, requireTrustedContext, downloadRoutes);
app.use('/api/v1/payments', authenticate, requireTrustedContext, paymentRoutes);
app.use('/api/v1/parties', authenticate, requireTrustedContext, partyRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
