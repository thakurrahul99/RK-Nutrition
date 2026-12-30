import { Router } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  getDb,
  saveDb,
  addLog,
  Order,
  Product,
  StoreSettings,
  WebhookEvent,
  Cart
} from '../config/db.js';
import {
  authenticateToken,
  requireClientAdmin,
  requireSuperAdmin
} from '../middleware/auth.js';
import { apiMutationLimiter } from '../middleware/rateLimiter.js';
import { verifyRazorpaySignature, verifyWebhookSignature } from '../utils/security.js';
import { extractIdempotencyKey, executeIdempotent } from '../utils/idempotency.js';
import { normalizeReturnPolicy } from '../utils/returnPolicy.js';
import {
  resolveGatewayConfig,
  createRazorpayOrder,
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
  captureRazorpayPayment
} from '../utils/razorpay.js';
import { executeOrderRefund, applyRefundStatusUpdate } from '../utils/refunds.js';
import { sendOrderConfirmationEmail } from '../utils/mailer.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const syncOrderToMemory = (order) => {
  if (!order) return;
  const db = getDb();
  db.orders = db.orders || [];
  const idx = db.orders.findIndex((o) => o.id === order.id || o.orderNumber === order.orderNumber);
  if (idx !== -1) db.orders[idx] = order;
  else db.orders.unshift(order);
  saveDb(db);
};

// GET /api/payments/methods (Public / Store checkout)
router.get('/methods', async (req, res) => {
  try {
    const db = getDb();
    let paymentMethods = db.paymentMethods;
    if (mongoose.connection.readyState === 1) {
      const settings = await StoreSettings.findOne().select('paymentMethods').lean();
      if (settings?.paymentMethods) {
        paymentMethods = settings.paymentMethods;
        db.paymentMethods = paymentMethods;
        saveDb(db);
      }
    }
    res.json({
      success: true,
      paymentMethods
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Failed to fetch payment methods', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve payment methods.' });
  }
});

// PUT /api/payments/methods (Client Admin can toggle global methods)
router.put('/methods', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { methods } = req.body;
    if (!methods || typeof methods !== 'object' || Array.isArray(methods)) {
      return res.status(400).json({ success: false, error: 'Invalid payment methods data.' });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable. Cannot save payment methods.' });
    }

    const gwConfig = await resolveGatewayConfig();
    const wantsEnableOnline = Boolean(methods.upi?.enabled === true || methods.card?.enabled === true);
    if (wantsEnableOnline && (!gwConfig.isConfigured || gwConfig.provider !== 'razorpay')) {
      return res.status(400).json({
        success: false,
        code: gwConfig.modeMismatch ? 'GATEWAY_MODE_MISMATCH' : 'GATEWAY_NOT_CONFIGURED',
        error: gwConfig.modeMismatch
          ? 'Cannot enable online payments while gateway test/live mode is mismatched.'
          : 'Cannot enable UPI or Card payments until valid Razorpay credentials are configured.'
      });
    }

    const db = getDb();
    const updatedMethods = { ...db.paymentMethods };
    for (const key of ['cod', 'upi', 'card']) {
      if (methods[key] && typeof methods[key] === 'object') {
        updatedMethods[key] = {
          ...(updatedMethods[key] || {}),
          ...(methods[key].enabled !== undefined ? { enabled: Boolean(methods[key].enabled) } : {}),
          ...(methods[key].displayName !== undefined ? { displayName: String(methods[key].displayName).trim() } : {}),
          ...(methods[key].description !== undefined ? { description: String(methods[key].description).trim() } : {}),
          ...(methods[key].instructions !== undefined ? { instructions: String(methods[key].instructions).trim() } : {}),
          ...(methods[key].extraFee !== undefined && Number.isFinite(Number(methods[key].extraFee))
            ? { extraFee: Math.max(0, Number(methods[key].extraFee)) }
            : {}),
          ...(methods[key].maxLimit !== undefined && Number.isFinite(Number(methods[key].maxLimit))
            ? { maxLimit: Math.max(500, Number(methods[key].maxLimit)) }
            : {}),
          ...(methods[key].minLimit !== undefined && Number.isFinite(Number(methods[key].minLimit))
            ? { minLimit: Math.max(0, Number(methods[key].minLimit)) }
            : {})
        };
      }
    }

    await StoreSettings.findOneAndUpdate(
      {},
      { $set: { paymentMethods: updatedMethods } },
      { upsert: true }
    );

    db.paymentMethods = updatedMethods;
    saveDb(db);

    addLog('INFO', 'PAYMENTS', `Payment methods updated by ${req.user.name}`);

    res.json({
      success: true,
      paymentMethods: updatedMethods
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Failed to update payment methods', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update payment methods.' });
  }
});

