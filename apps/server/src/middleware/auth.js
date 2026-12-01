import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { verifyFirebaseToken } from '../config/firebase.js';
import User from '../models/User.js';
import { istDateKey, themeForIstLogin } from '../utils/time.js';

async function resolveUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return null;

  const decoded = await verifyFirebaseToken(token).catch(() => {
    throw ApiError.unauthorized('Invalid or expired Firebase ID token');
  });

  const now = new Date();
  const user = await User.findOneAndUpdate(
    { firebaseUid: decoded.uid },
    {
      $set: {
        email: (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase(),
        displayName: decoded.name || decoded.email?.split('@')[0] || 'YourTube User',
        photoURL: decoded.picture || '',
        phone: decoded.phone_number || '',
        lastLoginAt: now,
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

  // Theme is derived from IST login time only while the user is in "auto" mode.
  const today = istDateKey(now);
  if (user.themeMode === 'auto' && user.lastThemeEvalDate !== today) {
    user.theme = themeForIstLogin(now);
    user.lastThemeEvalDate = today;
    await user.save();
  }

  req.firebaseUser = decoded;
  req.user = user;
  req.idToken = token;
  return user;
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const user = await resolveUser(req);
  if (!user) throw ApiError.unauthorized('Bearer Firebase ID token is required');
  next();
});

export const optionalAuthenticate = asyncHandler(async (req, _res, next) => {
  await resolveUser(req);
  next();
});

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('This action requires elevated privileges', 'INSUFFICIENT_ROLE'));
    }
    return next();
  };
}
