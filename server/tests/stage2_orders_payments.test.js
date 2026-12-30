/**
 * RK Nutrition — Stage 2 Payment & Order Reliability Regression Test Suite
 * Tests all 14 Stage 2 invariants in isolation against MongoMemoryServer:
 *   1. Concurrent payment verification + admin tracking update (no overwrite of payment info)
 *   2. Concurrent webhook delivery
 *   3. Duplicate payment verification
 *   4. Invalid order status transitions & manual prepaid payment guard
 *   5. Delivered / cancelled order restrictions
 *   6. Tracking update without valid shipment transition
 *   7. Unpaid prepaid order expiry (via service + admin endpoint)
 *   8. Captured payment protection & reconciliation during expiry
 *   9. Inventory restoration once only under concurrent cancel/expiry
 *  10. Coupon usage restoration once only
 *  11. Delayed webhook arriving after/during expiry (needsManualRefund flagged, stock stays restored)
 *  12. COD orders remain unaffected by unpaid expiry
 *  13. Unauthorized, active, & paid order deletion blocked; soft-archival of eligible cancelled order
 *  14. Failed expiry/gateway transient error skips safely & retry succeeds cleanly
 */

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });
dotenv.config();
process.env.NODE_ENV = 'test';

import http from 'http';
import crypto from 'crypto';
import assert from 'assert';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './helpers/testDb.js';
import { connectDb, Order, Product, Coupon, RestorationRecord } from '../config/db.js';
import { setRazorpayTransportForTests } from '../utils/razorpay.js';
import {
  expireAbandonedPrepaidOrders,
  recoverPendingOrderRestorations
} from '../utils/orderExpiry.js';
import {
  setRestorationHooksForTests,
  pruneReconciledRestorationKeys
} from '../utils/inventory.js';
import app from '../index.js';

const PORT = 5562;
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

const signHmac = (secret, payload) =>
  crypto.createHmac('sha256', secret).update(payload).digest('hex');

