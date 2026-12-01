import { z } from 'zod';

export const themeSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  mode: z.enum(['auto', 'manual']).optional(),
}).refine((value) => value.theme !== undefined || value.mode !== undefined, {
  message: 'Provide theme or mode',
});

export const privacySchema = z.object({
  locationVisibility: z.enum(['off', 'region', 'city']),
});
