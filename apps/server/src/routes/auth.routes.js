import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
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

router.get('/me', authenticate, getMe);
router.post('/verify-otp', authenticate, authLimiter, validate(verifyOtpSchema), verifyNewContext);
router.post('/resend-otp', authenticate, otpLimiter, validate(resendOtpSchema), resendNewContextOtp);
router.post('/new-context-challenge', authenticate, otpLimiter, startNewContextChallenge);

export default router;