async function runSuite() {
  console.log('\n==============================================================');
  console.log('  RK NUTRITION — STAGE 2 PAYMENT & ORDER RELIABILITY SUITE');
  console.log('==============================================================\n');

  const helloInfo = await mongoose.connection.db.admin().command({ hello: 1 }).catch(() => ({}));
  const isReplSet = Boolean(helloInfo && helloInfo.setName);

  const KEY_ID = 'rzp_test_stage2_001';
  const KEY_SECRET = 'rzp_test_secret_stage2_001';
  const WEBHOOK_SECRET = 'whsec_test_stage2_001';

  const ts = Date.now();
  const regCust = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Stage2 Customer',
      email: `stage2_cust_${ts}@test.com`,
      password: 'Password@123',
      phone: '9876501234'
    })
  });
  assert.strictEqual(regCust.status, 201);
  const custToken = regCust.body.token;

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

  const cfgRes = await req('/payments/gateway-config', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({
      provider: 'razorpay',
      mode: 'test',
      keyId: KEY_ID,
      keySecret: KEY_SECRET,
      webhookSecret: WEBHOOK_SECRET
    })
  });
  assert.strictEqual(cfgRes.status, 200);

  // Create isolated product with variants
  const prodRes = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Stage2 Whey Isolate',
      slug: `stage2-whey-${ts}`,
      category: 'protein',
      price: 2000,
      salePrice: 1800,
      stock: 60,
      variants: [
        { id: 'v-1kg', name: '1 kg', flavour: 'Rich Choco', size: '1 kg', price: 2000, salePrice: 1800, stock: 40 },
        { id: 'v-2kg', name: '2 kg', flavour: 'Vanilla', size: '2 kg', price: 3600, salePrice: 3200, stock: 20 }
      ],
      status: 'published'
    })
  });
  assert.strictEqual(prodRes.status, 201);
  const productId = prodRes.body.product.id;

  // Create second isolated product for multi-item partial crash recovery test
  const prod2Res = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Stage2 Creatine Mono',
      slug: `stage2-creatine-${ts}`,
      category: 'creatine',
      price: 1000,
      salePrice: 900,
      stock: 20,
      variants: [
        { id: 's-1', name: '250g', flavour: 'Unflavoured', size: '250g', price: 1000, salePrice: 900, stock: 20 }
      ],
      status: 'published'
    })
  });
  assert.strictEqual(prod2Res.status, 201);
  const product2Id = prod2Res.body.product.id;

  // Create isolated coupon for expiry & cancel release tests
  const couponCode = `STAGE2${String(ts).slice(-4)}`;
  const createCouponRes = await req('/discounts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      code: couponCode,
      discountType: 'fixed',
      discountValue: 100,
      minCartValue: 500,
      maxUses: 50,
      perCustomerLimit: 20,
      isActive: true
    })
  });
  assert.strictEqual(createCouponRes.status, 201);

  const validCustomer = {
    name: 'Stage2 Customer',
    email: `stage2_cust_${ts}@test.com`,
    phone: '9876501234',
    address: '42 Iron Street',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001'
  };

  let mockTransportHandler = async () => ({ items: [] });
  setRazorpayTransportForTests(async (opts) => mockTransportHandler(opts));

  async function placeOrder({ paymentMethod = 'UPI', variantId = 'v-1kg', quantity = 1, coupon = '', keySuffix = '' }) {
    const key = `s2_${Date.now()}_${Math.random().toString(36).slice(2)}_${keySuffix}`;
    return req('/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${custToken}`,
        'Idempotency-Key': key
      },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId, variantId, quantity }],
        paymentMethod,
        ...(coupon ? { couponCode: coupon } : {})
      })
    });
  }

  let sharedPrepaidOrderId = '';
  let sharedRzpOrderId = `order_s2_shared_${ts}`;
  let sharedRzpPayId = `pay_s2_shared_${ts}`;

  await test('1. Concurrent payment verification and admin tracking update preserve both updates', async () => {
    const oRes = await placeOrder({ paymentMethod: 'UPI', quantity: 1 });
    assert.strictEqual(oRes.status, 201);
    sharedPrepaidOrderId = oRes.body.order.id;
    const expectedPaise = Math.round(oRes.body.order.total * 100);

    mockTransportHandler = async ({ path: rzpPath, method }) => {
      if (rzpPath === '/orders' && method === 'POST') {
        return { id: sharedRzpOrderId, amount: expectedPaise, currency: 'INR', status: 'created' };
      }
      if (rzpPath === `/payments/${sharedRzpPayId}`) {
        // Introduce slight async gap so tracking runs concurrently during gateway verification
        await new Promise((r) => setTimeout(r, 25));
        return {
          id: sharedRzpPayId,
          order_id: sharedRzpOrderId,
          amount: expectedPaise,
          currency: 'INR',
          status: 'captured',
          method: 'upi'
        };
      }
      throw new Error(`Unexpected Razorpay mock call: ${method} ${rzpPath}`);
    };

    const coRes = await req('/payments/create-order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `co_${sharedPrepaidOrderId}` },
      body: JSON.stringify({ orderId: sharedPrepaidOrderId })
    });
    assert.strictEqual(coRes.status, 200);

    const sig = signHmac(KEY_SECRET, `${sharedRzpOrderId}|${sharedRzpPayId}`);
    const [verifyRes, trackRes] = await Promise.all([
      req('/payments/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `ver_${sharedPrepaidOrderId}` },
        body: JSON.stringify({
          internalOrderId: sharedPrepaidOrderId,
          razorpay_order_id: sharedRzpOrderId,
          razorpay_payment_id: sharedRzpPayId,
          razorpay_signature: sig
        })
      }),
      req(`/orders/${sharedPrepaidOrderId}/tracking`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          carrier: 'BlueDart',
          estimatedDelivery: '2027-01-15'
        })
      })
    ]);

    assert.strictEqual(verifyRes.status, 200, `Verify failed: ${JSON.stringify(verifyRes.body)}`);
    assert.strictEqual(trackRes.status, 200, `Tracking failed: ${JSON.stringify(trackRes.body)}`);

    const fresh = await Order.findOne({ id: sharedPrepaidOrderId }).lean();
    assert.strictEqual(fresh.paymentStatus, 'PAID', 'Concurrent tracking update must NOT overwrite paymentStatus');
    assert.strictEqual(fresh.paymentDetails?.gatewayPaymentId, sharedRzpPayId, 'gatewayPaymentId must be intact');
    assert.strictEqual(fresh.orderStatus, 'CONFIRMED');
    assert.strictEqual(fresh.tracking?.carrier, 'BlueDart', 'Tracking carrier must persist alongside payment verification');
  });

  await test('2. Concurrent webhook delivery records payment cleanly once without conflict', async () => {
    const oRes = await placeOrder({ paymentMethod: 'CARD', quantity: 1 });
    assert.strictEqual(oRes.status, 201);
    const ord = oRes.body.order;
    const rzpOrdId = 'order_s2_wh_002';
    const rzpPayId = 'pay_s2_wh_002';

    await Order.updateOne({ id: ord.id }, { $set: { 'paymentDetails.gatewayOrderId': rzpOrdId } });

    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: rzpPayId,
            order_id: rzpOrdId,
            amount: Math.round(ord.total * 100),
            currency: 'INR',
            status: 'captured',
            method: 'card',
            notes: { internalOrderId: ord.id }
          }
        }
      }
    });
    const whSig = signHmac(WEBHOOK_SECRET, payload);

    const [wh1, wh2, wh3] = await Promise.all([
      req('/payments/webhook', {
        method: 'POST',
        headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': `evt_dup_${ord.id}` },
        body: payload
      }),
      req('/payments/webhook', {
        method: 'POST',
        headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': `evt_dup_${ord.id}` },
        body: payload
      }),
      req('/payments/webhook', {
        method: 'POST',
        headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': `evt_alt_${ord.id}` },
        body: payload
      })
    ]);

    assert.strictEqual(wh1.status, 200);
    assert.ok([200, 409].includes(wh2.status), `Concurrent duplicate event should return 200 or 409, got ${wh2.status}`);
    assert.strictEqual(wh3.status, 200);

    const fresh = await Order.findOne({ id: ord.id }).lean();
    assert.strictEqual(fresh.paymentStatus, 'PAID');
    assert.strictEqual(fresh.orderStatus, 'CONFIRMED');
    const confirmedHistory = (fresh.statusHistory || []).filter((h) => h.status === 'CONFIRMED');
    assert.strictEqual(confirmedHistory.length, 1, 'CONFIRMED history must only be recorded once');
  });

  await test('3. Duplicate payment verification returns 200 idempotently without re-mutating order', async () => {
    const sig = signHmac(KEY_SECRET, `${sharedRzpOrderId}|${sharedRzpPayId}`);
    const dup1 = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `ver_${sharedPrepaidOrderId}` },
      body: JSON.stringify({
        internalOrderId: sharedPrepaidOrderId,
        razorpay_order_id: sharedRzpOrderId,
        razorpay_payment_id: sharedRzpPayId,
        razorpay_signature: sig
      })
    });
    const dup2 = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}`, 'Idempotency-Key': `ver_retry_${sharedPrepaidOrderId}` },
      body: JSON.stringify({
        internalOrderId: sharedPrepaidOrderId,
        razorpay_order_id: sharedRzpOrderId,
        razorpay_payment_id: sharedRzpPayId,
        razorpay_signature: sig
      })
    });
    assert.strictEqual(dup1.status, 200);
    assert.strictEqual(dup2.status, 200);
    assert.strictEqual(dup2.body.alreadyVerified, true);
  });

  await test('4. Invalid order status transitions and manual prepaid payment overrides are blocked (400)', async () => {
    const oRes = await placeOrder({ paymentMethod: 'UPI', quantity: 1 });
    assert.strictEqual(oRes.status, 201);
    const unpaidOrdId = oRes.body.order.id;

    // Unpaid prepaid cannot move to CONFIRMED, SHIPPED, or DELIVERED
    for (const nextStatus of ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED']) {
      const bad = await req(`/orders/${unpaidOrdId}/status`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ orderStatus: nextStatus })
      });
      assert.strictEqual(bad.status, 400, `Unpaid prepaid PENDING -> ${nextStatus} should be rejected`);
    }

    // Admin cannot manually mark a prepaid order PAID or REFUNDED via PUT /status
    const manualPaid = await req(`/orders/${unpaidOrdId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ paymentStatus: 'PAID' })
    });
    assert.strictEqual(manualPaid.status, 400, 'Manual paymentStatus=PAID on UPI order must be rejected');

    const manualRefund = await req(`/orders/${sharedPrepaidOrderId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ paymentStatus: 'REFUNDED' })
    });
    assert.strictEqual(manualRefund.status, 400, 'Manual paymentStatus=REFUNDED must be rejected');

    // Direct PENDING -> DELIVERED on COD also rejected
    const codRes = await placeOrder({ paymentMethod: 'COD', quantity: 1 });
    assert.strictEqual(codRes.status, 201);
    const jumpRes = await req(`/orders/${codRes.body.order.id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'DELIVERED' })
    });
    assert.strictEqual(jumpRes.status, 400, 'Direct PENDING -> DELIVERED transition must be rejected');
  });

  await test('5. DELIVERED and CANCELLED terminal order restrictions enforced', async () => {
    const moveShipped = await req(`/orders/${sharedPrepaidOrderId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'SHIPPED', carrier: 'BlueDart', trackingNumber: 'BD-S2-101' })
    });
    assert.strictEqual(moveShipped.status, 200);

    // Shipped order cannot be cancelled
    const cancelShipped = await req(`/orders/${sharedPrepaidOrderId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'CANCELLED' })
    });
    assert.strictEqual(cancelShipped.status, 400, 'SHIPPED order cannot transition to CANCELLED');

    const moveDelivered = await req(`/orders/${sharedPrepaidOrderId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'DELIVERED' })
    });
    assert.strictEqual(moveDelivered.status, 200);

    const revertPending = await req(`/orders/${sharedPrepaidOrderId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'PENDING' })
    });
    assert.strictEqual(revertPending.status, 400, 'DELIVERED order cannot return to PENDING');

    // Cancelled order cannot be reactivated
    const codCancelRes = await placeOrder({ paymentMethod: 'COD', quantity: 1 });
    const cId = codCancelRes.body.order.id;
    const cancelDo = await req(`/orders/${cId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({})
    });
    assert.strictEqual(cancelDo.status, 200);

    const reactivate = await req(`/orders/${cId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'CONFIRMED' })
    });
    assert.strictEqual(reactivate.status, 400, 'CANCELLED order cannot be reactivated');
  });

  await test('6. Tracking update rejected without valid shipment state or unpaid prepaid payment', async () => {
    const unpaid = await placeOrder({ paymentMethod: 'UPI', quantity: 1 });
    const unpaidId = unpaid.body.order.id;

    // Adding trackingNumber on unpaid prepaid order tries to dispatch -> must fail 400
    const badUnpaidTrack = await req(`/orders/${unpaidId}/tracking`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ carrier: 'DTDC', trackingNumber: 'DTDC-UNPAID-1' })
    });
    assert.strictEqual(badUnpaidTrack.status, 400, 'Tracking dispatch on unpaid prepaid order must fail');

    // DELIVERED order cannot update tracking
    const badDeliveredTrack = await req(`/orders/${sharedPrepaidOrderId}/tracking`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ carrier: 'DTDC', trackingNumber: 'DTDC-AFTER-DELIVERY' })
    });
    assert.strictEqual(badDeliveredTrack.status, 400, 'Tracking update on DELIVERED order must fail');
  });

  await test('7. Unpaid prepaid order expiry cancels order, sets metadata, and stays idempotent', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v1Before = prodBefore.variants.find((v) => v.id === 'v-1kg').stock;

    const expOrderRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 2 });
    assert.strictEqual(expOrderRes.status, 201);
    const expId = expOrderRes.body.order.id;

    await Order.collection.updateOne(
      { id: expId },
      {
        $set: {
          'paymentDetails.gatewayOrderId': `order_rzp_abandoned_${ts}`,
          createdAt: new Date(Date.now() - 60 * 60 * 1000)
        }
      }
    );

    mockTransportHandler = async ({ path: rzpPath }) => {
      if (rzpPath === `/orders/order_rzp_abandoned_${ts}/payments`) {
        return { items: [] };
      }
      return { items: [] };
    };

    const run1 = await req('/orders/expire-unpaid', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ expiryMinutes: 30 })
    });
    assert.strictEqual(run1.status, 200);
    assert.ok(run1.body.expired >= 1, `Expected >= 1 expired order, got ${JSON.stringify(run1.body)}`);

    const expiredDoc = await Order.findOne({ id: expId }).lean();
    assert.strictEqual(expiredDoc.orderStatus, 'CANCELLED');
    assert.strictEqual(expiredDoc.inventoryRestored, true);
    assert.ok(expiredDoc.expiredAt, 'expiredAt timestamp must be set');
    assert.ok(expiredDoc.expiryReason, 'expiryReason must be set');

    const prodAfter = await Product.findOne({ id: productId }).lean();
    const v1After = prodAfter.variants.find((v) => v.id === 'v-1kg').stock;
    assert.strictEqual(v1After, v1Before, 'Stock must return to exact pre-order level');

    // Second sweep must be safe no-op
    const run2 = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.strictEqual(run2.expired, 0);
    const prodAfter2 = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(prodAfter2.variants.find((v) => v.id === 'v-1kg').stock, v1Before, 'No double restoration');
  });

  await test('8. Captured Razorpay payment protects order from expiry and reconciles to PAID/CONFIRMED', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v2Before = prodBefore.variants.find((v) => v.id === 'v-2kg').stock;

    const ordRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-2kg', quantity: 1 });
    assert.strictEqual(ordRes.status, 201);
    const ord = ordRes.body.order;
    const rzpOrdId = `order_rzp_captured_${ts}`;
    const rzpPayId = `pay_rzp_captured_${ts}`;

    await Order.collection.updateOne(
      { id: ord.id },
      {
        $set: {
          'paymentDetails.gatewayOrderId': rzpOrdId,
          createdAt: new Date(Date.now() - 45 * 60 * 1000)
        }
      }
    );

    mockTransportHandler = async ({ path: rzpPath }) => {
      if (rzpPath === `/orders/${rzpOrdId}/payments`) {
        return {
          items: [
            {
              id: rzpPayId,
              order_id: rzpOrdId,
              amount: Math.round(ord.total * 100),
              currency: 'INR',
              status: 'captured',
              method: 'upi'
            }
          ]
        };
      }
      return { items: [] };
    };

    const result = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.ok(result.reconciledPaid >= 1);

    const fresh = await Order.findOne({ id: ord.id }).lean();
    assert.strictEqual(fresh.orderStatus, 'CONFIRMED', 'Captured order must NOT be cancelled');
    assert.strictEqual(fresh.paymentStatus, 'PAID');
    assert.strictEqual(fresh.paymentDetails?.gatewayPaymentId, rzpPayId);
    assert.strictEqual(fresh.inventoryRestored, false);

    const prodAfter = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(
      prodAfter.variants.find((v) => v.id === 'v-2kg').stock,
      v2Before - 1,
      'Inventory must remain deducted for reconciled paid order'
    );
  });

  await test('9. Concurrent cancellations restore inventory exactly once', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v1Before = prodBefore.variants.find((v) => v.id === 'v-1kg').stock;

    const oRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 2 });
    assert.strictEqual(oRes.status, 201);
    const oId = oRes.body.order.id;

    const [c1, c2, c3] = await Promise.all([
      req(`/orders/${oId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${custToken}` }, body: JSON.stringify({}) }),
      req(`/orders/${oId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({}) }),
      req(`/orders/${oId}/status`, { method: 'PUT', headers: { Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ orderStatus: 'CANCELLED' }) })
    ]);

    const okCount = [c1, c2, c3].filter((r) => r.status === 200).length;
    assert.strictEqual(okCount, 1, 'Exactly one concurrent cancel should win atomic claim');

    const prodAfter = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(
      prodAfter.variants.find((v) => v.id === 'v-1kg').stock,
      v1Before,
      'Variant stock restored exactly once'
    );
    const parentSum = prodAfter.variants.reduce((sum, v) => sum + v.stock, 0);
    assert.strictEqual(prodAfter.stock, parentSum, 'Parent stock equals sum of variants');
  });

  await test('10. Coupon usage restored exactly once across expiry/cancellation retries', async () => {
    const couponBefore = await Coupon.findOne({ code: couponCode }).lean();
    const startUsed = couponBefore.usedCount;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    const couponAfterOrder = await Coupon.findOne({ code: couponCode }).lean();
    assert.strictEqual(couponAfterOrder.usedCount, startUsed + 1);

    await Order.collection.updateOne(
      { id: ordId },
      { $set: { createdAt: new Date(Date.now() - 45 * 60 * 1000) } }
    );
    mockTransportHandler = async () => ({ items: [] });

    await Promise.all([
      expireAbandonedPrepaidOrders({ expiryMinutes: 30 }),
      expireAbandonedPrepaidOrders({ expiryMinutes: 30 })
    ]);

    const ordAfter = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(ordAfter.orderStatus, 'CANCELLED');
    assert.strictEqual(ordAfter.couponReleased, true);

    const couponAfterExpire = await Coupon.findOne({ code: couponCode }).lean();
    assert.strictEqual(couponAfterExpire.usedCount, startUsed, 'Coupon usedCount restored cleanly once');
  });

  await test('11. Delayed webhook arriving on expired order flags needsManualRefund without un-restoring stock', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v1Before = prodBefore.variants.find((v) => v.id === 'v-1kg').stock;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    assert.strictEqual(oRes.status, 201);
    const ord = oRes.body.order;
    const rzpOrdId = `order_rzp_delayed_${ts}`;
    const rzpPayId = `pay_rzp_delayed_${ts}`;

    await Order.collection.updateOne(
      { id: ord.id },
      {
        $set: {
          'paymentDetails.gatewayOrderId': rzpOrdId,
          createdAt: new Date(Date.now() - 45 * 60 * 1000)
        }
      }
    );

    mockTransportHandler = async () => ({ items: [] });
    await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });

    const expired = await Order.findOne({ id: ord.id }).lean();
    assert.strictEqual(expired.orderStatus, 'CANCELLED');
    assert.strictEqual(expired.inventoryRestored, true);

    // Delayed capture webhook arrives after expiry
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: rzpPayId,
            order_id: rzpOrdId,
            amount: Math.round(ord.total * 100),
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            notes: { internalOrderId: ord.id }
          }
        }
      }
    });
    const whSig = signHmac(WEBHOOK_SECRET, payload);
    const whRes = await req('/payments/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': `evt_late_${ord.id}` },
      body: payload
    });
    assert.strictEqual(whRes.status, 200);

    const afterLate = await Order.findOne({ id: ord.id }).lean();
    assert.strictEqual(afterLate.orderStatus, 'CANCELLED', 'Cancelled order stays CANCELLED');
    assert.strictEqual(afterLate.paymentStatus, 'PAID', 'Payment recorded for visibility');
    assert.strictEqual(afterLate.needsManualRefund, true, 'Must flag needsManualRefund for refund processing');

    const prodAfter = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(prodAfter.variants.find((v) => v.id === 'v-1kg').stock, v1Before, 'Restored stock stays intact');
  });

  await test('12. Old COD PENDING orders remain untouched by unpaid prepaid expiry sweep', async () => {
    const codRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1 });
    assert.strictEqual(codRes.status, 201);
    const codId = codRes.body.order.id;

    await Order.collection.updateOne(
      { id: codId },
      { $set: { createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000) } }
    );

    await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    const freshCod = await Order.findOne({ id: codId }).lean();
    assert.strictEqual(freshCod.orderStatus, 'PENDING', 'COD order must never be expired by prepaid sweep');
    assert.strictEqual(freshCod.expiredAt, null);
  });

  await test('13. Unauthorized, active, & paid order deletion blocked; cancelled unpaid order soft-archived', async () => {
    const activeCod = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1 });
    const activeId = activeCod.body.order.id;

    // Customer denied 403
    const custDel = await req(`/orders/${activeId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${custToken}` }
    });
    assert.strictEqual(custDel.status, 403);

    // Active PENDING order blocked 400
    const activeDel = await req(`/orders/${activeId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(activeDel.status, 400);

    // Cancelled order with PAID status (needs refund) blocked 400
    const latePaidRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    const lpId = latePaidRes.body.order.id;
    await Order.updateOne({ id: lpId }, { $set: { orderStatus: 'CANCELLED', paymentStatus: 'PAID' } });
    const paidDel = await req(`/orders/${lpId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(paidDel.status, 400, 'Cancelled order still in PAID state must be refunded before deletion');

    // Cancel active COD order -> unpaid CANCELLED order can be soft-archived
    const cancelRes = await req(`/orders/${activeId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    assert.strictEqual(cancelRes.status, 200);

    const archRes = await req(`/orders/${activeId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(archRes.status, 200);
    assert.strictEqual(archRes.body.archived, true);

    // Hidden from public/admin GET, preserved in MongoDB with isDeleted=true
    const listRes = await req('/orders', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert.ok(!listRes.body.orders.some((o) => o.id === activeId), 'Archived order hidden from admin list');
    const getById = await req(`/orders/${activeId}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    assert.strictEqual(getById.status, 404);

    const mongoArchived = await Order.findOne({ id: activeId }).lean();
    assert.strictEqual(mongoArchived.isDeleted, true, 'Financial history soft-preserved in MongoDB');
  });

  await test('14. Transient gateway failure skips expiry safely; retry succeeds cleanly on recovery', async () => {
    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;
    const rzpOrdId = `order_rzp_flaky_${ts}`;

    await Order.collection.updateOne(
      { id: ordId },
      {
        $set: {
          'paymentDetails.gatewayOrderId': rzpOrdId,
          createdAt: new Date(Date.now() - 45 * 60 * 1000)
        }
      }
    );

    // Simulate transient Razorpay API outage
    mockTransportHandler = async () => {
      throw new Error('ECONNRESET: Razorpay upstream timeout');
    };

    const failRun = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.ok(failRun.skippedTransient >= 1, 'Transient gateway outage must skip without expiring');
    const stillPending = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(stillPending.orderStatus, 'PENDING', 'Order must remain PENDING when gateway check fails');
    assert.strictEqual(stillPending.inventoryRestored, false);

    // Gateway recovers cleanly -> retry expires and restores stock once
    mockTransportHandler = async () => ({ items: [] });
    const recoveryRun = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.ok(recoveryRun.expired >= 1);
    const recoveredExpired = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(recoveredExpired.orderStatus, 'CANCELLED');
    assert.strictEqual(recoveredExpired.inventoryRestored, true);
  });

  await test('15. Failure-injection #1: Crash/error immediately after cancellation before inventory restore recovers once', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v1Before = prodBefore.variants.find((v) => v.id === 'v-1kg').stock;
    const couponBefore = await Coupon.findOne({ code: couponCode }).lean();
    const usedBefore = couponBefore.usedCount;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 2, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    // Seed check: initial PENDING statusHistory entry must exist
    assert.strictEqual(oRes.body.order.statusHistory?.[0]?.status, 'PENDING');

    // Inject failure right after Order becomes CANCELLED + RESTORING, BEFORE any Product write
    setRestorationHooksForTests({
      onBeforeItemRestore: () => {
        throw new Error('Injected DB failure before first product stock restore');
      }
    });

    const cancelFailRes = await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({})
    });
    assert.strictEqual(cancelFailRes.status, 500);
    setRestorationHooksForTests(null);

    const midOrder = await Order.findOne({ id: ordId }).lean();
    if (isReplSet) {
      // On a replica set, the injected error inside the ACID transaction cleanly rolls back the cancellation
      assert.strictEqual(midOrder.orderStatus, 'PENDING', 'Replica-set transaction must roll back on injected error');
      assert.strictEqual(midOrder.inventoryRestored, false);
      assert.strictEqual(midOrder.couponReleased, false);
      const midProdRs = await Product.findOne({ id: productId }).lean();
      assert.strictEqual(midProdRs.variants.find((v) => v.id === 'v-1kg').stock, v1Before - 2);

      // Clean retry commits atomically
      const retryCancel = await req(`/orders/${ordId}/cancel`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({})
      });
      assert.strictEqual(retryCancel.status, 200);
      const finalOrderRs = await Order.findOne({ id: ordId }).lean();
      assert.strictEqual(finalOrderRs.orderStatus, 'CANCELLED');
      assert.strictEqual(finalOrderRs.inventoryRestored, true);
      assert.strictEqual(finalOrderRs.couponReleased, true);
      const finalProdRs = await Product.findOne({ id: productId }).lean();
      assert.strictEqual(finalProdRs.variants.find((v) => v.id === 'v-1kg').stock, v1Before);
      assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore);
      return;
    }

    assert.strictEqual(midOrder.orderStatus, 'CANCELLED');
    assert.strictEqual(midOrder.inventoryRestored, false, 'inventoryRestored must stay false until stock actually restores');
    assert.strictEqual(midOrder.inventoryRestorationStatus, 'PENDING');
    assert.strictEqual(midOrder.couponReleased, false);

    const midProd = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(midProd.variants.find((v) => v.id === 'v-1kg').stock, v1Before - 2);

    // Recovery worker finishes stranded inventory + coupon once
    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredInventory, 1);
    assert.strictEqual(rec.recoveredCoupons, 1);

    const finalOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrder.inventoryRestored, true);
    assert.strictEqual(finalOrder.inventoryRestorationStatus, 'RESTORED');
    assert.strictEqual(finalOrder.couponReleased, true);
    assert.strictEqual(finalOrder.couponRestorationStatus, 'RESTORED');

    const finalProd = await Product.findOne({ id: productId }).lean();
    assert.strictEqual(finalProd.variants.find((v) => v.id === 'v-1kg').stock, v1Before);
    const finalCoupon = await Coupon.findOne({ code: couponCode }).lean();
    assert.strictEqual(finalCoupon.usedCount, usedBefore);

    // Repeated recovery must be strict no-op
    const rec2 = await recoverPendingOrderRestorations();
    assert.strictEqual(rec2.recoveredInventory, 0);
    assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);
  });

  await test('16. Failure-injection #2: Coupon failure after inventory restore never rolls back stock or CANCELLED state', async () => {
    const prodBefore = await Product.findOne({ id: productId }).lean();
    const v1Before = prodBefore.variants.find((v) => v.id === 'v-1kg').stock;
    const couponBefore = await Coupon.findOne({ code: couponCode }).lean();
    const usedBefore = couponBefore.usedCount;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    await Order.collection.updateOne(
      { id: ordId },
      { $set: { createdAt: new Date(Date.now() - 45 * 60 * 1000) } }
    );

    mockTransportHandler = async () => ({ items: [] });
    setRestorationHooksForTests({
      onBeforeCouponRestore: () => {
        throw new Error('Injected coupon collection write outage');
      }
    });

    const expRes = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.ok(expRes.expired >= 1);
    setRestorationHooksForTests(null);

    // Inventory MUST be restored and order MUST stay CANCELLED; only coupon stays pending recovery
    const midOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(midOrder.orderStatus, 'CANCELLED');
    assert.strictEqual(midOrder.inventoryRestored, true);
    assert.strictEqual(midOrder.inventoryRestorationStatus, 'RESTORED');
    assert.strictEqual(midOrder.couponReleased, false);
    assert.strictEqual(midOrder.couponRestorationStatus, 'PENDING');
    assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);
    assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore + 1);

    // Next recovery run releases coupon ONLY, without touching stock
    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredInventory, 0);
    assert.strictEqual(rec.recoveredCoupons, 1);

    const doneOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(doneOrder.couponReleased, true);
    assert.strictEqual(doneOrder.couponRestorationStatus, 'RESTORED');
    assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);
    assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore);
  });

  await test('17. Failure-injection #3: Mid multi-item crash after Product #1 write completes resumes Item #2 without double-restoring Item #1', async () => {
    const p1Before = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const p2Before = (await Product.findOne({ id: product2Id }).lean()).variants.find((v) => v.id === 's-1').stock;

    const multiOrderRes = await req('/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${custToken}`,
        'Idempotency-Key': `multi_crash_${Date.now()}`
      },
      body: JSON.stringify({
        customer: validCustomer,
        items: [
          { productId, variantId: 'v-1kg', quantity: 2 },
          { productId: product2Id, variantId: 's-1', quantity: 3 }
        ],
        paymentMethod: 'UPI'
      })
    });
    assert.strictEqual(multiOrderRes.status, 201);
    const ordId = multiOrderRes.body.order.id;

    // Simulate sudden crash RIGHT AFTER Product 1 stock + appliedRestorations commits, BEFORE Order.restoredItemKeys commits
    setRestorationHooksForTests({
      onAfterItemRestore: async ({ idx }) => {
        if (idx === 0) {
          throw new Error('Injected SIGKILL after Product 1 increment before Order update');
        }
      }
    });

    const cancelRes = await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    assert.strictEqual(cancelRes.status, 500);
    setRestorationHooksForTests(null);

    if (isReplSet) {
      // On a replica set, the mid multi-item error aborts & rolls back BOTH items atomically
      const rolledBack = await Order.findOne({ id: ordId }).lean();
      assert.strictEqual(rolledBack.orderStatus, 'PENDING', 'Replica-set transaction must roll back order status');
      const p1Rb = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
      const p2Rb = (await Product.findOne({ id: product2Id }).lean()).variants.find((v) => v.id === 's-1').stock;
      assert.strictEqual(p1Rb, p1Before - 2, 'Item 1 increment must roll back on replica set');
      assert.strictEqual(p2Rb, p2Before - 3, 'Item 2 must remain deducted before clean retry');

      const retryRes = await req(`/orders/${ordId}/cancel`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({})
      });
      assert.strictEqual(retryRes.status, 200);
      assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, p1Before);
      assert.strictEqual((await Product.findOne({ id: product2Id }).lean()).variants.find((v) => v.id === 's-1').stock, p2Before);
      return;
    }

    // Also simulate lease left stuck in RESTORING (as in raw SIGKILL) with expired lease window
    await Order.updateOne(
      { id: ordId },
      {
        $set: {
          inventoryRestorationStatus: 'RESTORING',
          inventoryRestorationLeaseUntil: new Date(Date.now() - 5000)
        }
      }
    );

    const p1Mid = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const p2Mid = (await Product.findOne({ id: product2Id }).lean()).variants.find((v) => v.id === 's-1').stock;
    assert.strictEqual(p1Mid, p1Before, 'Item 1 already committed in Product 1 before crash');
    assert.strictEqual(p2Mid, p2Before - 3, 'Item 2 still needs restoration');

    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredInventory, 1);

    const p1After = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const p2After = (await Product.findOne({ id: product2Id }).lean()).variants.find((v) => v.id === 's-1').stock;
    assert.strictEqual(p1After, p1Before, 'Product 1 must NOT be double-restored on recovery');
    assert.strictEqual(p2After, p2Before, 'Product 2 must be restored cleanly once');

    const doneOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(doneOrder.inventoryRestored, true);
    assert.strictEqual(doneOrder.inventoryRestorationStatus, 'RESTORED');
    assert.strictEqual(doneOrder.restoredItemKeys.length, 2);
  });

  await test('18. Failure-injection #4: Two concurrent expiry/recovery workers handle multiple orders without double restoration', async () => {
    const v1Before = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const usedBefore = (await Coupon.findOne({ code: couponCode }).lean()).usedCount;

    const o1 = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    const o2 = await placeOrder({ paymentMethod: 'CARD', variantId: 'v-1kg', quantity: 2, coupon: couponCode });
    const o3 = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    assert.strictEqual(o1.status, 201);
    assert.strictEqual(o2.status, 201);
    assert.strictEqual(o3.status, 201);

    // Age o1 & o2 for expiry sweep; set o3 as CANCELLED with expired RESTORING lease
    await Order.collection.updateMany(
      { id: { $in: [o1.body.order.id, o2.body.order.id] } },
      { $set: { createdAt: new Date(Date.now() - 45 * 60 * 1000) } }
    );
    await Order.updateOne(
      { id: o3.body.order.id },
      {
        $set: {
          orderStatus: 'CANCELLED',
          inventoryRestored: false,
          inventoryRestorationStatus: 'RESTORING',
          inventoryRestorationLeaseUntil: new Date(Date.now() - 5000)
        }
      }
    );

    mockTransportHandler = async () => ({ items: [] });

    const [w1, w2] = await Promise.all([
      expireAbandonedPrepaidOrders({ expiryMinutes: 30 }),
      expireAbandonedPrepaidOrders({ expiryMinutes: 30 })
    ]);

    assert.strictEqual(w1.expired + w2.expired, 2, 'Exactly 2 aged orders expired across 2 concurrent workers');
    assert.strictEqual(w1.recoveredInventory + w2.recoveredInventory, 1, 'Exactly 1 stranded cancellation recovered across 2 concurrent workers');

    const v1After = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const usedAfter = (await Coupon.findOne({ code: couponCode }).lean()).usedCount;
    assert.strictEqual(v1After, v1Before, 'Stock must return exactly once to initial value');
    assert.strictEqual(usedAfter, usedBefore, 'Coupon usedCount must return exactly once to initial value');
  });

  await test('19. Failure-injection #5: Authorized payment protection, late webhook unarchives CANCELLED order & blocks deletion, CANCELLED paymentStatus locked', async () => {
    // Part A: Authorized payment must NOT be expired as abandoned
    const authOrdRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    assert.strictEqual(authOrdRes.status, 201);
    const authOrd = authOrdRes.body.order;
    const authRzpOrdId = `order_rzp_auth_${ts}`;
    const authRzpPayId = `pay_rzp_auth_${ts}`;

    await Order.collection.updateOne(
      { id: authOrd.id },
      {
        $set: {
          'paymentDetails.gatewayOrderId': authRzpOrdId,
          createdAt: new Date(Date.now() - 45 * 60 * 1000)
        }
      }
    );

    mockTransportHandler = async ({ path: rzpPath }) => {
      if (rzpPath === `/orders/${authRzpOrdId}/payments`) {
        return {
          items: [
            {
              id: authRzpPayId,
              order_id: authRzpOrdId,
              amount: Math.round(authOrd.total * 100),
              currency: 'INR',
              status: 'authorized',
              method: 'upi'
            }
          ]
        };
      }
      if (rzpPath === `/payments/${authRzpPayId}/capture`) {
        throw new Error('Temporary capture timeout');
      }
      return { items: [] };
    };

    const authSweep = await expireAbandonedPrepaidOrders({ expiryMinutes: 30 });
    assert.ok(authSweep.skippedAuthorized >= 1, 'Authorized payment must never be expired as unpaid');
    const stillAuth = await Order.findOne({ id: authOrd.id }).lean();
    assert.strictEqual(stillAuth.orderStatus, 'PENDING');
    assert.strictEqual(stillAuth.paymentStatus, 'AUTHORIZED');

    // Part B: Archived CANCELLED unpaid order receives late payment.captured webhook -> unarchives + needsManualRefund + archival blocked
    const lateArchRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 1 });
    const laOrd = lateArchRes.body.order;
    const laRzpOrd = `order_rzp_late_arch_${ts}`;
    const laRzpPay = `pay_rzp_late_arch_${ts}`;

    await Order.updateOne({ id: laOrd.id }, { $set: { 'paymentDetails.gatewayOrderId': laRzpOrd } });
    await req(`/orders/${laOrd.id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    // Manual paymentStatus change on CANCELLED order must be rejected 400
    const manualCancelledPay = await req(`/orders/${laOrd.id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ paymentStatus: 'FAILED' })
    });
    assert.strictEqual(manualCancelledPay.status, 400);

    const archOk = await req(`/orders/${laOrd.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(archOk.status, 200);

    const whPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: laRzpPay,
            order_id: laRzpOrd,
            amount: Math.round(laOrd.total * 100),
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            notes: { internalOrderId: laOrd.id }
          }
        }
      }
    });
    const whRes = await req('/payments/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': signHmac(WEBHOOK_SECRET, whPayload), 'x-razorpay-event-id': `evt_late_arch_${laOrd.id}` },
      body: whPayload
    });
    assert.strictEqual(whRes.status, 200);

    const unarchivedOrder = await Order.findOne({ id: laOrd.id }).lean();
    assert.strictEqual(unarchivedOrder.orderStatus, 'CANCELLED');
    assert.strictEqual(unarchivedOrder.paymentStatus, 'PAID');
    assert.strictEqual(unarchivedOrder.needsManualRefund, true);
    assert.strictEqual(unarchivedOrder.isDeleted, false, 'Order must be unarchived so admin sees manual refund action');

    // Admin DELETE must now fail 400 while needsManualRefund / PAID holds
    const blockArchiveAfterPay = await req(`/orders/${laOrd.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(blockArchiveAfterPay.status, 400);
  });

  await test('20. Failure-injection #6: Crash after Coupon decrement before Order.couponReleased commits recovers cleanly on restart sweep', async () => {
    const usedBefore = (await Coupon.findOne({ code: couponCode }).lean()).usedCount;

    const oRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    // Simulate process crash right after Coupon.usedCount decrements & appliedRestorations commits, before Order.couponReleased=true
    setRestorationHooksForTests({
      onAfterCouponRestore: () => {
        throw new Error('Injected crash after Coupon decrement before Order completion');
      }
    });

    await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    setRestorationHooksForTests(null);

    // Simulate crashed RESTORING lease that wasn't cleared cleanly on sudden SIGKILL
    await Order.updateOne(
      { id: ordId },
      {
        $set: {
          couponRestorationStatus: 'RESTORING',
          couponRestorationLeaseUntil: new Date(Date.now() - 5000)
        }
      }
    );

    const midOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(midOrder.inventoryRestored, true);
    assert.strictEqual(midOrder.couponReleased, false);
    assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore);

    // Restarted process runs recovery sweep
    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredCoupons, 1);

    const finalOrder = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrder.couponReleased, true);
    assert.strictEqual(finalOrder.couponRestorationStatus, 'RESTORED');
    assert.strictEqual(
      (await Coupon.findOne({ code: couponCode }).lean()).usedCount,
      usedBefore,
      'Coupon usedCount must NOT decrement twice after restart recovery'
    );
  });

  await test('21. Durable ledger survives >1,001 unrelated Product restorations before recovery (zero double increment)', async () => {
    const v1Before = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 2 });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    // Crash right AFTER Product stock increments + appliedRestorations updates, BEFORE RestorationRecord and Order.restoredItemKeys update
    setRestorationHooksForTests({
      onAfterItemRestore: () => {
        throw new Error('Injected crash between Product.$inc and RestorationRecord/Order persistence');
      }
    });

    const cancelRes = await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({})
    });
    assert.strictEqual(cancelRes.status, 500);
    setRestorationHooksForTests(null);

    const crashedOrd = await Order.findOne({ id: ordId }).lean();
    if (isReplSet) {
      // On a replica set, the crash after Product.$inc rolls back both Product and Order atomically
      assert.strictEqual(crashedOrd.orderStatus, 'PENDING');
      assert.strictEqual(crashedOrd.inventoryRestored, false);
      assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before - 2);
      const retry = await req(`/orders/${ordId}/cancel`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({})
      });
      assert.strictEqual(retry.status, 200);
      assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);
      return;
    }

    assert.strictEqual(crashedOrd.orderStatus, 'CANCELLED');
    assert.strictEqual(crashedOrd.inventoryRestored, false);
    assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);

    // Simulate 1,050 unrelated restorations on the same Product BEFORE recovery runs
    const extraKeys = Array.from({ length: 1050 }, (_, idx) => `ORD-UNRELATED-${idx}:0:${productId}:v-1kg`);
    await Product.updateOne(
      { id: productId },
      { $addToSet: { appliedRestorations: { $each: extraKeys } } }
    );

    const midProd = await Product.findOne({ id: productId }).lean();
    assert.ok(midProd.appliedRestorations.length >= 1051, 'Product ledger must NOT evict keys past 1,000 entries');

    // Also run cleanup with retentionMs: 0 -> incomplete order key must never be pruned
    await pruneReconciledRestorationKeys({ retentionMs: 0 });

    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredInventory, 1);

    const finalOrd = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrd.inventoryRestored, true);
    assert.strictEqual(finalOrd.inventoryRestorationStatus, 'RESTORED');
    assert.strictEqual(
      (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock,
      v1Before,
      'Stock must NOT double-increment even after 1,050 intervening restorations'
    );

    const durRec = await RestorationRecord.findOne({ orderId: ordId, kind: 'INVENTORY' }).lean();
    assert.ok(durRec && durRec.key.startsWith(`${ordId}:0:`), 'Durable RestorationRecord persisted');
  });

  await test('22. Durable ledger survives >1,001 unrelated Coupon restorations before recovery (zero double decrement)', async () => {
    const usedBefore = (await Coupon.findOne({ code: couponCode }).lean()).usedCount;

    const oRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    // Crash right AFTER Coupon.usedCount decrements, BEFORE RestorationRecord and Order.couponReleased=true commit
    setRestorationHooksForTests({
      onAfterCouponRestore: () => {
        throw new Error('Injected crash between Coupon decrement and Order.couponReleased');
      }
    });

    await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    setRestorationHooksForTests(null);

    const crashedOrd = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(crashedOrd.couponReleased, false);
    assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore);

    // Simulate 1,050 unrelated coupon restorations before recovery runs
    const extraCouponKeys = Array.from({ length: 1050 }, (_, idx) => `ORD-C-UNREL-${idx}:coupon:${couponCode}`);
    await Coupon.updateOne(
      { code: couponCode },
      { $addToSet: { appliedRestorations: { $each: extraCouponKeys } } }
    );

    const rec = await recoverPendingOrderRestorations();
    assert.strictEqual(rec.recoveredCoupons, 1);

    const finalOrd = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrd.couponReleased, true);
    assert.strictEqual(finalOrd.couponRestorationStatus, 'RESTORED');
    assert.strictEqual(
      (await Coupon.findOne({ code: couponCode }).lean()).usedCount,
      usedBefore,
      'Coupon usedCount must NOT decrement twice after 1,050 intervening coupon restorations'
    );

    const durRec = await RestorationRecord.findOne({ orderId: ordId, kind: 'COUPON' }).lean();
    assert.ok(durRec && durRec.key === `${ordId}:coupon:${couponCode}`);
  });

  await test('23. Test A — Inventory TOCTOU race: Worker A pauses right before Product.findOneAndUpdate, Worker B + cleanup run, Worker A resumes (exact 1x stock)', async () => {
    const v1Before = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;

    const oRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 2 });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    await Order.updateOne(
      { id: ordId },
      {
        $set: {
          orderStatus: 'CANCELLED',
          inventoryRestored: false,
          inventoryRestorationStatus: 'PENDING'
        }
      }
    );

    let workerBPausedPromise = null;
    let enteredWorkerA = false;
    setRestorationHooksForTests({
      onBeforeProductTargetMutation: async () => {
        if (!enteredWorkerA) {
          enteredWorkerA = true;
          // Clear hooks immediately so Worker B runs cleanly while Worker A stays paused right before Product.findOneAndUpdate!
          setRestorationHooksForTests(null);
          await Order.updateOne(
            { id: ordId },
            { $set: { inventoryRestorationLeaseUntil: new Date(Date.now() - 1000) } }
          );
          workerBPausedPromise = recoverPendingOrderRestorations({ leaseMs: 60000 });
          await workerBPausedPromise;
          // Also invoke cleanup with 0 retention before Worker A resumes -> target key MUST stay intact
          await pruneReconciledRestorationKeys({ retentionMs: 0 });
        }
      }
    });

    const workerAResult = await recoverPendingOrderRestorations({ leaseMs: 60000 });
    setRestorationHooksForTests(null);
    const workerBResult = await workerBPausedPromise;

    assert.strictEqual(enteredWorkerA, true, 'Worker A must reach exact pre-mutation TOCTOU point');
    assert.strictEqual(workerBResult.recoveredInventory, 1, 'Worker B takes over and completes restoration');
    assert.ok(workerAResult.recoveredInventory >= 0);

    const finalOrd = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrd.inventoryRestored, true);
    assert.strictEqual(finalOrd.inventoryRestorationStatus, 'RESTORED');
    assert.strictEqual(
      (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock,
      v1Before,
      'Resumed zombie Worker A at Product.findOneAndUpdate MUST NOT double-increment stock'
    );
  });

  await test('24. Test B — Coupon TOCTOU race: Worker A pauses right before Coupon.findOneAndUpdate, Worker B + cleanup run, Worker A resumes (exact 1x usedCount & usedByCustomers)', async () => {
    const couponBefore = await Coupon.findOne({ code: couponCode }).lean();
    const usedBefore = couponBefore.usedCount;
    const customerUsesBefore = (couponBefore.usedByCustomers || []).length;

    const oRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    assert.strictEqual(oRes.status, 201);
    const ordId = oRes.body.order.id;

    // Cancel without coupon cleanup yet so two recovery workers race on Coupon restoration directly
    setRestorationHooksForTests({
      onBeforeCouponRestore: () => {
        throw new Error('Defer coupon restore to recovery workers');
      }
    });
    await req(`/orders/${ordId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    setRestorationHooksForTests(null);

    let workerBPausedPromise = null;
    let enteredWorkerA = false;
    setRestorationHooksForTests({
      onBeforeCouponTargetMutation: async () => {
        if (!enteredWorkerA) {
          enteredWorkerA = true;
          // Worker A has ALREADY passed Order.exists, RestorationRecord.exists, and Coupon.findOne!
          setRestorationHooksForTests(null);
          await Order.updateOne(
            { id: ordId },
            { $set: { couponRestorationLeaseUntil: new Date(Date.now() - 1000) } }
          );
          workerBPausedPromise = recoverPendingOrderRestorations({ leaseMs: 60000 });
          await workerBPausedPromise;
          await pruneReconciledRestorationKeys({ retentionMs: 0 });
        }
      }
    });

    await recoverPendingOrderRestorations({ leaseMs: 60000 });
    setRestorationHooksForTests(null);
    const workerBResult = await workerBPausedPromise;

    assert.strictEqual(enteredWorkerA, true, 'Worker A must reach exact pre-mutation Coupon TOCTOU point');
    assert.strictEqual(workerBResult.recoveredCoupons, 1, 'Worker B releases coupon');

    const finalOrd = await Order.findOne({ id: ordId }).lean();
    assert.strictEqual(finalOrd.couponReleased, true);
    assert.strictEqual(finalOrd.couponRestorationStatus, 'RESTORED');

    const couponAfter = await Coupon.findOne({ code: couponCode }).lean();
    assert.strictEqual(couponAfter.usedCount, usedBefore, 'Coupon usedCount MUST decrement once');
    assert.strictEqual(
      (couponAfter.usedByCustomers || []).length,
      customerUsesBefore,
      'Coupon usedByCustomers MUST remove only one customer entry'
    );
  });

  await test('25. Tests C & D — Long outage target-key preservation + concurrent workers cannot double-mutate inventory or coupon', async () => {
    const v1Before = (await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock;
    const usedBefore = (await Coupon.findOne({ code: couponCode }).lean()).usedCount;

    // Part 1: 30-day old reconciled order keeps its target-side idempotency keys permanently (no $pull)
    const oldReconciledRes = await placeOrder({ paymentMethod: 'COD', variantId: 'v-1kg', quantity: 1, coupon: couponCode });
    const oldRecId = oldReconciledRes.body.order.id;
    await req(`/orders/${oldRecId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({}) });

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await Order.collection.updateOne({ id: oldRecId }, { $set: { updatedAt: thirtyDaysAgo } });
    await RestorationRecord.updateMany({ orderId: oldRecId }, { $set: { appliedAt: thirtyDaysAgo } });

    const pruneRes = await pruneReconciledRestorationKeys({ retentionMs: 7 * 24 * 60 * 60 * 1000 });
    assert.strictEqual(pruneRes.prunedInventory, 0, 'Target Product.appliedRestorations keys MUST NOT be pruned');
    assert.strictEqual(pruneRes.prunedCoupons, 0, 'Target Coupon.appliedRestorations keys MUST NOT be pruned');
    assert.strictEqual(pruneRes.preservedTargetBarriers, true);

    const preservedProdKey = `${oldRecId}:0:${productId}:v-1kg`;
    const preservedCouponKey = `${oldRecId}:coupon:${couponCode}`;
    assert.ok((await Product.findOne({ id: productId }).lean()).appliedRestorations.includes(preservedProdKey));
    assert.ok((await Coupon.findOne({ code: couponCode }).lean()).appliedRestorations.includes(preservedCouponKey));

    // Part 2: Concurrent recovery workers on an incomplete outage order with both inventory + coupon pending
    const raceOrdRes = await placeOrder({ paymentMethod: 'UPI', variantId: 'v-1kg', quantity: 2, coupon: couponCode });
    const raceOrdId = raceOrdRes.body.order.id;
    await Order.collection.updateOne(
      { id: raceOrdId },
      {
        $set: {
          orderStatus: 'CANCELLED',
          cancelledAt: thirtyDaysAgo,
          updatedAt: thirtyDaysAgo,
          inventoryRestored: false,
          inventoryRestorationStatus: 'PENDING',
          couponReleased: false,
          couponRestorationStatus: 'PENDING'
        }
      }
    );

    const [c1, c2, c3] = await Promise.all([
      recoverPendingOrderRestorations(),
      recoverPendingOrderRestorations(),
      recoverPendingOrderRestorations()
    ]);

    assert.strictEqual(c1.recoveredInventory + c2.recoveredInventory + c3.recoveredInventory, 1);
    assert.strictEqual(c1.recoveredCoupons + c2.recoveredCoupons + c3.recoveredCoupons, 1);

    assert.strictEqual((await Product.findOne({ id: productId }).lean()).variants.find((v) => v.id === 'v-1kg').stock, v1Before);
    assert.strictEqual((await Coupon.findOne({ code: couponCode }).lean()).usedCount, usedBefore);
  });

  console.log('\n--------------------------------------------------------------');
  console.log(`  STAGE 2 SUMMARY: \x1b[32m${passed} passed\x1b[0m, \x1b[${failed ? '31m' : '32m'}${failed} failed\x1b[0m`);
  console.log('--------------------------------------------------------------\n');

  if (failed > 0) process.exitCode = 1;
}

(async () => {
  try {
    await connectIsolatedTestDb();
    await connectDb();
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(PORT, '127.0.0.1', resolve);
    });
    await runSuite();
  } catch (err) {
    console.error('\nFATAL TEST HARNESS ERROR:', err);
    process.exitCode = 1;
  } finally {
    setRestorationHooksForTests(null);
    setRazorpayTransportForTests(null);
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectIsolatedTestDb();
  }
})();
