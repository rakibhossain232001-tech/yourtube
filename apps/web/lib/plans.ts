import type { Plan } from './types';

// Used only as an instant fallback; the server remains the source of truth.
export const FALLBACK_PLANS: Plan[] = [
  {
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
  {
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
  {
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
  {
    id: 'gold',
    name: 'Gold',
    priceINR: 599,
    dailyDownloads: 50,
    maxWatchMinutes: 0,
    unlocksPremiumVideos: true,
    adFree: true,
    watchParty: true,
    perks: ['50 downloads / day', 'Unlimited watch time', 'Ad-free viewing', 'Priority support'],
  },
];

export function formatDuration(seconds = 0) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function formatRelativeTime(iso: string) {
  const delta = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
