import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeUser } from '../utils/serialize.js';
import OtpChallenge from '../models/OtpChallenge.js';
import { markContextTrusted, resendChallenge, verifyOtp } from '../services/otp.service.js';

export const getMe = asyncHandler(async (req, res) => {
  return success(res, { user: serializeUser(req.user), loginContext: req.loginContext || null }, 'Profile loaded');
});

export const verifyNewContext = asyncHandler(async (req, res) => {
  const { challengeId, code } = req.body;

  const challenge = await OtpChallenge.findOne({ _id: challengeId, userId: req.user._id });
  if (!challenge) throw ApiError.notFound('Verification request not found');

  await verifyOtp(challenge, code);
  await markContextTrusted(req.user, challenge.context);

  return success(res, { user: serializeUser(req.user), verified: true }, 'New sign-in verified');
});

export const resendNewContextOtp = asyncHandler(async (req, res) => {
  const challenge = await OtpChallenge.findOne({
    _id: req.body.challengeId,
    userId: req.user._id,
    consumedAt: null,
  });
  if (!challenge) throw ApiError.notFound('Active verification request not found');

  await resendChallenge(challenge, req.user, challenge.context);

  return success(
    res,
    {
      challengeId: challenge._id.toString(),
      channel: challenge.channel,
      target: challenge.target,
      expiresAt: challenge.expiresAt,
    },
    'A fresh OTP has been sent',
  );
});
