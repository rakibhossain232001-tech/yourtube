import mongoose from 'mongoose';

const { Schema } = mongoose;

const videoSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: '', maxlength: 5000 },
    cloudinaryPublicId: { type: String, required: true, unique: true, index: true },
    secureUrl: { type: String, required: true },
    thumbnailUrl: { type: String, default: '' },
    durationSeconds: { type: Number, default: 0 },
    sizeBytes: { type: Number, default: 0 },
    format: { type: String, default: '' },
    language: { type: String, default: 'en' },
    tags: { type: [String], default: [] },

    planRequired: {
      type: String,
      enum: ['free', 'bronze', 'silver', 'gold'],
      default: 'free',
      index: true,
    },
    downloadable: { type: Boolean, default: true },
    status: { type: String, enum: ['processing', 'ready', 'removed'], default: 'ready' },
    views: { type: Number, default: 0 },
    likes: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

videoSchema.index({ createdAt: -1, status: 1 });
videoSchema.index({ title: 'text', description: 'text' });

export default mongoose.model('Video', videoSchema);
