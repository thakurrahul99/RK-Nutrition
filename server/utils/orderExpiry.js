import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Cart from '../models/Cart.js';
import { getDb, saveDb, addLog } from '../config/db.js';
import {
  resolveGatewayConfig,
  fetchRazorpayOrderPayments,
  captureRazorpayPayment
} from './razorpay.js';
import {
  runWithOptionalTransaction,
  getRestorationLeaseMs,
  restoreInventoryForOrder,
  restoreCouponForOrder
} from './inventory.js';
import { logEvent } from './logger.js';

const DEFAULT_EXPIRY_MINUTES = 30;

export function getUnpaidOrderExpiryMinutes() {
  const configured = Number(process.env.UNPAID_ORDER_EXPIRY_MINUTES);
  if (Number.isFinite(configured) && configured > 0) {
    return configured;
  }
  return DEFAULT_EXPIRY_MINUTES;
}

const syncOrderToDbCache = (updatedOrder) => {
  if (!updatedOrder) return;
  const db = getDb();
  db.orders = db.orders || [];
  const idx = db.orders.findIndex((o) => o.id === updatedOrder.id);
  if (idx !== -1) db.orders[idx] = updatedOrder;
  else db.orders.unshift(updatedOrder);
  saveDb(db);
};

/**
 * Recovers incomplete CANCELLED order restorations (stranded by crashes, partial item failures,
 * expired leases, or transient coupon release failures) across all worker instances.
 */
