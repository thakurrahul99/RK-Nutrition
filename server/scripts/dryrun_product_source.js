/**
 * READ-ONLY DRY-RUN SCRIPT: Classifies existing products into "own" vs "third_party".
 * NEVER writes to MongoDB. Run manually to review before any migration.
 *
 * Usage:
 *   MONGODB_URI="<uri>" node server/scripts/dryrun_product_source.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Product from '../models/Product.js';
import { normalizeBrandKey } from '../models/Brand.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const RK_KEY = normalizeBrandKey('RK Nutrition');

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set.');
    process.exit(1);
  }
  await mongoose.connect(uri);
  try {
    const products = await Product.find({}, { id: 1, slug: 1, name: 1, brand: 1, productSource: 1, status: 1 }).lean();
    const ownList = [];
    const thirdPartyList = [];

    for (const p of products) {
      const brandKey = normalizeBrandKey(p.brand || '');
      const isRkOrEmpty = !brandKey || brandKey === RK_KEY;
      if (isRkOrEmpty) {
        ownList.push(p);
      } else {
        thirdPartyList.push(p);
      }
    }

    console.log(`\n=== DRY-RUN: ${products.length} total product(s) scanned (NO writes performed) ===\n`);
    console.log(`-> Will stay/set "own" (${ownList.length}):`);
    ownList.forEach((p) => console.log(`   - ${p.id || p.slug} | ${p.name} | brand="${p.brand || '(empty)'}" | status=${p.status}`));

    console.log(`\n-> Would become "third_party" (${thirdPartyList.length}):`);
    thirdPartyList.forEach((p) => console.log(`   - ${p.id || p.slug} | ${p.name} | brand="${p.brand}" | status=${p.status}`));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Dry-run failed:', err.message);
  process.exit(1);
});
