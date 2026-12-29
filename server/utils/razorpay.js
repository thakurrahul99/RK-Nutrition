import StoreSettings from '../models/StoreSettings.js';
import { getDb } from '../config/db.js';
import { logEvent } from './logger.js';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const DEFAULT_GATEWAY_TIMEOUT_MS = 15000;

// Strictly for isolated automated tests (never set in production/development)
let testTransportOverride = null;

export function setRazorpayTransportForTests(fn) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Test Razorpay transport override can only be set in test environment.');
  }
  testTransportOverride = fn;
}

/**
 * Resolves authoritative gateway configuration from MongoDB StoreSettings with safe env fallbacks.
 * Never returns unmasked secrets to non-admin endpoints.
 */
export async function resolveGatewayConfig() {
  let stored = null;
  try {
    stored = await StoreSettings.findOne().select('gatewayConfig').lean();
  } catch {
    // Fallback to in-memory config if Mongo lookup transiently fails
  }

  const db = getDb();
  const cfg = stored?.gatewayConfig || db.gatewayConfig || {};

  const provider = String(cfg.provider || 'razorpay').toLowerCase();
  const mode = cfg.mode || (process.env.NODE_ENV === 'production' ? 'live' : 'test');
  const keyId = String(cfg.keyId || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(cfg.keySecret || process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(cfg.webhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

  const hasCredentials = Boolean(keyId && keySecret);
  let modeMismatch = false;
  let configIssue = null;

  if (provider === 'razorpay' && hasCredentials) {
    if (mode === 'live' && keyId.startsWith('rzp_test_')) {
      modeMismatch = true;
      configIssue = 'Gateway mode mismatch: test key configured while mode is set to live.';
    } else if (mode === 'test' && keyId.startsWith('rzp_live_')) {
      modeMismatch = true;
      configIssue = 'Gateway mode mismatch: live key configured while mode is set to test.';
    }
  } else if (!hasCredentials) {
    configIssue = 'Online payment gateway credentials are not configured.';
  }

  const isConfigured = hasCredentials && !modeMismatch;

  return {
    provider,
    mode,
    keyId,
    keySecret,
    webhookSecret,
    isConfigured,
    modeMismatch,
    configIssue
  };
}

async function razorpayFetch(path, { method = 'GET', body = null, keyId, keySecret, timeoutMs = DEFAULT_GATEWAY_TIMEOUT_MS, headers = {} }) {
  if (typeof testTransportOverride === 'function') {
    return testTransportOverride({ path, method, body, keyId, keySecret, headers });
  }

  if (!keyId || !keySecret) {
    const err = new Error('Razorpay API credentials are not configured.');
    err.statusCode = 503;
    err.code = 'GATEWAY_NOT_CONFIGURED';
    throw err;
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${RAZORPAY_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        ...headers
      },
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const description = data?.error?.description || data?.error?.reason || `Gateway HTTP ${res.status}`;
      const err = new Error(description);
      err.statusCode = res.status >= 500 ? 502 : res.status;
      err.gatewayError = data?.error || null;
      err.code = data?.error?.code || 'RAZORPAY_API_ERROR';
      throw err;
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Payment gateway request timed out.');
      timeoutErr.statusCode = 504;
      timeoutErr.code = 'GATEWAY_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function createRazorpayOrder({ amountPaise, currency = 'INR', receipt, notes = {}, keyId, keySecret }) {
  logEvent('INFO', 'RAZORPAY', 'Creating Razorpay order', { receipt, amountPaise, currency });
  return razorpayFetch('/orders', {
    method: 'POST',
    keyId,
    keySecret,
    body: {
      amount: Math.round(Number(amountPaise)),
      currency,
      receipt: String(receipt),
      notes
    }
  });
}

export async function fetchRazorpayOrder({ razorpayOrderId, keyId, keySecret }) {
  return razorpayFetch(`/orders/${encodeURIComponent(razorpayOrderId)}`, {
    method: 'GET',
    keyId,
    keySecret
  });
}

export async function fetchRazorpayOrderPayments({ razorpayOrderId, keyId, keySecret }) {
  return razorpayFetch(`/orders/${encodeURIComponent(razorpayOrderId)}/payments`, {
    method: 'GET',
    keyId,
    keySecret
  });
}

export async function fetchRazorpayPayment({ razorpayPaymentId, keyId, keySecret }) {
  return razorpayFetch(`/payments/${encodeURIComponent(razorpayPaymentId)}`, {
    method: 'GET',
    keyId,
    keySecret
  });
}

export async function captureRazorpayPayment({ razorpayPaymentId, amountPaise, currency = 'INR', keyId, keySecret }) {
  return razorpayFetch(`/payments/${encodeURIComponent(razorpayPaymentId)}/capture`, {
    method: 'POST',
    keyId,
    keySecret,
    body: {
      amount: Math.round(Number(amountPaise)),
      currency
    }
  });
}

export async function createRazorpayRefund({ razorpayPaymentId, amountPaise, receipt, notes = {}, idempotencyKey = null, keyId, keySecret }) {
  logEvent('INFO', 'RAZORPAY', 'Initiating Razorpay refund', { razorpayPaymentId, amountPaise, receipt });
  return razorpayFetch(`/payments/${encodeURIComponent(razorpayPaymentId)}/refund`, {
    method: 'POST',
    keyId,
    keySecret,
    headers: idempotencyKey ? { 'X-Razorpay-Idempotency': idempotencyKey } : {},
    body: {
      amount: Math.round(Number(amountPaise)),
      speed: 'normal',
      ...(receipt ? { receipt: String(receipt) } : {}),
      notes
    }
  });
}

export async function fetchRazorpayRefund({ razorpayRefundId, keyId, keySecret }) {
  return razorpayFetch(`/refunds/${encodeURIComponent(razorpayRefundId)}`, {
    method: 'GET',
    keyId,
    keySecret
  });
}

export default {
  setRazorpayTransportForTests,
  resolveGatewayConfig,
  createRazorpayOrder,
  fetchRazorpayOrder,
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
  captureRazorpayPayment,
  createRazorpayRefund,
  fetchRazorpayRefund
};
