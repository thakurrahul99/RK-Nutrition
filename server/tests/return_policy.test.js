/**
 * RK Nutrition — Product-Wise Return, Refund & Replacement Policy Test Suite
 * Tests isolated against MongoMemoryServer (never touches live production Atlas DB):
 *   1. All-Yes, All-No, and Mixed policy creation + persistence
 *   2. Independent field updates & preservation during unrelated product edits
 *   3. Server-side strict validation rejecting non-boolean / invalid payloads
 *   4. Existing/legacy products without returnPolicy loading & updating safely
 *   5. Public product API, Cart API, and validate-cart policy exposure
 *   6. Immutable order item returnPolicySnapshot upon checkout + subsequent product edit isolation
 *   7. Historical orders without returnPolicySnapshot remaining undefined (no invented policy)
 *   8. Authorization checks blocking customers/unauthenticated callers from altering policies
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
import { connectDb, Order, Product } from '../config/db.js';
import app from '../index.js';

const PORT = 5558;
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
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function runSuite() {
  console.log('\n==============================================================');
  console.log('  RK NUTRITION — RETURN, REFUND & REPLACEMENT POLICY SUITE');
  console.log('==============================================================\n');

  const custEmail = `pol_cust_${Date.now()}@test.com`;
  const regCust = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Policy Test Customer',
      email: custEmail,
      password: 'Password@123',
      phone: '9876543211'
    })
  });
  assert.strictEqual(regCust.status, 201);
  const customerToken = regCust.body.token;
  const customerId = regCust.body.user.id;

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

  const slugAllYes = `pol-all-yes-${Date.now()}`;
  const slugAllNo = `pol-all-no-${Date.now()}`;
  const slugMixed = `pol-mixed-${Date.now()}`;
  const slugLegacy = `pol-legacy-${Date.now()}`;

  await test('Create products with all-enabled, all-disabled, and mixed returnPolicy flags & verify persistence', async () => {
    const createYes = await req('/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Mass Gainer All Yes Test',
        slug: slugAllYes,
        category: 'mass-gainer',
        price: 2999,
        stock: 20,
        status: 'published',
        returnPolicy: {
          returnAvailable: true,
          refundAvailable: true,
          replacementAvailable: true,
          additionalDetails: 'Sealed tub eligible within 7 days of delivery with invoice.'
        }
      })
    });
    assert.strictEqual(createYes.status, 201);
    assert.deepStrictEqual(createYes.body.product.returnPolicy, {
      returnAvailable: true,
      refundAvailable: true,
      replacementAvailable: true,
      additionalDetails: 'Sealed tub eligible within 7 days of delivery with invoice.'
    });

    const createNo = await req('/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Pre Workout All No Test',
        slug: slugAllNo,
        category: 'pre-workout',
        price: 1799,
        stock: 20,
        status: 'published',
        returnPolicy: {
          returnAvailable: false,
          refundAvailable: false,
          replacementAvailable: false,
          additionalDetails: ''
        }
      })
    });
    assert.strictEqual(createNo.status, 201);
    assert.deepStrictEqual(createNo.body.product.returnPolicy, {
      returnAvailable: false,
      refundAvailable: false,
      replacementAvailable: false,
      additionalDetails: ''
    });

    const createMixed = await req('/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Whey Replacement Only Test',
        slug: slugMixed,
        category: 'protein',
        price: 3499,
        stock: 20,
        status: 'published',
        returnPolicy: {
          returnAvailable: false,
          refundAvailable: false,
          replacementAvailable: true,
          additionalDetails: 'Replacement provided within 48 hours for transit damage with unboxing video.'
        }
      })
    });
    assert.strictEqual(createMixed.status, 201);
    assert.deepStrictEqual(createMixed.body.product.returnPolicy, {
      returnAvailable: false,
      refundAvailable: false,
      replacementAvailable: true,
      additionalDetails: 'Replacement provided within 48 hours for transit damage with unboxing video.'
    });

    // Reload / fetch via public endpoints
    const pubDetail = await req(`/products/${slugMixed}`);
    assert.strictEqual(pubDetail.status, 200);
    assert.strictEqual(pubDetail.body.product.returnPolicy.replacementAvailable, true);
    assert.strictEqual(pubDetail.body.product.returnPolicy.returnAvailable, false);
    assert.strictEqual(pubDetail.body.product.returnPolicy.refundAvailable, false);
    assert(pubDetail.body.product.returnPolicy.additionalDetails.includes('unboxing video'));

    const pubList = await req('/products?scope=public');
    assert.strictEqual(pubList.status, 200);
    const listedMixed = pubList.body.products.find((p) => p.slug === slugMixed);
    assert(listedMixed && listedMixed.returnPolicy.replacementAvailable === true);
  });

  await test('Independent flag edits work and unrelated edits preserve returnPolicy', async () => {
    const toggleReturn = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        returnPolicy: { returnAvailable: true }
      })
    });
    assert.strictEqual(toggleReturn.status, 200);
    assert.strictEqual(toggleReturn.body.product.returnPolicy.returnAvailable, true);
    assert.strictEqual(toggleReturn.body.product.returnPolicy.refundAvailable, false);
    assert.strictEqual(toggleReturn.body.product.returnPolicy.replacementAvailable, true);
    assert(toggleReturn.body.product.returnPolicy.additionalDetails.includes('unboxing video'));

    // Unrelated update (price only) MUST preserve existing returnPolicy
    const unrelatedEdit = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ price: 3599 })
    });
    assert.strictEqual(unrelatedEdit.status, 200);
    assert.strictEqual(unrelatedEdit.body.product.price, 3599);
    assert.strictEqual(unrelatedEdit.body.product.returnPolicy.returnAvailable, true);
    assert.strictEqual(unrelatedEdit.body.product.returnPolicy.refundAvailable, false);
    assert.strictEqual(unrelatedEdit.body.product.returnPolicy.replacementAvailable, true);
  });

  await test('Invalid non-boolean policy values are rejected with 400 and unauthorized callers get 401/403', async () => {
    const invalidBool = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ returnPolicy: { returnAvailable: 'yes-please' } })
    });
    assert.strictEqual(invalidBool.status, 400);

    const invalidType = await req('/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Bad Policy Product',
        slug: `bad-pol-${Date.now()}`,
        price: 1000,
        returnPolicy: ['not-an-object']
      })
    });
    assert.strictEqual(invalidType.status, 400);

    const unauthPut = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      body: JSON.stringify({ returnPolicy: { refundAvailable: true } })
    });
    assert.strictEqual(unauthPut.status, 401);

    const custPut = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ returnPolicy: { refundAvailable: true } })
    });
    assert.strictEqual(custPut.status, 403);

    const custPost = await req('/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        name: 'Unauthorized Create',
        price: 1000,
        returnPolicy: { returnAvailable: true }
      })
    });
    assert.strictEqual(custPost.status, 403);
  });

  await test('Legacy products without returnPolicy load safely with defaults and remain editable', async () => {
    await Product.collection.insertOne({
      id: slugLegacy,
      name: 'Legacy Supplement No Policy Field',
      slug: slugLegacy,
      sku: `RK-LEG-${Date.now().toString().slice(-4)}`,
      category: 'creatine',
      price: 999,
      stock: 15,
      status: 'published',
      visibility: true,
      availability: 'in-stock',
      variants: []
    });

    const fetched = await req(`/products/${slugLegacy}`);
    assert.strictEqual(fetched.status, 200);
    assert.deepStrictEqual(fetched.body.product.returnPolicy, {
      returnAvailable: false,
      refundAvailable: false,
      replacementAvailable: false,
      additionalDetails: ''
    });

    const editedLegacy = await req(`/products/${slugLegacy}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        returnPolicy: {
          returnAvailable: true,
          refundAvailable: false,
          replacementAvailable: true,
          additionalDetails: 'Unopened pouch only within 5 days.'
        }
      })
    });
    assert.strictEqual(editedLegacy.status, 200);
    assert.strictEqual(editedLegacy.body.product.returnPolicy.returnAvailable, true);
    assert.strictEqual(editedLegacy.body.product.returnPolicy.replacementAvailable, true);
  });

  await test('Cart API & validate-cart expose policies and Order captures immutable policy snapshot unaffected by later edits', async () => {
    const addCart = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ productId: slugMixed, quantity: 1 })
    });
    assert.strictEqual(addCart.status, 200);
    const cartItem = addCart.body.cart.items.find((it) => it.productId === slugMixed);
    assert(cartItem && cartItem.returnPolicy.replacementAvailable === true);

    const valCart = await req('/payments/validate-cart', {
      method: 'POST',
      body: JSON.stringify({ items: [{ productId: slugMixed, quantity: 1 }, { productId: slugAllNo, quantity: 1 }] })
    });
    assert.strictEqual(valCart.status, 200);
    assert.strictEqual(valCart.body.itemPolicies[slugMixed].returnAvailable, true);
    assert.strictEqual(valCart.body.itemPolicies[slugMixed].replacementAvailable, true);
    assert.strictEqual(valCart.body.itemPolicies[slugAllNo].replacementAvailable, false);

    // Place order including a tampered client snapshot (must be ignored by server)
    const placeRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        customer: {
          name: 'Policy Test Customer',
          email: custEmail,
          phone: '9876543211',
          address: '12 Fitness Lane',
          city: 'Delhi',
          state: 'Delhi',
          pincode: '110092'
        },
        items: [
          {
            productId: slugMixed,
            quantity: 1,
            returnPolicySnapshot: { returnAvailable: false, refundAvailable: true, replacementAvailable: false, additionalDetails: 'HACKED' }
          },
          { productId: slugAllNo, quantity: 1 }
        ],
        paymentMethod: 'COD'
      })
    });
    assert.strictEqual(placeRes.status, 201);
    const orderId = placeRes.body.order.id;

    const item1Snap = placeRes.body.order.items.find((i) => i.productId === slugMixed)?.returnPolicySnapshot;
    const item2Snap = placeRes.body.order.items.find((i) => i.productId === slugAllNo)?.returnPolicySnapshot;

    assert.strictEqual(item1Snap.returnAvailable, true);
    assert.strictEqual(item1Snap.refundAvailable, false);
    assert.strictEqual(item1Snap.replacementAvailable, true);
    assert(item1Snap.additionalDetails.includes('unboxing video'));
    assert.strictEqual(item2Snap.returnAvailable, false);
    assert.strictEqual(item2Snap.refundAvailable, false);
    assert.strictEqual(item2Snap.replacementAvailable, false);

    // Mutate product policies drastically AFTER order placement
    const mutateProduct = await req(`/products/${slugMixed}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        returnPolicy: {
          returnAvailable: false,
          refundAvailable: false,
          replacementAvailable: false,
          additionalDetails: 'Changed policy after customer purchase'
        }
      })
    });
    assert.strictEqual(mutateProduct.status, 200);

    // Verify customer order detail, my-orders, public tracking, AND admin order detail STILL retain purchase-time snapshot!
    const custOrder = await req(`/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(custOrder.status, 200);
    const persistedSnap = custOrder.body.order.items.find((i) => i.productId === slugMixed)?.returnPolicySnapshot;
    assert.strictEqual(persistedSnap.returnAvailable, true);
    assert.strictEqual(persistedSnap.refundAvailable, false);
    assert.strictEqual(persistedSnap.replacementAvailable, true);
    assert(persistedSnap.additionalDetails.includes('unboxing video'));

    const myOrders = await req('/orders/my-orders', {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(myOrders.status, 200);
    const foundMyOrder = myOrders.body.orders.find((o) => o.id === orderId);
    assert.strictEqual(foundMyOrder.items.find((i) => i.productId === slugMixed).returnPolicySnapshot.replacementAvailable, true);

    const adminOrders = await req('/orders', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(adminOrders.status, 200);
    const foundAdminOrder = adminOrders.body.orders.find((o) => o.id === orderId);
    assert.strictEqual(foundAdminOrder.items.find((i) => i.productId === slugMixed).returnPolicySnapshot.returnAvailable, true);
  });

  await test('Historical orders created without returnPolicySnapshot do not invent snapshot data', async () => {
    const legacyOrdId = `ORD-HIST-${Date.now()}`;
    await Order.collection.insertOne({
      id: legacyOrdId,
      orderNumber: 909999,
      userId: customerId,
      customer: {
        name: 'Legacy Buyer',
        email: custEmail,
        phone: '9876543211',
        address: 'Old Address',
        city: 'Delhi',
        state: 'Delhi',
        pincode: '110001'
      },
      items: [
        {
          productId: slugLegacy,
          name: 'Legacy Item',
          variant: 'Standard',
          sku: 'RK-HIST-1',
          price: 999,
          quantity: 1,
          total: 999
        }
      ],
      subtotal: 999,
      discount: 0,
      shippingFee: 0,
      total: 999,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      orderStatus: 'DELIVERED',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    const histFetch = await req(`/orders/${legacyOrdId}`, {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.strictEqual(histFetch.status, 200);
    assert.strictEqual(histFetch.body.order.items[0].returnPolicySnapshot, undefined);
  });

  console.log('\n--------------------------------------------------------------');
  console.log(`RETURN POLICY TEST RESULTS: ${passed + failed} TOTAL | ${passed} PASSED | ${failed} FAILED`);
  console.log('--------------------------------------------------------------\n');
}

async function main() {
  server = http.createServer(app);
  try {
    await connectIsolatedTestDb();
    await connectDb();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(PORT, '127.0.0.1', resolve);
    });
    await runSuite();
  } catch (err) {
    failed++;
    console.error('Fatal return policy test error:', err);
  } finally {
    const finish = async () => {
      await disconnectIsolatedTestDb();
      process.exit(failed > 0 ? 1 : 0);
    };
    if (server.listening) server.close(finish);
    else finish();
  }
}

void main();
