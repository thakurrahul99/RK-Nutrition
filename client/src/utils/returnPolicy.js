export const DEFAULT_RETURN_POLICY = Object.freeze({
  returnAvailable: false,
  refundAvailable: false,
  replacementAvailable: false,
  additionalDetails: ''
});

export const STATUTORY_CONSUMER_NOTE =
  'Voluntary product-specific policy. Statutory consumer rights for defective, damaged, or wrong items remain protected under applicable Indian law.';

export function normalizeProductReturnPolicy(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    returnAvailable: Boolean(src.returnAvailable),
    refundAvailable: Boolean(src.refundAvailable),
    replacementAvailable: Boolean(src.replacementAvailable),
    additionalDetails: typeof src.additionalDetails === 'string' ? src.additionalDetails.trim() : ''
  };
}

/**
 * Safely reads an immutable order-item policy snapshot.
 * Never invents missing historical values when snapshot is absent.
 */
export function readOrderItemPolicySnapshot(item) {
  const snap = item?.returnPolicySnapshot;
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) {
    return null;
  }
  const hasAnyBoolean =
    typeof snap.returnAvailable === 'boolean' ||
    typeof snap.refundAvailable === 'boolean' ||
    typeof snap.replacementAvailable === 'boolean';
  if (!hasAnyBoolean) {
    return null;
  }
  return {
    returnAvailable: Boolean(snap.returnAvailable),
    refundAvailable: Boolean(snap.refundAvailable),
    replacementAvailable: Boolean(snap.replacementAvailable),
    additionalDetails: typeof snap.additionalDetails === 'string' ? snap.additionalDetails.trim() : '',
    capturedAt: snap.capturedAt || null
  };
}
