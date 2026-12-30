/**
 * RK Nutrition — Product Variant Flavour Display & Identity Regression Suite
 * Verifies flavour & size remain independently identifiable across product creation/editing,
 * storefront label formatting, cart validation, order creation, inventory deduction,
 * and admin order details.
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
import { formatVariantLabel } from '../utils/variantLabel.js';
import {
  formatVariantLabel as clientFormatVariantLabel,
  formatOrderItemVariant as clientFormatOrderItemVariant
} from '../../client/src/utils/variantLabel.js';
import app from '../index.js';

const PORT = 5565;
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
  console.log('  RK NUTRITION — PRODUCT VARIANT FLAVOUR DISPLAY SUITE');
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
      name: 'Variant Buyer',
      email: `variant_buyer_${Date.now()}@test.local`,
      password: 'TestPassword@123',
      phone: '9876543210'
    })
  });
  assert.strictEqual(custRes.status, 201);
  const custToken = custRes.body.token;

  let sameWeightProduct = null;

  try {
    await test('1. Two flavours with identical weight keep distinct labels, prices, stock, SKU, and IDs', async () => {
      const slug = `vd-same-weight-${Date.now()}`;
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Variant Whey Same Weight',
          slug,
          category: 'protein',
          price: 2500,
          stock: 30,
          status: 'published',
          variants: [
            // Intentionally send duplicate generic name "1 KG" like legacy admin form did
            { id: 'v-choc-1kg', name: '1 KG', flavour: 'Chocolate', size: '1 KG', sku: `VD-CHOC-${Date.now().toString().slice(-4)}`, price: 2500, salePrice: 2299, stock: 12 },
            { id: 'v-van-1kg', name: '1 KG', flavour: 'Vanilla', size: '1 KG', sku: `VD-VAN-${Date.now().toString().slice(-4)}`, price: 2600, salePrice: null, stock: 18 }
          ]
        })
      });
      assert.strictEqual(r.status, 201);
      const vars = r.body.product.variants;
      assert.strictEqual(vars.length, 2);
      assert.strictEqual(vars[0].name, 'Chocolate · 1 KG');
      assert.strictEqual(vars[0].flavour, 'Chocolate');
      assert.strictEqual(vars[0].size, '1 KG');
      assert.strictEqual(vars[0].price, 2500);
      assert.strictEqual(vars[0].salePrice, 2299);
      assert.strictEqual(vars[0].stock, 12);

      assert.strictEqual(vars[1].name, 'Vanilla · 1 KG');
      assert.strictEqual(vars[1].flavour, 'Vanilla');
      assert.strictEqual(vars[1].size, '1 KG');
      assert.strictEqual(vars[1].price, 2600);
      assert.strictEqual(vars[1].salePrice, null);
      assert.strictEqual(vars[1].stock, 18);

      sameWeightProduct = r.body.product;
    });

    await test('2. Different weights with identical flavour display distinct weights clearly', async () => {
      const slug = `vd-diff-weight-${Date.now()}`;
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Variant Whey Diff Weights',
          slug,
          category: 'protein',
          price: 2400,
          stock: 20,
          status: 'published',
          variants: [
            { id: 'v-c-1', name: '1 KG', flavour: 'Chocolate', size: '1 KG', price: 2400, stock: 10 },
            { id: 'v-c-2', name: '2 KG', flavour: 'Chocolate', size: '2 KG', price: 4500, stock: 10 }
          ]
        })
      });
      assert.strictEqual(r.status, 201);
      assert.strictEqual(r.body.product.variants[0].name, 'Chocolate · 1 KG');
      assert.strictEqual(r.body.product.variants[1].name, 'Chocolate · 2 KG');
    });

    await test('3. Different flavours and different weights format independently', async () => {
      const slug = `vd-mixed-${Date.now()}`;
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Variant Mixed Options',
          slug,
          category: 'protein',
          price: 1500,
          stock: 20,
          status: 'published',
          variants: [
            { id: 'v-m-1', name: '500 g', flavour: 'Mango', size: '500 g', price: 1500, stock: 10 },
            { id: 'v-m-2', name: '1.5 KG', flavour: 'Coffee', size: '1.5 KG', price: 3200, stock: 10 }
          ]
        })
      });
      assert.strictEqual(r.status, 201);
      assert.strictEqual(r.body.product.variants[0].name, 'Mango · 500 g');
      assert.strictEqual(r.body.product.variants[1].name, 'Coffee · 1.5 KG');
    });

    await test('4. Missing flavour, missing size, and legacy name-only variants remain backward compatible', async () => {
      const slug = `vd-partial-${Date.now()}`;
      const r = await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          name: 'Variant Partial Fields',
          slug,
          category: 'creatine',
          price: 999,
          stock: 30,
          status: 'published',
          variants: [
            { id: 'v-flavour-only', flavour: 'Blue Razz', size: '', price: 999, stock: 10 },
            { id: 'v-size-only', flavour: '', size: '250 g', price: 899, stock: 10 },
            { id: 'v-legacy-name', name: 'Classic Unflavoured Tub', flavour: '', size: '', price: 799, stock: 10 }
          ]
        })
      });
      assert.strictEqual(r.status, 201);
      assert.strictEqual(r.body.product.variants[0].name, 'Blue Razz');
      assert.strictEqual(r.body.product.variants[1].name, '250 g');
      assert.strictEqual(r.body.product.variants[2].name, 'Classic Unflavoured Tub');

      // Shared helper checks for legacy records stored in DB with name="1 KG" and flavour="Chocolate"
      assert.strictEqual(formatVariantLabel({ name: '1 KG', flavour: 'Chocolate', size: '1 KG' }), 'Chocolate · 1 KG');
      assert.strictEqual(clientFormatVariantLabel({ name: '1 KG', flavour: 'Vanilla', size: '1 KG' }), 'Vanilla · 1 KG');
      assert.strictEqual(clientFormatVariantLabel({ name: '1 KG', flavour: 'Chocolate', size: '' }), 'Chocolate · 1 KG');
      assert.strictEqual(clientFormatOrderItemVariant({ variant: '1 KG', flavour: 'Chocolate' }), 'Chocolate · 1 KG');
      assert.strictEqual(clientFormatOrderItemVariant({ variant: 'Vanilla · 1 KG', flavour: 'Vanilla' }), 'Vanilla · 1 KG');
    });

    await test('5. Cart persistence, checkout, order creation & admin order retain exact variantId and stock per flavour', async () => {
      // Add both flavours of same weight to authenticated server cart
      const addChoc = await req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ productId: sameWeightProduct.id, variantId: 'v-choc-1kg', quantity: 2 })
      });
      assert.strictEqual(addChoc.status, 200);

      const addVan = await req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ productId: sameWeightProduct.id, variantId: 'v-van-1kg', quantity: 1 })
      });
      assert.strictEqual(addVan.status, 200);

      // Verify cart keeps two separate items keyed by exact variantId
      const cartRes = await req('/cart', {
        headers: { Authorization: `Bearer ${custToken}` }
      });
      assert.strictEqual(cartRes.status, 200);
      assert.strictEqual(cartRes.body.cart.items.length, 2);

      const chocCart = cartRes.body.cart.items.find((i) => i.variant?.id === 'v-choc-1kg');
      const vanCart = cartRes.body.cart.items.find((i) => i.variant?.id === 'v-van-1kg');
      assert(chocCart && vanCart, 'Both variant IDs must persist separately in cart');
      assert.strictEqual(chocCart.variant.name, 'Chocolate · 1 KG');
      assert.strictEqual(chocCart.variant.flavour, 'Chocolate');
      assert.strictEqual(chocCart.variant.size, '1 KG');
      assert.strictEqual(chocCart.quantity, 2);
      assert.strictEqual(vanCart.variant.name, 'Vanilla · 1 KG');
      assert.strictEqual(vanCart.variant.flavour, 'Vanilla');
      assert.strictEqual(vanCart.variant.size, '1 KG');
      assert.strictEqual(vanCart.quantity, 1);

      // Place order using exact variantIds
      const ordRes = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `vd-ord-${Date.now()}` },
        body: JSON.stringify({
          customer: {
            name: 'Variant Buyer',
            email: 'variant_buyer@test.local',
            phone: '9876543210',
            address: '12 Gym Road',
            city: 'Delhi',
            state: 'DL',
            pincode: '110001'
          },
          items: [
            { productId: sameWeightProduct.id, variantId: 'v-choc-1kg', quantity: 2 },
            { productId: sameWeightProduct.id, variantId: 'v-van-1kg', quantity: 1 }
          ],
          paymentMethod: 'COD'
        })
      });
      assert.strictEqual(ordRes.status, 201);
      const order = ordRes.body.order;
      assert.strictEqual(order.subtotal, (2299 * 2) + 2600);

      const chocItem = order.items.find((i) => i.variantId === 'v-choc-1kg');
      const vanItem = order.items.find((i) => i.variantId === 'v-van-1kg');
      assert(chocItem && vanItem, 'Order must retain exact variantIds');
      assert.strictEqual(chocItem.variant, 'Chocolate · 1 KG');
      assert.strictEqual(chocItem.flavour, 'Chocolate');
      assert.strictEqual(vanItem.variant, 'Vanilla · 1 KG');
      assert.strictEqual(vanItem.flavour, 'Vanilla');

      // Verify independent stock deduction in MongoDB
      const refreshed = await Product.findOne({ id: sameWeightProduct.id }).lean();
      assert.strictEqual(refreshed.variants.find((v) => v.id === 'v-choc-1kg').stock, 10);
      assert.strictEqual(refreshed.variants.find((v) => v.id === 'v-van-1kg').stock, 17);

      // Verify Admin order details endpoint returns full variant labels & IDs
      const adminOrders = await req('/orders', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(adminOrders.status, 200);
      const found = adminOrders.body.orders.find((o) => o.id === order.id);
      assert(found);
      assert.strictEqual(found.items.find((i) => i.variantId === 'v-choc-1kg').variant, 'Chocolate · 1 KG');
      assert.strictEqual(found.items.find((i) => i.variantId === 'v-van-1kg').variant, 'Vanilla · 1 KG');
    });
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectIsolatedTestDb();
  }

  console.log('\n==============================================================');
  console.log(`  VARIANT DISPLAY RESULTS: ${passed} passed, ${failed} failed`);
  console.log('==============================================================\n');
  if (failed > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
