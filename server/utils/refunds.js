import Order from '../models/Order.js';
import { addLog, getDb, saveDb } from '../config/db.js';
import { logEvent } from './logger.js';
import {
  resolveGatewayConfig,
  createRazorpayRefund,
  fetchRazorpayRefund
} from './razorpay.js';

/**
 * Recomputes aggregate refundedAmount, refundStatus, and paymentStatus from order.refunds[]
 */
export function summarizeRefundState(order) {
  const capturedPaise =
    Number(order.paymentDetails?.capturedAmountPaise) > 0
      ? Number(order.paymentDetails.capturedAmountPaise)
      : Math.round(Number(order.total || 0) * 100);

  const refunds = Array.isArray(order.refunds) ? order.refunds : [];
  let succeededPaise = 0;
  let pendingPaise = 0;
  let hasFailed = false;

  for (const r of refunds) {
    const amtPaise = Math.round(Number(r.amountPaise ?? (Number(r.amount || 0) * 100)));
    if (r.status === 'SUCCEEDED') succeededPaise += amtPaise;
    else if (r.status === 'PENDING') pendingPaise += amtPaise;
    else if (r.status === 'FAILED') hasFailed = true;
  }

  const refundedAmount = Math.round((succeededPaise / 100) * 100) / 100;
  const remainingPaise = Math.max(0, capturedPaise - succeededPaise - pendingPaise);

  let refundStatus = 'NONE';
  if (succeededPaise > 0 && succeededPaise >= capturedPaise) {
    refundStatus = 'FULL';
  } else if (pendingPaise > 0) {
    refundStatus = 'PENDING';
  } else if (succeededPaise > 0) {
    refundStatus = 'PARTIAL';
  } else if (hasFailed) {
    refundStatus = 'FAILED';
  }

  let paymentStatus = order.paymentStatus;
  if (succeededPaise > 0 && succeededPaise >= capturedPaise) {
    paymentStatus = 'REFUNDED';
  } else if (succeededPaise > 0) {
    paymentStatus = 'PARTIALLY_REFUNDED';
  } else if (paymentStatus === 'REFUNDED' || paymentStatus === 'PARTIALLY_REFUNDED') {
    paymentStatus = 'PAID';
  }

  return {
    capturedPaise,
    succeededPaise,
    pendingPaise,
    remainingPaise,
    refundedAmount,
    refundStatus,
    paymentStatus
  };
}

/**
 * Initiates a genuine full or partial refund for a prepaid paid order via Razorpay.
 * Safe against duplicate processing, over-refunding, and failed provider responses.
 */
