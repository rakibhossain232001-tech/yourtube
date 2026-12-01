import mongoose from 'mongoose';

const { Schema } = mongoose;

const otpChallengeSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    channel: { type: String, enum: ['email', 'sms'], required: true },
    target: { type: String, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    resendCount: { type: Number, default: 0 },
    context: {
      city: String,
      state: String,
      country: String,
      deviceHash: String,
      deviceLabel: String,
      ipHash: String,
    },
    ipHash: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// MongoDB removes expired challenges automatically.
otpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpChallengeSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('OtpChallenge', otpChallengeSchema);
