import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { resolveLoginContext, isNewLocation } from '../services/location.service.js';
import { createOrReuseChallenge, markContextTrusted } from '../services/otp.service.js';

export const requireTrustedContext = asyncHandler(async (req, _res, next) => {
  if (!req.user) throw ApiError.unauthorized();

  const context = await resolveLoginContext(req, req.user);
  req.loginContext = context;

  // First-ever sign-in establishes the baseline device/city/state.
  if (!req.user.trustedDevices?.length) {
    await markContextTrusted(req.user, context);
    return next();
  }

  if (!isNewLocation(req.user, context)) return next();

  const { challenge, created } = await createOrReuseChallenge({
    user: req.user,
    context,
    ipHash: context.ipHash,
  });

  throw new ApiError(
    403,
    'New city, state or device detected. Verify the OTP sent to your registered contact.',
    'NEW_CONTEXT_OTP_REQUIRED',
    {
      challengeId: challenge._id.toString(),
      channel: challenge.channel,
      target: challenge.target,
      expiresAt: challenge.expiresAt,
      resent: created,
    },
  );
});
