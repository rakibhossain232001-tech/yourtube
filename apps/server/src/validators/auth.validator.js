import { z } from 'zod';

export const verifyOtpSchema = z.object({
  challengeId: z.string().min(10),
  code: z.string().regex(/^\d{6}$/, 'OTP must be a 6-digit number'),
});

export const resendOtpSchema = z.object({
  challengeId: z.string().min(10),
});
