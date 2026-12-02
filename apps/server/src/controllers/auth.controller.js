import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeUser } from '../utils/serialize.js';
import { isNewLocation, resolveLoginContext } from '../services/location.service.js';
import OtpChallenge from '../models/OtpChallenge.js';
import {
  createOrReuseChallenge,
  markContextTrusted,
  resendChallenge,
  verifyOtp,
} from '../services/otp.service.js';

function publicLoginContext(context) {
  if (!context) return null;
  return { city: context.city || '', state: context.state || '', country: context.country || '' };
}

function publicChallenge(challenge) {
  return {
    challengeId: challenge._id.toString(),
    channel: challenge.channel,
    target: challenge.target,
    expiresAt: challenge.expiresAt,
  };
}

export const getMe = asyncHandler(async (req, res) => {
  return success(res, { user: serializeUser(req.user), loginContext: publicLoginContext(req.loginContext) }, 'Profile loaded');
});

export const startNewContextChallenge = asyncHandler(async (req, res) => {
  const context = req.loginContext || (await resolveLoginContext(req, req.user));
  req.loginContext = context;

  // If the context became trusted (e.g. first sign-in baseline), no OTP is needed.
  if (!isNewLocation(req.user, context)) {
    return success(res, { challenge: null, trusted: true }, 'Context is trusted');
  }

  // A fresh request deliberately invalidates older challenges so exhausted or
  // expired codes cannot accumulate as valid alternatives.
  await OtpChallenge.updateMany(
    { userId: req.user._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
  );

  const { challenge } = await createOrReuseChallenge({
    user: req.user,
    context,
    ipHash: context.ipHash,
  });

  return success(res, { challenge: publicChallenge(challenge), trusted: false }, 'A fresh OTP has been sent');
});

export const verifyNewContext = asyncHandler(async (req, res) => {
  const { challengeId, code } = req.body;
  const context = await resolveLoginContext(req, req.user);
  req.loginContext = context;

  const challenge = await OtpChallenge.findOne({
    _id: challengeId,
    userId: req.user._id,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
    'context.deviceHash': context.deviceHash,
    ipHash: context.ipHash,
  });
  if (!challenge) throw ApiError.notFound('Verification request not found for this device');

  await verifyOtp(challenge, code);
  // Trust the context being verified now, not a stale snapshot on the challenge.
  await markContextTrusted(req.user, context);

  return success(res, { user: serializeUser(req.user), verified: true }, 'New sign-in verified');
});

export const resendNewContextOtp = asyncHandler(async (req, res) => {
  const context = await resolveLoginContext(req, req.user);
  req.loginContext = context;

  const challenge = await OtpChallenge.findOne({
    _id: req.body.challengeId,
    userId: req.user._id,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
    'context.deviceHash': context.deviceHash,
    ipHash: context.ipHash,
  });
  if (!challenge) throw ApiError.notFound('Active verification request not found for this device');

  await resendChallenge(challenge, req.user, context);

  return success(res, { challenge: publicChallenge(challenge) }, 'A fresh OTP has been sent');
});
