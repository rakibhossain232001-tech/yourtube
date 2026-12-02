import { cloudinary, assertCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';

export function buildDownloadUrl(video) {
  assertCloudinaryConfigured();

  const publicId = video.cloudinaryPublicId;
  const base = {
    resource_type: 'video',
    type: 'upload',
    secure: true,
  };

  // Cloudinary auth tokens are signed with the hex "Auth token key" from
  // Console > Settings > Security, NOT the API key and NOT a self-chosen
  // secret. Only use it when a valid hex key is configured; otherwise fall back
  // to a signed attachment URL that works on any account.
  const authTokenKey = (env.CLOUDINARY_AUTH_TOKEN_SECRET || '').trim();
  const hasAuthTokenKey = authTokenKey.length % 2 === 0 && /^[0-9a-f]+$/i.test(authTokenKey);

  if (hasAuthTokenKey) {
    return {
      url: cloudinary.url(publicId, {
        ...base,
        flags: ['attachment'],
        sign_url: true,
        auth_token: {
          key: authTokenKey,
          start_time: Math.floor(Date.now() / 1000),
          duration: env.CLOUDINARY_DOWNLOAD_TOKEN_TTL,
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
