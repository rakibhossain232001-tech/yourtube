import { z } from 'zod';
import { env } from '../config/env.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const createCommentSchema = z.object({
  text: z.string().trim().min(1).max(env.MAX_COMMENT_LENGTH),
  language: z.string().regex(/^[a-z]{2,5}(-[A-Z]{2})?$/i).default('en'),
  replyTo: objectId.optional().nullable(),
  locationVisibility: z.enum(['off', 'region', 'city']).optional(),
});

export const listCommentsSchema = z.object({
  lang: z.string().regex(/^[a-z]{2,5}(-[A-Z]{2})?$/i).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reportCommentSchema = z.object({
  reason: z.enum(['abusive', 'spam', 'misinformation', 'harassment', 'other']),
  details: z.string().max(500).optional().default(''),
});

export const moderateCommentSchema = z.object({
  status: z.enum(['visible', 'hidden', 'deleted']),
  moderationNote: z.string().max(500).optional().default(''),
});
