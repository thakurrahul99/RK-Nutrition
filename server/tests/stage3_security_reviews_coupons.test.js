/**
 * RK Nutrition — Stage 3 Security, Reviews, Privacy & Coupon Regression Test Suite
 *
 * Tests all Stage 3 P0 & P1 fixes in isolation against MongoMemoryServer:
 *  1. Review authentication required (401 without token)
 *  2. Review duplicate prevention (409 on second review for same product/user)
 *  3. Review validation (integer 1..5 rating, comment length bounds 5..2000)
 *  4. Verified Purchase eligibility: strictly requires non-cancelled delivered or paid-prepaid order owned by user;
 *     explicitly rejects CANCELLED + PAID orders
 *  5. Public review PII stripping (userEmail & raw userId never leaked) & zero-review averageRating is 0 (not synthetic 5.0)
 *  6. Review owner edit/delete authorization & admin moderation/listing using rev-... ID
 *  7. Public /content strips SMTP settings; SUPER_ADMIN receives smtp metadata without smtp.pass; /logs strips userEmail
 *  8. Payment gateway-config hides keyId, keySecretMasked & webhookSecretMasked from CLIENT_ADMIN; SUPER_ADMIN sees them
 *  9. Single-device logout revokes ONLY logged-out JWT (jti blacklist) leaving Device 2 active; allSessions=true revokes all
 * 10. Email change on PUT /api/auth/profile requires currentPassword and rotates tokenVersion
 * 11. Legacy null-userId orders matching customer email are NOT claimable/viewable/cancellable by customer
 * 12. Coupon admin validation rejects maxUses < 1, perCustomerLimit < 1, and invalid/missing calendar dates
 * 13. India business timezone (+05:30) coupon expiry boundary consistency across validator, cart, and order checkout
 * 14. Concurrent checkout coupon race: maxUses=1 & perCustomerLimit=1 enforce exactly 1 winner; stock failure rolls back coupon claim cleanly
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
import jwt from 'jsonwebtoken';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './helpers/testDb.js';
import {
  connectDb,
  ensureCriticalIndexes,
  Order,
  Product,
  Coupon,
  Cart,
  Review,
  User,
  RevokedToken,
  StoreSettings,
  getDb,
  saveDb
} from '../config/db.js';
import { executeAtomicOrderPlacement } from '../utils/inventory.js';
import { isCouponDateValid, parseCouponExpiryEndIst } from '../utils/coupons.js';
import app from '../index.js';

const PORT = 5563;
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

async function registerCustomer(label, idx) {
  const email = `stage3_${label}_${Date.now()}_${idx}@test.local`;
  const password = 'CustomerPassword@123';
  const res = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: `Stage3 ${label}`,
      email,
      password,
      phone: `98765432${String(idx).padStart(2, '0')}`
    })
  });
  assert.strictEqual(res.status, 201, `Expected 201 registering ${label}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return { email, password, token: res.body.token, user: res.body.user };
}

async function loginRole(email, password, portal) {
  const res = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, portal })
  });
  assert.strictEqual(res.status, 200, `Login failed for ${portal}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

async function runSuite() {
  console.log('\n==============================================================');
  console.log('  RK NUTRITION — STAGE 3 SECURITY, REVIEWS & COUPONS SUITE');
  console.log('==============================================================\n');

  await connectIsolatedTestDb();
  await connectDb();
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  const adminToken = await loginRole(
    process.env.CLIENT_ADMIN_EMAIL || 'storeowner@rknutrition.com',
    process.env.CLIENT_ADMIN_PASSWORD || 'StoreOwner@2026!',
    'CLIENT_ADMIN'
  );
  const superAdminToken = await loginRole(
    process.env.SUPER_ADMIN_EMAIL || 'developer@rknutrition.com',
    process.env.SUPER_ADMIN_PASSWORD || 'DevSuperAdmin@2026!',
    'SUPER_ADMIN'
  );

  // Seed isolated Stage 3 test product
  const testProdId = `stage3-whey-${Date.now()}`;
  const prodRes = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Stage3 Isolate Whey',
      slug: testProdId,
      category: 'protein',
      price: 2500,
      stock: 50,
      status: 'published',
      visibility: true
    })
  });
  assert.strictEqual(prodRes.status, 201, `Seed product failed: ${JSON.stringify(prodRes.body)}`);

  const alice = await registerCustomer('alice', 1);
  const bob = await registerCustomer('bob', 2);
  const charlie = await registerCustomer('charlie', 3);

  try {
    // 1. Reviews Authentication Required
    await test('1. Unauthenticated POST /reviews rejected with 401', async () => {
      const res = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: 5, comment: 'Trying anonymous review spam.' })
      });
      assert.strictEqual(res.status, 401);
    });

    // 2. Zero-review rating defaults cleanly to 0 (no synthetic 5.0)
    await test('2. Product with 0 approved reviews returns averageRating: 0 & count: 0', async () => {
      const listRes = await req(`/products/${testProdId}/reviews`);
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.body.count, 0);
      assert.strictEqual(listRes.body.averageRating, 0);

      const detailRes = await req(`/products/${testProdId}`);
      assert.strictEqual(detailRes.status, 200);
      assert.strictEqual(detailRes.body.product.reviewsCount, 0);
      assert.strictEqual(detailRes.body.product.rating, null);
    });

    // 3. Review Validation Bounds (non-integer rating, short comment, oversized comment)
    await test('3. Invalid review rating & comment bounds rejected with 400', async () => {
      const r1 = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ rating: 4.5, comment: 'Half star test comment' })
      });
      assert.strictEqual(r1.status, 400);

      const r2 = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ rating: 6, comment: 'Out of range star rating' })
      });
      assert.strictEqual(r2.status, 400);

      const r3 = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ rating: 5, comment: 'tiny' })
      });
      assert.strictEqual(r3.status, 400);
    });

    // 4. Verified Purchase Logic: CANCELLED+PAID does NOT qualify; DELIVERED or PREPAID+PAID qualifies
    await test('4. Verified Purchase requires non-cancelled order owned by user (CANCELLED+PAID excluded)', async () => {
      // Bob has ONLY a CANCELLED + PAID order
      await Order.create({
        id: `ORD-CANCELLED-PAID-${Date.now()}`,
        orderNumber: 9100001,
        userId: bob.user.id,
        customer: {
          name: bob.user.name,
          email: bob.email,
          phone: '9876543202',
          address: '10 Cancelled Lane',
          city: 'Mumbai',
          pincode: '400001'
        },
        items: [{ productId: testProdId, name: 'Stage3 Isolate Whey', quantity: 1, price: 2500, total: 2500 }],
        subtotal: 2500,
        total: 2500,
        paymentMethod: 'UPI',
        paymentStatus: 'PAID',
        orderStatus: 'CANCELLED',
        isDeleted: false
      });

      const bobRevRes = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ rating: 4, title: 'Cancelled order user', comment: 'Should NOT get verified badge.' })
      });
      assert.strictEqual(bobRevRes.status, 201);
      assert.strictEqual(bobRevRes.body.review.isVerifiedPurchase, false, 'CANCELLED+PAID must not mark review verified');

      // Alice has a DELIVERED COD order -> verified
      await Order.create({
        id: `ORD-DELIVERED-ALICE-${Date.now()}`,
        orderNumber: 9100002,
        userId: alice.user.id,
        customer: {
          name: alice.user.name,
          email: alice.email,
          phone: '9876543201',
          address: '20 Verified Street',
          city: 'Delhi',
          pincode: '110001'
        },
        items: [{ productId: testProdId, name: 'Stage3 Isolate Whey', quantity: 1, price: 2500, total: 2500 }],
        subtotal: 2500,
        total: 2500,
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        orderStatus: 'DELIVERED',
        isDeleted: false
      });

      const aliceRevRes = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ rating: 5, title: 'Genuine Buyer', comment: 'Delivered order grants verified purchase status.' })
      });
      assert.strictEqual(aliceRevRes.status, 201);
      assert.strictEqual(aliceRevRes.body.review.isVerifiedPurchase, true);
    });

    // 5. Duplicate Review Prevention & PII Stripping
    await test('5. Duplicate review returns 409 & public responses omit userEmail and raw userId', async () => {
      const dupRes = await req(`/products/${testProdId}/reviews`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ rating: 5, comment: 'Attempting a second review for same product.' })
      });
      assert.strictEqual(dupRes.status, 409);

      const pubListPending = await req(`/products/${testProdId}/reviews`);
      assert.strictEqual(pubListPending.status, 200);
      assert.strictEqual(pubListPending.body.reviews.length, 1, 'Only verified buyer review should be public before admin approves non-buyer review');

      // Approve bob's pending non-buyer review via admin endpoint so PII check inspects both
      const bobAdminList = await req('/products/reviews/admin', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const bobPending = (bobAdminList.body.reviews || []).find((r) => r.status === 'pending' && r.productId === testProdId);
      assert.ok(bobPending, 'Expected non-buyer review to be pending in admin list');
      const approveBob = await req(`/products/reviews/${bobPending.id}/status`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'approved' })
      });
      assert.strictEqual(approveBob.status, 200);

      const pubList = await req(`/products/${testProdId}/reviews`);
      assert.strictEqual(pubList.status, 200);
      assert.strictEqual(pubList.body.reviews.length, 2);
      for (const r of pubList.body.reviews) {
        assert.strictEqual(r.userEmail, undefined, 'userEmail leaked in public review');
        assert.strictEqual(r.userId, undefined, 'raw userId leaked in public review');
      }
      // Authenticated caller sees own flag cleanly without exposing other user IDs
      const aliceView = await req(`/products/${testProdId}/reviews`, {
        headers: { Authorization: `Bearer ${alice.token}` }
      });
      const ownFlags = aliceView.body.reviews.map((r) => Boolean(r.isOwnReview)).sort();
      assert.deepStrictEqual(ownFlags, [false, true]);
    });

    // 6. Owner Edit/Delete Auth & Admin Listing + Status Moderation using rev-... id
    await test('6. Review ownership enforced; Admin lists & moderates by rev-... id', async () => {
      const listRes = await req('/products/reviews/admin', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(listRes.status, 200);
      const bobReview = listRes.body.reviews.find((r) => r.productId === testProdId && r.title === 'Cancelled order user');
      assert(bobReview && bobReview.id.startsWith('rev-'), 'Admin listing should include rev-... review ID');

      // Customer blocked from admin review listing
      const custAdminRes = await req('/products/reviews/admin', {
        headers: { Authorization: `Bearer ${alice.token}` }
      });
      assert.strictEqual(custAdminRes.status, 403);

      // Charlie cannot edit or delete Bob's review
      const editForbidden = await req(`/products/reviews/${bobReview.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${charlie.token}` },
        body: JSON.stringify({ rating: 1, comment: 'Tampered comment by stranger' })
      });
      assert.strictEqual(editForbidden.status, 403);

      const delForbidden = await req(`/products/reviews/${bobReview.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${charlie.token}` }
      });
      assert.strictEqual(delForbidden.status, 403);

      // Bob can edit his own review
      const bobEdit = await req(`/products/reviews/${bobReview.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ rating: 3, comment: 'Updated my review honestly after cancellation.' })
      });
      assert.strictEqual(bobEdit.status, 200);
      assert.strictEqual(bobEdit.body.review.rating, 3);

      // Admin moderates Bob's review to rejected using rev-... id
      const modRes = await req(`/products/reviews/${bobReview.id}/status`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'rejected' })
      });
      assert.strictEqual(modRes.status, 200);
      assert.strictEqual(modRes.body.review.status, 'rejected');

      // Public listing now excludes rejected review
      const afterModPub = await req(`/products/${testProdId}/reviews`);
      assert.strictEqual(afterModPub.body.reviews.length, 1);

      // Bob can delete his own review
      const bobDel = await req(`/products/reviews/${bobReview.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bob.token}` }
      });
      assert.strictEqual(bobDel.status, 200);
    });

    // 7. Content SMTP Secret Isolation & Log Email Redaction
    await test('7. Public & CLIENT_ADMIN /content strip smtp; SUPER_ADMIN sees smtp without smtp.pass; /logs hides userEmail', async () => {
      await req('/content/advanced', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${superAdminToken}` },
        body: JSON.stringify({
          smtp: { host: 'smtp.example.com', port: '587', user: 'mailer@rknutrition.com', pass: 'SuperSecretSmtpPass!' }
        })
      });

      const pubContent = await req('/content');
      assert.strictEqual(pubContent.status, 200);
      assert.strictEqual(pubContent.body.content?.advanced?.smtp, undefined, 'Public /content must strip smtp');

      const adminContent = await req('/content', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(adminContent.body.content?.advanced?.smtp, undefined, 'CLIENT_ADMIN /content must strip smtp');

      const superContent = await req('/content', {
        headers: { Authorization: `Bearer ${superAdminToken}` }
      });
      assert.strictEqual(superContent.body.content?.advanced?.smtp?.host, 'smtp.example.com');
      assert.strictEqual(superContent.body.content?.advanced?.smtp?.pass, undefined, 'smtp.pass must never be returned');

      // Memory log fallback redaction & SUPER_ADMIN role gate check
      const adminLogsRes = await req('/content/logs', { headers: { Authorization: `Bearer ${adminToken}` } });
      assert.strictEqual(adminLogsRes.status, 403, 'CLIENT_ADMIN must not access system logs');

      const db = getDb();
      db.logs = [{ id: 'log-test', action: 'AUTH', message: 'Login OK', userEmail: 'private@customer.test', timestamp: new Date().toISOString() }];
      saveDb(db);
      const logsRes = await req('/content/logs', { headers: { Authorization: `Bearer ${superAdminToken}` } });
      assert.strictEqual(logsRes.status, 200);
      const firstLog = (logsRes.body.logs || []).find((l) => l.id === 'log-test');
      if (firstLog) {
        assert.strictEqual(firstLog.userEmail, undefined, 'Log output must not leak raw userEmail');
      }
    });

    // 8. Payment Gateway Config Secret Isolation
    await test('8. /payments/gateway-config hides keyId & masked secrets from CLIENT_ADMIN; exposes to SUPER_ADMIN', async () => {
      const clientAdminView = await req('/payments/gateway-config', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(clientAdminView.status, 200);
      assert.strictEqual(clientAdminView.body.gatewayConfig?.keyId, undefined, 'CLIENT_ADMIN must not receive keyId');
      assert.strictEqual(clientAdminView.body.gatewayConfig?.keySecretMasked, undefined);
      assert.strictEqual(clientAdminView.body.gatewayConfig?.webhookSecretMasked, undefined);

      const superAdminView = await req('/payments/gateway-config', {
        headers: { Authorization: `Bearer ${superAdminToken}` }
      });
      assert.strictEqual(superAdminView.status, 200);
      assert.notStrictEqual(superAdminView.body.gatewayConfig?.keyId, undefined, 'SUPER_ADMIN should inspect keyId status');
    });

    // 9. Single-Device Logout vs allSessions Global Revocation
    await test('9. Single-device logout revokes only current token (jti); allSessions revokes all devices', async () => {
      const session1 = await loginRole(charlie.email, charlie.password, null);
      const session2 = await loginRole(charlie.email, charlie.password, null);

      const logout1 = await req('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session1}` },
        body: JSON.stringify({})
      });
      assert.strictEqual(logout1.status, 200);

      // Session 1 must now be rejected (RevokedToken)
      const me1After = await req('/auth/me', { headers: { Authorization: `Bearer ${session1}` } });
      assert.strictEqual(me1After.status, 403, 'Logged-out session1 token must be rejected');

      // Session 2 must STILL remain valid (no accidental global logout)
      const me2After = await req('/auth/me', { headers: { Authorization: `Bearer ${session2}` } });
      assert.strictEqual(me2After.status, 200, 'Second device session2 must stay active on single-device logout');

      // Now sign out all devices
      const session3 = await loginRole(charlie.email, charlie.password, null);
      const logoutAll = await req('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session2}` },
        body: JSON.stringify({ allSessions: true })
      });
      assert.strictEqual(logoutAll.status, 200);

      const me2Revoked = await req('/auth/me', { headers: { Authorization: `Bearer ${session2}` } });
      const me3Revoked = await req('/auth/me', { headers: { Authorization: `Bearer ${session3}` } });
      assert.strictEqual(me2Revoked.status, 403);
      assert.strictEqual(me3Revoked.status, 403);

      // Refresh charlie token for subsequent assertions
      charlie.token = await loginRole(charlie.email, charlie.password, null);
    });

    // 10. Email Change Requires Current Password & Rotates Session
    await test('10. PUT /auth/profile requires currentPassword on email change & invalidates prior tokens', async () => {
      const oldToken = await loginRole(charlie.email, charlie.password, null);

      // Name/phone update works without currentPassword
      const nameOnlyRes = await req('/auth/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${charlie.token}` },
        body: JSON.stringify({ name: 'Charlie Updated' })
      });
      assert.strictEqual(nameOnlyRes.status, 200);

      // Email change without password fails
      const noPwRes = await req('/auth/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${charlie.token}` },
        body: JSON.stringify({ email: `new_${charlie.email}` })
      });
      assert.strictEqual(noPwRes.status, 400);

      // Email change with wrong password fails
      const badPwRes = await req('/auth/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${charlie.token}` },
        body: JSON.stringify({ email: `new_${charlie.email}`, currentPassword: 'WrongPassword!' })
      });
      assert.strictEqual(badPwRes.status, 400);

      // Email change with valid currentPassword succeeds, issues new token & revokes oldToken
      const goodRes = await req('/auth/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${charlie.token}` },
        body: JSON.stringify({ email: `new_${charlie.email}`, currentPassword: charlie.password })
      });
      assert.strictEqual(goodRes.status, 200);
      assert(goodRes.body.token, 'Expected refreshed token after email change');

      const staleCheck = await req('/auth/me', { headers: { Authorization: `Bearer ${oldToken}` } });
      assert.strictEqual(staleCheck.status, 403, 'Prior token must fail after email change tokenVersion increment');

      const freshCheck = await req('/auth/me', { headers: { Authorization: `Bearer ${goodRes.body.token}` } });
      assert.strictEqual(freshCheck.status, 200);
      charlie.email = `new_${charlie.email}`;
      charlie.token = goodRes.body.token;
    });

    // 11. Legacy null-userId Guest Orders Cannot Be Hijacked by Registering Same Email
    await test('11. Customer cannot view, cancel, or create payment on legacy userId:null order matching their email', async () => {
      const legacyOrderId = `ORD-LEGACY-${Date.now()}`;
      await Order.create({
        id: legacyOrderId,
        orderNumber: 9100003,
        userId: null,
        customer: {
          name: 'Guest Buyer',
          email: bob.email,
          phone: '9999999999',
          address: '30 Legacy Road',
          city: 'Pune',
          pincode: '411001'
        },
        items: [{ productId: testProdId, name: 'Stage3 Isolate Whey', quantity: 1, price: 2500, total: 2500 }],
        subtotal: 2500,
        total: 2500,
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        orderStatus: 'PENDING'
      });

      const myOrders = await req('/orders/my-orders', {
        headers: { Authorization: `Bearer ${bob.token}` }
      });
      assert.strictEqual(myOrders.status, 200);
      assert.strictEqual(
        (myOrders.body.orders || []).some((o) => o.id === legacyOrderId),
        false,
        'Legacy userId:null order must not appear in my-orders'
      );

      const getRes = await req(`/orders/${legacyOrderId}`, {
        headers: { Authorization: `Bearer ${bob.token}` }
      });
      assert.strictEqual(getRes.status, 403);

      const cancelRes = await req(`/orders/${legacyOrderId}/cancel`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ reason: 'Unauthorized hijack test' })
      });
      assert.strictEqual(cancelRes.status, 403);

      const payRes = await req('/payments/create-order', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ orderId: legacyOrderId })
      });
      assert.strictEqual(payRes.status, 403);
    });

    // 12. Coupon Admin Configuration Validation (maxUses < 1, perCustomerLimit < 1, Invalid Dates)
    await test('12. Admin discount routes reject maxUses < 1, perCustomerLimit < 1 & malformed expiry dates', async () => {
      const badMaxUses = await req('/discounts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ code: 'BADMAX', discountType: 'percentage', discountValue: 10, maxUses: 0, expiryDate: '2099-12-31' })
      });
      assert.strictEqual(badMaxUses.status, 400);

      const badPerCust = await req('/discounts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ code: 'BADPERC', discountType: 'percentage', discountValue: 10, maxUses: 10, perCustomerLimit: 0, expiryDate: '2099-12-31' })
      });
      assert.strictEqual(badPerCust.status, 400);

      const badDate = await req('/discounts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ code: 'BADDATE', discountType: 'percentage', discountValue: 10, maxUses: 10, expiryDate: '2026-02-30' })
      });
      assert.strictEqual(badDate.status, 400);
    });

    // 13. India Business Timezone (+05:30) Boundary & Fail-Closed Invalid Date Across All Coupon Paths
    await test('13. IST (+05:30) coupon expiry boundary & fail-closed behavior enforced consistently', async () => {
      // 2026-12-29T23:59:59.999+05:30 == 2026-12-29T18:29:59.999Z
      const parsedEnd = parseCouponExpiryEndIst('2026-12-29');
      assert(parsedEnd instanceof Date);
      assert.strictEqual(parsedEnd.toISOString(), '2026-12-29T18:29:59.999Z');

      // 18:00:00Z = 23:30:00 IST on 2026-12-29 (still valid in India!)
      assert.strictEqual(isCouponDateValid('2026-12-29', new Date('2026-12-29T18:00:00.000Z')), true);
      // 18:30:05Z = 00:00:05 IST on 2026-12-30 (expired in India!)
      assert.strictEqual(isCouponDateValid('2026-12-29', new Date('2026-12-29T18:30:05.000Z')), false);
      // Invalid dates must ALWAYS fail closed
      assert.strictEqual(isCouponDateValid('2026-02-30'), false);
      assert.strictEqual(isCouponDateValid('not-a-date'), false);
      assert.strictEqual(isCouponDateValid(''), false);

      // Seed expired IST coupon (yesterday IST)
      const yesterdayIst = new Date(Date.now() - 36 * 60 * 60 * 1000 + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      await Coupon.create({
        id: `cpn-exp-${Date.now()}`,
        code: 'EXPIST10',
        discountType: 'percentage',
        discountValue: 10,
        minCartValue: 0,
        maxUses: 10,
        usedCount: 0,
        perCustomerLimit: 1,
        usedByCustomers: [],
        expiryDate: yesterdayIst,
        isActive: true
      });

      const valRes = await req('/discounts/validate', {
        method: 'POST',
        body: JSON.stringify({ code: 'EXPIST10', cartTotal: 2500 })
      });
      assert.strictEqual(valRes.status, 400);

      const cartRes = await req('/cart/coupon', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ code: 'EXPIST10' })
      });
      assert.strictEqual(cartRes.status, 400);

      const orderRes = await req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({
          customer: { name: alice.user.name, email: alice.email, phone: '9876543201', address: '123 Test', city: 'Mumbai', state: 'MH', pincode: '400001' },
          items: [{ productId: testProdId, quantity: 1 }],
          paymentMethod: 'COD',
          couponCode: 'EXPIST10'
        })
      });
      assert.strictEqual(orderRes.status, 400);
    });

    // 14. Concurrent Coupon Race (maxUses=1, perCustomerLimit=1) & Stock-Fail Coupon Rollback
    await test('14. Concurrent checkout respects maxUses=1 atomically & rolls back coupon claim on insufficient stock', async () => {
      const code = `RACE1_${Date.now()}`.toUpperCase();
      const tomorrowIst = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await Coupon.create({
        id: `cpn-race-${Date.now()}`,
        code,
        discountType: 'fixed',
        discountValue: 500,
        minCartValue: 0,
        maxUses: 1,
        usedCount: 0,
        perCustomerLimit: 1,
        usedByCustomers: [],
        expiryDate: tomorrowIst,
        isActive: true
      });

      const makeCheckout = (cust, idx) =>
        req('/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cust.token}`,
            'Idempotency-Key': `race-coupon-${idx}-${Date.now()}`
          },
          body: JSON.stringify({
            customer: { name: cust.user.name, email: cust.email, phone: '9876543201', address: '123 Race St', city: 'Delhi', state: 'DL', pincode: '110001' },
            items: [{ productId: testProdId, quantity: 1 }],
            paymentMethod: 'COD',
            couponCode: code
          })
        });

      const [rAlice, rBob, rCharlie] = await Promise.all([
        makeCheckout(alice, 1),
        makeCheckout(bob, 2),
        makeCheckout(charlie, 3)
      ]);

      const successes = [rAlice, rBob, rCharlie].filter((r) => r.status === 201);
      const failures = [rAlice, rBob, rCharlie].filter((r) => r.status !== 201);
      assert.strictEqual(successes.length, 1, `Expected strictly 1 winner on maxUses=1 race, got ${successes.length}`);
      assert.strictEqual(failures.length, 2);

      const couponDoc = await Coupon.findOne({ code }).lean();
      assert.strictEqual(couponDoc.usedCount, 1);
      assert.strictEqual(couponDoc.usedByCustomers.length, 1);

      // Verify coupon claim rolls back cleanly if stock deduction fails during checkout
      const rbCode = `ROLLBACK_${Date.now()}`.toUpperCase();
      await Coupon.create({
        id: `cpn-rb-${Date.now()}`,
        code: rbCode,
        discountType: 'fixed',
        discountValue: 300,
        minCartValue: 0,
        maxUses: 5,
        usedCount: 0,
        perCustomerLimit: 1,
        usedByCustomers: [],
        expiryDate: tomorrowIst,
        isActive: true
      });

      // Request exceeding remaining stock (asking 999 units)
      const failStockOrder = await req('/orders', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bob.token}`,
          'Idempotency-Key': `rb-coupon-${Date.now()}`
        },
        body: JSON.stringify({
          customer: { name: bob.user.name, email: bob.email, phone: '9876543202', address: '123 RB St', city: 'Pune', state: 'MH', pincode: '411001' },
          items: [{ productId: testProdId, quantity: 999 }],
          paymentMethod: 'COD',
          couponCode: rbCode
        })
      });
      assert.strictEqual(failStockOrder.status, 400);

      const rbCouponAfter = await Coupon.findOne({ code: rbCode }).lean();
      assert.strictEqual(rbCouponAfter.usedCount, 0, 'Coupon usedCount must roll back when stock deduction fails');
      assert.strictEqual(rbCouponAfter.usedByCustomers.length, 0, 'usedByCustomers must roll back when stock fails');
    });

    // 15. Same-Customer Concurrent Checkout Race Enforces perCustomerLimit=1 & Safe Content Restore Preserves Users
    await test('15. Concurrent checkout enforces perCustomerLimit=1 & POST /content/restore cannot overwrite users/orders', async () => {
      const perCustCode = `PERCUST1_${Date.now()}`.toUpperCase();
      const tomorrowIst = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await Coupon.create({
        id: `cpn-pc-${Date.now()}`,
        code: perCustCode,
        discountType: 'fixed',
        discountValue: 200,
        minCartValue: 0,
        maxUses: 10,
        usedCount: 0,
        perCustomerLimit: 1,
        usedByCustomers: [],
        expiryDate: tomorrowIst,
        isActive: true
      });

      const sendSameCust = (n) =>
        req('/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${charlie.token}`,
            'Idempotency-Key': `percust-${n}-${Date.now()}`
          },
          body: JSON.stringify({
            customer: { name: charlie.user.name, email: charlie.email, phone: '9876543203', address: '123 PC St', city: 'Pune', state: 'MH', pincode: '411001' },
            items: [{ productId: testProdId, quantity: 1 }],
            paymentMethod: 'COD',
            couponCode: perCustCode
          })
        });

      const [c1, c2] = await Promise.all([sendSameCust(1), sendSameCust(2)]);
      const pcWins = [c1, c2].filter((r) => r.status === 201);
      const pcFails = [c1, c2].filter((r) => r.status !== 201);
      assert.strictEqual(pcWins.length, 1, `Expected strictly 1 win on perCustomerLimit=1 race, got ${pcWins.length}`);
      assert.strictEqual(pcFails.length, 1);

      const userCountBefore = await User.countDocuments();
      const restoreRes = await req('/content/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superAdminToken}` },
        body: JSON.stringify({
          database: {
            products: [],
            users: [{ id: 'attacker', email: 'hack@evil.test', role: 'SUPER_ADMIN' }],
            content: { branding: { storeName: 'RK NUTRITION' } }
          }
        })
      });
      assert.strictEqual(restoreRes.status, 200);
      const userCountAfter = await User.countDocuments();
      assert.strictEqual(userCountAfter, userCountBefore, 'POST /content/restore must not alter users collection');
      const injectedUser = await User.findOne({ email: 'hack@evil.test' }).lean();
      assert.strictEqual(injectedUser, null, 'POST /content/restore must not inject arbitrary users');
    });

    // 16. Legacy JWT without jti rejected cleanly (401 LEGACY_TOKEN_REAUTH_REQUIRED)
    await test('16. Legacy JWT lacking jti is rejected with 401 on /auth/me and /auth/logout', async () => {
      const legacyToken = jwt.sign(
        { id: alice.user.id, email: alice.email, role: 'CUSTOMER', name: alice.user.name, tv: 0 },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      const meRes = await req('/auth/me', {
        headers: { Authorization: `Bearer ${legacyToken}` }
      });
      assert.strictEqual(meRes.status, 401);
      assert.strictEqual(meRes.body.code, 'LEGACY_TOKEN_REAUTH_REQUIRED');

      const logoutRes = await req('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${legacyToken}` },
        body: JSON.stringify({})
      });
      assert.strictEqual(logoutRes.status, 401);
      assert.notStrictEqual(logoutRes.body.serverRevoked, true);
    });

    // 17. Fail-closed RevokedToken lookup error & logout DB write failure
    await test('17. RevokedToken DB error fails closed with 503 & logout error returns serverRevoked:false', async () => {
      const origExists = RevokedToken.exists.bind(RevokedToken);
      const origUpdateOne = RevokedToken.updateOne.bind(RevokedToken);

      try {
        RevokedToken.exists = async () => {
          throw new Error('Simulated RevokedToken lookup outage');
        };
        const failClosedRes = await req('/auth/me', {
          headers: { Authorization: `Bearer ${alice.token}` }
        });
        assert.strictEqual(failClosedRes.status, 503);
        assert.strictEqual(failClosedRes.body.code, 'AUTH_SERVICE_UNAVAILABLE');
      } finally {
        RevokedToken.exists = origExists;
      }

      try {
        RevokedToken.updateOne = async () => {
          throw new Error('Simulated logout write failure');
        };
        const failLogoutRes = await req('/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({})
        });
        assert.strictEqual(failLogoutRes.status, 500);
        assert.strictEqual(failLogoutRes.body.serverRevoked, false);
      } finally {
        RevokedToken.updateOne = origUpdateOne;
      }

      // Alice's token must still remain valid because write failed
      const stillValid = await req('/auth/me', {
        headers: { Authorization: `Bearer ${alice.token}` }
      });
      assert.strictEqual(stillValid.status, 200);
    });

    // 18. Atomic coupon rollback preserves previous redemption when perCustomerLimit=2
    await test('18. Coupon rollback removes ONLY 1 userId entry (preserves prior redemption on perCustomerLimit=2)', async () => {
      const code = `TWOUSE_${Date.now()}`.toUpperCase();
      const tomorrowIst = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const couponDoc = await Coupon.create({
        id: `cpn-2use-${Date.now()}`,
        code,
        discountType: 'fixed',
        discountValue: 100,
        minCartValue: 0,
        maxUses: 10,
        usedCount: 1,
        perCustomerLimit: 2,
        usedByCustomers: [alice.user.id],
        expiryDate: tomorrowIst,
        isActive: true
      });

      const prodDoc = await Product.findOne({ id: testProdId }).lean();
      // Attempt order demanding way more stock than available so coupon is claimed then rolled back
      let threw = false;
      try {
        await executeAtomicOrderPlacement({
          stockUpdates: [{ product: prodDoc, variant: null, qty: 99999 }],
          verifiedItems: [{ productId: prodDoc.id, name: prodDoc.name, price: prodDoc.price, quantity: 99999, total: prodDoc.price * 99999 }],
          targetCoupon: couponDoc.toObject(),
          userId: alice.user.id,
          buildOrderDoc: (num) => ({ id: `ORD-FAIL-${num}`, orderNumber: num })
        });
      } catch {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Expected stock failure to throw and trigger rollback');

      const afterRollback = await Coupon.findOne({ code }).lean();
      assert.strictEqual(afterRollback.usedCount, 1, 'Prior successful usedCount=1 must be preserved');
      assert.deepStrictEqual(
        afterRollback.usedByCustomers,
        [alice.user.id],
        'Rollback must remove only the failed claim, keeping the prior successful redemption'
      );

      // Now verify concurrent claim + rollback still keeps exact count of 1
      const results = await Promise.allSettled([
        executeAtomicOrderPlacement({
          stockUpdates: [{ product: prodDoc, variant: null, qty: 99999 }],
          verifiedItems: [{ productId: prodDoc.id, name: prodDoc.name, price: prodDoc.price, quantity: 99999, total: prodDoc.price * 99999 }],
          targetCoupon: couponDoc.toObject(),
          userId: alice.user.id,
          buildOrderDoc: (num) => ({ id: `ORD-FAIL2-${num}`, orderNumber: num })
        }),
        executeAtomicOrderPlacement({
          stockUpdates: [{ product: prodDoc, variant: null, qty: 99999 }],
          verifiedItems: [{ productId: prodDoc.id, name: prodDoc.name, price: prodDoc.price, quantity: 99999, total: prodDoc.price * 99999 }],
          targetCoupon: couponDoc.toObject(),
          userId: bob.user.id,
          buildOrderDoc: (num) => ({ id: `ORD-FAIL3-${num}`, orderNumber: num })
        })
      ]);
      assert.strictEqual(results.every((r) => r.status === 'rejected'), true);

      const afterConcurrent = await Coupon.findOne({ code }).lean();
      assert.strictEqual(afterConcurrent.usedCount, 1);
      assert.deepStrictEqual(afterConcurrent.usedByCustomers, [alice.user.id]);
    });

    // 19. Cart coupon consistency: maxUses=0 blocked & perCustomerLimit enforced per verified JWT
    await test('19. Cart API rejects maxUses:0 coupon discount & enforces perCustomerLimit via JWT (ignores spoofed userId)', async () => {
      const tomorrowIst = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const zeroCode = `ZERO_${Date.now()}`.toUpperCase();
      await Coupon.create({
        id: `cpn-zero-${Date.now()}`,
        code: zeroCode,
        discountType: 'fixed',
        discountValue: 500,
        minCartValue: 0,
        maxUses: 0,
        usedCount: 0,
        perCustomerLimit: 1,
        usedByCustomers: [],
        expiryDate: tomorrowIst,
        isActive: true
      });

      const zeroVal = await req('/cart/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ items: [{ productId: testProdId, quantity: 1 }], couponCode: zeroCode })
      });
      assert.strictEqual(zeroVal.status, 200);
      assert.strictEqual(zeroVal.body.appliedCoupon, null, 'maxUses:0 must never produce active discount');
      assert.strictEqual(zeroVal.body.discountAmount, 0);

      // Persist legacy zero-maxUses coupon directly in cart and confirm GET /cart clears discount
      await Cart.updateOne(
        { userId: alice.user.id },
        { $set: { items: [{ productId: testProdId, quantity: 1 }], appliedCoupon: zeroCode } },
        { upsert: true }
      );
      const cartZero = await req('/cart', { headers: { Authorization: `Bearer ${alice.token}` } });
      assert.strictEqual(cartZero.status, 200);
      assert.strictEqual(cartZero.body.cart.appliedCoupon, null);
      assert.strictEqual(cartZero.body.cart.discountAmount, 0);

      // Multi-device perCustomerLimit=1 consistency
      const usedCode = `USED1_${Date.now()}`.toUpperCase();
      await Coupon.create({
        id: `cpn-used1-${Date.now()}`,
        code: usedCode,
        discountType: 'fixed',
        discountValue: 400,
        minCartValue: 0,
        maxUses: 10,
        usedCount: 1,
        perCustomerLimit: 1,
        usedByCustomers: [alice.user.id],
        expiryDate: tomorrowIst,
        isActive: true
      });

      await Cart.updateOne(
        { userId: alice.user.id },
        { $set: { items: [{ productId: testProdId, quantity: 1 }], appliedCoupon: usedCode } }
      );
      const cartAlice = await req('/cart', { headers: { Authorization: `Bearer ${alice.token}` } });
      assert.strictEqual(cartAlice.body.cart.appliedCoupon, null, 'Exhausted perCustomerLimit must not discount in GET /cart');

      // Another customer (Bob) still gets discount
      const valBob = await req('/cart/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ items: [{ productId: testProdId, quantity: 1 }], couponCode: usedCode })
      });
      assert.strictEqual(valBob.body.appliedCoupon?.code, usedCode);

      // Guest attempting to spoof Bob's userId gets treated as guest (req.user is null)
      const valAliceSpoof = await req('/cart/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ userId: bob.user.id, items: [{ productId: testProdId, quantity: 1 }], couponCode: usedCode })
      });
      assert.strictEqual(valAliceSpoof.body.appliedCoupon, null, 'Client-submitted userId must be ignored');
    });

    // 20. Startup index failure surfaces loudly instead of silently swallowing
    await test('20. ensureCriticalIndexes throws explicitly when a unique index fails to build', async () => {
      const origCartInit = Cart.init.bind(Cart);
      try {
        Cart.init = async () => {
          const dupErr = new Error('E11000 duplicate key error collection: rk_nutrition.carts index: userId_1');
          dupErr.code = 11000;
          throw dupErr;
        };
        let threw = false;
        let msg = '';
        try {
          await ensureCriticalIndexes();
        } catch (err) {
          threw = true;
          msg = err.message;
        }
        assert.strictEqual(threw, true, 'Expected ensureCriticalIndexes to reject on duplicate-key index failure');
        assert(msg.includes('Cart'), `Expected error message to name Cart, got: ${msg}`);
      } finally {
        Cart.init = origCartInit;
      }
    });

    // 21. Public review pagination, admin review userId stripping & content restore storeSettings allowlisting
    await test('21. Review pagination clamps limit<=50; admin review hides userId; /content/restore allowlists storeSettings', async () => {
      const pgProdId = `stage3-pg-${Date.now()}`;
      await req('/products', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Paginated Whey', slug: pgProdId, category: 'protein', price: 1500, stock: 20, status: 'published' })
      });
      for (let i = 1; i <= 5; i++) {
        await Review.create({
          id: `rev-pg-${Date.now()}-${i}`,
          productId: pgProdId,
          userId: `u-pg-${i}`,
          userName: `Reviewer ${i}`,
          userEmail: `r${i}@private.test`,
          rating: i <= 3 ? 5 : 4,
          comment: `Detailed review number ${i} for pagination check.`,
          status: 'approved'
        });
      }

      const page1 = await req(`/products/${pgProdId}/reviews?page=1&limit=2`);
      assert.strictEqual(page1.status, 200);
      assert.strictEqual(page1.body.reviews.length, 2);
      assert.strictEqual(page1.body.totalCount, 5);
      assert.strictEqual(page1.body.totalPages, 3);
      assert.strictEqual(page1.body.limit, 2);
      assert.strictEqual(page1.body.averageRating, 4.6);

      const clamped = await req(`/products/${pgProdId}/reviews?page=1&limit=999`);
      assert.strictEqual(clamped.body.limit, 50);

      const adminList = await req(`/products/reviews/admin?productId=${pgProdId}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(adminList.status, 200);
      assert.strictEqual(adminList.body.reviews[0].userId, undefined, 'Admin review listing must not leak raw userId');
      assert.strictEqual(adminList.body.reviews[0].userEmail, undefined);
      assert.strictEqual(adminList.body.reviews[0].hasAccount, true);

      // Content restore allowlists storeSettings and persists allowed keys to MongoDB
      const resRestore = await req('/content/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superAdminToken}` },
        body: JSON.stringify({
          database: {
            products: [],
            storeSettings: {
              shippingFee: 149,
              injectedBadKey: 'evil-value',
              gatewayConfig: { keySecret: 'override-attempt' }
            }
          }
        })
      });
      assert.strictEqual(resRestore.status, 200);
      const settingsDoc = await StoreSettings.findOne().lean();
      assert.strictEqual(settingsDoc.shippingFee, 149);
      assert.strictEqual(settingsDoc.injectedBadKey, undefined, 'Unallowlisted storeSettings field must be dropped');
      assert.notStrictEqual(settingsDoc.gatewayConfig?.keySecret, 'override-attempt');
    });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectIsolatedTestDb();
  }

  console.log('\n==============================================================');
  console.log(`  STAGE 3 RESULTS: ${passed} passed, ${failed} failed`);
  console.log('==============================================================\n');
  if (failed > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
