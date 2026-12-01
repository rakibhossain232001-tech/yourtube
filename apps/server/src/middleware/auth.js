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
  const email = (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase();
  let user = await User.findOne({ firebaseUid: decoded.uid });

  if (!user) {
    try {
      user = await User.create({
        firebaseUid: decoded.uid,
        email,
        displayName: decoded.name || decoded.email?.split('@')[0] || 'YourTube User',
        photoURL: decoded.picture || '',
        phone: decoded.phone_number || '',
        lastLoginAt: now,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // Two sign-ins can race for the same Firebase UID; otherwise the email
      // belongs to a different identity and must not be silently reassigned.
      user = await User.findOne({ firebaseUid: decoded.uid });
      if (!user) {
        throw ApiError.conflict('This sign-in email is already registered to another account');
      }
    }
  } else {
    const update = { $set: { lastLoginAt: now } };
    // Keep operator/private-theme settings intact; only fill missing identity fields.
    if (!user.email) update.$set.email = email;
    if (!user.displayName) update.$set.displayName = decoded.name || decoded.email?.split('@')[0] || 'YourTube User';
    if (!user.photoURL && decoded.picture) update.$set.photoURL = decoded.picture;
    if (!user.phone && decoded.phone_number) update.$set.phone = decoded.phone_number;
    user = await User.findByIdAndUpdate(user._id, update, { new: true });
  }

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
  try {
    await resolveUser(req);
  } catch {
    // A stale/invalid token must never prevent anonymous public browsing.
    req.user = null;
    req.firebaseUser = null;
    req.idToken = null;
  }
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