// GET /api/payments/config & /api/payments/gateway-config (Role-scoped: secrets/keys strictly masked and SUPER_ADMIN only)
const handleGetGatewayConfig = async (req, res) => {
  try {
    const cfg = await resolveGatewayConfig();
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
    const maskedSecret = cfg.keySecret
      ? `${cfg.keySecret.slice(0, 4)}••••••••${cfg.keySecret.slice(-4)}`
      : '';
    const maskedWebhook = cfg.webhookSecret
      ? `${cfg.webhookSecret.slice(0, 4)}••••••••${cfg.webhookSecret.slice(-4)}`
      : '';

    res.json({
      success: true,
      gatewayConfig: {
        provider: cfg.provider || 'razorpay',
        mode: cfg.mode || 'test',
        sandboxMode: cfg.mode !== 'live',
        ...(isSuperAdmin
          ? {
              keyId: cfg.keyId || '',
              keySecretMasked: maskedSecret,
              webhookSecretMasked: maskedWebhook
            }
          : {}),
        hasWebhookSecret: Boolean(cfg.webhookSecret),
        isConfigured: cfg.isConfigured,
        modeMismatch: Boolean(cfg.modeMismatch),
        configIssue: cfg.configIssue || null,
        statusMessage: cfg.isConfigured
          ? `Active in ${(cfg.mode || 'test').toUpperCase()} mode.`
          : (cfg.configIssue || 'Payment Gateway credentials pending configuration.')
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Failed to load gateway configuration', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to read gateway configuration.' });
  }
};

router.get('/config', authenticateToken, requireClientAdmin, handleGetGatewayConfig);
router.get('/gateway-config', authenticateToken, requireClientAdmin, handleGetGatewayConfig);

// PUT /api/payments/config & /api/payments/gateway-config (SUPER_ADMIN ONLY)
const handleUpdateGatewayConfig = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable. Cannot update gateway config.' });
    }

    const { provider, mode, sandboxMode, keyId, keySecret, webhookSecret } = req.body;
    const current = await resolveGatewayConfig();

    const allowedProviders = ['razorpay', 'cashfree', 'stripe', 'manual'];
    const resolvedProvider = provider && allowedProviders.includes(String(provider).toLowerCase())
      ? String(provider).toLowerCase()
      : current.provider || 'razorpay';

    const resolvedMode =
      mode === 'live' || mode === 'test'
        ? mode
        : sandboxMode !== undefined
        ? sandboxMode
          ? 'test'
          : 'live'
        : current.mode || 'test';

    const resolvedKeyId = keyId !== undefined ? String(keyId).trim() : current.keyId;
    const resolvedKeySecret =
      keySecret !== undefined && keySecret !== '' && !String(keySecret).includes('••••')
        ? String(keySecret).trim()
        : current.keySecret;
    const resolvedWebhookSecret =
      webhookSecret !== undefined && !String(webhookSecret).includes('••••')
        ? String(webhookSecret).trim()
        : current.webhookSecret;

    if (resolvedProvider === 'razorpay' && resolvedKeyId) {
      if (resolvedMode === 'live' && resolvedKeyId.startsWith('rzp_test_')) {
        return res.status(400).json({
          success: false,
          code: 'GATEWAY_MODE_MISMATCH',
          error: 'Cannot save a Razorpay test key while gateway mode is set to live.'
        });
      }
      if (resolvedMode === 'test' && resolvedKeyId.startsWith('rzp_live_')) {
        return res.status(400).json({
          success: false,
          code: 'GATEWAY_MODE_MISMATCH',
          error: 'Cannot save a Razorpay live key while gateway mode is set to test.'
        });
      }
    }

    const isConfigured = Boolean(resolvedKeyId && resolvedKeySecret);
    const nextCfg = {
      provider: resolvedProvider,
      mode: resolvedMode,
      keyId: resolvedKeyId,
      keySecret: resolvedKeySecret,
      webhookSecret: resolvedWebhookSecret,
      isConfigured,
      statusMessage: isConfigured
        ? `Active in ${resolvedMode.toUpperCase()} mode.`
        : 'Payment Gateway credentials pending configuration.'
    };

    await StoreSettings.findOneAndUpdate(
      {},
      { $set: { gatewayConfig: nextCfg } },
      { upsert: true }
    );

    const db = getDb();
    db.gatewayConfig = nextCfg;
    saveDb(db);

    addLog('WARN', 'SECURITY', `Payment gateway settings updated by Super Admin (${req.user.name})`);

    res.json({
      success: true,
      gatewayConfig: {
        provider: nextCfg.provider,
        mode: nextCfg.mode,
        sandboxMode: nextCfg.mode !== 'live',
        keyId: nextCfg.keyId,
        isConfigured: nextCfg.isConfigured,
        hasWebhookSecret: Boolean(nextCfg.webhookSecret),
        statusMessage: nextCfg.statusMessage
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Failed to update gateway config', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update gateway configuration.' });
  }
};

router.put('/config', authenticateToken, requireSuperAdmin, handleUpdateGatewayConfig);
router.put('/gateway-config', authenticateToken, requireSuperAdmin, handleUpdateGatewayConfig);

