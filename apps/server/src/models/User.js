import mongoose from 'mongoose';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    firebaseUid: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, sparse: true, lowercase: true },
    displayName: { type: String, default: '' },
    photoURL: { type: String, default: '' },
    phone: { type: String, default: '' },

    role: { type: String, enum: ['user', 'moderator', 'admin'], default: 'user', index: true },
    plan: { type: String, enum: ['free', 'bronze', 'silver', 'gold'], default: 'free', index: true },
    planExpiresAt: { type: Date, default: null },

    theme: { type: String, enum: ['light', 'dark'], default: 'dark' },
    themeMode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
    lastThemeEvalDate: { type: String, default: '' },
    locationVisibility: { type: String, enum: ['off', 'region', 'city'], default: 'off' },

    lastLoginAt: { type: Date, default: null },
    lastLoginContext: {
      city: String,
      state: String,
      country: String,
      deviceHash: String,
      ipHash: String,
    },
    trustedCities: { type: [String], default: [] },
    trustedStates: { type: [String], default: [] },
    trustedDevices: { type: [String], default: [] },

    // { "2026-12-01": 3 } — key is an IST calendar date.
    downloadUsage: { type: Map, of: Number, default: () => new Map() },
    watchHistory: {
      type: [
        {
          videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true },
          watchedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    likedVideos: { type: [Schema.Types.ObjectId], ref: 'Video', default: [] },
  },
  { timestamps: true, toJSON: { flattenMaps: true } },
);

userSchema.index({ createdAt: -1 });
userSchema.index({ 'watchHistory.watchedAt': -1 });

export default mongoose.model('User', userSchema);
