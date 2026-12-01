export type PlanId = 'free' | 'bronze' | 'silver' | 'gold';
export type ThemeName = 'light' | 'dark';

export interface User {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  photoURL: string;
  phone: string;
  role: 'user' | 'moderator' | 'admin';
  plan: PlanId;
  planExpiresAt: string | null;
  theme: ThemeName;
  themeMode: 'auto' | 'manual';
  locationVisibility: 'off' | 'region' | 'city';
  lastLoginAt: string | null;
  lastLoginContext: { city: string; state: string; country: string };
  downloadUsage: Record<string, number>;
  downloadsToday: number;
  createdAt: string;
}

export interface Video {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  secureUrl: string;
  durationSeconds: number;
  format: string;
  language: string;
  tags: string[];
  planRequired: PlanId;
  downloadable: boolean;
  views: number;
  likes: number;
  liked: boolean;
  isOwner: boolean;
  uploadedBy: string;
  ownerName: string;
  ownerAvatar: string;
  createdAt: string;
  canAccess?: boolean;
  accessDeniedReason?: string;
}

export interface PlayerSyncEvent {
  type: 'play' | 'pause' | 'seek';
  time: number;
  seq: number;
  by?: string;
}

export interface CommentItem {
  id: string;
  videoId: string;
  parentId: string | null;
  author: { username: string; avatarUrl: string };
  text: string;
  language: string;
  translatedText: string | null;
  translationUnavailable: boolean;
  location: string;
  likes: number;
  dislikes: number;
  liked: boolean;
  disliked: boolean;
  reported: boolean;
  status: 'visible' | 'flagged';
  createdAt: string;
}

export interface DownloadItem {
  id: string;
  videoId: string;
  title: string;
  thumbnailUrl: string;
  durationSeconds: number;
  format: string;
  istDate: string;
  planAtDownload: PlanId;
  downloadUrl: string;
  urlExpiresAt: string | null;
  createdAt: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  priceINR: number;
  dailyDownloads: number;
  maxWatchMinutes: number;
  unlocksPremiumVideos: boolean;
  adFree: boolean;
  watchParty: boolean;
  perks: string[];
}

export interface OtpChallenge {
  challengeId: string;
  channel: 'email' | 'sms';
  target: string;
  expiresAt: string;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: {
    challengeId?: string;
    channel?: 'email' | 'sms';
    target?: string;
    expiresAt?: string;
    requiredPlan?: PlanId;
    [key: string]: unknown;
  };
}
