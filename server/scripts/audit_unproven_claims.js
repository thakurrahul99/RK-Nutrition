/**
 * Dry-run audit script for unproven claims in existing MongoDB Product records.
 * READ-ONLY: NEVER modifies the database. Run manually against a staging or target URI.
 *
 * Usage:
 *   MONGODB_URI="<uri>" node server/scripts/audit_unproven_claims.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Product from '../models/Product.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const CLAIM_PATTERNS = [
  { label: 'Creapure', regex: /creapure/i },
  { label: 'certified allergen-free', regex: /certified\s+allergen[\s-]free/i },
  { label: 'lab-tested', regex: /lab[\s-]tested/i },
  { label: 'tamper-evident', regex: /tamper[\s-]evident/i }
];

const FIELDS = ['name', 'shortDescription', 'fullDescription', 'description', 'ingredients', 'allergenInfo', 'seoTitle', 'seoDescription'];

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set.');
    process.exit(1);
  }
  await mongoose.connect(uri);
  try {
    const products = await Product.find({}, FIELDS.reduce((acc, f) => ({ ...acc, [f]: 1 }), { id: 1, slug: 1 })).lean();
    let matches = 0;
    for (const p of products) {
      for (const field of FIELDS) {
        const val = typeof p[field] === 'string' ? p[field] : '';
        for (const pat of CLAIM_PATTERNS) {
          if (pat.regex.test(val)) {
            matches += 1;
            console.log(`[DRY-RUN] product=${p.id || p.slug} field=${field} claim="${pat.label}"`);
          }
        }
      }
    }
    console.log(`\nDRY-RUN COMPLETE: ${products.length} products scanned, ${matches} matching claim(s) found. No writes performed.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Audit script failed:', err.message);
  process.exit(1);
});
