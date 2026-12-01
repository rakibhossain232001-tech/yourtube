import mongoose from 'mongoose';

const { Schema } = mongoose;

const reportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    commentId: { type: Schema.Types.ObjectId, ref: 'Comment', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true },
    reason: {
      type: String,
      enum: ['abusive', 'spam', 'misinformation', 'harassment', 'other'],
      required: true,
    },
    details: { type: String, default: '', maxlength: 500 },
    status: {
      type: String,
      enum: ['open', 'reviewing', 'resolved', 'dismissed'],
      default: 'open',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    moderationNote: { type: String, default: '' },
  },
  { timestamps: true },
);

reportSchema.index({ reporterId: 1, commentId: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('Report', reportSchema);
