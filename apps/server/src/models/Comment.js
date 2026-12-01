import mongoose from 'mongoose';

const { Schema } = mongoose;

const reportSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: {
      type: String,
      enum: ['abusive', 'spam', 'misinformation', 'harassment', 'other'],
      default: 'other',
    },
    details: { type: String, default: '', maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const commentSchema = new Schema(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },

    author: {
      firebaseUid: { type: String, required: true },
      username: { type: String, required: true },
      avatarUrl: { type: String, default: '' },
    },
    text: { type: String, required: true, maxlength: 2000 },
    language: { type: String, default: 'en' },
    translations: { type: Map, of: String, default: () => new Map() },

    // Private server-side details. Projection to clients respects locationVisibility.
    location: {
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      country: { type: String, default: '' },
    },
    locationVisibility: { type: String, enum: ['off', 'region', 'city'], default: 'off' },

    likes: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    dislikes: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    reports: { type: [reportSchema], default: [] },

    status: {
      type: String,
      enum: ['visible', 'flagged', 'hidden', 'deleted'],
      default: 'visible',
      index: true,
    },
    moderationFlags: { type: [String], default: [] },
  },
  { timestamps: true, toJSON: { flattenMaps: true } },
);

commentSchema.index({ videoId: 1, createdAt: -1 });
commentSchema.index({ status: 1, 'reports.createdAt': -1 });

export default mongoose.model('Comment', commentSchema);
