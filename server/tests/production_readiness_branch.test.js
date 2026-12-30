/**
 * RK Nutrition — Production Readiness Branch Regression Suite
 * Covers items 1, 2, 3, 5, 6, 8, 9, 10, and 21 from the production readiness audit.
 */
import fs from 'fs';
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
import { connectDb, Product, Review, StoreSettings } from '../config/db.js';
import app from '../index.js';

const PORT = 5566;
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
  console.log('  RK NUTRITION — PRODUCTION READINESS FIX REGRESSION SUITE');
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

  const superLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.SUPER_ADMIN_EMAIL || 'developer@rknutrition.com',
      password: process.env.SUPER_ADMIN_PASSWORD || 'DevSuperAdmin@2026!',
      requestedPortal: 'SUPER_ADMIN'
    })
  });
  assert.strictEqual(superLogin.status, 200);
  const superToken = superLogin.body.token;

  const custRes = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Audit Tester',
      email: `audit_${Date.now()}@test.local`,
      password: 'ValidPassword123',
      phone: '9876500001'
    })
  });
  assert.strictEqual(custRes.status, 201);
  const custToken = custRes.body.token;

  try {
    await test('Item 1: Product with variants rejects order/cart without valid variant; no-variant product works', async () => {
      const varProd = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Variant Required Whey',
          slug: `pr-var-${Date.now()}`,
          category: 'protein',
          price: 2000,
          stock: 10,
          status: 'published',
          variants: [{ id: 'v-1', flavour: 'Chocolate', size: '1 KG', price: 2000, stock: 10 }]
        })
      });
      assert.strictEqual(varProd.status, 201);

      const cartMissingVar = await req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ productId: varProd.body.product.id, quantity: 1 })
      });
      assert.strictEqual(cartMissingVar.status, 400);

      const orderMissingVar = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-mv-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: varProd.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(orderMissingVar.status, 400);

      const noVarProd = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Simple Creatine No Variant',
          slug: `pr-novar-${Date.now()}`,
          category: 'creatine',
          price: 900,
          stock: 10,
          status: 'published',
          variants: []
        })
      });
      assert.strictEqual(noVarProd.status, 201);

      const orderNoVar = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-nv-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: noVarProd.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(orderNoVar.status, 201);
    });

    await test('Item 2: Coming-soon product is blocked in cart and order APIs', async () => {
      const csProd = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Coming Soon Peanut Butter',
          slug: `pr-cs-${Date.now()}`,
          category: 'peanut-butter',
          price: 599,
          stock: 10,
          availability: 'coming-soon',
          status: 'published'
        })
      });
      assert.strictEqual(csProd.status, 201);

      const addCart = await req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ productId: csProd.body.product.id, quantity: 1 })
      });
      assert.strictEqual(addCart.status, 400);

      const updCart = await req('/cart/update', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ productId: csProd.body.product.id, quantity: 2 })
      });
      assert.strictEqual(updCart.status, 400);

      const syncCart = await req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-cs-sync-${Date.now()}` },
        body: JSON.stringify({ mode: 'replace', items: [{ productId: csProd.body.product.id, quantity: 1 }] })
      });
      assert.strictEqual(syncCart.status, 200);
      assert.strictEqual(syncCart.body.cart.items.length, 0, 'coming-soon product must not enter cart via /cart/sync');

      const ord = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-cs-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: csProd.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ord.status, 400);
    });

    await test('Item 3: COD_ONLY and PREPAID_ONLY payment rules enforced on server', async () => {
      const codOnly = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'COD Only Item',
          slug: `pr-codo-${Date.now()}`,
          category: 'protein',
          price: 1200,
          stock: 10,
          paymentRule: 'COD_ONLY',
          status: 'published'
        })
      });
      assert.strictEqual(codOnly.status, 201);

      const prepaidOnly = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Prepaid Only Item',
          slug: `pr-preo-${Date.now()}`,
          category: 'protein',
          price: 1200,
          stock: 10,
          paymentRule: 'PREPAID_ONLY',
          status: 'published'
        })
      });
      assert.strictEqual(prepaidOnly.status, 201);

      const valMixed = await req('/payments/validate-cart', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ productId: codOnly.body.product.id, quantity: 1 }, { productId: prepaidOnly.body.product.id, quantity: 1 }]
        })
      });
      assert.strictEqual(valMixed.status, 200);
      assert.strictEqual(valMixed.body.codAllowed, false);
      assert.strictEqual(valMixed.body.allowedMethods.length, 0);
      assert.strictEqual(valMixed.body.hasMixedPaymentConflict, true);

      const ordMixed = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-mix-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: codOnly.body.product.id, quantity: 1 }, { productId: prepaidOnly.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ordMixed.status, 400);
    });

    await test('Item 5: COD extraFee, minLimit, maxLimit persist in StoreSettings and apply on order creation', async () => {
      const saveMethods = await req('/payments/methods', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          methods: {
            cod: { enabled: true, extraFee: 49, minLimit: 500, maxLimit: 3000 }
          }
        })
      });
      assert.strictEqual(saveMethods.status, 200);

      const settings = await StoreSettings.findOne().lean();
      assert.strictEqual(settings.paymentMethods.cod.extraFee, 49);
      assert.strictEqual(settings.paymentMethods.cod.minLimit, 500);
      assert.strictEqual(settings.paymentMethods.cod.maxLimit, 3000);

      const pLow = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Low Value Bar', slug: `pr-low-${Date.now()}`, category: 'protein', price: 200, stock: 10, status: 'published' })
      });
      const pMid = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Mid Value Tub', slug: `pr-mid-${Date.now()}`, category: 'protein', price: 1500, stock: 10, status: 'published' })
      });
      const pHigh = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'High Value Stack', slug: `pr-hi-${Date.now()}`, category: 'protein', price: 5000, stock: 10, status: 'published' })
      });

      const ordLow = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-low-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: pLow.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ordLow.status, 400);

      const ordHigh = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-hi-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: pHigh.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ordHigh.status, 400);

      const ordMid = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `pr-mid-${Date.now()}` },
        body: JSON.stringify({
          customer: { name: 'A', email: 'a@test.local', phone: '9876500001', address: '1 St', city: 'Delhi', state: 'DL', pincode: '110001' },
          items: [{ productId: pMid.body.product.id, quantity: 1 }],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ordMid.status, 201);
      assert.strictEqual(ordMid.body.order.codFee, 49);
      assert.strictEqual(ordMid.body.order.total, 1549);

      // Reset COD limits for cleanliness
      await req('/payments/methods', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ methods: { cod: { enabled: true, extraFee: 0, minLimit: 0, maxLimit: 10000 } } })
      });
    });

    await test('Item 6: Product badge persists in MongoDB and returns in public API', async () => {
      const slug = `pr-badge-${Date.now()}`;
      const createRes = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Badged Whey Isolate',
          slug,
          badge: 'BESTSELLER',
          category: 'protein',
          price: 2999,
          stock: 10,
          status: 'published'
        })
      });
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.body.product.badge, 'BESTSELLER');

      const getRes = await req(`/products/${slug}`);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.body.product.badge, 'BESTSELLER');
    });

    await test('Item 8: /content/restore restores deleted product to MongoDB without duplicates', async () => {
      const slug = `pr-restore-${Date.now()}`;
      const created = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Restore Test Product', slug, category: 'protein', price: 1111, stock: 5, status: 'published' })
      });
      assert.strictEqual(created.status, 201);
      const savedProd = created.body.product;

      const del = await req(`/products/${savedProd.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(del.status, 200);
      assert.strictEqual(await Product.findOne({ id: savedProd.id }), null);

      const restoreRes = await req('/content/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ database: { products: [savedProd] } })
      });
      assert.strictEqual(restoreRes.status, 200);
      assert.strictEqual(restoreRes.body.restored.products.inserted, 1);
      assert.ok(await Product.findOne({ id: savedProd.id }));

      // Second restore updates rather than duplicating
      const restoreAgain = await req('/content/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ database: { products: [savedProd] } })
      });
      assert.strictEqual(restoreAgain.status, 200);
      assert.strictEqual(restoreAgain.body.restored.products.updated, 1);
      assert.strictEqual(await Product.countDocuments({ id: savedProd.id }), 1);
    });

    await test('Item 9: Non-buyer review is pending until admin approves or rejects', async () => {
      const slug = `pr-rev-${Date.now()}`;
      const prod = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Review Moderation Whey', slug, category: 'protein', price: 1999, stock: 10, status: 'published' })
      });
      assert.strictEqual(prod.status, 201);

      const revRes = await req(`/products/${slug}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ rating: 4, title: 'Looks good', comment: 'Haven’t bought yet but label looks clean.' })
      });
      assert.strictEqual(revRes.status, 201);
      assert.strictEqual(revRes.body.review.isVerifiedPurchase, false);
      assert.strictEqual(revRes.body.review.status, 'pending');

      const pubBefore = await req(`/products/${slug}/reviews`);
      assert.strictEqual(pubBefore.body.reviews.length, 0);

      const approve = await req(`/products/reviews/${revRes.body.review.id}/status`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'approved' })
      });
      assert.strictEqual(approve.status, 200);

      const pubAfter = await req(`/products/${slug}/reviews`);
      assert.strictEqual(pubAfter.body.reviews.length, 1);

      const reject = await req(`/products/reviews/${revRes.body.review.id}/status`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'rejected' })
      });
      assert.strictEqual(reject.status, 200);
      assert.strictEqual((await Review.findOne({ id: revRes.body.review.id }).lean()).status, 'rejected');
    });

    await test('Item 10: Registration requires at least 8 characters', async () => {
      const short7 = await req('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: 'Short User', email: `s7_${Date.now()}@test.local`, password: '1234567' })
      });
      assert.strictEqual(short7.status, 400);

      const ok8 = await req('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: 'Valid User', email: `ok8_${Date.now()}@test.local`, password: '12345678' })
      });
      assert.strictEqual(ok8.status, 201);
    });

    await test('Item 21: Local JSON disk cache excludes passwordHashes, users, and orders', async () => {
      const testCache = path.join(__dirname, '..', 'data', 'rk_database.test.json');
      const mainCache = path.join(__dirname, '..', 'data', 'rk_database.json');
      const targetFile = process.env.NODE_ENV === 'test' && fs.existsSync(mainCache) ? mainCache : testCache;
      assert.ok(fs.existsSync(targetFile), 'Expected active cache file to exist');
      const raw = fs.readFileSync(targetFile, 'utf-8');
      assert.strictEqual(raw.includes('passwordHash'), false, 'Cache file must never contain passwordHash');
      const parsed = JSON.parse(raw);
      assert.strictEqual(parsed.users, undefined, 'Cache file must not persist users');
      assert.strictEqual(parsed.orders, undefined, 'Cache file must not persist orders');
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectIsolatedTestDb();
  }

  console.log('\n==============================================================');
  console.log(`  PRODUCTION READINESS RESULTS: ${passed} passed, ${failed} failed`);
  console.log('==============================================================\n');
  if (failed > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
