import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { fail } from '../utils/apiResponse.js';

function limiter({ windowMs, max, prefix, keyPrefix }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `${keyPrefix}:${req.user?._id || req.ip || 'anonymous'}`,
    handler: (_req, res) => fail(res, 429, 'RATE_LIMIT_EXCEEDED', `Too many ${prefix} requests. Try again later.`),
  });
}

export const apiLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  prefix: 'API',
  keyPrefix: 'api',
});

export const authLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX,
  prefix: 'authentication',
  keyPrefix: 'auth',
});

export const otpLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.OTP_RATE_LIMIT_MAX,
  prefix: 'OTP',
  keyPrefix: 'otp',
});

export const downloadLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.DOWNLOAD_RATE_LIMIT_MAX,
  prefix: 'download',
  keyPrefix: 'download',
});

export const downloadRefreshLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.DOWNLOAD_REFRESH_RATE_LIMIT_MAX,
  prefix: 'download refresh',
  keyPrefix: 'download-refresh',
});

export const webhookLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.WEBHOOK_RATE_LIMIT_MAX,
  prefix: 'webhook',
  keyPrefix: 'webhook',
});

const translationLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.TRANSLATION_RATE_LIMIT_MAX,
  prefix: 'translation',
  keyPrefix: 'translate',
});

/** Only translation requests consume the external-provider budget. */
export function translationLimiterIfRequested(req, res, next) {
  if (!req.query.lang) return next();
  return translationLimiter(req, res, next);
}
