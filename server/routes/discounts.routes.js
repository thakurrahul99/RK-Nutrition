import { Router } from 'express';
import { getDb, saveDb, addLog, Coupon } from '../config/db.js';
import { authenticateToken, requireClientAdmin, optionalAuthenticateToken } from '../middleware/auth.js';
import { apiMutationLimiter } from '../middleware/rateLimiter.js';
import { sanitizeInput } from '../utils/security.js';
import {
  normalizeCouponCode,
  parseCouponExpiryEndIst,
  validateCouponEligibility
} from '../utils/coupons.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const syncCouponsCache = async () => {
  try {
    const all = await Coupon.find().sort({ createdAt: -1 }).lean();
    const db = getDb();
    db.coupons = all;
    saveDb(db);
  } catch {
    // Non-fatal
  }
};

// GET /api/discounts (Client Admin lists coupons)
router.get('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    res.json({
      success: true,
      coupons
    });
  } catch (err) {
    logEvent('ERROR', 'DISCOUNTS', 'Failed to list coupons', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve coupons.' });
  }
});

// POST /api/discounts (Create coupon)
router.post('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { code, discountType, discountValue, minCartValue, maxUses, perCustomerLimit, expiryDate, description, isActive } = req.body;

    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ success: false, error: 'Coupon code is required.' });
    }

    const cleanCode = code.trim().toUpperCase();
    const exists = await Coupon.exists({ code: cleanCode });
    if (exists) {
      return res.status(400).json({ success: false, error: `Coupon code "${cleanCode}" already exists.` });
    }

    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      return res.status(400).json({ success: false, error: 'Discount value must be a positive number.' });
    }

    const normalizedType = discountType === 'fixed' ? 'fixed' : 'percentage';
    if (normalizedType === 'percentage' && (val < 1 || val > 90)) {
      return res.status(400).json({ success: false, error: 'Percentage discount must be between 1% and 90%.' });
    }

    const maxUsesNum = maxUses === undefined || maxUses === '' ? 100 : Math.floor(Number(maxUses));
    if (!Number.isFinite(maxUsesNum) || maxUsesNum < 1) {
      return res.status(400).json({ success: false, error: 'Maximum redemptions must be at least 1.' });
    }

    const perCustNum = perCustomerLimit === undefined || perCustomerLimit === '' ? 1 : Math.floor(Number(perCustomerLimit));
    if (!Number.isFinite(perCustNum) || perCustNum < 1) {
      return res.status(400).json({ success: false, error: 'Per-customer limit must be at least 1.' });
    }

    const rawExpiry = expiryDate ? String(expiryDate).trim() : '2027-12-31';
    if (!parseCouponExpiryEndIst(rawExpiry)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid expiry date (YYYY-MM-DD).' });
    }

    const newCoupon = {
      id: `coup-${Date.now()}`,
      code: cleanCode,
      discountType: normalizedType,
      discountValue: val,
      minCartValue: Math.max(0, Number(minCartValue) || 0),
      maxUses: maxUsesNum,
      usedCount: 0,
      perCustomerLimit: perCustNum,
      usedByCustomers: [],
      expiryDate: rawExpiry,
      isActive: isActive !== false,
      description: sanitizeInput(String(description || '').trim())
    };

    const created = (await Coupon.create(newCoupon)).toObject();
    await syncCouponsCache();

    addLog('INFO', 'DISCOUNTS', `Created coupon: ${created.code} by ${req.user.name}`);

    res.status(201).json({
      success: true,
      coupon: created
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ success: false, error: 'Coupon code already exists.' });
    }
    logEvent('ERROR', 'DISCOUNTS', 'Coupon create error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to create coupon.' });
  }
});

