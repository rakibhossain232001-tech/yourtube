import { cloudinary, assertCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';

export function buildDownloadUrl(video) {
  assertCloudinaryConfigured();

  if (env.NODE_ENV === 'production' && !env.CLOUDINARY_AUTH_TOKEN_SECRET) {
    throw new Error('CLOUDINARY_AUTH_TOKEN_SECRET is required in production for controlled downloads');
  }

  const publicId = video.cloudinaryPublicId;
  const base = {
    resource_type: 'video',
    type: 'upload',
    secure: true,
  };

  // Cloudinary auth_token (DSLR) gives short-lived signed URLs. Fall back to a
  // signed attachment URL for accounts without DSLR enabled.
  if (env.CLOUDINARY_AUTH_TOKEN_SECRET) {
    return {
      url: cloudinary.url(publicId, {
        ...base,
        auth_token: {
          key: env.CLOUDINARY_API_KEY,
          secret: env.CLOUDINARY_AUTH_TOKEN_SECRET,
          start: Math.floor(Date.now() / 1000),
          duration: env.CLOUDINARY_DOWNLOAD_TOKEN_TTL,
          url: true,
        },
      }),
      expiresAt: new Date(Date.now() + env.CLOUDINARY_DOWNLOAD_TOKEN_TTL * 1000),
    };
  }

  return {
    url: cloudinary.url(publicId, {
      ...base,
      flags: ['attachment'],
      sign_url: true,
    }),
    expiresAt: null,
  };
}

export async function verifyCloudinaryVideo(publicId) {
  assertCloudinaryConfigured();
  const resource = await cloudinary.api.resource(publicId, { resource_type: 'video' });
  return resource;
}
