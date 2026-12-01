import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeVideo } from '../utils/serialize.js';
import { hmac } from '../utils/privacy.js';
import { env } from '../config/env.js';
import { canAccessVideo } from '../services/plan.service.js';
import WatchParty from '../models/WatchParty.js';
import Video from '../models/Video.js';

function generateInviteCode() {
  return crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 10);
}

async function findParty(req) {
  const { id } = req.params;
  const query = /^[a-f\d]{24}$/i.test(id) ? { _id: id } : { inviteCode: id.toUpperCase() };
  const party = await WatchParty.findOne({ ...query, status: 'active' });
  if (!party) throw ApiError.notFound('Watch party not found or already ended');
  return party;
}

export const createParty = asyncHandler(async (req, res) => {
  const { videoId, title, recordingEnabled } = req.body;
  const video = await Video.findOne({ _id: videoId, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');
  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('Upgrade your plan to watch this video', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
    });
  }

  const party = await WatchParty.create({
    hostId: req.user._id,
    videoId,
    title: title || video.title,
    inviteCode: generateInviteCode(),
    recordingEnabled,
  });

  return success(
    res,
    {
      party: {
        id: party._id.toString(),
        inviteCode: party.inviteCode,
        title: party.title,
        recordingEnabled: party.recordingEnabled,
        video: serializeVideo(video, req.user),
        host: { id: req.user._id.toString(), username: req.user.displayName },
      },
    },
    'Watch party created',
    undefined,
    201,
  );
});

export const getParty = asyncHandler(async (req, res) => {
  const party = await findParty(req);
  const video = await Video.findOne({ _id: party.videoId, status: 'ready' });
  if (!video) throw ApiError.notFound('Party video no longer exists');
  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('Upgrade your plan to join this party', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
    });
  }

  return success(
    res,
    {
      party: {
        id: party._id.toString(),
        inviteCode: party.inviteCode,
        title: party.title,
        recordingEnabled: party.recordingEnabled,
        status: party.status,
        startedAt: party.startedAt,
        video: serializeVideo(video, req.user),
      },
    },
    'Watch party loaded',
  );
});

export const getRtcConfig = asyncHandler(async (_req, res) => {
  const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

  if (env.TURN_URL) {
    const username = env.TURN_USERNAME || String(Math.floor(Date.now() / 1000) + 3600);
    const credential = env.TURN_SECRET ? hmac(username, env.TURN_SECRET) : env.TURN_USERNAME;
    iceServers.push({
      urls: env.TURN_URL,
      username,
      credential,
    });
  }

  return success(
    res,
    { iceServers, recording: { storage: 'local-only', hostOnly: true } },
    'RTC configuration loaded',
  );
});