// POST /api/payments/validate-cart (Mixed cart payment rules validation against fresh MongoDB)
router.post('/validate-cart', async (req, res) => {
  try {
    const { items } = req.body;
    const db = getDb();

    let paymentMethods = db.paymentMethods || {};
    if (mongoose.connection.readyState === 1) {
      const settings = await StoreSettings.findOne().select('paymentMethods').lean();
      if (settings?.paymentMethods) {
        paymentMethods = settings.paymentMethods;
      }
    }

    const gwConfig = await resolveGatewayConfig();
    const isCodGloballyEnabled = Boolean(paymentMethods?.cod?.enabled);
    const isUpiGloballyEnabled = Boolean(paymentMethods?.upi?.enabled);
    const isCardGloballyEnabled = Boolean(paymentMethods?.card?.enabled);
    const isGatewayReady = Boolean(
      gwConfig.isConfigured &&
      gwConfig.provider === 'razorpay' &&
      (isUpiGloballyEnabled || isCardGloballyEnabled)
    );

    if (!Array.isArray(items) || items.length === 0) {
      return res.json({
        success: true,
        allowedMethods: [
          ...(isCodGloballyEnabled ? ['COD'] : []),
          ...(isGatewayReady && isUpiGloballyEnabled ? ['UPI'] : []),
          ...(isGatewayReady && isCardGloballyEnabled ? ['CARD'] : [])
        ],
        codAllowed: isCodGloballyEnabled,
        codBlockedReason: isCodGloballyEnabled ? null : 'Cash on Delivery is currently disabled in store settings.',
        isGatewayReady,
        gatewayProvider: gwConfig.provider,
        gatewayMode: gwConfig.mode,
        gatewayWarning: !isGatewayReady
          ? (gwConfig.configIssue || 'Online payments are pending gateway API configuration.')
          : null,
        summary: 'Empty cart'
      });
    }

    let productsPool = db.products || [];
    if (mongoose.connection.readyState === 1) {
      const keys = [...new Set(items.map((it) => String(it?.productId || '').trim()).filter(Boolean))];
      if (keys.length > 0) {
        productsPool = await Product.find({
          $or: [{ id: { $in: keys } }, { slug: { $in: keys } }]
        }).lean();
      }
    }

    const prepaidRequiringItems = [];
    const codOnlyItems = [];
    const itemPolicies = {};
    for (const item of items) {
      const prod = productsPool.find((p) => p.id === item.productId || p.slug === item.productId);
      if (prod) {
        const rule = prod.paymentRule || 'ALL';
        if (rule === 'PREPAID_ONLY' || rule === 'COD_DISABLED') {
          prepaidRequiringItems.push(prod.name);
        }
        if (rule === 'COD_ONLY') {
          codOnlyItems.push(prod.name);
        }
        const normalizedPolicy = normalizeReturnPolicy(prod.returnPolicy);
        itemPolicies[prod.id] = normalizedPolicy;
        if (prod.slug) itemPolicies[prod.slug] = normalizedPolicy;
        if (item.productId) itemPolicies[item.productId] = normalizedPolicy;
      }
    }

    const codExtraFee = Math.max(0, Number(paymentMethods?.cod?.extraFee) || 0);
    const codMaxLimit = Math.max(0, Number(paymentMethods?.cod?.maxLimit) || 0);
    const codMinLimit = Math.max(0, Number(paymentMethods?.cod?.minLimit) || 0);
    const hasMixedConflict = prepaidRequiringItems.length > 0 && codOnlyItems.length > 0;

    let codAllowed = isCodGloballyEnabled;
    let codBlockedReason = null;

    if (!isCodGloballyEnabled) {
      codAllowed = false;
      codBlockedReason = 'Cash on Delivery is currently disabled in store settings.';
    } else if (hasMixedConflict) {
      codAllowed = false;
      codBlockedReason = `Your cart mixes prepaid-only (${[...new Set(prepaidRequiringItems)].join(', ')}) and COD-only (${[...new Set(codOnlyItems)].join(', ')}) items. Please order them separately.`;
    } else if (prepaidRequiringItems.length > 0) {
      codAllowed = false;
      codBlockedReason = `The following item(s) require prepaid payment: ${[...new Set(prepaidRequiringItems)].join(', ')}. Cash on Delivery is unavailable for this order.`;
    }

    const onlineAllowed = !hasMixedConflict && codOnlyItems.length === 0 && isGatewayReady;
    const allowedMethods = [];
    if (codAllowed) allowedMethods.push('COD');
    if (onlineAllowed && isUpiGloballyEnabled) allowedMethods.push('UPI');
    if (onlineAllowed && isCardGloballyEnabled) allowedMethods.push('CARD');

    res.json({
      success: true,
      codAllowed,
      codBlockedReason,
      codOnlyRequired: codOnlyItems.length > 0,
      hasMixedPaymentConflict: hasMixedConflict,
      codExtraFee,
      codMaxLimit,
      codMinLimit,
      allowedMethods,
      itemPolicies,
      isGatewayReady,
      gatewayProvider: gwConfig.provider,
      gatewayMode: gwConfig.mode,
      gatewayWarning: !isGatewayReady
        ? (gwConfig.configIssue || 'Online payments are temporarily unavailable until Razorpay credentials are configured.')
        : null
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Cart payment rule validation error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to validate cart payment options.' });
  }
});

// POST /api/payments/create-order (Create Razorpay order bound strictly to internal Order)
router.post('/create-order', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const rawOrderId = String(req.body?.orderId || req.body?.internalOrderId || '').trim();
    if (!rawOrderId) {
      return res.status(400).json({ success: false, error: 'Internal orderId is required.' });
    }

    const idempotencyKey = extractIdempotencyKey(req);
    return await executeIdempotent({
      req,
      res,
      scope: 'payment_create',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: { orderId: rawOrderId },
      handler: async ({ updateProgress }) => {
        const order = await Order.findOne({ id: rawOrderId }).lean();
        if (!order) {
          return res.status(404).json({ success: false, error: 'Order not found.' });
        }

        const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
        const isOwner = Boolean(order.userId && order.userId === req.user.id);

        if (!isAdmin && !isOwner) {
          return res.status(403).json({ success: false, error: 'Unauthorized to initiate payment for this order.' });
        }

        if (order.paymentMethod === 'COD') {
          return res.status(400).json({ success: false, error: 'Cash on Delivery orders do not use online gateway orders.' });
        }

        if (order.orderStatus === 'CANCELLED') {
          return res.status(400).json({ success: false, error: 'Cannot initiate payment for a cancelled order.' });
        }

        if (order.paymentStatus === 'PAID' || order.paymentStatus === 'REFUNDED' || order.paymentStatus === 'PARTIALLY_REFUNDED') {
          return res.status(409).json({
            success: false,
            error: `Order payment is already in "${order.paymentStatus}" status.`
          });
        }

        const gw = await resolveGatewayConfig();
        if (!gw.isConfigured || gw.provider !== 'razorpay') {
          return res.status(503).json({
            success: false,
            error: 'Online payment gateway is not configured on the server. Please use Cash on Delivery or configure Razorpay credentials.'
          });
        }

        const expectedPaise = Math.round(Number(order.total || 0) * 100);
        if (!Number.isFinite(expectedPaise) || expectedPaise <= 0) {
          return res.status(400).json({ success: false, error: 'Invalid payable order amount.' });
        }

        // Reuse existing gateway order if amount matches cleanly (prevents duplicate Razorpay orders)
        if (
          order.paymentDetails?.gatewayOrderId &&
          Number(order.paymentDetails.amountPaise) === expectedPaise
        ) {
          await updateProgress(order.paymentDetails.gatewayOrderId);
          return res.status(200).json({
            success: true,
            reused: true,
            orderId: order.id,
            razorpayOrderId: order.paymentDetails.gatewayOrderId,
            amount: expectedPaise,
            currency: 'INR',
            keyId: gw.keyId
          });
        }

        const rzpOrder = await createRazorpayOrder({
          amountPaise: expectedPaise,
          currency: 'INR',
          receipt: order.id,
          notes: {
            internalOrderId: order.id,
            orderNumber: String(order.orderNumber),
            userId: String(order.userId || req.user.id)
          },
          keyId: gw.keyId,
          keySecret: gw.keySecret
        });

        const updated = await Order.findOneAndUpdate(
          {
            id: order.id,
            paymentStatus: { $in: ['PENDING', 'FAILED'] },
            orderStatus: { $ne: 'CANCELLED' }
          },
          {
            $set: {
              'paymentDetails.gateway': 'razorpay',
              'paymentDetails.gatewayOrderId': rzpOrder.id,
              'paymentDetails.amountPaise': expectedPaise,
              'paymentDetails.currency': 'INR',
              'paymentDetails.gatewayStatus': rzpOrder.status || 'created',
              'paymentDetails.createdAt': new Date()
            }
          },
          { returnDocument: 'after' }
        ).lean();

        if (!updated) {
          return res.status(409).json({
            success: false,
            error: 'Order state changed while creating payment order. Please refresh your order status.'
          });
        }

        syncOrderToMemory(updated);
        await updateProgress(rzpOrder.id);

        return res.status(200).json({
          success: true,
          orderId: order.id,
          razorpayOrderId: rzpOrder.id,
          amount: expectedPaise,
          currency: 'INR',
          keyId: gw.keyId
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Create gateway order error', { error: err.message, code: err.code });
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Failed to create payment gateway order.'
    });
  }
});

// POST /api/payments/verify (Strict HMAC + Amount + Currency + Gateway verification)
router.post('/verify', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const razorpay_order_id = String(req.body?.razorpay_order_id || '').trim();
    const razorpay_payment_id = String(req.body?.razorpay_payment_id || '').trim();
    const razorpay_signature = String(req.body?.razorpay_signature || '').trim();
    const internalOrderId = String(req.body?.internalOrderId || req.body?.orderId || '').trim();

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !internalOrderId) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'razorpay_order_id, razorpay_payment_id, razorpay_signature, and internalOrderId are required.'
      });
    }

    const idempotencyKey = extractIdempotencyKey(req);
    return await executeIdempotent({
      req,
      res,
      scope: 'payment_verify',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: { razorpay_order_id, razorpay_payment_id, razorpay_signature, internalOrderId },
      handler: async ({ updateProgress }) => {
        const order = await Order.findOne({ id: internalOrderId }).lean();
        if (!order) {
          return res.status(404).json({
            success: false,
            verified: false,
            error: 'Order not found.'
          });
        }

        const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
        const isOwner = Boolean(order.userId && order.userId === req.user.id);

        if (!isAdmin && !isOwner) {
          return res.status(403).json({
            success: false,
            verified: false,
            error: 'Unauthorized to verify payment for this order.'
          });
        }

        if (!order.paymentDetails?.gatewayOrderId || order.paymentDetails.gatewayOrderId !== razorpay_order_id) {
          addLog('WARN', 'SECURITY', `Mismatched gateway order verification attempt on Order ${order.id}`, req.user);
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Gateway order ID does not match this internal order.'
          });
        }

        if (order.orderStatus === 'CANCELLED') {
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Cannot verify payment for a cancelled order.'
          });
        }

        // Prevent cross-order payment replay
        const duplicatePaymentOrder = await Order.findOne({
          'paymentDetails.gatewayPaymentId': razorpay_payment_id,
          id: { $ne: order.id }
        }).select('id').lean();

        if (duplicatePaymentOrder) {
          addLog('WARN', 'SECURITY', `Cross-order payment replay blocked (${razorpay_payment_id} attempted on ${order.id})`, req.user);
          return res.status(409).json({
            success: false,
            verified: false,
            error: 'This payment transaction has already been applied to another order.'
          });
        }

        // Idempotent replay if this order is already PAID with the same payment ID
        if (order.paymentStatus === 'PAID') {
          if (order.paymentDetails?.gatewayPaymentId === razorpay_payment_id) {
            await updateProgress(order.id);
            return res.status(200).json({
              success: true,
              verified: true,
              alreadyVerified: true,
              order
            });
          }
          return res.status(409).json({
            success: false,
            verified: false,
            error: 'Order has already been paid using another payment reference.'
          });
        }

        const gw = await resolveGatewayConfig();
        if (!gw.isConfigured) {
          return res.status(503).json({
            success: false,
            verified: false,
            error: 'Payment gateway credentials are not configured on the server.'
          });
        }

        // 1. Constant-time cryptographic HMAC-SHA256 verification
        const sigValid = verifyRazorpaySignature(
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
          gw.keySecret
        );

        if (!sigValid) {
          addLog('WARN', 'SECURITY', `Invalid Razorpay payment signature rejected for Order ${order.id}`, req.user);
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Invalid payment signature. Payment could not be verified.'
          });
        }

        // 2. Authoritative gateway lookup to validate amount, currency, order binding & capture status
        const expectedPaise = Math.round(Number(order.total || 0) * 100);
        let rzpPayment = await fetchRazorpayPayment({
          razorpayPaymentId: razorpay_payment_id,
          keyId: gw.keyId,
          keySecret: gw.keySecret
        });

        if (!rzpPayment || rzpPayment.id !== razorpay_payment_id) {
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Unable to retrieve payment transaction from gateway.'
          });
        }

        if (rzpPayment.order_id && rzpPayment.order_id !== razorpay_order_id) {
          addLog('WARN', 'SECURITY', `Gateway payment ${razorpay_payment_id} belongs to different order (${rzpPayment.order_id})`, req.user);
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Payment transaction is not associated with this order.'
          });
        }

        if (Number(rzpPayment.amount) !== expectedPaise) {
          addLog('WARN', 'SECURITY', `Amount mismatch for Order ${order.id}: expected ${expectedPaise} paise, got ${rzpPayment.amount}`, req.user);
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Verified payment amount does not match the order total.'
          });
        }

        if (String(rzpPayment.currency || '').toUpperCase() !== 'INR') {
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Unsupported payment currency.'
          });
        }

        let payStatus = String(rzpPayment.status || '').toLowerCase();
        if (payStatus === 'authorized') {
          // Capture authorized payment before confirming PAID
          rzpPayment = await captureRazorpayPayment({
            razorpayPaymentId: razorpay_payment_id,
            amountPaise: expectedPaise,
            currency: 'INR',
            keyId: gw.keyId,
            keySecret: gw.keySecret
          });
          payStatus = String(rzpPayment.status || '').toLowerCase();
        }

        if (payStatus !== 'captured') {
          const failureReason = rzpPayment.error_description || `Gateway payment status is "${payStatus || 'pending'}"`;
          await Order.updateOne(
            { id: order.id, paymentStatus: { $in: ['PENDING', 'FAILED'] } },
            {
              $set: {
                paymentStatus: payStatus === 'failed' ? 'FAILED' : 'PENDING',
                'paymentDetails.gatewayPaymentId': razorpay_payment_id,
                'paymentDetails.gatewayStatus': payStatus,
                'paymentDetails.failureCode': rzpPayment.error_code || '',
                'paymentDetails.failureReason': failureReason
              }
            }
          );
          return res.status(payStatus === 'failed' ? 402 : 202).json({
            success: false,
            verified: false,
            pending: payStatus !== 'failed',
            error: failureReason
          });
        }

        const verifiedAt = new Date();
        const updatedOrder = await Order.findOneAndUpdate(
          {
            id: order.id,
            isDeleted: { $ne: true },
            paymentStatus: { $in: ['PENDING', 'AUTHORIZED', 'FAILED'] },
            orderStatus: { $ne: 'CANCELLED' }
          },
          {
            $set: {
              paymentStatus: 'PAID',
              orderStatus: order.orderStatus === 'PENDING' ? 'CONFIRMED' : order.orderStatus,
              'paymentDetails.gatewayPaymentId': razorpay_payment_id,
              'paymentDetails.signature': razorpay_signature,
              'paymentDetails.capturedAmountPaise': Number(rzpPayment.amount),
              'paymentDetails.currency': String(rzpPayment.currency).toUpperCase(),
              'paymentDetails.method': rzpPayment.method || order.paymentMethod.toLowerCase(),
              'paymentDetails.gatewayStatus': 'captured',
              'paymentDetails.failureCode': '',
              'paymentDetails.failureReason': '',
              'paymentDetails.verifiedAt': verifiedAt
            },
            ...(order.orderStatus === 'PENDING'
              ? {
                  $push: {
                    statusHistory: {
                      status: 'CONFIRMED',
                      changedAt: verifiedAt.toISOString(),
                      changedBy: 'Razorpay Verification',
                      reason: `Payment ${razorpay_payment_id} captured`
                    }
                  }
                }
              : {})
          },
          { returnDocument: 'after' }
        ).lean();

        if (!updatedOrder) {
          const latest = await Order.findOne({ id: order.id }).lean();
          if (latest?.paymentStatus === 'PAID' && latest?.paymentDetails?.gatewayPaymentId === razorpay_payment_id) {
            return res.status(200).json({
              success: true,
              verified: true,
              alreadyVerified: true,
              order: latest
            });
          }
          if (latest?.orderStatus === 'CANCELLED') {
            const lateDoc = await Order.findOneAndUpdate(
              { id: order.id, paymentStatus: { $ne: 'PAID' } },
              {
                $set: {
                  paymentStatus: 'PAID',
                  needsManualRefund: true,
                  isDeleted: false,
                  deletedAt: null,
                  deletedBy: '',
                  'paymentDetails.gatewayPaymentId': razorpay_payment_id,
                  'paymentDetails.signature': razorpay_signature,
                  'paymentDetails.capturedAmountPaise': Number(rzpPayment.amount),
                  'paymentDetails.currency': String(rzpPayment.currency || 'INR').toUpperCase(),
                  'paymentDetails.method': rzpPayment.method || order.paymentMethod.toLowerCase(),
                  'paymentDetails.gatewayStatus': 'captured',
                  'paymentDetails.verifiedAt': verifiedAt
                },
                $push: {
                  statusHistory: {
                    status: 'CANCELLED',
                    changedAt: verifiedAt.toISOString(),
                    changedBy: 'Razorpay Verification',
                    reason: `Late payment ${razorpay_payment_id} captured on cancelled order; flagged for refund`
                  }
                }
              },
              { returnDocument: 'after' }
            ).lean();
            if (lateDoc) syncOrderToMemory(lateDoc);
            addLog('WARN', 'PAYMENTS', `Payment ${razorpay_payment_id} captured on already-cancelled Order ${order.id} — flagged for refund review.`);
            return res.status(409).json({
              success: false,
              verified: false,
              needsManualRefund: true,
              error: 'Order expired or was cancelled before payment completed. Payment has been recorded and flagged for refund.'
            });
          }
          return res.status(409).json({
            success: false,
            verified: false,
            error: 'Order state changed concurrently during verification.'
          });
        }

        syncOrderToMemory(updatedOrder);
        await updateProgress(updatedOrder.id);

        if (updatedOrder.userId) {
          await Cart.updateOne(
            { userId: updatedOrder.userId },
            { $set: { items: [], appliedCoupon: null } }
          ).catch(() => {});
        }

        if (updatedOrder.customer?.email) {
          await sendOrderConfirmationEmail(updatedOrder).catch(() => {});
        }

        addLog('INFO', 'PAYMENTS', `Verified Razorpay payment ${razorpay_payment_id} for Order ${updatedOrder.id} (₹${updatedOrder.total})`, req.user);

        return res.status(200).json({
          success: true,
          verified: true,
          order: updatedOrder
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Payment verification error', { error: err.message, code: err.code });
    res.status(err.statusCode || 500).json({
      success: false,
      verified: false,
      error: err.message || 'Payment verification failed.'
    });
  }
});

