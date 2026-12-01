import mongoose from 'mongoose';

const { Schema } = mongoose;

const paymentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String, default: null, unique: true, sparse: true },
    signature: { type: String, default: '' },
    fulfilledAt: { type: Date, default: null },
    planExpiresAt: { type: Date, default: null },
    plan: { type: String, enum: ['bronze', 'silver', 'gold'], required: true },
    amount: { type: Number, required: true }, // INR, not paise
    currency: { type: String, default: 'INR' },
    receipt: { type: String, required: true },
    invoiceNumber: { type: String, default: null, unique: true, sparse: true },
    status: {
      type: String,
      enum: ['created', 'authorized', 'captured', 'failed', 'refunded'],
      default: 'created',
      index: true,
    },
    emailSent: { type: Boolean, default: false },
    raw: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

paymentSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Payment', paymentSchema);
