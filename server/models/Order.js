import mongoose from 'mongoose';

const orderItemPolicySnapshotSchema = new mongoose.Schema(
  {
    returnAvailable: { type: Boolean, default: false },
    refundAvailable: { type: Boolean, default: false },
    replacementAvailable: { type: Boolean, default: false },
    additionalDetails: { type: String, default: '', trim: true },
    capturedAt: { type: Date, default: null }
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema({
  productId: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  variant: { type: String, default: '', trim: true },
  variantId: { type: String, default: null, trim: true },
  flavour: { type: String, default: '', trim: true },
  sku: { type: String, default: '', uppercase: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
  total: { type: Number, required: true, min: 0 },
  parentStockDeducted: { type: Number, default: null },
  image: { type: String, default: '' },
  returnPolicySnapshot: {
    type: orderItemPolicySnapshotSchema,
    default: undefined
  }
});

const customerDetailsSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true },
  state: { type: String, default: '', trim: true },
  pincode: { type: String, required: true, trim: true }
});

const refundEntrySchema = new mongoose.Schema(
  {
    refundId: { type: String, required: true, trim: true },
    gatewayRefundId: { type: String, default: '', trim: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', uppercase: true },
    reason: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['PENDING', 'SUCCEEDED', 'FAILED'],
      default: 'PENDING'
    },
    idempotencyKey: { type: String, default: '', trim: true },
    initiatedBy: { type: String, default: '', trim: true },
    errorMessage: { type: String, default: '', trim: true },
    gatewayStatus: { type: String, default: '', trim: true },
    createdAt: { type: Date, default: Date.now },
    processedAt: { type: Date, default: null }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  orderNumber: { type: Number, unique: true, required: true, index: true },
  userId: { type: String, index: true, default: null },
  customer: customerDetailsSchema,
  items: [orderItemSchema],
  subtotal: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  couponCode: { type: String, default: null, trim: true },
  shippingFee: { type: Number, default: 0, min: 0 },
  codFee: { type: Number, default: 0, min: 0 },
  tax: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  paymentMethod: {
    type: String,
    enum: ['COD', 'UPI', 'CARD'],
    required: true,
    index: true
  },
  paymentStatus: {
    type: String,
    enum: ['PENDING', 'AUTHORIZED', 'PAID', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
    default: 'PENDING',
    index: true
  },
  orderStatus: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
    default: 'PENDING',
    index: true
  },
  tracking: {
    carrier: { type: String, default: '', trim: true },
    trackingNumber: { type: String, default: '', trim: true },
    shippedAt: { type: Date, default: null },
    estimatedDelivery: { type: String, default: '', trim: true }
  },
  paymentDetails: {
    gateway: { type: String, default: 'razorpay' },
    gatewayOrderId: { type: String, default: '', index: true },
    gatewayPaymentId: { type: String, default: '', index: true },
    signature: { type: String, default: '' },
    amountPaise: { type: Number, default: 0 },
    capturedAmountPaise: { type: Number, default: 0 },
    currency: { type: String, default: 'INR' },
    method: { type: String, default: '' },
    gatewayStatus: { type: String, default: '' },
    failureCode: { type: String, default: '' },
    failureReason: { type: String, default: '' },
    verifiedAt: { type: Date, default: null },
    createdAt: { type: Date, default: null }
  },
  refundedAmount: { type: Number, default: 0, min: 0 },
  refundStatus: {
    type: String,
    enum: ['NONE', 'PENDING', 'PARTIAL', 'FULL', 'FAILED'],
    default: 'NONE',
    index: true
  },
  refunds: { type: [refundEntrySchema], default: [] },
  needsManualRefund: { type: Boolean, default: false },
  inventoryDeducted: { type: Boolean, default: true },
  inventoryRestored: { type: Boolean, default: false },
  inventoryRestorationStatus: {
    type: String,
    enum: ['NONE', 'PENDING', 'RESTORING', 'RESTORED'],
    default: 'NONE',
    index: true
  },
  inventoryRestorationLeaseUntil: { type: Date, default: null, index: true },
  inventoryRestorationAttemptId: { type: String, default: '', trim: true },
  restoredItemKeys: { type: [String], default: [] },
  couponReleased: { type: Boolean, default: false },
  couponRestorationStatus: {
    type: String,
    enum: ['NONE', 'PENDING', 'RESTORING', 'RESTORED'],
    default: 'NONE',
    index: true
  },
  couponRestorationLeaseUntil: { type: Date, default: null, index: true },
  couponRestorationAttemptId: { type: String, default: '', trim: true },
  expiredAt: { type: Date, default: null },
  expiryReason: { type: String, default: '', trim: true },
  isDeleted: { type: Boolean, default: false, index: true },
  deletedAt: { type: Date, default: null },
  deletedBy: { type: String, default: '', trim: true },
  statusHistory: {
    type: [
      {
        status: { type: String, required: true },
        changedBy: { type: String, default: '' },
        reason: { type: String, default: '' },
        changedAt: { type: Date, default: Date.now }
      }
    ],
    default: []
  },
  cancelledAt: { type: Date, default: null },
  cancelledBy: { type: String, default: '', trim: true },
  notes: { type: String, default: '', trim: true }
}, {
  timestamps: true
});

export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
export default Order;
