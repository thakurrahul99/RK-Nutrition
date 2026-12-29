/**
 * RK Nutrition — Multi-Brand Product Support Regression Suite
 * Verifies reusing the existing Product.brand field across create, edit, duplicate,
 * legacy fallback, search, brand+category filtering, visibility rules, and cart/order authority.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });
dotenv.config();
process.env.NODE_ENV = 'test';

import http from 'http';
import assert from 'assert';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './helpers/testDb.js';
import { connectDb, Product } from '../config/db.js';
import app from '../index.js';

const PORT = 5564;
const BASE_URL = `http://127.0.0.1:${PORT}/api`;
let server = null;
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${name}`);
  } catch (err) {
    failed++;
    console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${name}`);
    console.error('    Details:', err.stack || err.message || err);
  }
}

async function req(endpoint, options = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function runSuite() {
  console.log('\n==============================================================');
  console.log('  RK NUTRITION — MULTI-BRAND PRODUCT SUPPORT SUITE');
  console.log('==============================================================\n');

  await connectIsolatedTestDb();
  await connectDb();
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  const adminLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.CLIENT_ADMIN_EMAIL || 'storeowner@rknutrition.com',
      password: process.env.CLIENT_ADMIN_PASSWORD || 'StoreOwner@2026!',
      requestedPortal: 'CLIENT_ADMIN'
    })
  });
  assert.strictEqual(adminLogin.status, 200);
  const adminToken = adminLogin.body.token;

  const custRes = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Brand Buyer',
      email: `brand_buyer_${Date.now()}@test.local`,
      password: 'TestPassword@123',
      phone: '9876599999'
    })
  });
  assert.strictEqual(custRes.status, 201);
  const custToken = custRes.body.token;

  let defaultProd = null;
  let myFitnessProd = null;
  let draftBrandProd = null;

  try {
    await test('1. New product without brand defaults to RK Nutrition', async () => {
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Default Brand Test Whey',
          slug: `mb-default-${Date.now()}`,
          category: 'protein',
          price: 2500,
          stock: 15,
          status: 'published'
        })
      });
      assert.strictEqual(r.status, 201);
      assert.strictEqual(r.body.product.brand, 'RK Nutrition');
      defaultProd = r.body.product;
    });

    await test('2. Admin can create published product with another brand (MyFitness)', async () => {
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'MyFitness Chocolate Peanut Butter',
          slug: `mb-myfitness-${Date.now()}`,
          brand: '  MyFitness  ',
          category: 'protein',
          price: 649,
          stock: 25,
          status: 'published'
        })
      });
      assert.strictEqual(r.status, 201);
      assert.strictEqual(r.body.product.brand, 'MyFitness');
      myFitnessProd = r.body.product;
    });

    await test('3. Admin can edit brand & unrelated edits preserve existing brand', async () => {
      const editUnrelated = await req(`/products/${myFitnessProd.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ price: 699 })
      });
      assert.strictEqual(editUnrelated.status, 200);
      assert.strictEqual(editUnrelated.body.product.brand, 'MyFitness');
      assert.strictEqual(editUnrelated.body.product.price, 699);

      const editBrand = await req(`/products/${myFitnessProd.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: 'MuscleBlaze' })
      });
      assert.strictEqual(editBrand.status, 200);
      assert.strictEqual(editBrand.body.product.brand, 'MuscleBlaze');

      const restoreBrand = await req(`/products/${myFitnessProd.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: 'MyFitness' })
      });
      assert.strictEqual(restoreBrand.status, 200);
      assert.strictEqual(restoreBrand.body.product.brand, 'MyFitness');
    });

    await test('4. Whitespace-only brand falls back safely to RK Nutrition', async () => {
      const r = await req(`/products/${defaultProd.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: '   ' })
      });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.body.product.brand, 'RK Nutrition');
    });

    await test('5. Legacy product without stored brand returns RK Nutrition fallback', async () => {
      const legacyId = `mb-legacy-${Date.now()}`;
      await Product.collection.insertOne({
        id: legacyId,
        name: 'Legacy No Brand Creatine',
        slug: legacyId,
        sku: `RK-CRE-LEG-${Date.now().toString().slice(-4)}`,
        category: 'creatine',
        price: 999,
        stock: 10,
        status: 'published',
        visibility: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      const listRes = await req(`/products?search=${encodeURIComponent('Legacy No Brand')}`);
      assert.strictEqual(listRes.status, 200);
      const found = listRes.body.products.find((p) => p.id === legacyId);
      assert(found && found.brand === 'RK Nutrition');

      const detailRes = await req(`/products/${legacyId}`);
      assert.strictEqual(detailRes.status, 200);
      assert.strictEqual(detailRes.body.product.brand, 'RK Nutrition');
    });

    await test('6. Product duplication preserves original brand', async () => {
      const dupRes = await req(`/products/${myFitnessProd.id}/duplicate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(dupRes.status, 201);
      assert.strictEqual(dupRes.body.product.brand, 'MyFitness');
      assert.strictEqual(dupRes.body.product.status, 'draft');
    });

    await test('7. Public & admin search match brand names; brand + category filter work together', async () => {
      const pubSearch = await req('/products?search=myfitness');
      assert.strictEqual(pubSearch.status, 200);
      assert(pubSearch.body.products.some((p) => p.id === myFitnessProd.id));

      const adminSearch = await req('/products?search=myfitness', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(adminSearch.status, 200);
      assert(adminSearch.body.products.length >= 2); // original + draft copy

      const combined = await req('/products?category=protein&brand=MyFitness');
      assert.strictEqual(combined.status, 200);
      assert.strictEqual(combined.body.products.every((p) => p.brand === 'MyFitness' && p.category === 'protein'), true);
      assert(combined.body.products.some((p) => p.id === myFitnessProd.id));
    });

    await test('8. Draft and archived brand products remain hidden from public visitors', async () => {
      const dRes = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Optimum Nutrition Hidden Gold',
          slug: `mb-on-draft-${Date.now()}`,
          brand: 'Optimum Nutrition',
          category: 'protein',
          price: 4999,
          stock: 10,
          status: 'draft'
        })
      });
      assert.strictEqual(dRes.status, 201);
      draftBrandProd = dRes.body.product;

      const pub = await req('/products?brand=Optimum%20Nutrition');
      assert.strictEqual(pub.status, 200);
      assert.strictEqual(pub.body.products.some((p) => p.id === draftBrandProd.id), false);
    });

    await test('9. Multi-brand product works with authoritative cart validation & COD order', async () => {
      const val = await req('/cart/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          items: [{ productId: myFitnessProd.id, quantity: 2, price: 1 }]
        })
      });
      assert.strictEqual(val.status, 200);
      assert.strictEqual(val.body.subtotal, 699 * 2);

      const ord = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `mb-ord-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'Brand Buyer', email: 'brand_buyer@test.local', phone: '9876599999', address: '12 Main St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: myFitnessProd.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ord.status, 201);
      assert.strictEqual(ord.body.order.subtotal, 699);
    });

    await test('10. Non-string brand rejected (400); special chars near 80-char boundary never truncate HTML entities', async () => {
      for (const badBrand of [12345, { name: 'MyFitness' }, ['MyFitness'], true, null]) {
        const postBad = await req('/products', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            name: 'Invalid Brand Product',
            slug: `mb-bad-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            brand: badBrand,
            category: 'protein',
            price: 1000,
            stock: 5
          })
        });
        assert.strictEqual(postBad.status, 400, `Expected 400 for POST brand=${JSON.stringify(badBrand)}`);

        const putBad = await req(`/products/${myFitnessProd.id}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ brand: badBrand })
        });
        assert.strictEqual(putBad.status, 400, `Expected 400 for PUT brand=${JSON.stringify(badBrand)}`);
      }

      // Raw brand with &, <, > right at char 78-80 boundary
      const boundaryBrand = `${'A'.repeat(77)}&<>EXTRA`;
      const edgeRes = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Boundary Special Char Brand',
          slug: `mb-edge-${Date.now()}`,
          brand: boundaryBrand,
          category: 'protein',
          price: 1200,
          stock: 5,
          status: 'draft'
        })
      });
      assert.strictEqual(edgeRes.status, 201);
      const savedBrand = edgeRes.body.product.brand;
      // Truncated before escaping: 77 'A's + '&<>' -> no partial HTML entities like '&am', '&l', '&g'
      assert.strictEqual(/&[a-z]+$/i.test(savedBrand) && !/&(amp|lt|gt|quot|#39);$/.test(savedBrand), false, `Truncated HTML entity found: ${savedBrand}`);
      assert.strictEqual(savedBrand.includes('EXTRA'), false);

      // Empty string falls back to RK Nutrition on create
      const emptyRes = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Empty Brand Fallback Whey',
          slug: `mb-empty-${Date.now()}`,
          brand: '   ',
          category: 'protein',
          price: 1100,
          stock: 5,
          status: 'draft'
        })
      });
      assert.strictEqual(emptyRes.status, 201);
      assert.strictEqual(emptyRes.body.product.brand, 'RK Nutrition');

      // Confirm myFitnessProd brand remained untouched by rejected PUT attempts
      const checkUnchanged = await req(`/products/${myFitnessProd.id}`);
      assert.strictEqual(checkUnchanged.status, 200);
      assert.strictEqual(checkUnchanged.body.product.brand, 'MyFitness');
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectIsolatedTestDb();
  }

  console.log('\n==============================================================');
  console.log(`  MULTI-BRAND RESULTS: ${passed} passed, ${failed} failed`);
  console.log('==============================================================\n');
  if (failed > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
