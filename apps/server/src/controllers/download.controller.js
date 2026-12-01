import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeDownload } from '../utils/serialize.js';
import { istDateKey } from '../utils/time.js';
import { canAccessVideo, effectivePlanId, consumeDownloadQuota, rollbackDownloadQuota, downloadUsageValue } from '../services/plan.service.js';
import { buildDownloadUrl } from '../services/download.service.js';
import Video from '../models/Video.js';
import Download from '../models/Download.js';

export const downloadVideo = asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: req.params.id, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');
  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('Upgrade your plan to download this video', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
    });
  }
  if (!video.downloadable) {
    throw ApiError.forbidden('The uploader has disabled downloads for this video', 'DOWNLOAD_DISABLED');
  }

  const dateKey = istDateKey(new Date());
  const quota = await consumeDownloadQuota(req.user, dateKey);
  const context = req.loginContext || {};

  try {
    // Build the URL inside the guarded block so signing failures refund quota.
    const signed = buildDownloadUrl(video);
    const download = await Download.create({
      userId: req.user._id,
      videoId: video._id,
      istDate: dateKey,
      planAtDownload: effectivePlanId(req.user),
      videoSnapshot: {
        title: video.title,
        cloudinaryPublicId: video.cloudinaryPublicId,
        thumbnailUrl: video.thumbnailUrl,
        durationSeconds: video.durationSeconds,
        format: video.format,
      },
      downloadUrl: signed.url,
      urlExpiresAt: signed.expiresAt,
      ipHash: context.ipHash || '',
      deviceHash: context.deviceHash || '',
    });

    return success(
      res,
      { download: serializeDownload(download), remainingToday: quota.remaining },
      'Download authorized',
      undefined,
      201,
    );
  } catch (error) {
    // Same video on the same IST day: do not charge a second quota unit.
    if (error?.code === 11000) {
      await rollbackDownloadQuota(req.user._id, dateKey);
      const existing = await Download.findOne({
        userId: req.user._id,
        videoId: video._id,
        istDate: dateKey,
      });
      const used = downloadUsageValue(req.user, dateKey);
      return success(
        res,
        { download: serializeDownload(existing), remainingToday: Math.max(quota.limit - used, 0) },
        'Already downloaded today; a fresh URL was returned',
      );
    }

    await rollbackDownloadQuota(req.user._id, dateKey);
    throw error;
  }
});

export const listDownloads = asyncHandler(async (req, res) => {
  const downloads = await Download.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .lean();
  const dateKey = istDateKey(new Date());

  return success(
    res,
    { downloads: downloads.map(serializeDownload) },
    'Downloads loaded',
    { today: dateKey, usedToday: downloadUsageValue(req.user, dateKey) },
  );
});

export const refreshDownloadUrl = asyncHandler(async (req, res) => {
  const download = await Download.findOne({ _id: req.params.id, userId: req.user._id });
  if (!download) throw ApiError.notFound('Download record not found');

  const video = await Video.findOne({ _id: download.videoId, status: 'ready' });
  if (!video) throw ApiError.notFound('Video no longer exists');

  if (!canAccessVideo(req.user, video)) {
    throw ApiError.forbidden('Upgrade your plan to refresh this download', 'PLAN_REQUIRED', {
      requiredPlan: video.planRequired,
    });
  }
  if (!video.downloadable) {
    throw ApiError.forbidden('The uploader has disabled downloads for this video', 'DOWNLOAD_DISABLED');
  }

  const signed = buildDownloadUrl(video);
  download.downloadUrl = signed.url;
  download.urlExpiresAt = signed.expiresAt;
  await download.save();

  return success(res, { download: serializeDownload(download) }, 'Download URL refreshed');
});
