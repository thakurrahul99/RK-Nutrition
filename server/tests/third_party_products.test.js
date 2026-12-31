/**
 * RK Nutrition — Third-Party Product & Brand Management Test Suite
 * Covers:
 * - Brand CRUD, duplicate prevention ignoring case/spaces/punctuation
 * - Rename cascade to linked products
 * - Delete blocked when products exist
 * - Deactivating hides third-party products publicly and blocks new assignments
 * - Third-party mandatory non-RK brand (no silent fallback)
 * - Explicit stock required (no default 40/50/20)
 * - Default draft status and TP- SKU prefix
 * - Draft allowed with missing fields; publishing blocked with missingFields list
 * - Price/salePrice > MRP rejected
 * - Expired bestBeforeOrExpiry blocks publishing, cart add, and orders
 * - Private procurement fields never leaked in public APIs
 * - Duplicate clears batchNumber, bestBeforeOrExpiry, stock and starts as draft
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

const PORT = 5567;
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
  console.log('  RK NUTRITION — THIRD-PARTY PRODUCTS & BRANDS SUITE');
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
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };

  const superLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.SUPER_ADMIN_EMAIL || 'admin@rknutrition.com',
      password: process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin@2026!',
      requestedPortal: 'SUPER_ADMIN'
    })
  });
  assert.strictEqual(superLogin.status, 200);
  const superHeaders = { Authorization: `Bearer ${superLogin.body.token}` };

  const custRes = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Third Party Buyer',
      email: `tp_buyer_${Date.now()}@test.local`,
      password: 'TestPassword@123',
      phone: '9876543211'
    })
  });
  assert.strictEqual(custRes.status, 201);
  const custHeaders = { Authorization: `Bearer ${custRes.body.token}` };

  let brandOn = null;
  let brandEmpty = null;
  let draftTp = null;
  let publishedTp = null;

  try {
    await test('1. Brand create + duplicate prevention ignoring case, spaces, and punctuation', async () => {
      const r1 = await req('/brands', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: 'Optimum Nutrition' })
      });
      assert.strictEqual(r1.status, 201);
      brandOn = r1.body.brand;

      const dup = await req('/brands', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: '  optimum-nutrition!  ' })
      });
      assert.strictEqual(dup.status, 409);

      const r2 = await req('/brands', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: 'Empty Brand' })
      });
      assert.strictEqual(r2.status, 201);
      brandEmpty = r2.body.brand;
    });

    await test('2. Third-party product rejects missing brand or RK Nutrition brand', async () => {
      const missing = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'TP Missing Brand',
          price: 2000,
          stock: 10
        })
      });
      assert.strictEqual(missing.status, 400);

      const rkBrand = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'TP RK Brand',
          brand: 'RK-Nutrition!',
          price: 2000,
          stock: 10
        })
      });
      assert.strictEqual(rkBrand.status, 400);
    });

    await test('3. Third-party product requires explicit stock (no silent default)', async () => {
      const noStock = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'TP No Stock',
          brand: brandOn.name,
          brandId: brandOn.id,
          price: 2500
        })
      });
      assert.strictEqual(noStock.status, 400);
    });

    await test('4. Third-party draft saves with missing fields, defaults to draft, and gets TP- SKU prefix', async () => {
      const r = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'ON Gold Standard Draft',
          brand: brandOn.name,
          brandId: brandOn.id,
          category: 'protein',
          price: 3000,
          stock: 5,
          privateProcurement: {
            supplier: 'Secret Distributor Pvt Ltd',
            purchaseInvoiceRef: 'INV-SECRET-99',
            purchaseCost: 2150
          }
        })
      });
      assert.strictEqual(r.status, 201);
      draftTp = r.body.product;
      assert.strictEqual(draftTp.status, 'draft');
      assert.strictEqual(draftTp.productSource, 'third_party');
      assert.ok(draftTp.sku.startsWith('TP-'), `Expected TP- SKU prefix, got ${draftTp.sku}`);
      assert.strictEqual(draftTp.privateProcurement.supplier, 'Secret Distributor Pvt Ltd');
    });

    await test('5. Publishing third-party product with missing compliance fields is blocked with list', async () => {
      const r = await req(`/products/${draftTp.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ status: 'published' })
      });
      assert.strictEqual(r.status, 400);
      assert.strictEqual(r.body.code, 'MISSING_THIRD_PARTY_FIELDS');
      assert.ok(Array.isArray(r.body.missingFields) && r.body.missingFields.length > 0);
    });

    await test('6. Price above MRP is rejected', async () => {
      const r = await req(`/products/${draftTp.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ mrp: 2500, price: 3000 })
      });
      assert.strictEqual(r.status, 400);
    });

    await test('7. Expired third-party product cannot be published', async () => {
      const r = await req(`/products/${draftTp.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          status: 'published',
          mrp: 3500,
          price: 3000,
          netQuantity: '907 g',
          thirdPartyDetails: {
            manufacturerName: 'ON Mfg',
            manufacturerAddress: '123 Street, City',
            packerOrImporter: 'ON India Pvt Ltd',
            countryOfOrigin: 'India',
            bestBeforeOrExpiry: '2020-01-01',
            batchNumber: 'B-OLD-01',
            manufacturerFssai: '10012345000123',
            consumerCareContact: 'care@example.com'
          }
        })
      });
      assert.strictEqual(r.status, 400);
      assert.strictEqual(r.body.code, 'EXPIRED_PRODUCT');
    });

    await test('8. Complete third-party product publishes & private fields NEVER leak publicly', async () => {
      const r = await req(`/products/${draftTp.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          status: 'published',
          mrp: 3500,
          price: 3000,
          netQuantity: '907 g',
          thirdPartyDetails: {
            manufacturerName: 'ON Mfg',
            manufacturerAddress: '123 Street, City',
            packerOrImporter: 'ON India Pvt Ltd',
            countryOfOrigin: 'India',
            bestBeforeOrExpiry: '2030-12-31',
            batchNumber: 'B-LIVE-01',
            manufacturerFssai: '10012345000123',
            consumerCareContact: 'care@example.com'
          }
        })
      });
      assert.strictEqual(r.status, 200);
      publishedTp = r.body.product;
      assert.strictEqual(publishedTp.status, 'published');

      // Admin sees private fields
      assert.strictEqual(publishedTp.privateProcurement.purchaseInvoiceRef, 'INV-SECRET-99');

      // Public list NEVER leaks private fields
      const pubList = await req('/products?scope=public');
      assert.strictEqual(pubList.status, 200);
      const foundList = pubList.body.products.find((p) => p.id === publishedTp.id);
      assert.ok(foundList, 'Published third-party product must be visible publicly');
      assert.strictEqual(foundList.privateProcurement, undefined);
      assert.strictEqual(JSON.stringify(foundList).includes('INV-SECRET-99'), false);

      // Public detail NEVER leaks private fields
      const pubDetail = await req(`/products/${publishedTp.id}?scope=public`);
      assert.strictEqual(pubDetail.status, 200);
      assert.strictEqual(pubDetail.body.product.privateProcurement, undefined);
      assert.strictEqual(JSON.stringify(pubDetail.body).includes('Secret Distributor'), false);
    });

    await test('9. Unrelated update preserves privateProcurement', async () => {
      const r = await req(`/products/${publishedTp.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ badge: 'Imported' })
      });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.body.product.privateProcurement.supplier, 'Secret Distributor Pvt Ltd');
    });

    await test('10. Duplicating third-party product clears batch, expiry, stock and starts as draft', async () => {
      const r = await req(`/products/${publishedTp.id}/duplicate`, {
        method: 'POST',
        headers: adminHeaders
      });
      assert.strictEqual(r.status, 201);
      const copy = r.body.product;
      assert.strictEqual(copy.status, 'draft');
      assert.strictEqual(copy.brand, brandOn.name);
      assert.strictEqual(copy.stock, 0);
      assert.strictEqual(copy.thirdPartyDetails.batchNumber, '');
      assert.strictEqual(copy.thirdPartyDetails.bestBeforeOrExpiry, '');
      assert.strictEqual(copy.thirdPartyDetails.manufacturerName, 'ON Mfg');
      assert.ok(copy.sku.startsWith('TP-'));
    });

    await test('11. Brand rename cascades to linked products', async () => {
      const r = await req(`/brands/${brandOn.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ name: 'Optimum Nutrition Global' })
      });
      assert.strictEqual(r.status, 200);
      assert.ok(r.body.updatedProductsCount >= 1);
      const refreshed = await Product.findOne({ id: publishedTp.id }).lean();
      assert.strictEqual(refreshed.brand, 'Optimum Nutrition Global');
    });

    await test('12. Brand with products cannot be deleted; empty brand can', async () => {
      const delUsed = await req(`/brands/${brandOn.id}`, {
        method: 'DELETE',
        headers: adminHeaders
      });
      assert.strictEqual(delUsed.status, 400);

      const delEmpty = await req(`/brands/${brandEmpty.id}`, {
        method: 'DELETE',
        headers: adminHeaders
      });
      assert.strictEqual(delEmpty.status, 200);
    });

    await test('13. Deactivating a brand hides its third-party products publicly & blocks new ones', async () => {
      const deact = await req(`/brands/${brandOn.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ isActive: false })
      });
      assert.strictEqual(deact.status, 200);

      const pubList = await req('/products?scope=public');
      assert.strictEqual(pubList.body.products.some((p) => p.id === publishedTp.id), false);

      const pubDetail = await req(`/products/${publishedTp.id}?scope=public`);
      assert.strictEqual(pubDetail.status, 404);

      const blockedNew = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'Blocked Inactive Brand Product',
          brand: 'Optimum Nutrition Global',
          brandId: brandOn.id,
          price: 1500,
          stock: 10
        })
      });
      assert.strictEqual(blockedNew.status, 400);

      // Re-activate for next test
      await req(`/brands/${brandOn.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ isActive: true })
      });
    });

    await test('14. Expired published product in DB is rejected by cart add API', async () => {
      await Product.updateOne(
        { id: publishedTp.id },
        { $set: { 'thirdPartyDetails.bestBeforeOrExpiry': '2020-01-01' } }
      );
      const cartRes = await req('/cart/add', {
        method: 'POST',
        headers: custHeaders,
        body: JSON.stringify({ productId: publishedTp.id, quantity: 1 })
      });
      assert.strictEqual(cartRes.status, 400);
      // Restore valid future expiry for subsequent tests
      await Product.updateOne(
        { id: publishedTp.id },
        { $set: { 'thirdPartyDetails.bestBeforeOrExpiry': '2030-12-31' } }
      );
    });

    await test('15. Deactivated brand product is rejected by cart add, update, sync, and order creation', async () => {
      // Deactivate brand
      const deact = await req(`/brands/${brandOn.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ isActive: false })
      });
      assert.strictEqual(deact.status, 200);

      const addRes = await req('/cart/add', {
        method: 'POST',
        headers: custHeaders,
        body: JSON.stringify({ productId: publishedTp.id, quantity: 1 })
      });
      assert.strictEqual(addRes.status, 400);

      const updRes = await req('/cart/update', {
        method: 'PUT',
        headers: custHeaders,
        body: JSON.stringify({ productId: publishedTp.id, quantity: 2 })
      });
      assert.strictEqual(updRes.status, 400);

      const syncRes = await req('/cart/sync', {
        method: 'POST',
        headers: { ...custHeaders, 'Idempotency-Key': `tp-sync-deact-${Date.now()}` },
        body: JSON.stringify({
          mode: 'merge',
          items: [{ productId: publishedTp.id, quantity: 1 }]
        })
      });
      assert.strictEqual(syncRes.status, 400);

      const orderRes = await req('/orders', {
        method: 'POST',
        headers: { ...custHeaders, 'Idempotency-Key': `tp-order-deact-${Date.now()}` },
        body: JSON.stringify({
          paymentMethod: 'COD',
          items: [{ productId: publishedTp.id, quantity: 1 }],
          shippingAddress: {
            fullName: 'TP Tester',
            phone: '9876543211',
            addressLine1: '123 Test St',
            city: 'Delhi',
            state: 'Delhi',
            pincode: '110092'
          }
        })
      });
      assert.strictEqual(orderRes.status, 400);

      // Reactivate brand
      await req(`/brands/${brandOn.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ isActive: true })
      });
    });

    await test('16. Per-variant MRP validation & missing variant MRP blocks publishing', async () => {
      const badVarMrp = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'TP Variant MRP Check',
          brand: 'Optimum Nutrition Global',
          brandId: brandOn.id,
          price: 2000,
          variants: [
            { flavour: 'Choco', size: '1 kg', netQuantity: '1 kg', price: 2500, mrp: 2200, stock: 5 }
          ]
        })
      });
      assert.strictEqual(badVarMrp.status, 400);

      const missingVarMrpPub = await req('/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productSource: 'third_party',
          name: 'TP Missing Var MRP',
          brand: 'Optimum Nutrition Global',
          brandId: brandOn.id,
          status: 'published',
          price: 2000,
          variants: [
            { flavour: 'Choco', size: '1 kg', netQuantity: '1 kg', price: 2000, stock: 5 }
          ],
          thirdPartyDetails: {
            manufacturerName: 'ON Mfg',
            manufacturerAddress: '123 Street',
            packerOrImporter: 'ON India',
            countryOfOrigin: 'India',
            bestBeforeOrExpiry: '2030-12-31',
            batchNumber: 'B-VAR-1',
            manufacturerFssai: '10012345000123',
            consumerCareContact: 'care@example.com'
          }
        })
      });
      assert.strictEqual(missingVarMrpPub.status, 400);
      assert.ok(missingVarMrpPub.body.missingFields?.includes('mrp (per variant)'));
    });

    await test('17. Backup includes brands & privateProcurement; older restore preserves existing values', async () => {
      const backupRes = await req('/content/backup', {
        headers: superHeaders
      });
      assert.strictEqual(backupRes.status, 200);
      assert.ok(Array.isArray(backupRes.body.database.brands));
      assert.ok(backupRes.body.database.brands.some((b) => b.id === brandOn.id));
      const backedProd = backupRes.body.database.products.find((p) => p.id === publishedTp.id);
      assert.ok(backedProd);
      assert.strictEqual(backedProd.privateProcurement.purchaseInvoiceRef, 'INV-SECRET-99');

      // Simulate older backup without brands and without privateProcurement
      const olderProducts = backupRes.body.database.products.map((p) => {
        const { privateProcurement: _omit, ...oldP } = p;
        return oldP;
      });
      const restoreRes = await req('/content/restore', {
        method: 'POST',
        headers: superHeaders,
        body: JSON.stringify({
          database: {
            products: olderProducts
          }
        })
      });
      assert.strictEqual(restoreRes.status, 200);

      // Existing brand and privateProcurement must remain intact
      const brandAfter = await req('/brands', { headers: adminHeaders });
      assert.ok(brandAfter.body.brands.some((b) => b.id === brandOn.id));
      const prodAfter = await Product.findOne({ id: publishedTp.id }).select('+privateProcurement').lean();
      assert.strictEqual(prodAfter.privateProcurement.purchaseInvoiceRef, 'INV-SECRET-99');
    });

    await test('18. bestBeforeOrExpiry accepts only real YYYY-MM-DD dates on POST and PUT', async () => {
      const invalidDates = ['2026-02-30', '2026-13-01', '31-12-2027', 'Dec 2027', 'soon'];
      for (const badDate of invalidDates) {
        const postRes = await req('/products', {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            productSource: 'third_party',
            name: `TP Bad Date ${badDate.replace(/[^a-z0-9]/gi, '')}`,
            brand: 'Optimum Nutrition Global',
            brandId: brandOn.id,
            price: 1500,
            stock: 5,
            thirdPartyDetails: { bestBeforeOrExpiry: badDate }
          })
        });
        assert.strictEqual(postRes.status, 400, `POST should reject "${badDate}"`);

        const putRes = await req(`/products/${publishedTp.id}`, {
          method: 'PUT',
          headers: adminHeaders,
          body: JSON.stringify({
            thirdPartyDetails: { bestBeforeOrExpiry: badDate }
          })
        });
        assert.strictEqual(putRes.status, 400, `PUT should reject "${badDate}"`);
      }
    });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectIsolatedTestDb();
  }

  console.log('\n--------------------------------------------------------------');
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('--------------------------------------------------------------\n');
  process.exit(failed > 0 ? 1 : 0);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
