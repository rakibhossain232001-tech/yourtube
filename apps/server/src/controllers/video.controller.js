import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeVideo } from '../utils/serialize.js';
import { istDateKey } from '../utils/time.js';
import { cloudinary, assertCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { hmac, safeHexEqual } from '../utils/privacy.js';
import { verifyCloudinaryVideo } from '../services/download.service.js';
import { PLAN_IDS, canAccessVideo, planRank } from '../services/plan.service.js';
import Video from '../models/Video.js';
import User from '../models/User.js';

const UPLOAD_TICKET_TTL_MS = 15 * 60 * 1000;
const VIEW_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const viewedRecently = new Map();

function shouldCountView(videoId, viewerKey, dateKey) {
  const key = `${videoId}:${viewerKey}:${dateKey}`;
  const now = Date.now();
  const seenAt = viewedRecently.get(key);
  if (seenAt && now - seenAt < VIEW_DEDUPE_TTL_MS) return false;

  viewedRecently.set(key, now);
  if (viewedRecently.size > 10_000) {
    for (const [mapKey, timestamp] of viewedRecently) {
      if (now - timestamp >= VIEW_DEDUPE_TTL_MS) viewedRecently.delete(mapKey);
    }
  }
  return true;
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'video';
}

export const createUploadSignature = asyncHandler(async (req, res) => {
  assertCloudinaryConfigured();

  const { fileName, contentType, sizeBytes } = req.body;
  const timestamp = Math.floor(Date.now() / 1000);
  const expiresAt = Date.now() + UPLOAD_TICKET_TTL_MS;
  const folder = env.CLOUDINARY_VIDEO_FOLDER.replace(/\/$/, '');
  const publicId = `${folder}/${Date.now()}-${crypto.randomUUID()}-${slugify(fileName)}`;

  const paramsToSign = { timestamp, folder, public_id: publicId };
  const signature = cloudinary.utils.api_sign_request(paramsToSign, env.CLOUDINARY_API_SECRET);
  const uploadTicket = hmac(
    JSON.stringify({
      userId: req.user._id.toString(),
      fileName,
      contentType,
      sizeBytes: Number(sizeBytes),
      publicId,
      expiresAt,
    }),
    env.DEVICE_HASH_SECRET,
  );

  return success(
    res,
    {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder,
      publicId,
      signature,
      fileName,
      contentType,
      maxSizeBytes: sizeBytes,
      expiresAt,
      uploadTicket,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/video/upload`,
    },
    'Upload signature created',
  );
});

export const saveVideo = asyncHandler(async (req, res) => {
  assertCloudinaryConfigured();

  const {
    publicId,
    title,
    description,
    durationSeconds,
    planRequired,
    downloadable,
    language,
    tags,
    fileName,
    contentType,
    sizeBytes,
    expiresAt,
    uploadTicket,
  } = req.body;

  const folderPrefix = env.CLOUDINARY_VIDEO_FOLDER.replace(/\/$/, '');
  if (!publicId.startsWith(`${folderPrefix}/`)) {
    throw ApiError.badRequest('Upload must use the public id issued by this server');
  }

  const expectedTicket = hmac(
    JSON.stringify({
      userId: req.user._id.toString(),
      fileName,
      contentType,
      sizeBytes: Number(sizeBytes),
      publicId,
      expiresAt: Number(expiresAt),
    }),
    env.DEVICE_HASH_SECRET,
  );
  if (
    !uploadTicket ||
    !Number.isFinite(Number(expiresAt)) ||
    Number(expiresAt) < Date.now() ||
    !safeHexEqual(expectedTicket, uploadTicket)
  ) {
    throw ApiError.badRequest('Upload ticket is invalid or expired');
  }

  if (
    planRank(planRequired) > planRank(req.user.plan) &&
    !['moderator', 'admin'].includes(req.user.role)
  ) {
    throw ApiError.forbidden('You cannot publish a video for a higher plan than your own', 'PLAN_UPLOAD_RESTRICTED');
  }

  const exists = await Video.exists({ cloudinaryPublicId: publicId });
  if (exists) throw ApiError.conflict('This upload is already registered');

  const resource = await verifyCloudinaryVideo(publicId).catch(() => null);
  if (!resource) throw ApiError.badRequest('Cloudinary asset was not found for this public id');
  if (resource.resource_type && resource.resource_type !== 'video') {
    throw ApiError.badRequest('The uploaded asset is not a video');
  }
  if (sizeBytes && resource.bytes && Number(resource.bytes) > Number(sizeBytes)) {
    throw ApiError.badRequest('Uploaded file is larger than the declared size');
  }

  const video = await Video.create({
    title,
    description,
    cloudinaryPublicId: publicId,
    secureUrl: resource.secure_url,
    thumbnailUrl: resource.thumbnail_url || cloudinary.url(publicId, {
      resource_type: 'video',
      secure: true,
      transformation: [{ start_offset: '2%' }],
    }),
    durationSeconds: Math.round(resource.duration || durationSeconds || 0),
    sizeBytes: resource.bytes || 0,
    format: resource.format || '',
    language,
    tags,
    planRequired,
    downloadable,
    status: 'ready',
    uploadedBy: req.user._id,
  });

  return success(res, { video: serializeVideo(video) }, 'Video published', undefined, 201);
});

export const listVideos = asyncHandler(async (req, res) => {
  const { page, limit, search, mine } = req.query;
  const filter = { status: 'ready' };

  if (mine === 'true') {
    if (!req.user) throw ApiError.unauthorized('Sign in required');
    filter.uploadedBy = req.user._id;
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } },
      { tags: { $regex: escaped, $options: 'i' } },
    ];
  }

  const skip = (page - 1) * limit;
  const [videos, total] = await Promise.all([
    Video.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('uploadedBy', 'displayName photoURL')
      .lean(),
    Video.countDocuments(filter),
  ]);

  const shaped = videos.map((video) => {
    const owner = video.uploadedBy;
    return serializeVideo(
      {
        ...video,
        ownerName: owner?.displayName || 'YourTube creator',
        ownerAvatar: owner?.photoURL || '',
      },
      req.user,
    );
  });

  return success(
    res,
    { videos: shaped },
    'Videos loaded',
    { page, limit, total, pages: Math.ceil(total / limit) },
  );
});

export const getVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' }).populate('uploadedBy', 'displayName photoURL');
  if (!video) throw ApiError.notFound('Video not found');

  const canAccess = canAccessVideo(req.user, video);
  const shaped = serializeVideo(
    {
      ...video.toObject(),
      ownerName: video.uploadedBy?.displayName || 'YourTube creator',
      ownerAvatar: video.uploadedBy?.photoURL || '',
    },
    req.user,
  );

  return success(
    res,
    {
      video: {
        ...shaped,
        canAccess,
        secureUrl: canAccess ? shaped.secureUrl : '',
        accessDeniedReason: canAccess ? '' : 'This video requires a plan upgrade',
      },
    },
    'Video loaded',
  );
});

export const recordView = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');
  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('Upgrade your plan to watch this video', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
    });
  }

  const isOwner = Boolean(
    req.user && video.uploadedBy?.toString() === req.user._id.toString(),
  );
  const viewerKey = req.user?._id?.toString() || req.ip || 'anonymous';
  if (!isOwner && shouldCountView(video._id.toString(), viewerKey, istDateKey(new Date()))) {
    video.views = (video.views || 0) + 1;
    await video.save();
  }

  if (req.user && !isOwner) {
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { watchHistory: { videoId: video._id } },
    });
    await User.findByIdAndUpdate(req.user._id, {
      $push: {
        watchHistory: {
          $each: [{ videoId: video._id, watchedAt: new Date() }],
          $position: 0,
          $slice: 100,
        },
      },
    });
  }

  return success(res, { views: video.views }, 'View recorded');
});

export const toggleLikeVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');

  const userId = req.user._id.toString();
  const hasLiked = (video.likes || []).some((id) => id.toString() === userId);
  if (hasLiked) {
    video.likes.pull(req.user._id);
    await User.findByIdAndUpdate(req.user._id, { $pull: { likedVideos: video._id } });
  } else {
    video.likes.addToSet(req.user._id);
    await User.findByIdAndUpdate(req.user._id, { $addToSet: { likedVideos: video._id } });
  }
  await video.save();

  return success(res, { liked: !hasLiked, likes: video.likes.length }, hasLiked ? 'Like removed' : 'Video liked');
});

export const updateVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' }).populate('uploadedBy', 'displayName photoURL');
  if (!video) throw ApiError.notFound('Video not found');

  const isOwner = video.uploadedBy?._id?.toString() === req.user._id.toString();
  if (!isOwner && !['moderator', 'admin'].includes(req.user.role)) {
    throw ApiError.forbidden('Only the channel owner can modify this video');
  }

  const updates = req.body;
  if (updates.planRequired && planRank(updates.planRequired) > planRank(req.user.plan) && !['moderator', 'admin'].includes(req.user.role)) {
    throw ApiError.forbidden('You cannot set a plan higher than your own', 'PLAN_UPLOAD_RESTRICTED');
  }

  Object.assign(video, updates);
  await video.save();

  return success(
    res,
    {
      video: serializeVideo(
        { ...video.toObject(), ownerName: video.uploadedBy?.displayName, ownerAvatar: video.uploadedBy?.photoURL },
        req.user,
      ),
    },
    'Video updated',
  );
});

export const deleteVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');

  const isOwner = video.uploadedBy?.toString() === req.user._id.toString();
  if (!isOwner && !['moderator', 'admin'].includes(req.user.role)) {
    throw ApiError.forbidden('Only the channel owner can delete this video');
  }

  video.status = 'removed';
  await video.save();
  await User.updateMany({}, { $pull: { likedVideos: video._id, watchHistory: { videoId: video._id } } });

  return success(res, { id: video._id.toString() }, 'Video deleted');
});

export const getLikedVideos = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate({
    path: 'likedVideos',
    match: { status: 'ready' },
    populate: { path: 'uploadedBy', select: 'displayName photoURL' },
  });
  const videos = (user?.likedVideos || [])
    .filter(Boolean)
    .map((video) => serializeVideo({ ...video.toObject(), ownerName: video.uploadedBy?.displayName, ownerAvatar: video.uploadedBy?.photoURL }, req.user));
  return success(res, { videos }, 'Liked videos loaded');
});

export const getWatchHistory = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate({
    path: 'watchHistory.videoId',
    match: { status: 'ready' },
    populate: { path: 'uploadedBy', select: 'displayName photoURL' },
  });
  const videos = (user?.watchHistory || [])
    .map((entry) => entry.videoId)
    .filter(Boolean)
    .map((video) => serializeVideo({ ...video.toObject(), ownerName: video.uploadedBy?.displayName, ownerAvatar: video.uploadedBy?.photoURL }, req.user));
  return success(res, { videos }, 'Watch history loaded');
});
