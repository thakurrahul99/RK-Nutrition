import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
  id: { type: String, unique: true, sparse: true, index: true },
  productId: { type: String, required: true, index: true },
  userId: { type: String, default: null, index: true },
  userName: { type: String, required: true, trim: true, maxlength: 80 },
  userEmail: { type: String, default: '', lowercase: true, trim: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  title: { type: String, default: '', trim: true, maxlength: 140 },
  comment: { type: String, required: true, trim: true, maxlength: 2000 },
  isVerifiedPurchase: { type: Boolean, default: false },
  status: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved', index: true }
}, { timestamps: true });

reviewSchema.index({ productId: 1, userId: 1 });

export const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);
export default Review;
