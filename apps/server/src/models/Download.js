import mongoose from 'mongoose';

const { Schema } = mongoose;

const downloadSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    istDate: { type: String, required: true, index: true },
    planAtDownload: { type: String, required: true },
    videoSnapshot: {
      title: String,
      cloudinaryPublicId: String,
      thumbnailUrl: String,
      durationSeconds: Number,
      format: String,
    },
    downloadUrl: { type: String, required: true },
    urlExpiresAt: { type: Date, default: null },
    source: { type: String, default: 'cloudinary' },
    ipHash: { type: String, default: '' },
    deviceHash: { type: String, default: '' },
  },
  { timestamps: true },
);

// A user cannot burn two quota units on the same video on the same IST day.
downloadSchema.index({ userId: 1, videoId: 1, istDate: 1 }, { unique: true });
downloadSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Download', downloadSchema);
