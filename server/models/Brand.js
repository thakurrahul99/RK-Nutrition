import mongoose from 'mongoose';

/**
 * Normalizes a brand name for duplicate detection:
 * ignores case, whitespace, and punctuation.
 */
export function normalizeBrandKey(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const brandSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  normalizedKey: { type: String, required: true, unique: true, index: true },
  logo: { type: String, default: '', trim: true },
  isActive: { type: Boolean, default: true, index: true }
}, {
  timestamps: true
});

export const Brand = mongoose.models.Brand || mongoose.model('Brand', brandSchema);
export default Brand;
