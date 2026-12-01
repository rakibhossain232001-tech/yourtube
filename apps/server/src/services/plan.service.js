import User from '../models/User.js';

export const PLAN_IDS = ['free', 'bronze', 'silver', 'gold'];

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceINR: 0,
    dailyDownloads: 1,
    maxWatchMinutes: 30,
    unlocksPremiumVideos: false,
    adFree: false,
    watchParty: true,
    perks: ['1 download / day', '30 min watch time / video', 'Community comments'],
  },
  bronze: {
    id: 'bronze',
    name: 'Bronze',
    priceINR: 99,
    dailyDownloads: 3,
    maxWatchMinutes: 120,
    unlocksPremiumVideos: true,
    adFree: false,
    watchParty: true,
    perks: ['3 downloads / day', '2 hr watch time / video', 'Premium videos'],
  },
  silver: {
    id: 'silver',
    name: 'Silver',
    priceINR: 249,
    dailyDownloads: 10,
    maxWatchMinutes: 480,
    unlocksPremiumVideos: true,
    adFree: true,
    watchParty: true,
    perks: ['10 downloads / day', '8 hr watch time / video', 'Ad-free viewing'],
  },
  gold: {
    id: 'gold',
    name: 'Gold',
    priceINR: 599,
    dailyDownloads: 50,
    maxWatchMinutes: 0, // 0 = unlimited
    unlocksPremiumVideos: true,
    adFree: true,
    watchParty: true,
    perks: ['50 downloads / day', 'Unlimited watch time', 'Ad-free viewing', 'Priority support'],
  },
};

export const publicPlans = PLAN_IDS.map((id) => {
  const { id: planId, ...details } = PLANS[id];
  return { id: planId, ...details };
});

export function planRank(planId) {
  const index = PLAN_IDS.indexOf(planId);
  return index < 0 ? 0 : index;
}

export function isPlanActive(user) {
  if (!user || user.plan === 'free') return true;
  if (!user.planExpiresAt) return true;
  return new Date(user.planExpiresAt).getTime() > Date.now();
}

export function effectivePlanId(user) {
  return isPlanActive(user) ? user?.plan || 'free' : 'free';
}

export function effectivePlan(user) {
  return PLANS[effectivePlanId(user)];
}

export function canAccessVideo(user, video) {
  const required = video?.planRequired || 'free';
  if (required === 'free') return true;

  const viewerId = user?._id?.toString?.() || user?.id?.toString?.() || user?.toString?.();
  const ownerId = video?.uploadedBy?._id?.toString?.() || video?.uploadedBy?.toString?.();
  if (viewerId && ownerId && viewerId === ownerId) return true;
  if (['moderator', 'admin'].includes(user?.role)) return true;

  return planRank(effectivePlanId(user)) >= planRank(required);
}

export function dailyDownloadLimit(user) {
  return effectivePlan(user).dailyDownloads;
}

export function downloadUsageValue(user, dateKey) {
  const usage = user?.downloadUsage;
  if (!usage) return 0;
  if (typeof usage.get === 'function') return Number(usage.get(dateKey) || 0);
  return Number(usage[dateKey] || 0);
}

/**
 * Atomic quota consumption. The `$lt` guard + `$inc` makes concurrent requests
 * unable to exceed the plan limit.
 */
export async function consumeDownloadQuota(user, dateKey, session) {
  const limit = dailyDownloadLimit(user);
  const path = `downloadUsage.${dateKey}`;

  const updated = await User.findOneAndUpdate(
    {
      _id: user._id,
      $or: [{ [path]: { $lt: limit } }, { [path]: { $exists: false } }],
    },
    { $inc: { [path]: 1 } },
    { new: true, session },
  );

  if (!updated) {
    const error = new Error(`Daily download limit reached for your plan (${limit}/day)`);
    error.statusCode = 429;
    error.code = 'DOWNLOAD_LIMIT_REACHED';
    throw error;
  }

  const used = downloadUsageValue(updated, dateKey);
  if (user?.downloadUsage) {
    if (typeof user.downloadUsage.set === 'function') user.downloadUsage.set(dateKey, used);
    else user.downloadUsage[dateKey] = used;
  }
  user.plan = effectivePlanId(updated);

  return { used, limit, remaining: Math.max(limit - used, 0) };
}

export async function rollbackDownloadQuota(userId, dateKey, session) {
  const path = `downloadUsage.${dateKey}`;
  await User.updateOne(
    { _id: userId, [path]: { $gt: 0 } },
    { $inc: { [path]: -1 } },
    { session },
  );
}
