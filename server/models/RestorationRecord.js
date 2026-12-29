import mongoose from 'mongoose';

const restorationRecordSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    kind: {
      type: String,
      enum: ['INVENTORY', 'COUPON'],
      required: true,
      index: true
    },
    orderId: { type: String, required: true, index: true },
    productId: { type: String, default: null, index: true },
    variantId: { type: String, default: null },
    couponCode: { type: String, default: null, uppercase: true, trim: true },
    quantity: { type: Number, default: 0, min: 0 },
    attemptId: { type: String, default: '' },
    appliedAt: { type: Date, default: Date.now, index: true },
    prunedFromTargetAt: { type: Date, default: null, index: true }
  },
  { timestamps: true }
);

restorationRecordSchema.index({ kind: 1, prunedFromTargetAt: 1, appliedAt: 1 });

export const RestorationRecord =
  mongoose.models.RestorationRecord ||
  mongoose.model('RestorationRecord', restorationRecordSchema);

export default RestorationRecord;
