import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireTrustedContext } from '../middleware/trustedContext.js';
import { authLimiter, otpLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { resendOtpSchema, verifyOtpSchema } from '../validators/auth.validator.js';
import {
  getMe,
  resendNewContextOtp,
  startNewContextChallenge,
  verifyNewContext,
} from '../controllers/auth.controller.js';

const router = Router();

// /me runs the trusted-context check so a sign-in from a new device or city
// raises the OTP challenge immediately instead of waiting for a protected action.
router.get('/me', authenticate, requireTrustedContext, getMe);
router.post('/verify-otp', authenticate, authLimiter, validate(verifyOtpSchema), verifyNewContext);
router.post('/resend-otp', authenticate, otpLimiter, validate(resendOtpSchema), resendNewContextOtp);
router.post('/new-context-challenge', authenticate, otpLimiter, startNewContextChallenge);

export default router;