// POST /api/payments/fail (Record payment failure from checkout modal without falsely marking PAID)
router.post('/fail', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || req.body?.internalOrderId || '').trim();
    const errorCode = String(req.body?.errorCode || 'PAYMENT_FAILED').trim().slice(0, 80);
    const errorDescription = String(req.body?.errorDescription || 'Payment was not completed.').trim().slice(0, 250);
    const gatewayPaymentId = String(req.body?.razorpay_payment_id || '').trim();

    if (!orderId) {
      return res.status(400).json({ success: false, error: 'orderId is required.' });
    }

    const order = await Order.findOne({ id: orderId }).lean();
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const isOwner = order.userId === req.user.id;
    const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized.' });
    }

    if (order.paymentStatus === 'PAID' || order.paymentStatus === 'REFUNDED' || order.paymentStatus === 'PARTIALLY_REFUNDED') {
      return res.status(409).json({ success: false, error: 'Order is already paid.' });
    }

    const updated = await Order.findOneAndUpdate(
      { id: order.id, paymentStatus: { $in: ['PENDING', 'FAILED'] } },
      {
        $set: {
          paymentStatus: 'FAILED',
          'paymentDetails.gatewayStatus': 'failed',
          'paymentDetails.failureCode': errorCode,
          'paymentDetails.failureReason': errorDescription,
          ...(gatewayPaymentId ? { 'paymentDetails.gatewayPaymentId': gatewayPaymentId } : {})
        }
      },
      { returnDocument: 'after' }
    ).lean();

    if (updated) syncOrderToMemory(updated);

    addLog('WARN', 'PAYMENTS', `Payment failed for Order ${order.id}: ${errorCode}`, req.user);

    res.json({
      success: true,
      order: updated || order
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Failed to record payment failure', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update payment status.' });
  }
});

