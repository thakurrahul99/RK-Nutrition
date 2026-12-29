import mongoose from 'mongoose';

const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

// Auto-purge naturally expired JWT revocation entries
revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RevokedToken =
  mongoose.models.RevokedToken ||
  mongoose.model('RevokedToken', revokedTokenSchema);

export default RevokedToken;
