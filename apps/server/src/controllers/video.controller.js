import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeVideo } from '../utils/serialize.js';
import { cloudinary, assertCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { verifyCloudinaryVideo } from '../services/download.service.js';
import { PLAN_IDS, canAccessVideo, planRank } from '../services/plan.service.js';
import Video from '../models/Video.js';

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
  const folder = env.CLOUDINARY_VIDEO_FOLDER.replace(/\/$/, '');
  const publicId = `${folder}/${Date.now()}-${crypto.randomUUID()}-${slugify(fileName)}`;

  const paramsToSign = { timestamp, folder, public_id: publicId };
  const signature = cloudinary.utils.generateSignature(paramsToSign);

  return success(
    res,
    {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder,
      publicId,
      signature,
      maxSizeBytes: sizeBytes,
      contentType,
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
  } = req.body;

  const folderPrefix = env.CLOUDINARY_VIDEO_FOLDER.replace(/\/$/, '');
  if (!publicId.startsWith(`${folderPrefix}/`)) {
    throw ApiError.badRequest('Upload must use the public id issued by this server');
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
  const { page, limit, search } = req.query;
  const allowedPlans = PLAN_IDS.slice(0, planRank(req.user.plan || 'free') + 1);
  const filter = { status: 'ready', planRequired: { $in: allowedPlans } };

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
    Video.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Video.countDocuments(filter),
  ]);

  return success(
    res,
    { videos: videos.map(serializeVideo) },
    'Videos loaded',
    { page, limit, total, pages: Math.ceil(total / limit) },
  );
});

export const getVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');

  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('This video requires a plan upgrade', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
      currentPlan: req.user.plan,
    });
  }

  return success(res, { video: serializeVideo(video) }, 'Video loaded');
});

export const recordView = asyncHandler(async (req, res) => {
  const video = await Video.findOneAndUpdate(
    { _id: req.params.id, status: 'ready' },
    { $inc: { views: 1 } },
    { new: true },
  );
  if (!video) throw ApiError.notFound('Video not found');
  return success(res, { views: video.views }, 'View recorded');
});
