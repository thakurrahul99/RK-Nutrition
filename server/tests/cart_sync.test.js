/**
 * RK Nutrition — Stage 1 Cart Synchronization, Idempotency & Concurrency Test Suite
 * Tests isolated against MongoMemoryServer:
 *   1. IdempotencyRecord (scope: cart_sync): >20 sync keys retention + replay of oldest key, payload conflict (409), concurrent same-key (409/200)
 *   2. Multiple products & variants + independent variant stock checking
 *   3. Concurrent /sync + /add and /sync + /clear optimistic CAS retry (zero lost updates)
 *   4. mode: 'replace' isolated strictly to caller
 *   5. Stock & input validation: zero-stock updates, invalid/missing variantIds, decimal/non-numeric quantities, /remove productId validation
 *   6. Cart coupon persistence (/cart/coupon & /cart/sync couponCode) + Customer A vs Customer B isolation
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
import { connectDb, Cart, IdempotencyRecord } from '../config/db.js';
import app from '../index.js';

const PORT = 5561;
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
  return { status: res.status, headers: res.headers, body };
}

async function runSuite() {
  console.log('\n==============================================================');
  console.log('  RK NUTRITION — STAGE 1 HARDENED CART SYNC & ISOLATION SUITE');
  console.log('==============================================================\n');

  const ts = Date.now();
  const c1 = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Cart Customer A',
      email: `cart_a_${ts}@test.com`,
      password: 'Password@123',
      phone: '9811100001'
    })
  });
  assert.strictEqual(c1.status, 201);
  const tokenA = c1.body.token;
  const userIdA = c1.body.user.id;

  const c2 = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Cart Customer B',
      email: `cart_b_${ts}@test.com`,
      password: 'Password@123',
      phone: '9811100002'
    })
  });
  assert.strictEqual(c2.status, 201);
  const tokenB = c2.body.token;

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

  // Create deterministic published products: multi-variant (including 0-stock variant), single product, second zero-stock product
  const pMultiRes = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Cart Multi Variant Isolate',
      slug: `cart-multi-${ts}`,
      category: 'protein',
      price: 3000,
      stock: 50,
      status: 'published',
      variants: [
        { id: 'v1kg', name: '1 kg', size: '1 kg', price: 3000, salePrice: 2799, stock: 5 },
        { id: 'v2kg', name: '2 kg', size: '2 kg', price: 5600, salePrice: 5199, stock: 7 },
        { id: 'vzero', name: '500 g', size: '500 g', price: 1600, stock: 0 }
      ]
    })
  });
  assert.strictEqual(pMultiRes.status, 201);
  const prodMulti = pMultiRes.body.product;

  const pSingleRes = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Cart Creatine Monohydrate',
      slug: `cart-cre-${ts}`,
      category: 'creatine',
      price: 1200,
      stock: 40,
      status: 'published'
    })
  });
  assert.strictEqual(pSingleRes.status, 201);
  const prodSingle = pSingleRes.body.product;

  const pZeroRes = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Cart Sold Out Preworkout',
      slug: `cart-zero-${ts}`,
      category: 'pre-workout',
      price: 1999,
      stock: 0,
      status: 'published'
    })
  });
  assert.strictEqual(pZeroRes.status, 201);
  const prodZero = pZeroRes.body.product;

  await test('IdempotencyRecord handles >20 unique sync keys, replays key #1 cleanly, rejects payload mismatch, and guards concurrent duplicates', async () => {
    const firstKey = `sync_hist_${ts}_01`;
    const firstPayload = {
      syncKey: firstKey,
      couponCode: 'RKLAUNCH10',
      items: [
        { productId: prodMulti.id, variantId: 'v1kg', quantity: 1 },
        { productId: prodMulti.id, variantId: 'v2kg', quantity: 1 }
      ]
    };

    // Concurrent same-key race: one commits 200, concurrent in-flight gets 409 IDEMPOTENCY_IN_PROGRESS
    const [race1, race2] = await Promise.all([
      req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify(firstPayload)
      }),
      req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify(firstPayload)
      })
    ]);
    const statuses = [race1.status, race2.status].sort();
    assert.ok(statuses[0] === 200 && (statuses[1] === 200 || statuses[1] === 409));

    const winner = race1.status === 200 ? race1 : race2;
    assert.strictEqual(winner.body.cart.itemCount, 2);
    assert.strictEqual(winner.body.cart.appliedCoupon.code, 'RKLAUNCH10');

    // Execute 24 MORE unique sync keys (total 25 > old 20-key limit)
    for (let i = 2; i <= 25; i++) {
      const k = `sync_hist_${ts}_${String(i).padStart(2, '0')}`;
      const r = await req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          syncKey: k,
          items: [{ productId: prodSingle.id, variantId: null, quantity: 1 }]
        })
      });
      assert.strictEqual(r.status, 200);
    }

    // Replay firstKey (key #1 of 25) -> IdempotencyRecord must replay WITHOUT incrementing quantities!
    const beforeReplay = await req('/cart', { headers: { Authorization: `Bearer ${tokenA}` } });
    const countBefore = beforeReplay.body.cart.itemCount;
    assert.strictEqual(countBefore, 26); // 2 initial + 24 * 1

    const replayFirst = await req('/cart/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify(firstPayload)
    });
    assert.strictEqual(replayFirst.status, 200);
    assert.strictEqual(replayFirst.headers.get('idempotency-replayed'), 'true');

    const afterReplay = await req('/cart', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(afterReplay.body.cart.itemCount, 26);

    // Same key with DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH
    const mismatch = await req('/cart/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        syncKey: firstKey,
        items: [{ productId: prodSingle.id, quantity: 2 }]
      })
    });
    assert.strictEqual(mismatch.status, 409);
    assert.strictEqual(mismatch.body.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');

    // Confirm legacy rolling array is removed cleanly from Cart model & IdempotencyRecord tracks scope=cart_sync
    const rawCartDoc = await Cart.findOne({ userId: userIdA }).lean();
    assert.strictEqual(rawCartDoc.processedSyncKeys, undefined);
    const idempCount = await IdempotencyRecord.countDocuments({ scope: 'cart_sync', userId: userIdA });
    assert.strictEqual(idempCount, 25);
  });

  await test('Concurrent /sync + /add and /sync + /clear maintain optimistic CAS consistency (no lost updates)', async () => {
    await req('/cart/clear', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` }
    });

    // 1. Concurrent /sync (prodMulti v1kg x1) + /add (prodSingle x2)
    const [syncR, addR] = await Promise.all([
      req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          syncKey: `cas_sa_${ts}`,
          items: [{ productId: prodMulti.id, variantId: 'v1kg', quantity: 1 }]
        })
      }),
      req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ productId: prodSingle.id, variantId: null, quantity: 2 })
      })
    ]);

    assert.strictEqual(syncR.status, 200);
    assert.strictEqual(addR.status, 200);

    const finalCart = await req('/cart', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(finalCart.body.cart.items.length, 2, 'Both concurrently synced & added products must exist');
    assert.strictEqual(finalCart.body.cart.itemCount, 3);

    // 2. Concurrent /sync + /clear -> serialized cleanly with zero 500s
    const [syncC, clrC] = await Promise.all([
      req('/cart/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          syncKey: `cas_sc_${ts}`,
          items: [{ productId: prodMulti.id, variantId: 'v2kg', quantity: 1 }]
        })
      }),
      req('/cart/clear', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` }
      })
    ]);
    assert.strictEqual(syncC.status, 200);
    assert.strictEqual(clrC.status, 200);
  });

  await test('mode: replace replaces caller cart only and keeps Customer B isolated', async () => {
    // Give Customer B an item first
    const bAdd = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodSingle.id, quantity: 3 })
    });
    assert.strictEqual(bAdd.status, 200);

    // Customer A replaces their cart cleanly
    const aReplace = await req('/cart/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        syncKey: `rep_${ts}`,
        mode: 'replace',
        items: [{ productId: prodMulti.id, variantId: 'v2kg', quantity: 2 }]
      })
    });
    assert.strictEqual(aReplace.status, 200);
    assert.strictEqual(aReplace.body.cart.items.length, 1);
    assert.strictEqual(aReplace.body.cart.items[0].variant.id, 'v2kg');
    assert.strictEqual(aReplace.body.cart.itemCount, 2);

    // Customer B remains completely unaffected
    const bCheck = await req('/cart', { headers: { Authorization: `Bearer ${tokenB}` } });
    assert.strictEqual(bCheck.body.cart.itemCount, 3);
    assert.strictEqual(bCheck.body.cart.items[0].productId, prodSingle.id);
  });

  await test('Stock & validation edge cases: zero-stock updates, independent variant stock, invalid variants, decimals, /remove validation', async () => {
    // Variant v1kg stock is 5 even though parent product stock is 50 -> >5 must be rejected!
    const exceedVarStock = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodMulti.id, variantId: 'v1kg', quantity: 6 })
    });
    assert.strictEqual(exceedVarStock.status, 400);

    // Adding valid v1kg x2 succeeds
    const validVarAdd = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodMulti.id, variantId: 'v1kg', quantity: 2 })
    });
    assert.strictEqual(validVarAdd.status, 200);

    // Manually drop v1kg stock to 0 and try PUT /cart/update -> must reject with 400!
    await req(`/products/${prodMulti.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        variants: [
          { id: 'v1kg', name: '1 kg', size: '1 kg', price: 3000, salePrice: 2799, stock: 0 },
          { id: 'v2kg', name: '2 kg', size: '2 kg', price: 5600, salePrice: 5199, stock: 7 }
        ]
      })
    });
    const zeroStockUpdate = await req('/cart/update', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodMulti.id, variantId: 'v1kg', quantity: 1 })
    });
    assert.strictEqual(zeroStockUpdate.status, 400);

    // Zero-stock product add rejected
    const zeroProdAdd = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodZero.id, quantity: 1 })
    });
    assert.strictEqual(zeroProdAdd.status, 400);

    // Invalid & missing variantId on variant product rejected
    const missingVar = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodMulti.id, variantId: null, quantity: 1 })
    });
    assert.strictEqual(missingVar.status, 400);

    const invalidVar = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodMulti.id, variantId: 'nonexistent-var', quantity: 1 })
    });
    assert.strictEqual(invalidVar.status, 400);

    // Extra variantId on single-SKU product rejected
    const extraVar = await req('/cart/add', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: prodSingle.id, variantId: 'v1kg', quantity: 1 })
    });
    assert.strictEqual(extraVar.status, 400);

    // Decimal & non-numeric quantities rejected on /add and /update
    for (const badVal of [1.5, 'abc', null, -2, 0]) {
      const rAdd = await req('/cart/add', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ productId: prodSingle.id, quantity: badVal })
      });
      assert.strictEqual(rAdd.status, 400, `Expected 400 on /add quantity=${String(badVal)}`);
    }
    for (const badUpd of [2.5, 'xyz', -1]) {
      const rUpd = await req('/cart/update', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ productId: prodSingle.id, quantity: badUpd })
      });
      assert.strictEqual(rUpd.status, 400, `Expected 400 on /update quantity=${String(badUpd)}`);
    }

    // DELETE /cart/remove validates productId
    const badRemove = await req('/cart/remove', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ productId: '' })
    });
    assert.strictEqual(badRemove.status, 400);
  });

  await test('Coupon persistence via PUT /api/cart/coupon stays synced and isolated per user', async () => {
    const applyB = await req('/cart/coupon', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ code: 'RKLAUNCH10' })
    });
    assert.strictEqual(applyB.status, 200);
    assert.strictEqual(applyB.body.cart.appliedCoupon.code, 'RKLAUNCH10');
    assert.ok(applyB.body.cart.discountAmount > 0);

    // Reload Customer B cart -> coupon persisted in MongoDB
    const reloadB = await req('/cart', { headers: { Authorization: `Bearer ${tokenB}` } });
    assert.strictEqual(reloadB.body.cart.appliedCoupon.code, 'RKLAUNCH10');

    // Invalid coupon rejected
    const invalidCoup = await req('/cart/coupon', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ code: 'NO_SUCH_COUPON' })
    });
    assert.strictEqual(invalidCoup.status, 400);

    // Remove coupon
    const clearCoup = await req('/cart/coupon', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ code: null })
    });
    assert.strictEqual(clearCoup.status, 200);
    assert.strictEqual(clearCoup.body.cart.appliedCoupon, null);
  });

  console.log('\n--------------------------------------------------------------');
  console.log(`CART SYNC TEST RESULTS: ${passed + failed} TOTAL | ${passed} PASSED | ${failed} FAILED`);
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
    console.error('Fatal cart sync test error:', err);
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
