import { Router } from 'express';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, Order, Product, Coupon, StoreSettings, User, Cart } from '../config/db.js';
import { authenticateToken, requireClientAdmin, optionalAuthenticateToken } from '../middleware/auth.js';
import { apiMutationLimiter } from '../middleware/rateLimiter.js';
import { isValidEmail, sanitizeInput } from '../utils/security.js';
import { sendOrderConfirmationEmail } from '../utils/mailer.js';
import { extractIdempotencyKey, executeIdempotent } from '../utils/idempotency.js';
import {
  runWithOptionalTransaction,
  resolveAndAggregateOrderItems,
  executeAtomicOrderPlacement,
  restoreInventoryForOrder
} from '../utils/inventory.js';
import { executeOrderRefund, syncPendingRefund } from '../utils/refunds.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const ALLOWED_ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
const ALLOWED_PAYMENT_STATUSES = ['PENDING', 'AUTHORIZED', 'PAID', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'];

// Bounded per-IP sliding-window rate limiter for public order tracking
const publicLookupAttempts = new Map();
const PUBLIC_LOOKUP_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_LOOKUP_MAX_ATTEMPTS = 10;

async function findOrder(id) {
  if (mongoose.connection.readyState !== 1) return null;
  const doc = await Order.findOne({
    $or: [
      { id },
      { orderNumber: Number(id) || -1 },
      ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: id }] : [])
    ]
  }).lean();
  return doc || null;
}

async function syncOrderUpdate(order, db) {
  if (mongoose.connection.readyState === 1) {
    const { _id, __v, ...updateData } = order;
    await Order.findOneAndUpdate(
      { $or: [{ id: order.id }, { orderNumber: order.orderNumber }] },
      { $set: updateData },
      { returnDocument: 'after', upsert: true }
    );
  }

  db.orders = db.orders || [];
  const idx = db.orders.findIndex((o) => o.id === order.id || o.orderNumber === order.orderNumber);
  if (idx !== -1) {
    db.orders[idx] = order;
  } else {
    db.orders.unshift(order);
  }
  saveDb(db);
}

async function refreshProductsCacheFromMongo(productIds = []) {
  if (mongoose.connection.readyState !== 1 || !Array.isArray(productIds) || productIds.length === 0) return;
  try {
    const fresh = await Product.find({ id: { $in: productIds } }).lean();
    const db = getDb();
    db.products = db.products || [];
    for (const p of fresh) {
      const idx = db.products.findIndex((cached) => cached.id === p.id);
      if (idx !== -1) db.products[idx] = p;
      else db.products.push(p);
    }
    saveDb(db);
  } catch {
    // Non-fatal cache sync
  }
}

// GET /api/orders (Client Admin list with search and filters)
router.get('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { status, paymentMethod, paymentStatus, search, page = 1, limit = 500 } = req.query;
    const mongoOrders = await Order.find().sort({ createdAt: -1 }).lean();

    const db = getDb();
    db.orders = mongoOrders;
    saveDb(db);

    let orders = mongoOrders;

    if (status && status !== 'all') {
      orders = orders.filter((o) => o.orderStatus?.toLowerCase() === String(status).toLowerCase());
    }

    if (paymentMethod && paymentMethod !== 'all') {
      orders = orders.filter((o) => o.paymentMethod?.toLowerCase() === String(paymentMethod).toLowerCase());
    }

    if (paymentStatus && paymentStatus !== 'all') {
      orders = orders.filter((o) => o.paymentStatus?.toLowerCase() === String(paymentStatus).toLowerCase());
    }

    if (search) {
      const q = String(search).trim().toLowerCase();
      orders = orders.filter(
        (o) =>
          o.id?.toLowerCase().includes(q) ||
          String(o.orderNumber || '').includes(q) ||
          o.customer?.name?.toLowerCase().includes(q) ||
          o.customer?.email?.toLowerCase().includes(q) ||
          o.customer?.phone?.includes(q) ||
          o.tracking?.trackingNumber?.toLowerCase().includes(q)
      );
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(1000, Math.max(1, parseInt(limit, 10) || 500));
    const totalCount = orders.length;
    const paginatedOrders = orders.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    res.json({
      success: true,
      count: totalCount,
      page: pageNum,
      totalPages: Math.ceil(totalCount / limitNum),
      orders: paginatedOrders
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Orders listing error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve orders.' });
  }
});

// GET /api/orders/my-orders (Customer Order History)
router.get('/my-orders', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const userEmail = (req.user.email || '').toLowerCase();

    const orders = await Order.find({
      $or: [
        { userId },
        ...(userEmail ? [{ userId: null, 'customer.email': userEmail }] : [])
      ]
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'My-orders query error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve customer orders.' });
  }
});