// PUT /api/discounts/:id (Update coupon)
router.put('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await Coupon.findOne({ id }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Coupon not found.' });
    }

    const data = req.body || {};
    const updates = {};

    if (data.code !== undefined) {
      const cleanCode = String(data.code).trim().toUpperCase();
      if (!cleanCode) {
        return res.status(400).json({ success: false, error: 'Coupon code cannot be empty.' });
      }
      if (cleanCode !== existing.code) {
        const conflict = await Coupon.exists({ code: cleanCode, id: { $ne: existing.id } });
        if (conflict) {
          return res.status(400).json({ success: false, error: `Coupon code "${cleanCode}" already exists.` });
        }
        updates.code = cleanCode;
      }
    }

    const effectiveType = data.discountType === 'fixed' || data.discountType === 'percentage'
      ? data.discountType
      : existing.discountType;
    if (data.discountType) updates.discountType = effectiveType;

    if (data.discountValue !== undefined) {
      const val = Number(data.discountValue);
      if (!Number.isFinite(val) || val <= 0) {
        return res.status(400).json({ success: false, error: 'Discount value must be a positive number.' });
      }
      if (effectiveType === 'percentage' && (val < 1 || val > 90)) {
        return res.status(400).json({ success: false, error: 'Percentage discount must be between 1% and 90%.' });
      }
      updates.discountValue = val;
    }

    if (data.minCartValue !== undefined) updates.minCartValue = Math.max(0, Number(data.minCartValue) || 0);
    if (data.maxUses !== undefined) {
      const m = Math.floor(Number(data.maxUses));
      if (!Number.isFinite(m) || m < 1) {
        return res.status(400).json({ success: false, error: 'Maximum redemptions must be at least 1.' });
      }
      updates.maxUses = m;
    }
    if (data.perCustomerLimit !== undefined) {
      const pc = Math.floor(Number(data.perCustomerLimit));
      if (!Number.isFinite(pc) || pc < 1) {
        return res.status(400).json({ success: false, error: 'Per-customer limit must be at least 1.' });
      }
      updates.perCustomerLimit = pc;
    }
    if (data.expiryDate !== undefined) {
      const rawExpiry = String(data.expiryDate || '').trim();
      if (!parseCouponExpiryEndIst(rawExpiry)) {
        return res.status(400).json({ success: false, error: 'Please provide a valid expiry date (YYYY-MM-DD).' });
      }
      updates.expiryDate = rawExpiry;
    }
    if (data.isActive !== undefined) updates.isActive = Boolean(data.isActive);
    if (data.description !== undefined) updates.description = sanitizeInput(String(data.description).trim());

    const updated = await Coupon.findOneAndUpdate(
      { id: existing.id },
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();

    await syncCouponsCache();
    addLog('INFO', 'DISCOUNTS', `Updated coupon: ${updated.code} by ${req.user.name}`);

    res.json({
      success: true,
      coupon: updated
    });
  } catch (err) {
    logEvent('ERROR', 'DISCOUNTS', 'Coupon update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update coupon.' });
  }
});

// DELETE /api/discounts/:id (Delete coupon)
router.delete('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Coupon.findOneAndDelete({ id }).lean();

    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Coupon not found.' });
    }

    await syncCouponsCache();
    addLog('INFO', 'DISCOUNTS', `Deleted coupon: ${deleted.code} by ${req.user.name}`);

    res.json({
      success: true,
      message: `Coupon ${deleted.code} deleted successfully.`
    });
  } catch (err) {
    logEvent('ERROR', 'DISCOUNTS', 'Coupon delete error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete coupon.' });
  }
});

// POST /api/discounts/validate (Public / Customer Cart coupon validation from fresh MongoDB)
router.post('/validate', apiMutationLimiter, optionalAuthenticateToken, async (req, res) => {
  try {
    const { code } = req.body;
    const subtotal = req.body.cartSubtotal !== undefined ? req.body.cartSubtotal : req.body.subtotal;
    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ success: false, error: 'Coupon code is required.' });
    }

    const cleanCode = normalizeCouponCode(code);
    const coupon = await Coupon.findOne({ code: cleanCode }).lean();
    const subtotalNum = Number(subtotal) || 0;

    const check = validateCouponEligibility({
      coupon,
      userId: req.user?.id || null,
      subtotal: subtotalNum
    });

    if (!check.valid) {
      return res.status(400).json({ success: false, error: check.error });
    }

    res.json({
      success: true,
      coupon: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountAmount: check.discountAmount,
        minCartValue: coupon.minCartValue,
        description: coupon.description
      }
    });
  } catch (err) {
    logEvent('ERROR', 'DISCOUNTS', 'Coupon validation error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to validate coupon.' });
  }
});

export default router;
