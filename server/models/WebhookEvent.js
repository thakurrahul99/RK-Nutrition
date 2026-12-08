import mongoose from 'mongoose';

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, index: true, trim: true },
    event: { type: String, required: true, trim: true },
    entityId: { type: String, default: '', trim: true, index: true },
    orderId: { type: String, default: '', trim: true, index: true },
    status: {
      type: String,
      enum: ['PROCESSING', 'PROCESSED', 'FAILED'],
      default: 'PROCESSING',
      index: true
    },
    processedAt: { type: Date, default: null },
    attempts: { type: Number, default: 1 },
    errorMessage: { type: String, default: '' },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 }
    }
  },
  { timestamps: true }
);

export const WebhookEvent =
  mongoose.models.WebhookEvent || mongoose.model('WebhookEvent', webhookEventSchema);

export default WebhookEvent;
