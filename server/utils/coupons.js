/**
 * Canonical coupon validation & India business-timezone (Asia/Kolkata, UTC+05:30) expiry helpers.
 * Invalid, missing, or malformed expiry dates ALWAYS fail closed.
 */

export function normalizeCouponCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

/**
 * Parses a coupon's expiryDate into an exact Date deadline in Asia/Kolkata (+05:30):
 * - Date-only "YYYY-MM-DD": valid through 23:59:59.999+05:30 on that calendar day.
 * - Full ISO datetime with time/offset: parsed strictly.
 * Returns null for missing or malformed dates (caller must fail closed).
 */
export function parseCouponExpiryEndIst(expiryDate) {
  if (!expiryDate || typeof expiryDate !== 'string') return null;
  const raw = expiryDate.trim();
  if (!raw) return null;

  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    // Validate actual calendar date using UTC constructor to avoid rollover (e.g. Feb 30)
    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      calendarCheck.getUTCFullYear() !== year ||
      calendarCheck.getUTCMonth() !== month - 1 ||
      calendarCheck.getUTCDate() !== day
    ) {
      return null;
    }

    const istEnd = new Date(`${raw}T23:59:59.999+05:30`);
    return Number.isNaN(istEnd.getTime()) ? null : istEnd;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isCouponDateValid(expiryDate, now = new Date()) {
  const end = parseCouponExpiryEndIst(expiryDate);
  if (!end) return false;
  const nowDate = now instanceof Date ? now : new Date(now);
  return end.getTime() >= nowDate.getTime();
}

export function validateCouponEligibility({
  coupon,
  userId = null,
  subtotal = 0,
  now = new Date(),
  ignoreMinCart = false
}) {
  if (!coupon || !coupon.isActive) {
    return { valid: false, error: 'Invalid or inactive coupon code.' };
  }

  if (!isCouponDateValid(coupon.expiryDate, now)) {
    return { valid: false, error: 'This coupon code has expired.' };
  }

  const maxUses = Number(coupon.maxUses);
  if (!Number.isFinite(maxUses) || maxUses < 1) {
    return { valid: false, error: 'This coupon configuration is unavailable.' };
  }

  if ((Number(coupon.usedCount) || 0) >= maxUses) {
    return { valid: false, error: 'This coupon usage limit has been reached.' };
  }

  if (userId && Number(coupon.perCustomerLimit) > 0) {
    const customerUses = (coupon.usedByCustomers || []).filter((uid) => uid === userId).length;
    if (customerUses >= Number(coupon.perCustomerLimit)) {
      return { valid: false, error: 'You have already reached the usage limit for this coupon.' };
    }
  }

  const subtotalNum = Number(subtotal) || 0;
  const minCart = Number(coupon.minCartValue) || 0;
  if (!ignoreMinCart && minCart > 0 && subtotalNum < minCart) {
    return {
      valid: false,
      error: `Add items worth ₹${minCart - subtotalNum} more to apply this coupon (Minimum order value: ₹${minCart}).`
    };
  }

  const discountAmount = coupon.discountType === 'percentage'
    ? Math.round((subtotalNum * Number(coupon.discountValue || 0)) / 100)
    : Math.min(Number(coupon.discountValue || 0), subtotalNum);

  return {
    valid: true,
    discountAmount: Math.max(0, discountAmount),
    coupon
  };
}

export default {
  normalizeCouponCode,
  parseCouponExpiryEndIst,
  isCouponDateValid,
  validateCouponEligibility
};