export async function executeOrderRefund({
  orderId,
  amount = null,
  reason = 'Customer refund requested',
  idempotencyKey = '',
  actorName = 'Store Admin'
}) {
  const order = await Order.findOne({ $or: [{ id: orderId }, { orderNumber: Number(orderId) || -1 }] }).lean();
  if (!order) {
    const err = new Error('Order not found.');
    err.statusCode = 404;
    throw err;
  }

  if (order.paymentMethod === 'COD' && !order.paymentDetails?.gatewayPaymentId) {
    const err = new Error('Cash on Delivery orders cannot be refunded via online gateway. Cancel COD orders without gateway refund.');
    err.statusCode = 400;
    throw err;
  }

  if (!['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus)) {
    const err = new Error(`Order payment status "${order.paymentStatus}" is not eligible for refund.`);
    err.statusCode = 400;
    throw err;
  }

  const gatewayPaymentId = order.paymentDetails?.gatewayPaymentId;
  if (!gatewayPaymentId) {
    const err = new Error('Missing gateway payment reference on order. Cannot execute automated refund.');
    err.statusCode = 400;
    throw err;
  }

  const gw = await resolveGatewayConfig();
  if (!gw.isConfigured) {
    const err = new Error('Payment gateway credentials are not configured on the server.');
    err.statusCode = 503;
    throw err;
  }

  // If this idempotencyKey already produced a PENDING or SUCCEEDED refund on the order, return it safely
  if (idempotencyKey) {
    const existingByKey = (order.refunds || []).find(
      (r) => r.idempotencyKey === idempotencyKey && ['PENDING', 'SUCCEEDED'].includes(r.status)
    );
    if (existingByKey) {
      return { order, refund: existingByKey, deduplicated: true };
    }
  }

  const { capturedPaise, remainingPaise } = summarizeRefundState(order);
  if (remainingPaise <= 0) {
    const err = new Error('Order has already been fully refunded or has pending refunds covering the full captured amount.');
    err.statusCode = 409;
    throw err;
  }

  let requestedPaise;
  if (amount === null || amount === undefined || amount === '') {
    requestedPaise = remainingPaise;
  } else {
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      const err = new Error('Refund amount must be a positive number.');
      err.statusCode = 400;
      throw err;
    }
    requestedPaise = Math.round(numAmt * 100);
  }

  if (requestedPaise > remainingPaise) {
    const err = new Error(
      `Requested refund ₹${(requestedPaise / 100).toFixed(2)} exceeds remaining refundable balance ₹${(remainingPaise / 100).toFixed(2)}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const requestedRupees = Math.round((requestedPaise / 100) * 100) / 100;
  const refundId = `REF-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const pendingEntry = {
    refundId,
    gatewayRefundId: '',
    amount: requestedRupees,
    amountPaise: requestedPaise,
    currency: 'INR',
    reason: String(reason || 'Order refund').trim().slice(0, 300),
    status: 'PENDING',
    idempotencyKey: idempotencyKey || '',
    initiatedBy: actorName,
    errorMessage: '',
    gatewayStatus: 'initiating',
    createdAt: new Date(),
    processedAt: null
  };

  // Atomically reserve refund slot in MongoDB, rejecting concurrent races that exceed capturedPaise
  const claimed = await Order.findOneAndUpdate(
    {
      id: order.id,
      paymentStatus: { $in: ['PAID', 'PARTIALLY_REFUNDED'] },
      $expr: {
        $lte: [
          {
            $add: [
              requestedPaise,
              {
                $sum: {
                  $map: {
                    input: {
                      $filter: {
                        input: { $ifNull: ['$refunds', []] },
                        as: 'rf',
                        cond: { $in: ['$$rf.status', ['PENDING', 'SUCCEEDED']] }
                      }
                    },
                    as: 'activeRf',
                    in: { $ifNull: ['$$activeRf.amountPaise', 0] }
                  }
                }
              }
            ]
          },
          capturedPaise
        ]
      }
    },
    {
      $push: { refunds: pendingEntry },
      $set: { refundStatus: 'PENDING' }
    },
    { returnDocument: 'after' }
  ).lean();

  if (!claimed) {
    const err = new Error('Concurrent refund in progress or requested amount exceeds refundable balance.');
    err.statusCode = 409;
    throw err;
  }

  let providerRefund;
  try {
    providerRefund = await createRazorpayRefund({
      razorpayPaymentId: gatewayPaymentId,
      amountPaise: requestedPaise,
      receipt: refundId,
      notes: {
        internalOrderId: order.id,
        refundId,
        reason: pendingEntry.reason
      },
      idempotencyKey: idempotencyKey || refundId,
      keyId: gw.keyId,
      keySecret: gw.keySecret
    });
  } catch (gwErr) {
    // Provider failed or rejected -> mark PENDING entry as FAILED so funds are never frozen permanently and retry works
    const failedOrder = await Order.findOneAndUpdate(
      { id: order.id, 'refunds.refundId': refundId },
      {
        $set: {
          'refunds.$.status': 'FAILED',
          'refunds.$.gatewayStatus': 'failed',
          'refunds.$.errorMessage': gwErr.message || 'Refund gateway request failed'
        }
      },
      { returnDocument: 'after' }
    ).lean();

    if (failedOrder) {
      const summary = summarizeRefundState(failedOrder);
      await Order.updateOne(
        { id: order.id },
        {
          $set: {
            refundStatus: summary.refundStatus,
            refundedAmount: summary.refundedAmount,
            paymentStatus: summary.paymentStatus
          }
        }
      );
    }

    logEvent('ERROR', 'REFUNDS', 'Razorpay refund initiation failed', {
      orderId: order.id,
      refundId,
      error: gwErr.message
    });
    const outErr = new Error(gwErr.message || 'Payment provider rejected refund request.');
    outErr.statusCode = gwErr.statusCode || 502;
    throw outErr;
  }

  // Strictly reflect provider confirmation: only SUCCEEDED if Razorpay confirms 'processed'
  const rzpStatus = String(providerRefund.status || 'pending').toLowerCase();
  let internalStatus = 'PENDING';
  if (rzpStatus === 'processed') {
    internalStatus = 'SUCCEEDED';
  } else if (rzpStatus === 'failed') {
    internalStatus = 'FAILED';
  }

  const processedAt = internalStatus === 'SUCCEEDED' ? new Date() : null;

  let updatedOrder = await Order.findOneAndUpdate(
    { id: order.id, 'refunds.refundId': refundId },
    {
      $set: {
        'refunds.$.gatewayRefundId': providerRefund.id || '',
        'refunds.$.status': internalStatus,
        'refunds.$.gatewayStatus': rzpStatus,
        'refunds.$.processedAt': processedAt,
        'refunds.$.errorMessage': internalStatus === 'FAILED' ? 'Provider reported refund failure' : ''
      }
    },
    { returnDocument: 'after' }
  ).lean();

  const summary = summarizeRefundState(updatedOrder);
  updatedOrder = await Order.findOneAndUpdate(
    { id: order.id },
    {
      $set: {
        refundedAmount: summary.refundedAmount,
        refundStatus: summary.refundStatus,
        paymentStatus: summary.paymentStatus,
        ...(internalStatus === 'SUCCEEDED' ? { needsManualRefund: false } : {})
      }
    },
    { returnDocument: 'after' }
  ).lean();

  // Sync in-memory mirror
  const db = getDb();
  const idx = (db.orders || []).findIndex((o) => o.id === updatedOrder.id);
  if (idx !== -1) db.orders[idx] = updatedOrder;
  else db.orders = [updatedOrder, ...(db.orders || [])];
  saveDb(db);

  addLog(
    internalStatus === 'FAILED' ? 'WARN' : 'INFO',
    'REFUNDS',
    `Refund ${refundId} (${providerRefund.id || 'pending'}) for Order ${order.id}: ₹${requestedRupees} [${internalStatus}] by ${actorName}`
  );

  return {
    order: updatedOrder,
    refund: updatedOrder.refunds.find((r) => r.refundId === refundId),
    deduplicated: false
  };
}

/**
 * Refreshes a PENDING refund against Razorpay API or webhook event.
 */
export async function applyRefundStatusUpdate({ orderId, gatewayRefundId, refundId = null, targetStatus, gatewayStatus = '', errorMessage = '' }) {
  const query = refundId
    ? { id: orderId, 'refunds.refundId': refundId }
    : { id: orderId, 'refunds.gatewayRefundId': gatewayRefundId };

  const currentOrder = await Order.findOne(query).lean();
  if (!currentOrder) return null;

  const existingRefund = (currentOrder.refunds || []).find(
    (r) => (refundId && r.refundId === refundId) || (gatewayRefundId && r.gatewayRefundId === gatewayRefundId)
  );
  if (!existingRefund) return currentOrder;

  // Idempotent: do not regress a finalized refund
  if (existingRefund.status === 'SUCCEEDED' && targetStatus !== 'SUCCEEDED') {
    return currentOrder;
  }

  let updatedOrder = await Order.findOneAndUpdate(
    query,
    {
      $set: {
        'refunds.$.status': targetStatus,
        'refunds.$.gatewayStatus': gatewayStatus || targetStatus.toLowerCase(),
        ...(targetStatus === 'SUCCEEDED' && !existingRefund.processedAt ? { 'refunds.$.processedAt': new Date() } : {}),
        ...(errorMessage ? { 'refunds.$.errorMessage': errorMessage } : {})
      }
    },
    { returnDocument: 'after' }
  ).lean();

  if (!updatedOrder) return null;

  const summary = summarizeRefundState(updatedOrder);
  updatedOrder = await Order.findOneAndUpdate(
    { id: updatedOrder.id },
    {
      $set: {
        refundedAmount: summary.refundedAmount,
        refundStatus: summary.refundStatus,
        paymentStatus: summary.paymentStatus,
        ...(summary.refundStatus === 'FULL' ? { needsManualRefund: false } : {})
      }
    },
    { returnDocument: 'after' }
  ).lean();

  const db = getDb();
  const idx = (db.orders || []).findIndex((o) => o.id === updatedOrder.id);
  if (idx !== -1) db.orders[idx] = updatedOrder;
  saveDb(db);

  return updatedOrder;
}

export async function syncPendingRefund({ orderId, refundId }) {
  const order = await Order.findOne({ id: orderId }).lean();
  if (!order) {
    const err = new Error('Order not found.');
    err.statusCode = 404;
    throw err;
  }

  const target = (order.refunds || []).find((r) => r.refundId === refundId || r.gatewayRefundId === refundId);
  if (!target) {
    const err = new Error('Refund record not found on this order.');
    err.statusCode = 404;
    throw err;
  }

  if (!target.gatewayRefundId) {
    return { order, refund: target };
  }

  const gw = await resolveGatewayConfig();
  if (!gw.isConfigured) {
    const err = new Error('Gateway credentials not configured.');
    err.statusCode = 503;
    throw err;
  }

  const rzpRefund = await fetchRazorpayRefund({
    razorpayRefundId: target.gatewayRefundId,
    keyId: gw.keyId,
    keySecret: gw.keySecret
  });

  const rzpStatus = String(rzpRefund.status || 'pending').toLowerCase();
  const mappedStatus = rzpStatus === 'processed' ? 'SUCCEEDED' : rzpStatus === 'failed' ? 'FAILED' : 'PENDING';

  const updatedOrder = await applyRefundStatusUpdate({
    orderId: order.id,
    refundId: target.refundId,
    gatewayRefundId: target.gatewayRefundId,
    targetStatus: mappedStatus,
    gatewayStatus: rzpStatus
  });

  return {
    order: updatedOrder,
    refund: updatedOrder.refunds.find((r) => r.refundId === target.refundId)
  };
}

export default {
  summarizeRefundState,
  executeOrderRefund,
  applyRefundStatusUpdate,
  syncPendingRefund
};
