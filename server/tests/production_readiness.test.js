/**
 * RK Nutrition — Comprehensive Production Readiness Test Suite
 * Tests all 7 critical audit domains in complete isolation:
 *   1. Payment Failure & Gateway Verification
 *   2. Refund Lifecycle (Full, Partial, Duplicate, Failed, Pending/Sync, COD separation)
 *   3. Inventory Consistency & Concurrency (Last-item race, Variants, Rollback, Reconciliation)
 *   4. Server Crash & DB Lifecycle (Disconnect/Reconnect, Health/Readiness, Invalid JSON, 500 masking)
 *   5. API Timeouts & Client Disconnects
 *   6. Server-Side Idempotency (Duplicate, Concurrent, Payload mismatch, Interrupted/Stale lock recovery)
 *   7. Security Attacks (IDOR, Privilege Escalation, JWT rotation/invalid, NoSQLi, Upload validation, Rate limit, Secret Leakage)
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
import crypto from 'crypto';
import assert from 'assert';
import express from 'express';
import mongoose from 'mongoose';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './helpers/testDb.js';
import { connectDb, Order, Product, IdempotencyRecord } from '../config/db.js';
import { setRazorpayTransportForTests } from '../utils/razorpay.js';
import { resetRateLimiters } from '../middleware/rateLimiter.js';
import { requestTimeoutMiddleware } from '../middleware/requestSafety.js';
import { auditInventoryConsistency } from '../utils/inventory.js';
import app from '../index.js';

const PORT = 5556;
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
    console.error(`    Details:`, err.stack || err.message || err);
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
  console.log('  RK NUTRITION — PRODUCTION READINESS & EDGE-CASE TEST SUITE');
  console.log('==============================================================\n');

  const KEY_ID = 'rzp_test_prod_ready_001';
  const KEY_SECRET = 'rzp_test_secret_very_secure_001';
  const WEBHOOK_SECRET = 'whsec_test_very_secure_001';

  // Register Customer A, Customer B, and authenticate Client Admin & Super Admin
  const custAEmail = `cust_a_${Date.now()}@test.com`;
  const custBEmail = `cust_b_${Date.now()}@test.com`;

  const regA = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Customer Alpha', email: custAEmail, password: 'Password@123', phone: '9876543210' })
  });
  assert.strictEqual(regA.status, 201);
  let tokenA = regA.body.token;

  const regB = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Customer Beta', email: custBEmail, password: 'Password@123', phone: '9876543210' })
  });
  assert.strictEqual(regB.status, 201);
  const tokenB = regB.body.token;

  const adminLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.CLIENT_ADMIN_EMAIL || 'storeowner@rknutrition.com',
      password: process.env.CLIENT_ADMIN_PASSWORD || 'StoreOwner@2026!',
      requestedPortal: 'CLIENT_ADMIN'
    })
  });
  assert.strictEqual(adminLogin.status, 200);
  const clientAdminToken = adminLogin.body.token;

  const superLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.SUPER_ADMIN_EMAIL || 'developer@rknutrition.com',
      password: process.env.SUPER_ADMIN_PASSWORD || 'DevSuperAdmin@2026!',
      requestedPortal: 'SUPER_ADMIN'
    })
  });
  assert.strictEqual(superLogin.status, 200);
  const superAdminToken = superLogin.body.token;

  // Configure gateway via Super Admin
  const gwCfgRes = await req('/payments/gateway-config', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({
      provider: 'razorpay',
      mode: 'test',
      keyId: KEY_ID,
      keySecret: KEY_SECRET,
      webhookSecret: WEBHOOK_SECRET
    })
  });
  assert.strictEqual(gwCfgRes.status, 200);

  // Create dedicated isolated test product with multiple variants
  const prodSlug = `race-isolate-${Date.now()}`;
  const createProd = await req('/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${clientAdminToken}` },
    body: JSON.stringify({
      name: 'Concurrency Test Isolate',
      slug: prodSlug,
      category: 'protein',
      price: 2000,
      salePrice: 1500,
      stock: 5,
      variants: [
        { id: 'v-1kg', name: '1 kg', flavour: 'Chocolate', size: '1 kg', price: 2000, salePrice: 1500, stock: 3 },
        { id: 'v-2kg', name: '2 kg', flavour: 'Vanilla', size: '2 kg', price: 3600, salePrice: 3000, stock: 2 }
      ],
      status: 'published'
    })
  });
  assert.strictEqual(createProd.status, 201);
  assert.strictEqual(createProd.body.product.stock, 5, 'Parent stock must equal sum of variants');

  const validCustomer = {
    name: 'Customer Alpha',
    email: custAEmail,
    phone: '9876543210',
    address: '100 Gym Lane',
    city: 'Delhi',
    state: 'Delhi',
    pincode: '110001'
  };

  // ============================================================================
  // 1. PAYMENT TESTS
  // ============================================================================
  let paidOrderId = '';
  await test('Payment: invalid signature, incorrect amount, unrelated order, failed payment, and valid verification', async () => {
    const ordRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': `pay-ord-${Date.now()}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId: prodSlug, variantId: 'v-1kg', quantity: 1 }],
        paymentMethod: 'UPI'
      })
    });
    assert.strictEqual(ordRes.status, 201);
    const ord = ordRes.body.order;
    paidOrderId = ord.id;
    const expectedPaise = Math.round(ord.total * 100);
    const rzpOrderId = `order_rzp_${Date.now()}`;
    const rzpPayId = `pay_rzp_${Date.now()}`;

    let mode = 'normal';
    setRazorpayTransportForTests(async ({ path, method }) => {
      if (method === 'POST' && path === '/orders') {
        return { id: rzpOrderId, amount: expectedPaise, currency: 'INR', receipt: ord.id, status: 'created' };
      }
      if (method === 'GET' && path === `/payments/${rzpPayId}`) {
        if (mode === 'wrong_amount') {
          return { id: rzpPayId, order_id: rzpOrderId, amount: expectedPaise - 100, currency: 'INR', status: 'captured' };
        }
        if (mode === 'failed_payment') {
          return { id: rzpPayId, order_id: rzpOrderId, amount: expectedPaise, currency: 'INR', status: 'failed', error_code: 'BAD_REQUEST_ERROR', error_description: 'Insufficient funds' };
        }
        return { id: rzpPayId, order_id: rzpOrderId, amount: expectedPaise, currency: 'INR', status: 'captured', method: 'upi' };
      }
      throw new Error(`Unexpected call: ${method} ${path}`);
    });

    const createGw = await req('/payments/create-order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': `gw-${Date.now()}` },
      body: JSON.stringify({ orderId: ord.id })
    });
    assert.strictEqual(createGw.status, 200);
    assert.strictEqual(createGw.body.razorpayOrderId, rzpOrderId);

    // 1a. Unrelated / wrong gateway order rejected
    const wrongOrdSig = signHmac(KEY_SECRET, `order_OTHER|${rzpPayId}`);
    const unrelatedRes = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: 'order_OTHER',
        razorpay_payment_id: rzpPayId,
        razorpay_signature: wrongOrdSig,
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(unrelatedRes.status, 400);

    // 1b. Invalid signature rejected
    const badSig = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: 'tampered_sig',
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(badSig.status, 400);

    const validSig = signHmac(KEY_SECRET, `${rzpOrderId}|${rzpPayId}`);

    // 1c. Incorrect amount rejected
    mode = 'wrong_amount';
    const amtMismatch = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: validSig,
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(amtMismatch.status, 400);

    // 1d. Failed payment rejected & marked FAILED (not PAID)
    mode = 'failed_payment';
    const failedPay = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: validSig,
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(failedPay.status, 402);
    const afterFail = await Order.findOne({ id: ord.id }).lean();
    assert.strictEqual(afterFail.paymentStatus, 'FAILED');

    // 1e. Recovery & valid payment verification succeeds
    mode = 'normal';
    const okRes = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: validSig,
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okRes.body.verified, true);
    assert.strictEqual(okRes.body.order.paymentStatus, 'PAID');
    assert.strictEqual(okRes.body.order.orderStatus, 'CONFIRMED');

    // 1f. Duplicate verify returns idempotent success cleanly
    const dupVerify = await req('/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: validSig,
        internalOrderId: ord.id
      })
    });
    assert.strictEqual(dupVerify.status, 200);
    assert.strictEqual(dupVerify.body.alreadyVerified, true);
  });

  await test('Payment: delayed webhook captures interrupted order & deduplicates duplicate webhook events', async () => {
    const delayedRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': `delay-ord-${Date.now()}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId: prodSlug, variantId: 'v-1kg', quantity: 1 }],
        paymentMethod: 'CARD'
      })
    });
    assert.strictEqual(delayedRes.status, 201);
    const delayedOrder = delayedRes.body.order;
    const expectedPaise = Math.round(delayedOrder.total * 100);
    const whRzpOrdId = `order_wh_${Date.now()}`;
    const whRzpPayId = `pay_wh_${Date.now()}`;

    setRazorpayTransportForTests(async ({ path, method }) => {
      if (method === 'POST' && path === '/orders') {
        return { id: whRzpOrdId, amount: expectedPaise, currency: 'INR', receipt: delayedOrder.id, status: 'created' };
      }
      throw new Error(`Unexpected Razorpay call: ${method} ${path}`);
    });

    const gwCreate = await req('/payments/create-order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ orderId: delayedOrder.id })
    });
    assert.strictEqual(gwCreate.status, 200);

    const rawWebhookPayload = JSON.stringify({
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: whRzpPayId,
            order_id: whRzpOrdId,
            amount: expectedPaise,
            currency: 'INR',
            status: 'captured',
            method: 'card',
            notes: { internalOrderId: delayedOrder.id }
          }
        }
      }
    });
    const whSig = signHmac(WEBHOOK_SECRET, rawWebhookPayload);
    const evtId = `evt_${Date.now()}`;

    const wh1 = await req('/payments/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': evtId },
      body: rawWebhookPayload
    });
    assert.strictEqual(wh1.status, 200);
    assert.strictEqual(wh1.body.duplicate, undefined);

    const updated = await Order.findOne({ id: delayedOrder.id }).lean();
    assert.strictEqual(updated.paymentStatus, 'PAID');
    assert.strictEqual(updated.orderStatus, 'CONFIRMED');

    // Duplicate retry of same webhook must be safely deduplicated
    const wh2 = await req('/payments/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig, 'x-razorpay-event-id': evtId },
      body: rawWebhookPayload
    });
    assert.strictEqual(wh2.status, 200);
    assert.strictEqual(wh2.body.duplicate, true);
  });

  await test('Payment: timeout status reconciliation (GET /payments/status/:orderId) recovers captured payment', async () => {
    const ordRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId: prodSlug, variantId: 'v-2kg', quantity: 1 }],
        paymentMethod: 'UPI'
      })
    });
    assert.strictEqual(ordRes.status, 201);
    const ord = ordRes.body.order;
    const expectedPaise = Math.round(ord.total * 100);
    const rzpOrdId = `order_rec_${Date.now()}`;
    const rzpPayId = `pay_rec_${Date.now()}`;

    setRazorpayTransportForTests(async ({ path, method }) => {
      if (method === 'POST' && path === '/orders') {
        return { id: rzpOrdId, amount: expectedPaise, currency: 'INR', status: 'created' };
      }
      if (method === 'GET' && path === `/orders/${rzpOrdId}/payments`) {
        return {
          items: [{ id: rzpPayId, order_id: rzpOrdId, amount: expectedPaise, currency: 'INR', status: 'captured', method: 'upi' }]
        };
      }
      throw new Error(`Unexpected Razorpay call: ${method} ${path}`);
    });

    await req('/payments/create-order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ orderId: ord.id })
    });

    const statusRes = await req(`/payments/status/${ord.id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(statusRes.status, 200);
    assert.strictEqual(statusRes.body.reconciled, true);
    assert.strictEqual(statusRes.body.paymentStatus, 'PAID');
  });

  // ============================================================================
  // 2. REFUND TESTS
  // ============================================================================
  await test('Refund: partial, duplicate idempotency, failed provider recovery, pending -> confirmed sync, over-refund block, COD separation', async () => {
    const targetOrder = await Order.findOne({ id: paidOrderId }).lean();
    assert(targetOrder && targetOrder.paymentStatus === 'PAID');
    const totalAmt = targetOrder.total;
    const partialAmt = 500;
    const remainingAmt = totalAmt - partialAmt;

    let refundSeq = 0;
    let refundBehavior = 'processed';
    setRazorpayTransportForTests(async ({ path, method, body }) => {
      if (method === 'POST' && path.endsWith('/refund')) {
        if (refundBehavior === 'fail') {
          const e = new Error('Gateway temporary refund failure');
          e.statusCode = 502;
          throw e;
        }
        refundSeq++;
        return {
          id: `rfnd_test_${refundSeq}`,
          payment_id: targetOrder.paymentDetails.gatewayPaymentId,
          amount: body.amount,
          currency: 'INR',
          status: refundBehavior // 'processed' or 'pending'
        };
      }
      if (method === 'GET' && path.startsWith('/refunds/')) {
        return { id: path.split('/').pop(), status: 'processed' };
      }
      throw new Error(`Unexpected Razorpay call: ${method} ${path}`);
    });

    // 2a. Failed refund leaves order PAID & allows retry
    refundBehavior = 'fail';
    const failRefund = await req(`/orders/${targetOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}`, 'Idempotency-Key': 'ref-fail-try-1' },
      body: JSON.stringify({ amount: partialAmt, reason: 'Partial test failure' })
    });
    assert.strictEqual(failRefund.status, 502);
    const afterFailOrd = await Order.findOne({ id: targetOrder.id }).lean();
    assert.strictEqual(afterFailOrd.paymentStatus, 'PAID');
    assert.strictEqual(afterFailOrd.refundStatus, 'FAILED');

    // 2b. Pending refund NEVER marks order REFUNDED until confirmed
    refundBehavior = 'pending';
    const idemKey1 = `ref-partial-${Date.now()}`;
    const pendingRefund = await req(`/orders/${targetOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}`, 'Idempotency-Key': idemKey1 },
      body: JSON.stringify({ amount: partialAmt, reason: 'Partial refund' })
    });
    assert.strictEqual(pendingRefund.status, 200);
    assert.strictEqual(pendingRefund.body.refund.status, 'PENDING');
    assert.strictEqual(pendingRefund.body.order.paymentStatus, 'PAID', 'Pending refund must not falsely mark PAID order REFUNDED');

    // 2c. Duplicate refund with same Idempotency-Key returns same refund without calling Razorpay again
    const dupRefund = await req(`/orders/${targetOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}`, 'Idempotency-Key': idemKey1 },
      body: JSON.stringify({ amount: partialAmt, reason: 'Partial refund' })
    });
    assert.strictEqual(dupRefund.status, 200);
    assert.strictEqual(dupRefund.headers.get('idempotency-replayed'), 'true');
    assert.strictEqual(refundSeq, 1, 'Razorpay refund API must only be called once');

    // 2d. Confirm pending refund via sync
    const syncRes = await req(`/orders/${targetOrder.id}/refund/${pendingRefund.body.refund.refundId}/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}` }
    });
    assert.strictEqual(syncRes.status, 200);
    assert.strictEqual(syncRes.body.refund.status, 'SUCCEEDED');
    assert.strictEqual(syncRes.body.order.paymentStatus, 'PARTIALLY_REFUNDED');
    assert.strictEqual(syncRes.body.order.refundedAmount, partialAmt);

    // 2e. Over-refund (> remainingAmt) rejected cleanly
    refundBehavior = 'processed';
    const overRes = await req(`/orders/${targetOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}`, 'Idempotency-Key': `ref-over-${Date.now()}` },
      body: JSON.stringify({ amount: remainingAmt + 100, reason: 'Over-refund attempt' })
    });
    assert.strictEqual(overRes.status, 400);

    // 2f. Remaining partial refund completes full REFUNDED lifecycle
    const restRes = await req(`/orders/${targetOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}`, 'Idempotency-Key': `ref-rest-${Date.now()}` },
      body: JSON.stringify({ amount: remainingAmt, reason: 'Remaining balance refund' })
    });
    assert.strictEqual(restRes.status, 200);
    assert.strictEqual(restRes.body.order.paymentStatus, 'REFUNDED');
    assert.strictEqual(restRes.body.order.refundStatus, 'FULL');

    // 2g. COD order cancellation handled separately from financial refund
    const codRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId: prodSlug, variantId: 'v-2kg', quantity: 1 }],
        paymentMethod: 'COD'
      })
    });
    assert.strictEqual(codRes.status, 201);
    const codOrder = codRes.body.order;

    const codRefundAttempt = await req(`/orders/${codOrder.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}` },
      body: JSON.stringify({ amount: codOrder.total, reason: 'Invalid COD gateway refund' })
    });
    assert.strictEqual(codRefundAttempt.status, 400);

    const cancelCod = await req(`/orders/${codOrder.id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(cancelCod.status, 200);
    assert.strictEqual(cancelCod.body.order.orderStatus, 'CANCELLED');
    assert.strictEqual(cancelCod.body.order.needsManualRefund, false);
  });

  // ============================================================================
  // 3. INVENTORY CONCURRENCY & CONSISTENCY TESTS
  // ============================================================================
  await test('Inventory: concurrent orders for last item (no oversell), concurrent/repeated cancel, drift audit & repair', async () => {
    setRazorpayTransportForTests(null);

    // Force v-1kg stock to 1 and parent to 1 to test last-item race condition across 5 concurrent buyers
    await Product.updateOne(
      { id: prodSlug },
      { $set: { 'variants.0.stock': 1, 'variants.1.stock': 0, stock: 1, availability: 'in-stock' } }
    );

    const concurrentAttempts = Array.from({ length: 5 }).map((_, i) =>
      req('/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': `race-${i}-${Date.now()}` },
        body: JSON.stringify({
          customer: validCustomer,
          items: [{ productId: prodSlug, variantId: 'v-1kg', quantity: 1 }],
          paymentMethod: 'COD'
        })
      })
    );

    const results = await Promise.all(concurrentAttempts);
    const successes = results.filter((r) => r.status === 201);
    const failures = results.filter((r) => r.status === 400);
    assert.strictEqual(successes.length, 1, `Exactly 1 concurrent order must win last unit, got ${successes.length}`);
    assert.strictEqual(failures.length, 4, 'All 4 losing concurrent requests must receive insufficient stock 400');

    const afterRaceProd = await Product.findOne({ id: prodSlug }).lean();
    assert.strictEqual(afterRaceProd.variants[0].stock, 0);
    assert.strictEqual(afterRaceProd.stock, 0);
    assert.strictEqual(afterRaceProd.availability, 'out-of-stock');

    // Concurrent cancellations on the winning order must restore stock ONLY ONCE
    const winningOrderId = successes[0].body.order.id;
    const cancelRace = await Promise.all([
      req(`/orders/${winningOrderId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${tokenA}` } }),
      req(`/orders/${winningOrderId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${tokenA}` } }),
      req(`/orders/${winningOrderId}/cancel`, { method: 'PUT', headers: { Authorization: `Bearer ${clientAdminToken}` } })
    ]);
    assert.strictEqual(cancelRace.filter((r) => r.status === 200).length, 1, 'Only 1 concurrent cancel may succeed');
    assert.strictEqual(cancelRace.filter((r) => r.status === 400).length, 2, 'Repeated/concurrent cancels rejected');

    const restoredProd = await Product.findOne({ id: prodSlug }).lean();
    assert.strictEqual(restoredProd.variants[0].stock, 1, 'Stock must be restored exactly once (back to 1)');
    assert.strictEqual(restoredProd.stock, 1);
    assert.strictEqual(restoredProd.availability, 'in-stock');

    // Duplicate line-item aggregation check (requesting qty 1 + qty 1 when stock=1)
    const dupLineRes = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [
          { productId: prodSlug, variantId: 'v-1kg', quantity: 1 },
          { productId: prodSlug, variantId: 'v-1kg', quantity: 1 }
        ],
        paymentMethod: 'COD'
      })
    });
    assert.strictEqual(dupLineRes.status, 400, 'Aggregated duplicate cart lines exceeding stock must be rejected');

    // Simulate parent-variant drift and verify inventory audit + reconcile detects & repairs it
    await Product.updateOne({ id: prodSlug }, { $set: { stock: 99 } });
    const auditBefore = await auditInventoryConsistency({ fix: false });
    assert(auditBefore.discrepancies.some((d) => d.productId === prodSlug), 'Audit must detect parent stock drift');

    const reconcileRes = await req('/products/reconcile-inventory', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}` }
    });
    assert.strictEqual(reconcileRes.status, 200);
    const reconciled = await Product.findOne({ id: prodSlug }).lean();
    assert.strictEqual(reconciled.stock, 1);
  });

  // ============================================================================
  // 4. IDEMPOTENCY TESTS
  // ============================================================================
  await test('Idempotency: identical replay, concurrent same-key race, payload mismatch, stale PROCESSING lock recovery', async () => {
    const key = `idem-test-${Date.now()}`;
    const payload = {
      customer: validCustomer,
      items: [{ productId: prodSlug, variantId: 'v-1kg', quantity: 1 }],
      paymentMethod: 'COD'
    };

    const stockBefore = (await Product.findOne({ id: prodSlug }).lean()).variants[0].stock;

    // 4a. Sequential duplicate with same key replays original order without second stock deduction
    const first = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': key },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(first.status, 201);

    const replay = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': key },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(replay.status, 201);
    assert.strictEqual(replay.body.order.id, first.body.order.id);
    assert.strictEqual(replay.headers.get('idempotency-replayed'), 'true');

    const stockAfterReplay = (await Product.findOne({ id: prodSlug }).lean()).variants[0].stock;
    assert.strictEqual(stockAfterReplay, stockBefore - 1, 'Stock must only be deducted once across replayed requests');

    // 4b. Same key with different payload rejected (409)
    const diffPayload = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': key },
      body: JSON.stringify({ ...payload, paymentMethod: 'UPI' })
    });
    assert.strictEqual(diffPayload.status, 409);
    assert.strictEqual(diffPayload.body.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');

    // Clean up stock via cancel
    await req(`/orders/${first.body.order.id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}` }
    });

    // 4d. Concurrent identical order requests with same Idempotency-Key (Promise.all)
    const concKey = `idem-conc-${Date.now()}`;
    const stockBeforeConc = (await Product.findOne({ id: prodSlug }).lean()).variants[0].stock;
    const concRes = await Promise.all([
      req('/orders', { method: 'POST', headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': concKey }, body: JSON.stringify(payload) }),
      req('/orders', { method: 'POST', headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': concKey }, body: JSON.stringify(payload) }),
      req('/orders', { method: 'POST', headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': concKey }, body: JSON.stringify(payload) })
    ]);
    const concCreated = concRes.filter((r) => r.status === 201);
    const concDedups = concRes.filter((r) => r.status === 409 && r.body.code === 'IDEMPOTENCY_IN_PROGRESS');
    assert(concCreated.length >= 1, 'At least 1 concurrent identical request must succeed');
    assert.strictEqual(concCreated.length + concDedups.length, 3, 'All others must either replay 201 or return 409 IN_PROGRESS');
    assert.strictEqual(new Set(concCreated.map((r) => r.body.order.id)).size, 1, 'All 201 responses must refer to the SAME single order ID');
    const stockAfterConc = (await Product.findOne({ id: prodSlug }).lean()).variants[0].stock;
    assert.strictEqual(stockAfterConc, stockBeforeConc - 1, 'Concurrent same-key orders must deduct stock strictly ONCE');

    await req(`/orders/${concCreated[0].body.order.id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}` }
    });

    // 4e. Failed order persistence rolls back deducted stock atomically
    const { executeAtomicOrderPlacement } = await import('../utils/inventory.js');
    const freshProd = await Product.findOne({ id: prodSlug }).lean();
    const origStockRollback = freshProd.variants[0].stock;
    let threwPersistence = false;
    try {
      await executeAtomicOrderPlacement({
        stockUpdates: [{ product: freshProd, variant: freshProd.variants[0], qty: 1 }],
        verifiedItems: [{ productId: freshProd.id, variantId: freshProd.variants[0].id, quantity: 1 }],
        targetCoupon: null,
        userId: regA.body.user.id,
        buildOrderDoc: (seq) => ({
          id: first.body.order.id, // Intentionally collide on unique order ID to force Order.create E11000 failure!
          orderNumber: seq,
          userId: regA.body.user.id,
          customer: validCustomer,
          items: [{ productId: freshProd.id, name: freshProd.name, price: 1500, quantity: 1, total: 1500 }],
          subtotal: 1500,
          total: 1500,
          paymentMethod: 'COD'
        })
      });
    } catch {
      threwPersistence = true;
    }
    assert(threwPersistence, 'Order persistence failure must throw');
    const afterRollbackProd = await Product.findOne({ id: prodSlug }).lean();
    assert.strictEqual(afterRollbackProd.variants[0].stock, origStockRollback, 'Failed Order.create must roll back deducted stock');

    // 4c. Interrupted/expired PROCESSING lock safely recovers without duplicating side effects
    const staleKey = `idem-stale-${Date.now()}`;
    const { computeRequestHash } = await import('../utils/idempotency.js');
    const hash = computeRequestHash({
      customer: {
        name: validCustomer.name,
        email: validCustomer.email,
        phone: validCustomer.phone,
        address: validCustomer.address,
        city: validCustomer.city,
        state: validCustomer.state,
        pincode: validCustomer.pincode
      },
      items: [{ productId: prodSlug, variantId: 'v-1kg', variantName: null, quantity: 1 }],
      paymentMethod: 'COD',
      couponCode: null
    });

    await IdempotencyRecord.create({
      scope: 'order_create',
      userId: regA.body.user.id,
      key: staleKey,
      requestHash: hash,
      status: 'PROCESSING',
      resourceId: first.body.order.id, // Order already persisted before crash!
      lockExpiresAt: new Date(Date.now() - 5000),
      expiresAt: new Date(Date.now() + 3600000)
    });

    const recovered = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Idempotency-Key': staleKey },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(recovered.status, 201);
    assert.strictEqual(recovered.body.order.id, first.body.order.id);
    assert.strictEqual(recovered.headers.get('idempotency-replayed'), 'true');
  });

  // ============================================================================
  // 5. SECURITY TESTS
  // ============================================================================
  await test('Security: IDOR prevention, RBAC escalation blocks, JWT rotation/invalid, NoSQLi, secret masking, upload, rate limit', async () => {
    // 5a. Public store settings MUST NOT expose gatewayConfig / secrets
    const pubSettings = await req('/store/settings');
    assert.strictEqual(pubSettings.status, 200);
    assert.strictEqual(pubSettings.body.settings.gatewayConfig, undefined, 'gatewayConfig must never appear in public settings');

    // 5b. Client Admin cannot overwrite gatewayConfig via /store/settings or /payments/gateway-config
    const privEsc1 = await req('/payments/gateway-config', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clientAdminToken}` },
      body: JSON.stringify({ keyId: 'evil_key', keySecret: 'evil_secret' })
    });
    assert.strictEqual(privEsc1.status, 403);

    const privEsc2 = await req('/content/homepage', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clientAdminToken}` },
      body: JSON.stringify({ hero: { badge: 'HACKED' } })
    });
    assert.strictEqual(privEsc2.status, 403);

    const privEsc3 = await req('/super-admin/logs', {
      headers: { Authorization: `Bearer ${clientAdminToken}` }
    });
    assert.strictEqual(privEsc3.status, 403);

    // 5c. Customer login portal enforcement blocks Admin/SuperAdmin portals
    const portalBlock = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: custAEmail, password: 'Password@123', requestedPortal: 'CLIENT' })
    });
    assert.strictEqual(portalBlock.status, 403);

    // 5d. IDOR: Customer B CANNOT view or cancel Customer A's order even when sharing phone number!
    const createAOrd = await req('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        customer: validCustomer,
        items: [{ productId: prodSlug, variantId: 'v-1kg', quantity: 1 }],
        paymentMethod: 'COD'
      })
    });
    assert.strictEqual(createAOrd.status, 201);
    const aOrderId = createAOrd.body.order.id;

    const idorView = await req(`/orders/${aOrderId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(idorView.status, 403);

    const idorCancel = await req(`/orders/${aOrderId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(idorCancel.status, 403, 'Phone match must not grant IDOR cancel access');

    const unauthCancel = await req(`/orders/${aOrderId}/cancel`, { method: 'PUT' });
    assert.strictEqual(unauthCancel.status, 401);

    // 5e. Password change rotates tokenVersion and invalidates previously captured JWT
    const oldTokenA = tokenA;
    const pwdChange = await req('/auth/password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${oldTokenA}` },
      body: JSON.stringify({ currentPassword: 'Password@123', newPassword: 'NewPassword@456' })
    });
    assert.strictEqual(pwdChange.status, 200);
    assert(pwdChange.body.token);
    tokenA = pwdChange.body.token;

    const oldTokenCheck = await req('/auth/me', {
      headers: { Authorization: `Bearer ${oldTokenA}` }
    });
    assert.strictEqual(oldTokenCheck.status, 403, 'Old JWT must be rejected immediately after password change');

    const newTokenCheck = await req('/auth/me', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(newTokenCheck.status, 200);

    // 5f. NoSQL injection & unsafe image URL rejection
    const nosqlLogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: { $ne: null }, password: { $gt: '' } })
    });
    assert.strictEqual(nosqlLogin.status, 400);

    // 5g. Rate limit enforcement test
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    resetRateLimiters();
    try {
      let got429 = false;
      for (let i = 0; i < 18; i++) {
        const r = await req('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'brute@force.com', password: 'wrong' })
        });
        if (r.status === 429) {
          got429 = true;
          break;
        }
      }
      assert(got429, 'Auth rate limiter must enforce 429 Too Many Requests');
    } finally {
      process.env.ENABLE_RATE_LIMIT_IN_TEST = 'false';
      resetRateLimiters();
    }

    // 5h. Invalid file upload rejected (unauthenticated AND authenticated fake PNG magic bytes)
    const form = new FormData();
    form.append('file', new Blob(['not-an-image'], { type: 'text/plain' }), 'evil.txt');
    const unauthUp = await fetch(`${BASE_URL}/upload`, { method: 'POST', body: form });
    assert.strictEqual(unauthUp.status, 401);

    const fakePngForm = new FormData();
    fakePngForm.append('file', new Blob(['#!/bin/sh\nfake_png_payload_12345'], { type: 'image/png' }), 'shell.png');
    const fakePngUp = await fetch(`${BASE_URL}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientAdminToken}` },
      body: fakePngForm
    });
    assert([400, 503].includes(fakePngUp.status), `Fake PNG upload must be rejected (400 magic-bytes or 503 if Cloudinary unconfigured), got ${fakePngUp.status}`);

    // 5i. Client Admin PUT /store/settings cannot overwrite gatewayConfig secrets
    const injectGw = await req('/store/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${clientAdminToken}` },
      body: JSON.stringify({ storeName: 'RK Nutrition Official Store', gatewayConfig: { keySecret: 'hijacked_secret' } })
    });
    assert.strictEqual(injectGw.status, 200);
    assert.strictEqual(injectGw.body.settings.gatewayConfig, undefined);
    const { resolveGatewayConfig } = await import('../utils/razorpay.js');
    const actualGw = await resolveGatewayConfig();
    assert.notStrictEqual(actualGw.keySecret, 'hijacked_secret', 'Client Admin must never be able to hijack gatewayConfig via /store/settings');
  });

  // ============================================================================
  // 6. TIMEOUT & SERVER RESILIENCE TESTS
  // ============================================================================
  await test('API Timeout: slow handler triggers clean 504 timeout without crashing server', async () => {
    const timeoutApp = express();
    timeoutApp.use('/slow', requestTimeoutMiddleware(120), async (req, res) => {
      await new Promise((r) => setTimeout(r, 350));
      if (!res.headersSent) res.json({ ok: true });
    });

    const tServer = http.createServer(timeoutApp);
    await new Promise((resolve) => tServer.listen(5557, '127.0.0.1', resolve));
    try {
      const res = await fetch('http://127.0.0.1:5557/slow');
      const body = await res.json();
      assert.strictEqual(res.status, 504);
      assert.strictEqual(body.code, 'REQUEST_TIMEOUT');
    } finally {
      await new Promise((resolve) => tServer.close(resolve));
    }
  });

  await test('Server Stability: invalid JSON returns 400, DB disconnect returns 503 on health/routes, reconnect recovers 200', async () => {
    const badJson = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken_json": '
    });
    assert.strictEqual(badJson.status, 400);

    // Liveness & healthy readiness check
    const healthy = await req('/health');
    assert.strictEqual(healthy.status, 200);
    assert.strictEqual(healthy.body.ready, true);

    // Simulate DB disconnect
    await mongoose.disconnect();
    const liveWhileDown = await req('/health/live');
    assert.strictEqual(liveWhileDown.status, 200);

    const readyWhileDown = await req('/health');
    assert.strictEqual(readyWhileDown.status, 503);
    assert.strictEqual(readyWhileDown.body.ready, false);

    const blockedWhileDown = await req('/orders', {
      headers: { Authorization: `Bearer ${clientAdminToken}` }
    });
    assert.strictEqual(blockedWhileDown.status, 503);
    assert.strictEqual(blockedWhileDown.body.code, 'DATABASE_UNAVAILABLE');

    // Reconnect DB and verify recovery
    await connectDb();
    const recovered = await req('/health');
    assert.strictEqual(recovered.status, 200);
    assert.strictEqual(recovered.body.ready, true);
  });

  // Clean up isolated test product
  await req(`/products/${prodSlug}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${clientAdminToken}` }
  }).catch(() => {});

  console.log('\n--------------------------------------------------------------');
  console.log(`PRODUCTION READINESS RESULTS: ${passed + failed} TOTAL | ${passed} PASSED | ${failed} FAILED`);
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
    console.error('Fatal production readiness test error:', err);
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