// GET /api/orders/public/:id (Public tracking with phone number verification)
router.get('/public/:id', async (req, res) => {
  try {
    if (process.env.NODE_ENV !== 'test' || process.env.ENABLE_RATE_LIMIT_IN_TEST === 'true') {
      const ip = req.ip || req.socket?.remoteAddress || 'unknown-ip';
      const now = Date.now();
      const attempt = publicLookupAttempts.get(ip);

      if (!attempt || now - attempt.firstAttemptTime >= PUBLIC_LOOKUP_WINDOW_MS) {
        if (publicLookupAttempts.size >= 5000) {
          for (const [k, v] of publicLookupAttempts.entries()) {
            if (now - v.firstAttemptTime >= PUBLIC_LOOKUP_WINDOW_MS) publicLookupAttempts.delete(k);
          }
        }
        publicLookupAttempts.set(ip, { count: 1, firstAttemptTime: now });
      } else if (attempt.count >= PUBLIC_LOOKUP_MAX_ATTEMPTS) {
        const remainingSecs = Math.ceil((PUBLIC_LOOKUP_WINDOW_MS - (now - attempt.firstAttemptTime)) / 1000);
        return res.status(429).json({
          success: false,
          error: `Too many lookup attempts. Please retry in ${remainingSecs} seconds.`
        });
      } else {
        attempt.count += 1;
        publicLookupAttempts.set(ip, attempt);
      }
    }

    const { id } = req.params;
    const phone = String(req.query.phone || '').replace(/\D/g, '');
    if (phone.length < 10) {
      return res.status(400).json({ success: false, error: 'Enter the 10-digit mobile number used for this order.' });
    }

    const order = await Order.findOne({
      $or: [{ id }, { orderNumber: Number(id) || -1 }]
    }).lean();

    const orderPhone = String(order?.customer?.phone || '').replace(/\D/g, '');
    if (!order || phone.slice(-10) !== orderPhone.slice(-10)) {
      return res.status(401).json({
        success: false,
        error: 'Unable to verify order details. Please verify your order ID and registered phone number.'
      });
    }

    return res.json({
      success: true,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        customer: {
          name: String(order.customer?.name || '').trim(),
          phone: (() => {
            const digits = String(order.customer?.phone || '').replace(/\D/g, '');
            return digits.length >= 10
              ? `${digits.slice(-10, -6)}****${digits.slice(-4)}`
              : '';
          })()
        },
        items: order.items,
        subtotal: order.subtotal,
        discount: order.discount,
        couponCode: order.couponCode,
        shippingFee: order.shippingFee,
        tax: order.tax || 0,
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        refundStatus: order.refundStatus || 'NONE',
        refundedAmount: order.refundedAmount || 0,
        orderStatus: order.orderStatus,
        tracking: order.tracking,
        createdAt: order.createdAt
      }
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Public order lookup error', { error: err.message });
    return res.status(500).json({ success: false, error: 'Unable to retrieve this order right now. Please try again.' });
  }
});

// GET /api/orders/:id (Order Details — strictly Admin or Order Owner)
router.get('/:id', optionalAuthenticateToken, async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required to view order details.' });
    }

    const { id } = req.params;
    const order = await findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
    const isOwner =
      order.userId === req.user.id ||
      (!order.userId && order.customer?.email?.toLowerCase() === (req.user.email || '').toLowerCase());

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, error: 'Access denied: You cannot view this order.' });
    }

    res.json({
      success: true,
      order
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order retrieval error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve order details.' });
  }
});

