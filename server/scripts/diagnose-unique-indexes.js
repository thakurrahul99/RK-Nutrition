/**
 * RK Nutrition — Read-Only Unique Index Duplicate Diagnostic
 *
 * Strictly READ-ONLY: executes aggregation queries to detect any existing duplicate
 * values that would block critical unique index creation on startup.
 * Never deletes, modifies, or repairs database documents.
 *
 * Usage:
 *   MONGODB_URI=<uri> node server/scripts/diagnose-unique-indexes.js
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const UNIQUE_CHECKS = [
  { collection: 'carts', label: 'Cart.userId', key: '$userId', ignoreNull: false },
  { collection: 'coupons', label: 'Coupon.id', key: '$id', ignoreNull: true },
  { collection: 'coupons', label: 'Coupon.code', key: '$code', ignoreNull: false },
  { collection: 'orders', label: 'Order.id', key: '$id', ignoreNull: true },
  { collection: 'orders', label: 'Order.orderNumber', key: '$orderNumber', ignoreNull: false },
  { collection: 'reviews', label: 'Review.id (sparse)', key: '$id', ignoreNull: true },
  { collection: 'revokedtokens', label: 'RevokedToken.jti', key: '$jti', ignoreNull: false },
  { collection: 'webhookevents', label: 'WebhookEvent.eventId', key: '$eventId', ignoreNull: false },
  { collection: 'restorationrecords', label: 'RestorationRecord.key', key: '$key', ignoreNull: false },
  {
    collection: 'idempotencyrecords',
    label: 'IdempotencyRecord(scope,userId,key)',
    key: { scope: '$scope', userId: '$userId', key: '$key' },
    ignoreNull: false
  }
];

async function runDiagnostic() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Error: MONGODB_URI environment variable is required.');
    process.exit(1);
  }

  await mongoose.connect(uri, { dbName: 'rk_nutrition', readPreference: 'secondaryPreferred' });
  const db = mongoose.connection.db;
  let totalConflicts = 0;

  try {
    console.log('\n[Read-Only Diagnostic] Checking unique index compatibility on rk_nutrition...\n');
    for (const check of UNIQUE_CHECKS) {
      const pipeline = [];
      if (check.ignoreNull) {
        const fieldName = typeof check.key === 'string' ? check.key.slice(1) : null;
        if (fieldName) {
          pipeline.push({ $match: { [fieldName]: { $exists: true, $ne: null } } });
        }
      }
      pipeline.push(
        { $group: { _id: check.key, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 20 }
      );

      const duplicates = await db.collection(check.collection).aggregate(pipeline).toArray();
      if (duplicates.length > 0) {
        totalConflicts += duplicates.length;
        console.log(`  [CONFLICT] ${check.label}: ${duplicates.length} duplicate group(s) detected.`);
      } else {
        console.log(`  [OK]       ${check.label}: no duplicates found.`);
      }
    }

    console.log(
      totalConflicts > 0
        ? `\nDiagnostic complete: ${totalConflicts} duplicate group(s) must be resolved manually before enforcing unique indexes.\n`
        : '\nDiagnostic complete: all checked unique constraints are clean.\n'
    );
    process.exitCode = totalConflicts > 0 ? 2 : 0;
  } finally {
    await mongoose.disconnect();
  }
}

runDiagnostic().catch((err) => {
  console.error('Diagnostic failed:', err.message);
  process.exit(1);
});
