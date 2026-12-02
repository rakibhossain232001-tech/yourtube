import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { hmac, maskEmail, maskPhone, safeHexEqual } from '../utils/privacy.js';
import { logger } from '../utils/logger.js';
import OtpChallenge from '../models/OtpChallenge.js';
import { otpEmail, sendBrevoEmail } from './email.service.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_RESENDS = 3;

export function generateOtpCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashChallengeCode(challengeId, code) {
  return hmac(`${challengeId}:${String(code)}`, env.DEVICE_HASH_SECRET);
}

export function chooseOtpChannel(user) {
  if (user?.phone && env.SMS_WEBHOOK_URL) return 'sms';
  return 'email';
}

function targetFor(user, channel) {
  return channel === 'sms' ? user.phone : user.email;
}

function maskedTarget(user, channel) {
  return channel === 'sms' ? maskPhone(user.phone) : maskEmail(user.email);
}

async function deliverOtp({ user, code, channel, context }) {
  const target = targetFor(user, channel);

  if (channel === 'sms') {
    const response = await fetch(env.SMS_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.SMS_WEBHOOK_TOKEN}`,
      },
      body: JSON.stringify({ to: target, code, purpose: 'new-signin-verification' }),
    });
    if (!response.ok) throw new Error(`SMS provider failed (${response.status})`);
    return { delivered: true };
  }

  const template = otpEmail({
    name: user.displayName || user.email?.split('@')[0],
    code,
    context,
    channelLabel: 'email',
  });
  return sendBrevoEmail({ to: target, ...template });
}

export async function createOrReuseChallenge({ user, context, ipHash }) {
  // A challenge belongs to the device that requested it. IP is recorded for
  // auditing but not required to match, because mobile networks and VPNs change
  // the address between sending and entering the code. Existing unexpired
  // challenges are reused even after attempts/resends are exhausted so simply
  // reloading the page cannot trigger a flood of new emails.
  const active = await OtpChallenge.findOne({
    userId: user._id,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
    'context.deviceHash': context.deviceHash,
  }).sort({ createdAt: -1 });

  if (active) return { challenge: active, created: false };

  const channel = chooseOtpChannel(user);
  const challenge = await OtpChallenge.create({
    userId: user._id,
    channel,
    target: maskedTarget(user, channel),
    codeHash: 'pending',
    attempts: 0,
    resendCount: 0,
    context,
    ipHash,
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });

  const code = generateOtpCode();
  challenge.codeHash = hashChallengeCode(challenge._id.toString(), code);
  await challenge.save();

  let delivery = { delivered: false, reason: 'PROVIDER_ERROR' };
  try {
    delivery = await deliverOtp({ user, code, channel, context });
  } catch (error) {
    logger.error('OTP delivery failed', { challengeId: challenge._id.toString(), error: error.message });
  }

  if (env.NODE_ENV !== 'production') {
    logger.warn('OTP generated (development only)', {
      challengeId: challenge._id.toString(),
      code,
      delivered: delivery.delivered,
    });
  }

  return { challenge, created: true, delivery };
}

export async function resendChallenge(challenge, user, context) {
  if (challenge.attempts >= MAX_ATTEMPTS || challenge.resendCount >= MAX_RESENDS) {
    const error = new Error('OTP attempts exhausted. Please request a fresh verification.');
    error.statusCode = 429;
    error.code = 'OTP_ATTEMPTS_EXHAUSTED';
    throw error;
  }

  const code = generateOtpCode();
  challenge.codeHash = hashChallengeCode(challenge._id.toString(), code);
  // Resends issue a fresh code, but never restore spent guesses.
  challenge.resendCount = (challenge.resendCount || 0) + 1;
  challenge.expiresAt = new Date(Date.now() + OTP_TTL_MS);
  await challenge.save();

  const delivery = await deliverOtp({
    user,
    code,
    channel: challenge.channel,
    context,
  });

  if (env.NODE_ENV !== 'production') {
    logger.warn('OTP resent (development only)', { challengeId: challenge._id.toString(), code });
  }

  return delivery;
}

export async function markContextTrusted(user, context) {
  const additions = {};
  if (context.city && context.city !== 'Unknown') additions.trustedCities = context.city;
  if (context.state && context.state !== 'Unknown') additions.trustedStates = context.state;
  if (context.deviceHash) additions.trustedDevices = context.deviceHash;

  const addToSet = Object.entries(additions).reduce((acc, [key, value]) => {
    acc[key] = { $each: [value] };
    return acc;
  }, {});

  await user.constructor.updateOne(
    { _id: user._id },
    {
      ...(Object.keys(addToSet).length ? { $addToSet: addToSet } : {}),
      $set: { lastLoginContext: context },
    },
  );

  if (context.city && context.city !== 'Unknown') user.trustedCities = [...new Set([...(user.trustedCities || []), context.city])];
  if (context.state && context.state !== 'Unknown') user.trustedStates = [...new Set([...(user.trustedStates || []), context.state])];
  if (context.deviceHash) user.trustedDevices = [...new Set([...(user.trustedDevices || []), context.deviceHash])];
  user.lastLoginContext = context;
}

export async function verifyOtp(challenge, code) {
  if (challenge.consumedAt) {
    const error = new Error('This verification code was already used');
    error.statusCode = 400;
    error.code = 'OTP_ALREADY_USED';
    throw error;
  }
  if (challenge.expiresAt.getTime() < Date.now()) {
    const error = new Error('Verification code expired');
    error.statusCode = 400;
    error.code = 'OTP_EXPIRED';
    throw error;
  }
  if (challenge.attempts >= MAX_ATTEMPTS) {
    const error = new Error('Too many incorrect attempts');
    error.statusCode = 429;
    error.code = 'OTP_TOO_MANY_ATTEMPTS';
    throw error;
  }

  const expected = hashChallengeCode(challenge._id.toString(), code);
  const isValid = safeHexEqual(expected, challenge.codeHash);

  challenge.attempts += 1;
  await challenge.save();

  if (!isValid) {
    const error = new Error(`Incorrect OTP. ${MAX_ATTEMPTS - challenge.attempts} attempts remaining`);
    error.statusCode = 400;
    error.code = 'OTP_INVALID';
    throw error;
  }

  challenge.consumedAt = new Date();
  await challenge.save();
  return challenge;
}
