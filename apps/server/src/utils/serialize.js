import { maskPhone } from './privacy.js';
import { canAccessVideo, effectivePlanId } from '../services/plan.service.js';
import { istDateKey } from './time.js';

function mapToObject(value) {
  if (!value) return {};
  if (typeof value.toObject === 'function') return value.toObject();
  if (value instanceof Map) return Object.fromEntries(value.entries());
  return value;
}

// Cloudinary derives thumbnails from video assets through a URL transformation.
// Without an image extension Cloudinary returns the original video, so `<img>`
// gets `video/mp4` and shows nothing. Always request a JPEG.
export function thumbnailImageUrl(value) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https?:\/\/res\.cloudinary\.com\//i.test(url)) return url;

  const queryIndex = url.indexOf('?');
  const base = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : url.slice(queryIndex);

  if (/\.(jpe?g|png|webp|gif|avif)$/i.test(base)) return url;
  return `${base}.jpg${query}`;
}

export function serializeUser(user) {
  if (!user) return null;
  const usage = mapToObject(user.downloadUsage);
  const currentDateKey = istDateKey(new Date());

  return {
    id: user._id?.toString(),
    firebaseUid: user.firebaseUid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    phone: user.phone ? maskPhone(user.phone) : '',
    role: user.role,
    plan: effectivePlanId(user),
    planExpiresAt: user.planExpiresAt,
    theme: user.theme,
    themeMode: user.themeMode,
    locationVisibility: user.locationVisibility,
    lastLoginAt: user.lastLoginAt,
    lastLoginContext: {
      city: user.lastLoginContext?.city || '',
      state: user.lastLoginContext?.state || '',
      country: user.lastLoginContext?.country || '',
    },
    downloadUsage: usage,
    downloadsToday: currentDateKey ? Number(usage[currentDateKey]) : 0,
    createdAt: user.createdAt,
  };
}

export function serializeVideo(video, viewer) {
  if (!video) return null;
  const viewerId = viewer?._id?.toString?.() || viewer?.id?.toString?.() || viewer?.toString?.();
  const ownerId = video.uploadedBy?._id?.toString?.() || video.uploadedBy?.toString?.();
  const likes = video.likes || [];
  const likedVideos = viewer?.likedVideos || [];
  const canAccess = canAccessVideo(viewer, video);
  return {
    id: video._id?.toString(),
    title: video.title,
    description: video.description,
    thumbnailUrl: thumbnailImageUrl(video.thumbnailUrl),
    canAccess,
    secureUrl: canAccess ? video.secureUrl : '',
    durationSeconds: video.durationSeconds,
    format: video.format,
    language: video.language,
    tags: video.tags || [],
    planRequired: video.planRequired,
    downloadable: video.downloadable,
    views: video.views || 0,
    likes: likes.length,
    liked: Boolean(viewerId && (likes.some((id) => id.toString() === viewerId) || likedVideos.some((id) => id.toString() === video._id?.toString()))),
    isOwner: Boolean(viewerId && ownerId && viewerId === ownerId),
    uploadedBy: ownerId,
    ownerName: video.ownerName || video.uploadedBy?.displayName || 'YourTube creator',
    ownerAvatar: video.ownerAvatar || video.uploadedBy?.photoURL || '',
    createdAt: video.createdAt,
  };
}

function publicLocation(comment) {
  if (comment.locationVisibility === 'city') {
    return [comment.location?.city, comment.location?.state]
      .filter(Boolean)
      .join(', ');
  }
  if (comment.locationVisibility === 'region') {
    return comment.location?.state || comment.location?.country || '';
  }
  return '';
}

export function serializeComment(comment, viewerId, translation = null, translationUnavailable = false) {
  if (!comment) return null;
  const viewer = viewerId?.toString();
  const likes = comment.likes || [];
  const dislikes = comment.dislikes || [];
  const reports = comment.reports || [];

  return {
    id: comment._id?.toString(),
    videoId: comment.videoId?.toString(),
    parentId: comment.replyTo?.toString() || null,
    author: {
      username: comment.author?.username || 'Anonymous',
      avatarUrl: comment.author?.avatarUrl || '',
    },
    text: comment.text,
    language: comment.language,
    translatedText: translation,
    translationUnavailable,
    location: publicLocation(comment),
    likes: likes.length,
    dislikes: dislikes.length,
    liked: Boolean(viewer && likes.some((id) => id.toString() === viewer)),
    disliked: Boolean(viewer && dislikes.some((id) => id.toString() === viewer)),
    reported: Boolean(viewer && reports.some((report) => report.userId?.toString() === viewer)),
    status: comment.status,
    createdAt: comment.createdAt,
  };
}

export function serializeDownload(download) {
  if (!download) return null;
  return {
    id: download._id?.toString(),
    videoId: download.videoId?.toString(),
    title: download.videoSnapshot?.title || 'Untitled video',
    thumbnailUrl: thumbnailImageUrl(download.videoSnapshot?.thumbnailUrl),
    durationSeconds: download.videoSnapshot?.durationSeconds || 0,
    format: download.videoSnapshot?.format || '',
    istDate: download.istDate,
    planAtDownload: download.planAtDownload,
    downloadUrl: download.downloadUrl,
    urlExpiresAt: download.urlExpiresAt,
    createdAt: download.createdAt,
  };
}
