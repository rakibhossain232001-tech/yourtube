import { z } from 'zod';

export const uploadSignatureSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  contentType: z.string().regex(/^video\//, 'Only video files are allowed'),
  sizeBytes: z.coerce.number().int().positive().max(2 * 1024 * 1024 * 1024),
});

export const saveVideoSchema = z.object({
  publicId: z.string().regex(/^[A-Za-z0-9_./-]+$/, 'Invalid Cloudinary public id'),
  title: z.string().trim().min(1).max(180),
  description: z.string().max(5000).optional().default(''),
  durationSeconds: z.coerce.number().min(0).max(60 * 60 * 12).optional().default(0),
  planRequired: z.enum(['free', 'bronze', 'silver', 'gold']).default('free'),
  downloadable: z.boolean().default(true),
  language: z.string().regex(/^[a-z]{2,5}(-[A-Z]{2})?$/i).default('en'),
  tags: z.array(z.string().max(40)).max(10).optional().default([]),
  fileName: z.string().trim().min(1).max(180),
  contentType: z.string().regex(/^video\//, 'Only video files are allowed'),
  sizeBytes: z.coerce.number().int().positive().max(2 * 1024 * 1024 * 1024),
  expiresAt: z.coerce.number().int().positive(),
  uploadTicket: z.string().min(1),
});

export const updateVideoSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  description: z.string().max(5000).optional(),
  planRequired: z.enum(['free', 'bronze', 'silver', 'gold']).optional(),
  downloadable: z.boolean().optional(),
  language: z.string().regex(/^[a-z]{2,5}(-[A-Z]{2})?$/i).optional(),
  tags: z.array(z.string().max(40)).max(10).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided');

export const listVideosSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(120).optional(),
  mine: z.enum(['true', 'false']).optional(),
});
