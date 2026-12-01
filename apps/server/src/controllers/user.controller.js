import { asyncHandler } from '../utils/asyncHandler.js';
import { success } from '../utils/apiResponse.js';
import { serializeUser } from '../utils/serialize.js';
import { themeForIstLogin, istDateKey } from '../utils/time.js';
import { publicPlans } from '../services/plan.service.js';

export const getProfile = asyncHandler(async (req, res) => {
  return success(res, { user: serializeUser(req.user) }, 'Profile loaded');
});

export const updateTheme = asyncHandler(async (req, res) => {
  const { theme, mode } = req.body;
  const nextMode = mode || req.user.themeMode;

  if (nextMode === 'manual') {
    if (!theme) {
      req.user.themeMode = 'manual';
    } else {
      req.user.theme = theme;
      req.user.themeMode = 'manual';
    }
  } else {
    req.user.themeMode = 'auto';
    req.user.theme = themeForIstLogin(new Date());
    req.user.lastThemeEvalDate = istDateKey(new Date());
  }

  await req.user.save();
  return success(res, { user: serializeUser(req.user) }, 'Theme preference saved');
});

export const updatePrivacy = asyncHandler(async (req, res) => {
  req.user.locationVisibility = req.body.locationVisibility;
  await req.user.save();
  return success(res, { user: serializeUser(req.user) }, 'Location privacy updated');
});

export const getPublicPlans = asyncHandler(async (_req, res) => {
  return success(res, { plans: publicPlans }, 'Plans loaded');
});
