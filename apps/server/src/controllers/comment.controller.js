import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { serializeComment } from '../utils/serialize.js';
import { analyzeComment } from '../services/commentModeration.service.js';
import { translateText } from '../services/translation.service.js';
import { canAccessVideo } from '../services/plan.service.js';
import { sendBrevoEmail, reportNotificationEmail } from '../services/email.service.js';
import { env } from '../config/env.js';

const MAX_TRANSLATIONS_PER_PAGE = 10;
import Comment from '../models/Comment.js';
import Report from '../models/Report.js';
import Video from '../models/Video.js';

async function getVisibleVideo(req) {
  const video = await Video.findOne({ _id: req.params.videoId, status: 'ready' });
  if (!video) throw ApiError.notFound('Video not found');
  return video;
}

async function cachedTranslation(comment, language) {
  if (!language || language === comment.language) return { translation: null, unavailable: false };

  const cached = typeof comment.translations?.get === 'function'
    ? comment.translations.get(language)
    : comment.translations?.[language];
  if (cached) return { translation: cached, unavailable: false };

  const translated = await translateText(comment.text, language, comment.language);
  if (translated) {
    if (typeof comment.translations?.set === 'function') comment.translations.set(language, translated);
    else comment.translations[language] = translated;
    await comment.save({ validateBeforeSave: false });
    return { translation: translated, unavailable: false };
  }

  return { translation: null, unavailable: true };
}

export const createComment = asyncHandler(async (req, res) => {
  await getVisibleVideo(req);

  const { text, language, replyTo, locationVisibility } = req.body;
  const analysis = analyzeComment(text);
  if (analysis.blocked) {
    throw ApiError.unprocessable(analysis.reason, { flags: analysis.flags });
  }

  if (replyTo) {
    const parent = await Comment.findOne({ _id: replyTo, videoId: req.params.videoId });
    if (!parent) throw ApiError.badRequest('Parent comment does not belong to this video');
  }

  const visibility = locationVisibility || req.user.locationVisibility || 'off';
  const context = req.loginContext || {};

  const comment = await Comment.create({
    videoId: req.params.videoId,
    userId: req.user._id,
    replyTo: replyTo || null,
    author: {
      firebaseUid: req.user.firebaseUid,
      username: req.user.displayName || req.user.email?.split('@')[0] || 'User',
      avatarUrl: req.user.photoURL || '',
    },
    text: analysis.text,
    language,
    locationVisibility: visibility,
    location: {
      city: context.city || '',
      state: context.state || '',
      country: context.country || '',
    },
    moderationFlags: analysis.flags,
    status: 'visible',
  });

  return success(
    res,
    { comment: serializeComment(comment, req.user._id) },
    'Comment posted',
    undefined,
    201,
  );
});

export const listComments = asyncHandler(async (req, res) => {
  const { page, limit, lang } = req.query;
  await getVisibleVideo(req);

  const filter = {
    videoId: req.params.videoId,
    status: { $in: ['visible', 'flagged'] },
  };
  const skip = (page - 1) * limit;

  const [comments, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Comment.countDocuments(filter),
  ]);

  let translatedCount = 0;
  const shaped = await Promise.all(
    comments.map(async (comment) => {
      const needsTranslation = Boolean(lang && lang !== comment.language);
      let translation = null;
      let unavailable = Boolean(lang && needsTranslation);

      if (needsTranslation && translatedCount < MAX_TRANSLATIONS_PER_PAGE) {
        const result = await cachedTranslation(comment, lang);
        translation = result.translation;
        unavailable = result.unavailable;
        translatedCount += 1;
      }

      return serializeComment(comment, req.user?._id, translation, unavailable);
    }),
  );

  return success(
    res,
    { comments: shaped },
    'Comments loaded',
    {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      translationLimited: Boolean(lang && translatedCount >= MAX_TRANSLATIONS_PER_PAGE),
    },
  );
});

async function toggleReaction(req, res, reaction) {
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw ApiError.notFound('Comment not found');

  const userId = req.user._id.toString();
  const primary = reaction === 'like' ? comment.likes : comment.dislikes;
  const opposite = reaction === 'like' ? comment.dislikes : comment.likes;

  opposite.pull(userId);
  const hadPrimary = primary.some((id) => id.toString() === userId);
  if (hadPrimary) primary.pull(userId);
  else primary.addToSet(userId);

  await comment.save();

  return success(
    res,
    {
      likes: comment.likes.length,
      dislikes: comment.dislikes.length,
      liked: !hadPrimary && reaction === 'like',
      disliked: !hadPrimary && reaction === 'dislike',
    },
    `${reaction} updated`,
  );
}

export const likeComment = asyncHandler((req, res) => toggleReaction(req, res, 'like'));
export const dislikeComment = asyncHandler((req, res) => toggleReaction(req, res, 'dislike'));

export const reportComment = asyncHandler(async (req, res) => {
  const { reason, details } = req.body;
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw ApiError.notFound('Comment not found');

  const alreadyReported = comment.reports.some(
    (report) => report.userId.toString() === req.user._id.toString(),
  );
  if (!alreadyReported) {
    comment.reports.push({ userId: req.user._id, reason, details, createdAt: new Date() });
    // Reports flag the comment for humans. Dislike counts never delete it.
    comment.status = 'flagged';
    await comment.save();

    await Report.findOneAndUpdate(
      { reporterId: req.user._id, commentId: comment._id },
      {
        $setOnInsert: {
          reporterId: req.user._id,
          commentId: comment._id,
          videoId: comment.videoId,
        },
        $set: { reason, details, status: 'open' },
      },
      { upsert: true, new: true },
    );

    if (env.MODERATION_EMAIL) {
      const template = reportNotificationEmail({
        reporter: req.user.email,
        reason,
        videoTitle: comment.videoId?.toString() || 'video',
      });
      sendBrevoEmail({ to: env.MODERATION_EMAIL, ...template }).catch(() => {});
    }
  }

  return success(
    res,
    { commentId: comment._id.toString(), status: comment.status, reportCount: comment.reports.length },
    alreadyReported ? 'You already reported this comment' : 'Comment flagged for review',
  );
});

export const getReportedComments = asyncHandler(async (req, res) => {
  const reports = await Report.find({ status: { $in: ['open', 'reviewing'] } })
    .sort({ createdAt: -1 })
    .populate({ path: 'commentId', populate: { path: 'userId', select: 'displayName email' } })
    .populate('reporterId', 'displayName email')
    .lean();

  return success(res, { reports }, 'Reported comments loaded');
});

export const moderateComment = asyncHandler(async (req, res) => {
  const { status, moderationNote } = req.body;
  const comment = await Comment.findById(req.params.id);
  if (!comment) throw ApiError.notFound('Comment not found');

  comment.status = status;
  await comment.save();

  await Report.updateMany(
    { commentId: comment._id, status: { $in: ['open', 'reviewing'] } },
    {
      $set: {
        status: status === 'visible' ? 'dismissed' : 'resolved',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        moderationNote,
      },
    },
  );

  return success(res, { comment: serializeComment(comment, req.user._id) }, 'Moderation decision saved');
});
