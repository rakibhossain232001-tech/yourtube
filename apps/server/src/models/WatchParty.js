import mongoose from 'mongoose';

const { Schema } = mongoose;

const watchPartySchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    inviteCode: { type: String, required: true, unique: true, index: true },
    recordingEnabled: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'ended'], default: 'active' },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export default mongoose.model('WatchParty', watchPartySchema);
