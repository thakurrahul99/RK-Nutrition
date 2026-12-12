import { sanitizeInput } from './security.js';

export const DEFAULT_RETURN_POLICY = Object.freeze({
  returnAvailable: false,
  refundAvailable: false,
  replacementAvailable: false,
  additionalDetails: ''
});

const POLICY_BOOLEAN_FIELDS = ['returnAvailable', 'refundAvailable', 'replacementAvailable'];
const MAX_POLICY_DETAILS_LENGTH = 1000;

/**
 * Safely normalizes an optional product returnPolicy object for read responses
 * without modifying or overwriting database documents.
 */
export function normalizeReturnPolicy(raw, fallback = DEFAULT_RETURN_POLICY) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_RETURN_POLICY;
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  return {
    returnAvailable:
      typeof src.returnAvailable === 'boolean' ? src.returnAvailable : Boolean(base.returnAvailable),
    refundAvailable:
      typeof src.refundAvailable === 'boolean' ? src.refundAvailable : Boolean(base.refundAvailable),
    replacementAvailable:
      typeof src.replacementAvailable === 'boolean'
        ? src.replacementAvailable
        : Boolean(base.replacementAvailable),
    additionalDetails:
      typeof src.additionalDetails === 'string'
        ? sanitizeInput(src.additionalDetails).slice(0, MAX_POLICY_DETAILS_LENGTH)
        : String(base.additionalDetails || '')
  };
}

/**
 * Strictly validates admin-submitted returnPolicy fields for product create/update.
 * Throws a 400 Error if non-boolean or malformed values are supplied.
 */
export function validateAndBuildReturnPolicy(raw, existingPolicy = null) {
  const base = existingPolicy ? normalizeReturnPolicy(existingPolicy) : { ...DEFAULT_RETURN_POLICY };

  if (raw === undefined) {
    return base;
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    const err = new Error('returnPolicy must be an object.');
    err.statusCode = 400;
    throw err;
  }

  const next = { ...base };

  for (const field of POLICY_BOOLEAN_FIELDS) {
    if (raw[field] !== undefined) {
      if (typeof raw[field] !== 'boolean') {
        const err = new Error(`Invalid value for returnPolicy.${field}: must be a boolean (true or false).`);
        err.statusCode = 400;
        throw err;
      }
      next[field] = raw[field];
    }
  }

  if (raw.additionalDetails !== undefined) {
    if (raw.additionalDetails === null) {
      next.additionalDetails = '';
    } else if (typeof raw.additionalDetails !== 'string') {
      const err = new Error('returnPolicy.additionalDetails must be text.');
      err.statusCode = 400;
      throw err;
    } else {
      const trimmed = raw.additionalDetails.trim();
      if (trimmed.length > MAX_POLICY_DETAILS_LENGTH) {
        const err = new Error(`Additional Policy Details cannot exceed ${MAX_POLICY_DETAILS_LENGTH} characters.`);
        err.statusCode = 400;
        throw err;
      }
      next.additionalDetails = sanitizeInput(trimmed);
    }
  }

  return next;
}

/**
 * Attaches normalized returnPolicy to a product object without mutating its persisted reference.
 */
export function withNormalizedReturnPolicy(product) {
  if (!product || typeof product !== 'object') return product;
  return {
    ...product,
    returnPolicy: normalizeReturnPolicy(product.returnPolicy)
  };
}

/**
 * Builds an immutable order-item policy snapshot captured at purchase time.
 */
export function buildOrderPolicySnapshot(productReturnPolicy) {
  const norm = normalizeReturnPolicy(productReturnPolicy);
  return {
    returnAvailable: norm.returnAvailable,
    refundAvailable: norm.refundAvailable,
    replacementAvailable: norm.replacementAvailable,
    additionalDetails: norm.additionalDetails,
    capturedAt: new Date()
  };
}