// GET /api/payments/status/:orderId (Safe payment status & interrupted/timeout reconciliation)
router.get('/status/:orderId', authenticateToken, async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findOne({ $or: [{ id: orderId }, { orderNumber: Number(orderId) || -1 }] }).lean();
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
    const isOwner = Boolean(order.userId && order.userId === req.user.id);
    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, error: 'Access denied.' });
    }

    // If prepaid order is still PENDING/FAILED and has a Razorpay order ID, reconcile with gateway
    if (
      order.paymentMethod !== 'COD' &&
      order.orderStatus !== 'CANCELLED' &&
      ['PENDING', 'FAILED'].includes(order.paymentStatus) &&
      order.paymentDetails?.gatewayOrderId
    ) {
      const gw = await resolveGatewayConfig();
      if (gw.isConfigured) {
        try {
          const paymentsResp = await fetchRazorpayOrderPayments({
            razorpayOrderId: order.paymentDetails.gatewayOrderId,
            keyId: gw.keyId,
            keySecret: gw.keySecret
          });
          const expectedPaise = Math.round(Number(order.total || 0) * 100);
          const captured = (paymentsResp?.items || []).find(
            (p) =>
              String(p.status).toLowerCase() === 'captured' &&
              Number(p.amount) === expectedPaise &&
              String(p.currency).toUpperCase() === 'INR'
          );

          if (captured) {
            const nowDate = new Date();
            const reconciled = await Order.findOneAndUpdate(
              {
                id: order.id,
                isDeleted: { $ne: true },
                paymentStatus: { $in: ['PENDING', 'AUTHORIZED', 'FAILED'] },
                orderStatus: { $ne: 'CANCELLED' }
              },
              {
                $set: {
                  paymentStatus: 'PAID',
                  orderStatus: order.orderStatus === 'PENDING' ? 'CONFIRMED' : order.orderStatus,
                  'paymentDetails.gatewayPaymentId': captured.id,
                  'paymentDetails.capturedAmountPaise': Number(captured.amount),
                  'paymentDetails.currency': 'INR',
                  'paymentDetails.method': captured.method || order.paymentMethod.toLowerCase(),
                  'paymentDetails.gatewayStatus': 'captured',
                  'paymentDetails.verifiedAt': nowDate
                },
                ...(order.orderStatus === 'PENDING'
                  ? {
                      $push: {
                        statusHistory: {
                          status: 'CONFIRMED',
                          changedAt: nowDate.toISOString(),
                          changedBy: 'Gateway Status Reconciliation',
                          reason: `Payment ${captured.id} reconciled as captured`
                        }
                      }
                    }
                  : {})
              },
              { returnDocument: 'after' }
            ).lean();

            if (reconciled) {
              syncOrderToMemory(reconciled);
              if (reconciled.userId) {
                await Cart.updateOne(
                  { userId: reconciled.userId },
                  { $set: { items: [], appliedCoupon: null } }
                ).catch(() => {});
              }
              return res.json({
                success: true,
                reconciled: true,
                paymentStatus: reconciled.paymentStatus,
                orderStatus: reconciled.orderStatus,
                order: reconciled
              });
            }
          }
        } catch (gwErr) {
          logEvent('WARN', 'PAYMENTS', 'Status reconciliation lookup failed', {
            orderId: order.id,
            error: gwErr.message
          });
        }
      }
    }

    res.json({
      success: true,
      reconciled: false,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      refundStatus: order.refundStatus || 'NONE',
      order
    });
  } catch (err) {
    logEvent('ERROR', 'PAYMENTS', 'Order payment status check error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve payment status.' });
  }
});

