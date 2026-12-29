export const ALLOWED_ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED'
];

export const ALLOWED_PAYMENT_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'PAID',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED'
];

export const ORDER_TRANSITIONS = {
  PENDING: ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'DELIVERED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

export const PREPAID_METHODS = new Set(['UPI', 'CARD']);

export function isPrepaidOrder(order) {
  return Boolean(order && PREPAID_METHODS.has(String(order.paymentMethod || '').toUpperCase()));
}

export function validateOrderStatusTransition(order, targetStatus) {
  const currentStatus = String(order?.orderStatus || 'PENDING').toUpperCase();
  const nextStatus = String(targetStatus || '').toUpperCase();

  if (!ALLOWED_ORDER_STATUSES.includes(nextStatus)) {
    return { valid: false, error: `Invalid orderStatus "${targetStatus}".` };
  }

  if (currentStatus === nextStatus) {
    return { valid: true };
  }

  const allowedNext = ORDER_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    return {
      valid: false,
      code: 'INVALID_STATUS_TRANSITION',
      error: `Cannot transition order from "${currentStatus}" to "${nextStatus}".`
    };
  }

  // Prevent fulfilling/confirming an unpaid prepaid order without verified payment
  if (
    isPrepaidOrder(order) &&
    ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(nextStatus) &&
    order.paymentStatus !== 'PAID'
  ) {
    return {
      valid: false,
      code: 'UNPAID_PREPAID_FULFILLMENT_BLOCKED',
      error: `Cannot mark unpaid ${order.paymentMethod} order as "${nextStatus}" before payment verification.`
    };
  }

  return { valid: true };
}
