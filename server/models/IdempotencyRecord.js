import mongoose from 'mongoose';

const idempotencyRecordSchema = new mongoose.Schema(
  {
    scope: { type: String, required: true, trim: true },
    userId: { type: String, required: true, default: 'anon', trim: true },
    key: { type: String, required: true, trim: true },
    requestHash: { type: String, required: true },
    status: {
      type: String,
      enum: ['PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PROCESSING',
      index: true
    },
    httpStatus: { type: Number, default: null },
    responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
    resourceId: { type: String, default: null, index: true },
    errorMessage: { type: String, default: '' },
    lockExpiresAt: { type: Date, required: true },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 }
    }
  },
  {
    timestamps: true
  }
);

// Enforce database-level uniqueness per operation scope, actor, and idempotency key
idempotencyRecordSchema.index({ scope: 1, userId: 1, key: 1 }, { unique: true });

export const IdempotencyRecord =
  mongoose.models.IdempotencyRecord ||
  mongoose.model('IdempotencyRecord', idempotencyRecordSchema);

export default IdempotencyRecord;