export async function recoverPendingOrderRestorations({
  leaseMs = null,
  now = new Date()
} = {}) {
  if (mongoose.connection.readyState !== 1) {
    return { scannedInventory: 0, recoveredInventory: 0, scannedCoupons: 0, recoveredCoupons: 0, failed: 0 };
  }

  const resolvedLeaseMs = getRestorationLeaseMs(leaseMs);
  const nowDate = now instanceof Date ? now : new Date(now);
  const summary = {
    scannedInventory: 0,
    recoveredInventory: 0,
    scannedCoupons: 0,
    recoveredCoupons: 0,
    failed: 0
  };

  // Pass 1: Recover CANCELLED orders whose inventory restoration was interrupted or lease-expired
  const strandedInventoryOrders = await Order.find({
    orderStatus: 'CANCELLED',
    inventoryDeducted: { $ne: false },
    inventoryRestored: { $ne: true },
    $or: [
      { inventoryRestorationStatus: { $in: [null, 'NONE', 'PENDING'] } },
      { inventoryRestorationStatus: 'RESTORING', inventoryRestorationLeaseUntil: { $lte: nowDate } }
    ]
  })
    .sort({ cancelledAt: 1, updatedAt: 1 })
    .limit(50)
    .lean();

  summary.scannedInventory = strandedInventoryOrders.length;

  for (const ord of strandedInventoryOrders) {
    const attemptId = `rec_inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const leaseUntil = new Date(nowDate.getTime() + resolvedLeaseMs);

    const claimed = await Order.findOneAndUpdate(
      {
        id: ord.id,
        orderStatus: 'CANCELLED',
        inventoryRestored: { $ne: true },
        $or: [
          { inventoryRestorationStatus: { $in: [null, 'NONE', 'PENDING'] } },
          { inventoryRestorationStatus: 'RESTORING', inventoryRestorationLeaseUntil: { $lte: nowDate } }
        ]
      },
      {
        $set: {
          inventoryRestorationStatus: 'RESTORING',
          inventoryRestorationLeaseUntil: leaseUntil,
          inventoryRestorationAttemptId: attemptId
        }
      },
      { returnDocument: 'after' }
    ).lean();

    if (!claimed) continue;

    try {
      await runWithOptionalTransaction(async (session) => {
        try {
          await restoreInventoryForOrder(claimed, session, { attemptId, leaseMs: resolvedLeaseMs });
        } catch (restoreErr) {
          if (!session) {
            await Order.updateOne(
              { id: claimed.id, inventoryRestorationAttemptId: attemptId, inventoryRestored: { $ne: true } },
              {
                $set: {
                  inventoryRestorationStatus: 'PENDING',
                  inventoryRestorationLeaseUntil: null
                }
              }
            ).catch(() => {});
          }
          throw restoreErr;
        }
      });

      summary.recoveredInventory += 1;
      const latest = await Order.findOne({ id: claimed.id }).lean();
      if (latest) syncOrderToDbCache(latest);

      if (claimed.couponCode && !claimed.couponReleased) {
        try {
          const released = await restoreCouponForOrder(latest || claimed, null, {
            leaseMs: resolvedLeaseMs,
            now: nowDate
          });
          if (released) {
            summary.recoveredCoupons += 1;
            const afterCoup = await Order.findOne({ id: claimed.id }).lean();
            if (afterCoup) syncOrderToDbCache(afterCoup);
          }
        } catch (couponErr) {
          summary.failed += 1;
          logEvent('WARN', 'ORDER_RECOVERY', 'Coupon release retry queued after inventory recovery', {
            orderId: claimed.id,
            error: couponErr.message
          });
        }
      }
    } catch (err) {
      summary.failed += 1;
      logEvent('ERROR', 'ORDER_RECOVERY', 'Failed to recover stranded order inventory restoration', {
        orderId: claimed.id,
        error: err.message
      });
    }
  }

  // Pass 2: Recover CANCELLED unpaid orders whose coupon restoration was pending or lease-expired
  const strandedCouponOrders = await Order.find({
    orderStatus: 'CANCELLED',
    couponCode: { $nin: [null, ''] },
    couponReleased: { $ne: true },
    paymentStatus: { $nin: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    $or: [
      { couponRestorationStatus: { $in: [null, 'NONE', 'PENDING'] } },
      { couponRestorationStatus: 'RESTORING', couponRestorationLeaseUntil: { $lte: nowDate } }
    ]
  })
    .sort({ cancelledAt: 1, updatedAt: 1 })
    .limit(50)
    .lean();

  summary.scannedCoupons = strandedCouponOrders.length;

  for (const ord of strandedCouponOrders) {
    try {
      const released = await restoreCouponForOrder(ord, null, {
        leaseMs: resolvedLeaseMs,
        now: nowDate
      });
      if (released) {
        summary.recoveredCoupons += 1;
        const latest = await Order.findOne({ id: ord.id }).lean();
        if (latest) syncOrderToDbCache(latest);
      }
    } catch (err) {
      summary.failed += 1;
      logEvent('ERROR', 'ORDER_RECOVERY', 'Failed to recover pending coupon restoration', {
        orderId: ord.id,
        error: err.message
      });
    }
  }

  return summary;
}

/**
 * First recovers any incomplete CANCELLED restorations, then scans abandoned unpaid prepaid
 * (UPI / CARD) orders older than `expiryMinutes`, checks Razorpay payment status before cancelling,
 * protects captured & authorized payments, and atomically starts leased stock + coupon restoration.
 */
export async function expireAbandonedPrepaidOrders({
  expiryMinutes = getUnpaidOrderExpiryMinutes(),
  leaseMs = null,
  now = new Date()
} = {}) {
  if (mongoose.connection.readyState !== 1) {
    return {
      scanned: 0,
      expired: 0,
      reconciledPaid: 0,
      skippedTransient: 0,
      skippedAuthorized: 0,
      recoveredInventory: 0,
      recoveredCoupons: 0,
      failed: 0
    };
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const resolvedLeaseMs = getRestorationLeaseMs(leaseMs);

  const recovery = await recoverPendingOrderRestorations({
    leaseMs: resolvedLeaseMs,
    now: nowDate
  });

  const summary = {
    scanned: 0,
    expired: 0,
    reconciledPaid: 0,
    skippedTransient: 0,
    skippedAuthorized: 0,
    recoveredInventory: recovery.recoveredInventory,
    recoveredCoupons: recovery.recoveredCoupons,
    failed: recovery.failed
  };

  const cutoffDate = new Date(nowDate.getTime() - Math.max(0, Number(expiryMinutes) || 0) * 60 * 1000);

  const candidates = await Order.find({
    paymentMethod: { $in: ['UPI', 'CARD'] },
    orderStatus: 'PENDING',
    paymentStatus: { $in: ['PENDING', 'FAILED'] },
    inventoryRestored: { $ne: true },
    isDeleted: { $ne: true },
    createdAt: { $lte: cutoffDate }
  })
    .sort({ createdAt: 1 })
    .limit(50)
    .lean();

  summary.scanned = candidates.length;
  if (candidates.length === 0) {
    return summary;
  }

  const gw = await resolveGatewayConfig();

  for (const candidate of candidates) {
    try {
      // 1. Check gateway before expiring whenever a gatewayOrderId exists and gateway creds are configured
      if (candidate.paymentDetails?.gatewayOrderId && gw.isConfigured) {
        let paymentsResp = null;
        try {
          paymentsResp = await fetchRazorpayOrderPayments({
            razorpayOrderId: candidate.paymentDetails.gatewayOrderId,
            keyId: gw.keyId,
            keySecret: gw.keySecret
          });
        } catch (gwErr) {
          // Never assume an unverified order is unpaid if gateway lookup failed transiently
          summary.skippedTransient += 1;
          logEvent('WARN', 'ORDER_EXPIRY', 'Skipped order expiry due to gateway verification error', {
            orderId: candidate.id,
            error: gwErr.message
          });
          continue;
        }

        const expectedPaise = Math.round(Number(candidate.total || 0) * 100);
        const items = paymentsResp?.items || [];
        let captured = items.find(
          (p) =>
            String(p?.status || '').toLowerCase() === 'captured' &&
            Number(p?.amount) === expectedPaise &&
            String(p?.currency || '').toUpperCase() === 'INR'
        );

        const authorized = !captured
          ? items.find(
              (p) =>
                String(p?.status || '').toLowerCase() === 'authorized' &&
                Number(p?.amount) === expectedPaise &&
                String(p?.currency || '').toUpperCase() === 'INR'
            )
          : null;

        if (authorized) {
          try {
            const capRes = await captureRazorpayPayment({
              razorpayPaymentId: authorized.id,
              amountPaise: expectedPaise,
              currency: 'INR',
              keyId: gw.keyId,
              keySecret: gw.keySecret
            });
            if (String(capRes?.status || '').toLowerCase() === 'captured') {
              captured = capRes;
            }
          } catch (capErr) {
            logEvent('WARN', 'ORDER_EXPIRY', 'Authorized payment capture failed during expiry sweep; skipping cancellation', {
              orderId: candidate.id,
              paymentId: authorized.id,
              error: capErr.message
            });
          }

          if (!captured) {
            // Never cancel an order holding a valid authorized payment
            await Order.updateOne(
              { id: candidate.id, orderStatus: 'PENDING', paymentStatus: { $in: ['PENDING', 'FAILED'] } },
              {
                $set: {
                  paymentStatus: 'AUTHORIZED',
                  'paymentDetails.gatewayPaymentId': authorized.id,
                  'paymentDetails.gatewayStatus': 'authorized'
                }
              }
            ).catch(() => {});
            summary.skippedAuthorized += 1;
            continue;
          }
        }

        if (captured) {
          const reconciled = await Order.findOneAndUpdate(
            {
              id: candidate.id,
              orderStatus: 'PENDING',
              paymentStatus: { $in: ['PENDING', 'AUTHORIZED', 'FAILED'] },
              isDeleted: { $ne: true }
            },
            {
              $set: {
                paymentStatus: 'PAID',
                orderStatus: 'CONFIRMED',
                'paymentDetails.gatewayPaymentId': captured.id,
                'paymentDetails.capturedAmountPaise': Number(captured.amount),
                'paymentDetails.currency': 'INR',
                'paymentDetails.method': captured.method || candidate.paymentMethod.toLowerCase(),
                'paymentDetails.gatewayStatus': 'captured',
                'paymentDetails.failureCode': '',
                'paymentDetails.failureReason': '',
                'paymentDetails.verifiedAt': new Date()
              },
              $push: {
                statusHistory: {
                  status: 'CONFIRMED',
                  changedBy: 'System (Payment Reconcile)',
                  reason: 'Captured payment recovered prior to unpaid expiry',
                  changedAt: nowDate
                }
              }
            },
            { returnDocument: 'after' }
          ).lean();

          if (reconciled) {
            summary.reconciledPaid += 1;
            syncOrderToDbCache(reconciled);
            if (reconciled.userId) {
              await Cart.updateOne(
                { userId: reconciled.userId },
                { $set: { items: [], appliedCoupon: null } }
              ).catch(() => {});
            }
            addLog('INFO', 'PAYMENTS', `Reconciled captured payment ${captured.id} for Order ${reconciled.id} during expiry check.`);
          }
          continue;
        }
      }

      // 2. Claim abandonment atomically under a lease (NEVER sets inventoryRestored=true up front!)
      const attemptId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const leaseUntil = new Date(nowDate.getTime() + resolvedLeaseMs);

      const claimedOrder = await runWithOptionalTransaction(async (session) => {
        const claimed = await Order.findOneAndUpdate(
          {
            id: candidate.id,
            paymentMethod: { $in: ['UPI', 'CARD'] },
            orderStatus: 'PENDING',
            paymentStatus: { $in: ['PENDING', 'FAILED'] },
            inventoryRestored: { $ne: true },
            isDeleted: { $ne: true }
          },
          {
            $set: {
              orderStatus: 'CANCELLED',
              cancelledAt: nowDate,
              cancelledBy: 'System (Unpaid Expiry)',
              expiredAt: nowDate,
              expiryReason: 'Prepaid payment window expired without capture',
              inventoryRestored: false,
              inventoryRestorationStatus: 'RESTORING',
              inventoryRestorationLeaseUntil: leaseUntil,
              inventoryRestorationAttemptId: attemptId,
              couponRestorationStatus: candidate.couponCode ? 'PENDING' : 'NONE'
            },
            $push: {
              statusHistory: {
                status: 'CANCELLED',
                changedBy: 'System (Unpaid Expiry)',
                reason: 'Prepaid payment window expired without capture',
                changedAt: nowDate
              }
            }
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        ).lean();

        if (!claimed) {
          return null;
        }

        try {
          await restoreInventoryForOrder(claimed, session, { attemptId, leaseMs: resolvedLeaseMs });
        } catch (restoreErr) {
          if (!session) {
            // Keep order CANCELLED + release lease to PENDING so recovery finishes remaining items cleanly
            await Order.updateOne(
              { id: claimed.id, inventoryRestorationAttemptId: attemptId, inventoryRestored: { $ne: true } },
              {
                $set: {
                  inventoryRestorationStatus: 'PENDING',
                  inventoryRestorationLeaseUntil: null
                }
              }
            ).catch(() => {});
          }
          throw restoreErr;
        }

        return claimed;
      });

      if (!claimedOrder) continue;

      // 3. Release coupon independently AFTER inventory commits so coupon failure never rolls back stock
      if (claimedOrder.couponCode) {
        try {
          await restoreCouponForOrder(claimedOrder, null, { leaseMs: resolvedLeaseMs, now: nowDate });
        } catch (couponErr) {
          summary.failed += 1;
          logEvent('WARN', 'ORDER_EXPIRY', 'Coupon restoration deferred to recovery after expiry', {
            orderId: claimedOrder.id,
            error: couponErr.message
          });
        }
      }

      const finalOrder = await Order.findOne({ id: claimedOrder.id }).lean();
      if (finalOrder) {
        summary.expired += 1;
        syncOrderToDbCache(finalOrder);
        addLog('INFO', 'ORDERS', `Expired unpaid ${finalOrder.paymentMethod} order ${finalOrder.id}; restoration state=${finalOrder.inventoryRestorationStatus}.`);
      }
    } catch (err) {
      summary.failed += 1;
      logEvent('ERROR', 'ORDER_EXPIRY', 'Failed to expire unpaid order cleanly', {
        orderId: candidate.id,
        error: err.message
      });
    }
  }

  return summary;
}

export default {
  getUnpaidOrderExpiryMinutes,
  recoverPendingOrderRestorations,
  expireAbandonedPrepaidOrders
};