// POST /api/orders (Customer Checkout Creation — Atomic Inventory + Idempotency Key)
router.post('/', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { customer, items, paymentMethod, couponCode, notes } = req.body;
    const idempotencyKey = extractIdempotencyKey(req);

    // 1. Validate request before acquiring idempotency lock on malformed payload
    if (!customer || typeof customer !== 'object' || !customer.name || !customer.phone || !customer.address || !customer.city || !customer.pincode) {
      return res.status(400).json({ success: false, error: 'Full delivery name, phone, address, city, and PIN code are required.' });
    }

    const cleanEmail = String(customer.email || req.user?.email || '').trim().toLowerCase();
    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required for order confirmation.' });
    }

    const cleanPhone = String(customer.phone).replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return res.status(400).json({ success: false, error: 'Valid 10-digit phone number is required.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Cart is empty. Please add products.' });
    }

    const normalizedMethod = String(paymentMethod || 'COD').trim().toUpperCase();
    if (!['COD', 'UPI', 'CARD'].includes(normalizedMethod)) {
      return res.status(400).json({ success: false, error: `Unsupported payment method "${normalizedMethod}".` });
    }

    const normalizedPayloadForHash = {
      customer: {
        name: String(customer.name).trim(),
        email: cleanEmail,
        phone: cleanPhone,
        address: String(customer.address).trim(),
        city: String(customer.city).trim(),
        state: String(customer.state || '').trim(),
        pincode: String(customer.pincode).trim()
      },
      items: items.map((it) => ({
        productId: String(it.productId || '').trim(),
        variantId: it.variantId || it.variant?.id || null,
        variantName: it.variantName || null,
        quantity: Number(it.quantity) || 1
      })),
      paymentMethod: normalizedMethod,
      couponCode: couponCode ? String(couponCode).trim().toUpperCase() : null
    };

    return await executeIdempotent({
      req,
      res,
      scope: 'order_create',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: normalizedPayloadForHash,
      recoverExisting: async (existingRec) => {
        if (!existingRec?.resourceId) return null;
        const alreadyCreated = await Order.findOne({ id: existingRec.resourceId }).lean();
        if (!alreadyCreated) return null;
        return {
          httpStatus: 201,
          resourceId: alreadyCreated.id,
          responseBody: {
            success: true,
            message: 'Order placed successfully.',
            order: alreadyCreated
          }
        };
      },
      handler: async ({ updateProgress }) => {
        // 2. Fetch fresh StoreSettings from MongoDB
        const db = getDb();
        const storeSettingsDoc = await StoreSettings.findOne().lean();
        const paymentMethodsCfg = storeSettingsDoc?.paymentMethods || db.paymentMethods || {};

        if (normalizedMethod === 'COD' && paymentMethodsCfg.cod?.enabled === false) {
          return res.status(400).json({
            success: false,
            error: 'Cash on Delivery is currently disabled in store settings.'
          });
        }
        if (normalizedMethod === 'UPI' && paymentMethodsCfg.upi?.enabled === false) {
          return res.status(400).json({ success: false, error: 'UPI payment is currently disabled in store settings.' });
        }
        if (normalizedMethod === 'CARD' && paymentMethodsCfg.card?.enabled === false) {
          return res.status(400).json({ success: false, error: 'Card payment is currently disabled in store settings.' });
        }

        // 3. Authoritative Inventory & Pricing Verification directly from MongoDB
        const {
          subtotal,
          verifiedItems,
          prepaidRequiring,
          stockUpdates
        } = await resolveAndAggregateOrderItems(items);

        if (normalizedMethod === 'COD' && prepaidRequiring.length > 0) {
          return res.status(400).json({
            success: false,
            error: `Cash on Delivery is unavailable for this order because the following product(s) require prepaid payment: ${[...new Set(prepaidRequiring)].join(', ')}.`
          });
        }

        // 4. Validate Coupon against authoritative MongoDB Coupon
        let discount = 0;
        let appliedCoupon = null;
        let targetCoupon = null;
        if (couponCode) {
          const cleanCode = String(couponCode).trim().toUpperCase();
          const coupon = await Coupon.findOne({ code: cleanCode, isActive: true }).lean();
          if (!coupon) {
            return res.status(400).json({ success: false, error: `Coupon "${cleanCode}" is invalid or inactive.` });
          }

          const notExpired = !coupon.expiryDate || new Date(coupon.expiryDate) >= new Date();
          if (!notExpired) {
            return res.status(400).json({ success: false, error: `Coupon "${cleanCode}" has expired.` });
          }
          if (coupon.minCartValue && subtotal < coupon.minCartValue) {
            return res.status(400).json({
              success: false,
              error: `Minimum order value of ₹${coupon.minCartValue} required for coupon "${cleanCode}".`
            });
          }
          if (coupon.maxUses && (coupon.usedCount || 0) >= coupon.maxUses) {
            return res.status(400).json({ success: false, error: `Coupon "${cleanCode}" usage limit reached.` });
          }
          const customerUses = (coupon.usedByCustomers || []).filter((uid) => uid === req.user.id).length;
          if (coupon.perCustomerLimit && customerUses >= coupon.perCustomerLimit) {
            return res.status(400).json({
              success: false,
              error: `You have already reached the usage limit for coupon "${cleanCode}".`
            });
          }

          discount = coupon.discountType === 'percentage'
            ? Math.round((subtotal * coupon.discountValue) / 100)
            : Math.min(coupon.discountValue, subtotal);
          appliedCoupon = coupon.code;
          targetCoupon = coupon;
        }

        // 5. Shipping & Total from fresh storeSettings
        const freeShippingThreshold = Number(storeSettingsDoc?.freeShippingThreshold ?? db.storeSettings?.freeShippingThreshold ?? 999);
        const standardShippingFee = Number(storeSettingsDoc?.shippingFee ?? db.storeSettings?.shippingFee ?? 99);
        const shippingFee = subtotal >= freeShippingThreshold ? 0 : standardShippingFee;
        const total = Math.max(0, subtotal - discount + shippingFee);

        // 6. Execute atomic transaction / conditional deduction + order creation
        const newOrder = await executeAtomicOrderPlacement({
          stockUpdates,
          verifiedItems,
          targetCoupon,
          userId: req.user.id,
          buildOrderDoc: (newOrderNumber) => {
            const newOrderId = `ORD-${new Date().getFullYear()}-${newOrderNumber}`;
            return {
              id: newOrderId,
              orderNumber: newOrderNumber,
              userId: req.user.id,
              customer: {
                name: sanitizeInput(customer.name.trim()),
                email: cleanEmail,
                phone: cleanPhone,
                address: sanitizeInput(customer.address.trim()),
                city: sanitizeInput(customer.city.trim()),
                state: sanitizeInput(customer.state?.trim() || ''),
                pincode: sanitizeInput(customer.pincode.trim())
              },
              items: verifiedItems,
              subtotal,
              discount,
              couponCode: appliedCoupon,
              shippingFee,
              tax: 0,
              total,
              paymentMethod: normalizedMethod,
              paymentStatus: 'PENDING',
              orderStatus: 'PENDING',
              tracking: {
                carrier: '',
                trackingNumber: '',
                shippedAt: null,
                estimatedDelivery: ''
              },
              paymentDetails: {
                gateway: 'razorpay',
                gatewayOrderId: '',
                gatewayPaymentId: '',
                signature: '',
                amountPaise: Math.round(total * 100),
                capturedAmountPaise: 0,
                currency: 'INR',
                method: '',
                gatewayStatus: '',
                failureCode: '',
                failureReason: '',
                verifiedAt: null
              },
              refundedAmount: 0,
              refundStatus: 'NONE',
              refunds: [],
              needsManualRefund: false,
              inventoryDeducted: true,
              inventoryRestored: false,
              notes: sanitizeInput(String(notes || customer.notes || '').trim().slice(0, 500)),
              createdAt: new Date().toISOString()
            };
          }
        });

        await updateProgress(newOrder.id);

        // 7. Refresh local mirror caches cleanly from committed MongoDB state
        await refreshProductsCacheFromMongo(stockUpdates.map((s) => s.product.id));
        db.orders = db.orders || [];
        db.orders.unshift(newOrder);
        saveDb(db);

        // 8. Automatic Delivery Address Saving to Customer Profile (MongoDB authoritative)
        if (req.user?.id) {
          try {
            const normAddr = customer.address.trim().toLowerCase();
            const normCity = customer.city.trim().toLowerCase();
            const normPin = customer.pincode.trim().toLowerCase();

            const mongoUser = await User.findOne({ id: req.user.id });
            if (mongoUser) {
              mongoUser.addresses = mongoUser.addresses || [];
              const mongoExists = mongoUser.addresses.some(
                (a) =>
                  (a.addressLine1 || '').trim().toLowerCase() === normAddr &&
                  (a.city || '').trim().toLowerCase() === normCity &&
                  (a.postalCode || '').trim().toLowerCase() === normPin
              );

              if (!mongoExists) {
                const newAddr = {
                  id: `addr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                  fullName: sanitizeInput(customer.name.trim()),
                  phone: cleanPhone,
                  addressLine1: sanitizeInput(customer.address.trim()),
                  addressLine2: '',
                  city: sanitizeInput(customer.city.trim()),
                  state: sanitizeInput(customer.state?.trim() || ''),
                  postalCode: sanitizeInput(customer.pincode.trim()),
                  country: 'India',
                  isDefault: mongoUser.addresses.length === 0
                };
                mongoUser.addresses.push(newAddr);
                if (!mongoUser.phone && cleanPhone) {
                  mongoUser.phone = cleanPhone;
                }
                await mongoUser.save();

                const cachedUser = (db.users || []).find((u) => u.id === req.user.id);
                if (cachedUser) {
                  cachedUser.addresses = mongoUser.addresses.map((a) => (a.toObject ? a.toObject() : a));
                  if (!cachedUser.phone && cleanPhone) cachedUser.phone = cleanPhone;
                  saveDb(db);
                }
              }
            }
          } catch (addrErr) {
            logEvent('WARN', 'ORDERS', 'Address auto-save warning', { error: addrErr.message });
          }
        }

        // Send confirmation email immediately for COD; prepaid orders send confirmation after payment verify
        if (normalizedMethod === 'COD') {
          if (req.user?.id) {
            await Cart.updateOne(
              { userId: req.user.id },
              { $set: { items: [], appliedCoupon: null } }
            ).catch(() => {});
          }
          if (newOrder.customer.email) {
            await sendOrderConfirmationEmail(newOrder).catch(() => {});
          }
        }

        addLog('INFO', 'ORDERS', `Order created: ${newOrder.id} (₹${newOrder.total}) via ${newOrder.paymentMethod}`, req.user);

        return res.status(201).json({
          success: true,
          message: 'Order placed successfully.',
          order: newOrder
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order creation error', { error: err.message });
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Failed to create order.'
    });
  }
});

// PUT /api/orders/:id/cancel (Atomic Once-Only Cancellation & Stock Restoration)
router.put('/:id/cancel', optionalAuthenticateToken, async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required to cancel an order.' });
    }

    const { id } = req.params;
    const order = await findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
    // Strictly check userId or guest email (never unverified editable phone number)
    const isOwner =
      order.userId === req.user.id ||
      (!order.userId && order.customer?.email && req.user.email && order.customer.email.toLowerCase() === req.user.email.toLowerCase());

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, error: 'Unauthorized to cancel this order.' });
    }

    if (order.orderStatus === 'CANCELLED') {
      return res.status(400).json({ success: false, error: 'Order has already been cancelled.' });
    }

    if (['SHIPPED', 'DELIVERED'].includes(order.orderStatus)) {
      return res.status(400).json({ success: false, error: `Order cannot be cancelled in "${order.orderStatus}" status.` });
    }

    const nowIso = new Date().toISOString();
    const canceller = `${req.user.name} (${req.user.role})`;
    const isPrepaidPaid = order.paymentMethod !== 'COD' && ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus);

    const updatedOrder = await runWithOptionalTransaction(async (session) => {
      const claimedCancel = await Order.findOneAndUpdate(
        {
          id: order.id,
          orderStatus: { $nin: ['CANCELLED', 'SHIPPED', 'DELIVERED'] },
          inventoryRestored: { $ne: true }
        },
        {
          $set: {
            orderStatus: 'CANCELLED',
            cancelledAt: nowIso,
            cancelledBy: canceller,
            inventoryRestored: true,
            ...(isPrepaidPaid ? { needsManualRefund: true } : {})
          }
        },
        { returnDocument: 'after', ...(session ? { session } : {}) }
      ).lean();

      if (!claimedCancel) {
        const err = new Error('Order has already been cancelled or cannot be cancelled in its current status.');
        err.statusCode = 400;
        throw err;
      }

      try {
        await restoreInventoryForOrder(order, session);
      } catch (restoreErr) {
        if (!session) {
          // Revert claim if restoration failed cleanly
          await Order.updateOne(
            { id: order.id },
            {
              $set: {
                orderStatus: order.orderStatus,
                cancelledAt: null,
                cancelledBy: '',
                inventoryRestored: false,
                needsManualRefund: order.needsManualRefund || false
              }
            }
          ).catch(() => {});
        }
        throw restoreErr;
      }

      return claimedCancel;
    });

    const db = getDb();
    await refreshProductsCacheFromMongo((order.items || []).map((i) => i.productId));
    await syncOrderUpdate(updatedOrder, db);

    addLog('INFO', 'ORDERS', `Order ${order.id} cancelled (${order.paymentMethod}/${order.paymentStatus}). Inventory restored.`, req.user);

    res.json({
      success: true,
      message: isPrepaidPaid
        ? 'Order cancelled and inventory restored. Online payment is flagged for refund review/processing.'
        : 'Order has been cancelled and stock has been restored.',
      order: updatedOrder
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order cancellation error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to cancel order.' });
  }
});

// POST /api/orders/:id/refund (Admin initiates full or partial gateway refund)
router.post('/:id/refund', apiMutationLimiter, authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { amount = null, reason = 'Store refund' } = req.body || {};
    const idempotencyKey = extractIdempotencyKey(req);

    return await executeIdempotent({
      req,
      res,
      scope: 'refund_create',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: { orderId: id, amount: amount ?? null, reason },
      handler: async ({ updateProgress }) => {
        const result = await executeOrderRefund({
          orderId: id,
          amount,
          reason,
          idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : '',
          actorName: `${req.user.name} (${req.user.role})`
        });
        await updateProgress(result.refund?.refundId || result.order?.id);
        return res.status(200).json({
          success: true,
          deduplicated: result.deduplicated,
          refund: result.refund,
          order: result.order
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'REFUNDS', 'Order refund error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to process refund.' });
  }
});

// POST /api/orders/:id/refund/:refundId/sync (Sync pending refund status with Razorpay)
router.post('/:id/refund/:refundId/sync', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id, refundId } = req.params;
    const result = await syncPendingRefund({ orderId: id, refundId });
    res.json({
      success: true,
      refund: result.refund,
      order: result.order
    });
  } catch (err) {
    logEvent('ERROR', 'REFUNDS', 'Refund status sync error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to sync refund status.' });
  }
});

// PUT /api/orders/:id/status (Client Admin Update Status with validation & safe COD/prepaid guards)
router.put('/:id/status', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { orderStatus, paymentStatus, carrier, trackingNumber, estimatedDelivery } = req.body;
    const db = getDb();

    const order = await findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    if (orderStatus && !ALLOWED_ORDER_STATUSES.includes(orderStatus)) {
      return res.status(400).json({ success: false, error: `Invalid orderStatus "${orderStatus}".` });
    }
    if (paymentStatus && !ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ success: false, error: `Invalid paymentStatus "${paymentStatus}".` });
    }

    // Prevent fake/manual payment/refund transitions on prepaid gateway orders
    if (paymentStatus === 'REFUNDED' && order.paymentStatus !== 'REFUNDED') {
      return res.status(400).json({
        success: false,
        error: 'Use the refund endpoint to issue and record verified refunds rather than setting REFUNDED manually.'
      });
    }
    if (
      paymentStatus === 'PAID' &&
      order.paymentMethod !== 'COD' &&
      !order.paymentDetails?.gatewayPaymentId
    ) {
      return res.status(400).json({
        success: false,
        error: 'Online prepaid orders cannot be marked PAID without a verified gateway transaction ID.'
      });
    }

    let workingOrder = { ...order };

    // Atomic cancellation & stock restoration when transitioning to CANCELLED
    if (orderStatus && orderStatus === 'CANCELLED' && order.orderStatus !== 'CANCELLED') {
      const nowIso = new Date().toISOString();
      const canceller = `${req.user.name} (${req.user.role})`;
      const isPrepaidPaid = order.paymentMethod !== 'COD' && ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus);

      workingOrder = await runWithOptionalTransaction(async (session) => {
        const claimed = await Order.findOneAndUpdate(
          { id: order.id, orderStatus: { $ne: 'CANCELLED' }, inventoryRestored: { $ne: true } },
          {
            $set: {
              orderStatus: 'CANCELLED',
              cancelledAt: nowIso,
              cancelledBy: canceller,
              inventoryRestored: true,
              ...(isPrepaidPaid ? { needsManualRefund: true } : {})
            }
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        ).lean();

        if (!claimed) {
          const err = new Error('Order has already been cancelled.');
          err.statusCode = 400;
          throw err;
        }

        try {
          await restoreInventoryForOrder(order, session);
        } catch (restoreErr) {
          if (!session) {
            await Order.updateOne(
              { id: order.id },
              {
                $set: {
                  orderStatus: order.orderStatus,
                  cancelledAt: null,
                  cancelledBy: '',
                  inventoryRestored: false
                }
              }
            ).catch(() => {});
          }
          throw restoreErr;
        }
        return claimed;
      });

      await refreshProductsCacheFromMongo((order.items || []).map((i) => i.productId));
    }

    if (orderStatus && workingOrder.orderStatus !== 'CANCELLED') {
      workingOrder.orderStatus = orderStatus;
    }
    if (paymentStatus) {
      workingOrder.paymentStatus = paymentStatus;
    }

    if (!workingOrder.tracking) {
      workingOrder.tracking = { carrier: '', trackingNumber: '', shippedAt: null, estimatedDelivery: '' };
    }

    if (carrier !== undefined) workingOrder.tracking.carrier = String(carrier).trim();
    if (trackingNumber !== undefined) {
      workingOrder.tracking.trackingNumber = String(trackingNumber).trim();
      if (workingOrder.tracking.trackingNumber && !workingOrder.tracking.shippedAt) {
        workingOrder.tracking.shippedAt = new Date().toISOString();
        if (workingOrder.orderStatus === 'PENDING' || workingOrder.orderStatus === 'CONFIRMED') {
          workingOrder.orderStatus = 'SHIPPED';
        }
      }
    }
    if (estimatedDelivery !== undefined) {
      workingOrder.tracking.estimatedDelivery = String(estimatedDelivery).trim();
    }

    await syncOrderUpdate(workingOrder, db);

    addLog('INFO', 'ORDERS', `Order ${workingOrder.id} updated: Status=${workingOrder.orderStatus}, Payment=${workingOrder.paymentStatus} by ${req.user.name}`);

    res.json({
      success: true,
      order: workingOrder
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order status update error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to update order status.' });
  }
});

// PUT /api/orders/:id/tracking (Client Admin Update Courier Tracking)
router.put('/:id/tracking', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { carrier, trackingNumber, estimatedDelivery } = req.body;
    const db = getDb();

    const order = await findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    if (!order.tracking) {
      order.tracking = { carrier: '', trackingNumber: '', shippedAt: null, estimatedDelivery: '' };
    }

    if (carrier !== undefined) order.tracking.carrier = String(carrier).trim();
    if (trackingNumber !== undefined) {
      order.tracking.trackingNumber = String(trackingNumber).trim();
      if (order.tracking.trackingNumber && !order.tracking.shippedAt) {
        order.tracking.shippedAt = new Date().toISOString();
        if (order.orderStatus === 'PENDING' || order.orderStatus === 'CONFIRMED') {
          order.orderStatus = 'SHIPPED';
        }
      }
    }
    if (estimatedDelivery !== undefined) {
      order.tracking.estimatedDelivery = String(estimatedDelivery).trim();
    }

    await syncOrderUpdate(order, db);

    addLog('INFO', 'ORDERS', `Tracking updated for Order ${order.id}: ${order.tracking.carrier} - ${order.tracking.trackingNumber} by ${req.user.name}`);

    res.json({
      success: true,
      order
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order tracking update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update order tracking.' });
  }
});

// DELETE /api/orders/:id (Client Admin / Super Admin Delete Order)
router.delete('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const db = getDb();

    const order = await findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    await Order.deleteOne({
      $or: [
        { id: order.id },
        { orderNumber: order.orderNumber },
        ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: id }] : [])
      ]
    });

    db.orders = (db.orders || []).filter((o) => o.id !== order.id && o.orderNumber !== order.orderNumber);
    saveDb(db);

    addLog('WARN', 'ORDERS', `Deleted order ${order.id} by ${req.user.name}`);

    res.json({
      success: true,
      message: `Order #${order.id} deleted successfully.`
    });
  } catch (err) {
    logEvent('ERROR', 'ORDERS', 'Order delete error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete order.' });
  }
});

export default router;