// POST /api/payments/refund (Admin Refund Endpoint — delegates to shared refund engine with idempotency)
router.post('/refund', apiMutationLimiter, authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || req.body?.internalOrderId || '').trim();
    const { amount = null, reason = 'Store refund' } = req.body || {};

    if (!orderId) {
      return res.status(400).json({ success: false, error: 'orderId is required.' });
    }

    const idempotencyKey = extractIdempotencyKey(req);
    return await executeIdempotent({
      req,
      res,
      scope: 'refund_create',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: { orderId, amount: amount ?? null, reason },
      handler: async ({ updateProgress }) => {
        const result = await executeOrderRefund({
          orderId,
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
    logEvent('ERROR', 'REFUNDS', 'Payment refund error', { error: err.message, code: err.code });
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Refund processing failed.'
    });
  }
});

// POST /api/payments/webhook (Raw-body HMAC signature validation + MongoDB deduplication)
router.post('/webhook', async (req, res) => {
  let webhookRecord = null;
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable.' });
    }

    const signature = req.headers['x-razorpay-signature'];
    const gw = await resolveGatewayConfig();
    const secret = gw.webhookSecret;

    if (!secret) {
      return res.status(503).json({ success: false, error: 'Webhook secret is not configured.' });
    }
    if (!signature || !req.rawBody) {
      return res.status(400).json({ success: false, error: 'Missing webhook signature or raw payload.' });
    }

    if (!verifyWebhookSignature(req.rawBody, signature, secret)) {
      addLog('WARN', 'SECURITY', 'Invalid Razorpay webhook signature rejected');
      return res.status(400).json({ success: false, error: 'Invalid webhook signature.' });
    }

    const eventName = String(req.body?.event || 'unknown');
    const paymentEntity = req.body?.payload?.payment?.entity || null;
    const refundEntity = req.body?.payload?.refund?.entity || null;
    const orderEntity = req.body?.payload?.order?.entity || null;
    const entityId = refundEntity?.id || paymentEntity?.id || orderEntity?.id || '';

    const headerEventId = typeof req.headers['x-razorpay-event-id'] === 'string'
      ? req.headers['x-razorpay-event-id'].trim()
      : '';
    const deterministicFallbackId = crypto
      .createHash('sha256')
      .update(`${eventName}:${entityId}:${req.body?.created_at || ''}:${req.rawBody}`)
      .digest('hex');
    const eventId = headerEventId || `hash_${deterministicFallbackId}`;

    // Deduplicate webhook delivery at MongoDB unique index level
    try {
      webhookRecord = await WebhookEvent.create({
        eventId,
        event: eventName,
        entityId,
        status: 'PROCESSING',
        summary: {
          orderId: paymentEntity?.order_id || refundEntity?.payment_id || orderEntity?.id || ''
        }
      });
    } catch (dupErr) {
      if (dupErr?.code === 11000) {
        const existingEvent = await WebhookEvent.findOne({ eventId }).lean();
        if (existingEvent?.status === 'PROCESSED') {
          return res.json({ status: 'ok', duplicate: true, eventId });
        }
        if (existingEvent?.status === 'PROCESSING') {
          return res.status(409).json({ status: 'processing', duplicate: true, eventId });
        }
        // Reclaim FAILED webhook event for safe retry
        webhookRecord = await WebhookEvent.findOneAndUpdate(
          { eventId, status: 'FAILED' },
          { $set: { status: 'PROCESSING', errorMessage: '' }, $inc: { attempts: 1 } },
          { returnDocument: 'after' }
        );
        if (!webhookRecord) {
          return res.json({ status: 'ok', duplicate: true, eventId });
        }
      } else {
        throw dupErr;
      }
    }

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      const rzpOrderId = paymentEntity?.order_id || orderEntity?.id || '';
      const rzpPaymentId = paymentEntity?.id || '';
      const internalOrderId = paymentEntity?.notes?.internalOrderId || orderEntity?.notes?.internalOrderId || '';

      const order = await Order.findOne({
        $or: [
          ...(rzpOrderId ? [{ 'paymentDetails.gatewayOrderId': rzpOrderId }] : []),
          ...(internalOrderId ? [{ id: internalOrderId }] : [])
        ]
      }).lean();

      if (order) {
        const expectedPaise = Math.round(Number(order.total || 0) * 100);
        const paidPaise = Number(paymentEntity?.amount || orderEntity?.amount_paid || 0);
        const currency = String(paymentEntity?.currency || orderEntity?.currency || '').toUpperCase();

        if (paidPaise !== expectedPaise || currency !== 'INR') {
          logEvent('WARN', 'WEBHOOK', 'Webhook payment amount/currency mismatch', {
            orderId: order.id,
            expectedPaise,
            paidPaise,
            currency
          });
        } else if (order.orderStatus === 'CANCELLED') {
          // Order already cancelled before late webhook payment arrived -> flag for immediate refund review & unarchive if needed
          const lateTime = new Date();
          const lateDoc = await Order.findOneAndUpdate(
            { id: order.id, paymentStatus: { $ne: 'PAID' } },
            {
              $set: {
                paymentStatus: 'PAID',
                needsManualRefund: true,
                isDeleted: false,
                deletedAt: null,
                deletedBy: '',
                'paymentDetails.gatewayPaymentId': rzpPaymentId,
                'paymentDetails.capturedAmountPaise': paidPaise,
                'paymentDetails.currency': 'INR',
                'paymentDetails.method': paymentEntity?.method || order.paymentMethod.toLowerCase(),
                'paymentDetails.gatewayStatus': 'captured',
                'paymentDetails.verifiedAt': lateTime
              },
              $push: {
                statusHistory: {
                  status: 'CANCELLED',
                  changedAt: lateTime.toISOString(),
                  changedBy: 'Razorpay Webhook',
                  reason: `Late webhook payment ${rzpPaymentId} captured on cancelled order; flagged for refund`
                }
              }
            },
            { returnDocument: 'after' }
          ).lean();
          if (lateDoc) syncOrderToMemory(lateDoc);
          addLog('WARN', 'PAYMENTS', `Late payment captured on already-cancelled Order ${order.id} — flagged for refund review.`);
        } else if (order.paymentStatus !== 'PAID') {
          const webhookTime = new Date();
          const updated = await Order.findOneAndUpdate(
            {
              id: order.id,
              isDeleted: { $ne: true },
              orderStatus: { $ne: 'CANCELLED' },
              paymentStatus: { $in: ['PENDING', 'AUTHORIZED', 'FAILED'] }
            },
            {
              $set: {
                paymentStatus: 'PAID',
                orderStatus: order.orderStatus === 'PENDING' ? 'CONFIRMED' : order.orderStatus,
                'paymentDetails.gatewayPaymentId': rzpPaymentId,
                'paymentDetails.capturedAmountPaise': paidPaise,
                'paymentDetails.currency': 'INR',
                'paymentDetails.method': paymentEntity?.method || order.paymentMethod.toLowerCase(),
                'paymentDetails.gatewayStatus': 'captured',
                'paymentDetails.failureCode': '',
                'paymentDetails.failureReason': '',
                'paymentDetails.verifiedAt': webhookTime
              },
              ...(order.orderStatus === 'PENDING'
                ? {
                    $push: {
                      statusHistory: {
                        status: 'CONFIRMED',
                        changedAt: webhookTime.toISOString(),
                        changedBy: 'Razorpay Webhook',
                        reason: `Webhook ${eventName} captured payment ${rzpPaymentId}`
                      }
                    }
                  }
                : {})
            },
            { returnDocument: 'after' }
          ).lean();
          if (updated) {
            syncOrderToMemory(updated);
            if (updated.userId) {
              await Cart.updateOne(
                { userId: updated.userId },
                { $set: { items: [], appliedCoupon: null } }
              ).catch(() => {});
            }
            if (updated.customer?.email) {
              await sendOrderConfirmationEmail(updated).catch(() => {});
            }
          } else {
            // Concurrent cancellation/expiry may have flipped PENDING -> CANCELLED right before webhook write
            const latestOrder = await Order.findOne({ id: order.id }).lean();
            if (latestOrder?.orderStatus === 'CANCELLED' && latestOrder.paymentStatus !== 'PAID') {
              const lateDoc = await Order.findOneAndUpdate(
                { id: order.id, paymentStatus: { $ne: 'PAID' } },
                {
                  $set: {
                    paymentStatus: 'PAID',
                    needsManualRefund: true,
                    isDeleted: false,
                    deletedAt: null,
                    deletedBy: '',
                    'paymentDetails.gatewayPaymentId': rzpPaymentId,
                    'paymentDetails.capturedAmountPaise': paidPaise,
                    'paymentDetails.currency': 'INR',
                    'paymentDetails.method': paymentEntity?.method || order.paymentMethod.toLowerCase(),
                    'paymentDetails.gatewayStatus': 'captured',
                    'paymentDetails.verifiedAt': webhookTime
                  },
                  $push: {
                    statusHistory: {
                      status: 'CANCELLED',
                      changedAt: webhookTime.toISOString(),
                      changedBy: 'Razorpay Webhook',
                      reason: `Late webhook payment ${rzpPaymentId} captured concurrently with cancellation; flagged for refund`
                    }
                  }
                },
                { returnDocument: 'after' }
              ).lean();
              if (lateDoc) syncOrderToMemory(lateDoc);
              addLog('WARN', 'PAYMENTS', `Late webhook captured on concurrently cancelled Order ${order.id} — flagged for refund review.`);
            }
          }
        }
      }
    } else if (eventName === 'payment.failed') {
      const rzpOrderId = paymentEntity?.order_id || '';
      const internalOrderId = paymentEntity?.notes?.internalOrderId || '';
      const order = await Order.findOne({
        $or: [
          ...(rzpOrderId ? [{ 'paymentDetails.gatewayOrderId': rzpOrderId }] : []),
          ...(internalOrderId ? [{ id: internalOrderId }] : [])
        ]
      }).lean();

      if (order && ['PENDING', 'FAILED'].includes(order.paymentStatus)) {
        const updated = await Order.findOneAndUpdate(
          { id: order.id, paymentStatus: { $in: ['PENDING', 'FAILED'] } },
          {
            $set: {
              paymentStatus: 'FAILED',
              'paymentDetails.gatewayPaymentId': paymentEntity?.id || order.paymentDetails?.gatewayPaymentId || '',
              'paymentDetails.gatewayStatus': 'failed',
              'paymentDetails.failureCode': paymentEntity?.error_code || 'PAYMENT_FAILED',
              'paymentDetails.failureReason': paymentEntity?.error_description || 'Payment failed at gateway'
            }
          },
          { returnDocument: 'after' }
        ).lean();
        if (updated) syncOrderToMemory(updated);
      }
    } else if (eventName === 'refund.processed' || eventName === 'refund.created' || eventName === 'refund.failed') {
      const gatewayRefundId = refundEntity?.id || '';
      const gatewayPaymentId = refundEntity?.payment_id || '';
      const internalOrderId = refundEntity?.notes?.internalOrderId || '';
      const internalRefundId = refundEntity?.notes?.refundId || '';

      const order = await Order.findOne({
        $or: [
          ...(internalOrderId ? [{ id: internalOrderId }] : []),
          ...(gatewayRefundId ? [{ 'refunds.gatewayRefundId': gatewayRefundId }] : []),
          ...(gatewayPaymentId ? [{ 'paymentDetails.gatewayPaymentId': gatewayPaymentId }] : [])
        ]
      }).lean();

      if (order) {
        const targetStatus = eventName === 'refund.processed'
          ? 'SUCCEEDED'
          : eventName === 'refund.failed'
          ? 'FAILED'
          : 'PENDING';

        const matched = (order.refunds || []).find(
          (r) => (gatewayRefundId && r.gatewayRefundId === gatewayRefundId) || (internalRefundId && r.refundId === internalRefundId)
        );

        if (matched) {
          await applyRefundStatusUpdate({
            orderId: order.id,
            refundId: matched.refundId,
            gatewayRefundId: gatewayRefundId || matched.gatewayRefundId,
            targetStatus,
            gatewayStatus: String(refundEntity?.status || eventName.split('.')[1]),
            errorMessage: eventName === 'refund.failed' ? 'Provider webhook reported refund failure' : ''
          });
        } else if (gatewayRefundId) {
          // Refund created directly in Razorpay Dashboard — append auditable entry
          const amtPaise = Math.round(Number(refundEntity?.amount || 0));
          await Order.updateOne(
            { id: order.id, 'refunds.gatewayRefundId': { $ne: gatewayRefundId } },
            {
              $push: {
                refunds: {
                  refundId: `REF-WH-${Date.now()}`,
                  gatewayRefundId,
                  amount: Math.round((amtPaise / 100) * 100) / 100,
                  amountPaise: amtPaise,
                  currency: String(refundEntity?.currency || 'INR').toUpperCase(),
                  reason: refundEntity?.notes?.reason || 'Dashboard / webhook refund',
                  status: targetStatus,
                  gatewayStatus: String(refundEntity?.status || 'processed'),
                  initiatedBy: 'Razorpay Webhook',
                  createdAt: new Date(),
                  processedAt: targetStatus === 'SUCCEEDED' ? new Date() : null
                }
              }
            }
          );
          await applyRefundStatusUpdate({
            orderId: order.id,
            gatewayRefundId,
            targetStatus,
            gatewayStatus: String(refundEntity?.status || 'processed')
          });
        }
      }
    }

    await WebhookEvent.updateOne(
      { _id: webhookRecord._id },
      { $set: { status: 'PROCESSED', processedAt: new Date() } }
    );

    addLog('INFO', 'PAYMENTS', `Verified Razorpay webhook processed: ${eventName}`);
    return res.json({ status: 'ok', eventId });
  } catch (err) {
    if (webhookRecord?._id) {
      await WebhookEvent.updateOne(
        { _id: webhookRecord._id },
        { $set: { status: 'FAILED', errorMessage: err.message } }
      ).catch(() => {});
    }
    logEvent('ERROR', 'WEBHOOK', 'Webhook processing error', { error: err.message });
    return res.status(500).json({ status: 'error', error: 'Webhook processing failed.' });
  }
});

export default router;
