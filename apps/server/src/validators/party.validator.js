import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const createPartySchema = z.object({
  videoId: objectId,
  title: z.string().trim().min(1).max(180).optional(),
  recordingEnabled: z.boolean().default(false),
});

export const joinPartySchema = z.object({
  partyId: objectId.optional(),
  inviteCode: z.string().trim().min(6).max(20).optional(),
}).refine((value) => value.partyId || value.inviteCode, {
  message: 'Provide partyId or inviteCode',
});
