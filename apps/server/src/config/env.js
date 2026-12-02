import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
dotenv.config();

const commaList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean),
  );

function unquote(value) {
  return value.trim().replace(/^['"]|['"]$/g, '');
}

const booleanFlag = (defaultValue = false) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return defaultValue;
      if (typeof value === 'string') return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
      return Boolean(value);
    },
    z.boolean(),
  );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  CLIENT_ORIGIN: commaList.default('http://localhost:3000'),

  TRUST_PROXY: booleanFlag(false),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  OTP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  DOWNLOAD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  DOWNLOAD_REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  TRANSLATION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  WEBHOOK_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),

  MONGODB_URI: z
    .string()
    .min(1)
    .default('mongodb://127.0.0.1:27017/yourtube')
    .transform(unquote),

  FIREBASE_PROJECT_ID: z.string().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().default(''),
  FIREBASE_PRIVATE_KEY: z.string().default('').transform(unquote),

  CLOUDINARY_CLOUD_NAME: z.string().default(''),
  CLOUDINARY_API_KEY: z.string().default(''),
  CLOUDINARY_API_SECRET: z.string().default(''),
  CLOUDINARY_VIDEO_FOLDER: z.string().default('yourtube/videos'),
  CLOUDINARY_AUTH_TOKEN_SECRET: z.string().default(''),
  CLOUDINARY_DOWNLOAD_TOKEN_TTL: z.coerce.number().int().positive().default(600),

  BREVO_API_KEY: z.string().default(''),
  BREVO_SENDER_EMAIL: z.string().default(''),
  BREVO_SENDER_NAME: z.string().default('YourTube'),
  MODERATION_EMAIL: z.string().default(''),

  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),

  DEVICE_HASH_SECRET: z.string().min(16).default('dev-only-device-hash-secret-change-me'),
  LOCATION_HEADER_SECRET: z.string().default(''),
  IP_GEOLOCATION_URL: z.string().default(''),
  TRUST_LOCATION_HEADERS: booleanFlag(false),

  ABUSIVE_WORDS: commaList.default('idiot,stupid,bastard,fuck,shit,asshole'),
  MAX_COMMENT_LENGTH: z.coerce.number().int().positive().default(2000),

  TRANSLATE_PROVIDER: z.enum(['none', 'google', 'libretranslate']).default('none'),
  TRANSLATE_API_URL: z.string().default('http://localhost:5000'),
  TRANSLATE_API_KEY: z.string().default(''),
  GOOGLE_TRANSLATE_API_KEY: z.string().default(''),

  TURN_URL: z.string().default(''),
  TURN_USERNAME: z.string().default(''),
  TURN_SECRET: z.string().default(''),

  SMS_WEBHOOK_URL: z.string().default(''),
  SMS_WEBHOOK_TOKEN: z.string().default(''),
});

export const env = schema.parse(process.env);

export function validateRuntimeSecrets() {
  if (env.NODE_ENV !== 'production') return;

  const required = [
    'MONGODB_URI',
    'FIREBASE_PROJECT_ID',
    'FIREBASE_CLIENT_EMAIL',
    'FIREBASE_PRIVATE_KEY',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'BREVO_API_KEY',
    'BREVO_SENDER_EMAIL',
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'DEVICE_HASH_SECRET',
  ];

  const missing = required.filter((key) => !String(env[key] ?? '').trim());
  if (!process.env.MONGODB_URI?.trim()) missing.push('MONGODB_URI');
  if (!process.env.CLIENT_ORIGIN?.trim()) missing.push('CLIENT_ORIGIN');
  if (missing.length) {
    throw new Error(`Missing required production configuration: ${[...new Set(missing)].join(', ')}`);
  }

  for (const origin of env.CLIENT_ORIGIN) {
    if (origin === '*') throw new Error('CLIENT_ORIGIN must not be "*" in production');
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CLIENT_ORIGIN entry is not a valid URL: ${origin}`);
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`CLIENT_ORIGIN entry must use http or https: ${origin}`);
    }
    if (['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new Error(`CLIENT_ORIGIN must not point to localhost in production: ${origin}`);
    }
  }

  if (env.DEVICE_HASH_SECRET === 'dev-only-device-hash-secret-change-me') {
    throw new Error('DEVICE_HASH_SECRET must be changed in production');
  }
  if (env.TRUST_LOCATION_HEADERS && !env.LOCATION_HEADER_SECRET) {
    throw new Error('LOCATION_HEADER_SECRET is required when TRUST_LOCATION_HEADERS is enabled');
  }
  if (env.TRANSLATE_PROVIDER === 'libretranslate') {
    let parsed;
    try {
      parsed = new URL(env.TRANSLATE_API_URL);
    } catch {
      throw new Error('TRANSLATE_API_URL must be a valid URL when libretranslate is enabled');
    }
    if (['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new Error('TRANSLATE_API_URL must not point to localhost in production');
    }
  }
}
