import { Router } from 'express';
import { getDb, Cart, Product, Coupon, StoreSettings } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { logEvent } from '../utils/logger.js';
import { normalizeReturnPolicy } from '../utils/returnPolicy.js';

const router = Router();

// Calculate full cart state using authoritative MongoDB Product, Coupon, and StoreSettings collections
const calculateCartDetails = async (cartItems, appliedCouponCode = null) => {
  const db = getDb();
  const keys = [...new Set((cartItems || []).map((it) => String(it.productId || '').trim()).filter(Boolean))];
  const [freshProducts, storeSettingsDoc, couponDoc] = await Promise.all([
    keys.length > 0
      ? Product.find({ $or: [{ id: { $in: keys } }, { slug: { $in: keys } }] }).lean()
      : [],
    StoreSettings.findOne().select('shippingFee freeShippingThreshold').lean(),
    appliedCouponCode
      ? Coupon.findOne({ code: String(appliedCouponCode).trim().toUpperCase(), isActive: true }).lean()
      : null
  ]);

  let subtotal = 0;
  const verifiedItems = [];
  const warnings = [];

  for (const item of cartItems || []) {
    const product = freshProducts.find((p) => p.id === item.productId || p.slug === item.productId);
    if (!product || product.status !== 'published' || product.visibility === false) {
      warnings.push(`Item "${item.productId}" is no longer available.`);
      continue;
    }

    const qty = Math.max(1, Number(item.quantity) || 1);
    let variant = null;
    if (item.variantId) {
      variant = (product.variants || []).find((v) => v.id === item.variantId);
    } else if (item.variant && item.variant.id) {
      variant = (product.variants || []).find((v) => v.id === item.variant.id);
    }

    const availableStock = variant ? variant.stock : product.stock;
    if (availableStock < qty) {
      warnings.push(`Only ${availableStock} units available for "${product.name}${variant ? ' (' + variant.name + ')' : ''}".`);
    }

    const price = variant?.salePrice || variant?.price || product.salePrice || product.price || 0;
    const itemTotal = price * qty;
    subtotal += itemTotal;

    verifiedItems.push({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      image: (product.images && product.images[0]) || product.image || '',
      variant: variant ? { id: variant.id, name: variant.name, sku: variant.sku, price } : null,
      sku: variant?.sku || product.sku,
      price,
      quantity: qty,
      itemTotal,
      stock: availableStock,
      paymentRule: product.paymentRule || 'ALL',
      returnPolicy: normalizeReturnPolicy(product.returnPolicy)
    });
  }

  let discountAmount = 0;
  let activeCoupon = null;

  if (couponDoc) {
    const isNotExpired = !couponDoc.expiryDate || new Date(couponDoc.expiryDate) >= new Date();
    const meetsMinVal = !couponDoc.minCartValue || subtotal >= couponDoc.minCartValue;

    if (isNotExpired && meetsMinVal) {
      if (couponDoc.discountType === 'percentage') {
        discountAmount = Math.round((subtotal * couponDoc.discountValue) / 100);
      } else {
        discountAmount = Math.min(couponDoc.discountValue, subtotal);
      }
      activeCoupon = {
        code: couponDoc.code,
        discountType: couponDoc.discountType,
        discountValue: couponDoc.discountValue,
        description: couponDoc.description
      };
    }
  }

  const freeShippingThreshold = Number(storeSettingsDoc?.freeShippingThreshold ?? db.storeSettings?.freeShippingThreshold ?? 999);
  const standardShippingFee = Number(storeSettingsDoc?.shippingFee ?? db.storeSettings?.shippingFee ?? 99);
  const shippingFee = (subtotal === 0 || subtotal >= freeShippingThreshold) ? 0 : standardShippingFee;
  const total = Math.max(0, subtotal - discountAmount + shippingFee);

  return {
    items: verifiedItems,
    itemCount: verifiedItems.reduce((acc, it) => acc + it.quantity, 0),
    subtotal,
    discountAmount,
    shippingFee,
    total,
    appliedCoupon: activeCoupon,
    warnings
  };
};

// GET /api/cart (Fetch Customer Cart)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const cart = (await Cart.findOne({ userId }).lean()) || { userId, items: [], appliedCoupon: null };
    const calculated = await calculateCartDetails(cart.items || [], cart.appliedCoupon);

    res.json({
      success: true,
      cart: {
        userId,
        ...calculated
      }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to fetch cart.' });
  }
});

// POST /api/cart/add (Add to Cart)
router.post('/add', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, variantId, quantity = 1 } = req.body;

    if (!productId) {
      return res.status(400).json({ success: false, error: 'Product ID is required.' });
    }

    const dbCart = await Cart.findOne({ userId }).lean();
    const cart = dbCart
      ? { userId, items: [...(dbCart.items || [])], appliedCoupon: dbCart.appliedCoupon || null }
      : { userId, items: [], appliedCoupon: null };

    const existingIdx = cart.items.findIndex(
      (it) => it.productId === productId && (it.variantId || null) === (variantId || null)
    );
    const addQty = Math.max(1, parseInt(quantity, 10) || 1);

    if (existingIdx > -1) {
      cart.items[existingIdx] = {
        ...cart.items[existingIdx],
        quantity: cart.items[existingIdx].quantity + addQty
      };
    } else {
      cart.items.push({ productId, variantId: variantId || null, quantity: addQty });
    }

    await Cart.findOneAndUpdate({ userId }, cart, { upsert: true });
    const calculated = await calculateCartDetails(cart.items, cart.appliedCoupon);

    res.json({
      success: true,
      message: 'Item added to cart.',
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart add error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to add item to cart.' });
  }
});

// PUT /api/cart/update (Update Quantity)
router.put('/update', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, variantId, quantity } = req.body;

    const dbCart = await Cart.findOne({ userId }).lean();
    const cart = dbCart
      ? { userId, items: [...(dbCart.items || [])], appliedCoupon: dbCart.appliedCoupon || null }
      : { userId, items: [], appliedCoupon: null };

    const itemIdx = cart.items.findIndex(
      (it) => it.productId === productId && (it.variantId || null) === (variantId || null)
    );

    if (itemIdx === -1) {
      return res.status(404).json({ success: false, error: 'Item not in cart.' });
    }

    const newQty = parseInt(quantity, 10);
    if (newQty <= 0) {
      cart.items.splice(itemIdx, 1);
    } else {
      cart.items[itemIdx] = { ...cart.items[itemIdx], quantity: newQty };
    }

    await Cart.findOneAndUpdate({ userId }, cart, { upsert: true });
    const calculated = await calculateCartDetails(cart.items, cart.appliedCoupon);

    res.json({
      success: true,
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update cart.' });
  }
});

// DELETE /api/cart/remove (Remove Item)
router.delete('/remove', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, variantId } = req.body;

    const dbCart = await Cart.findOne({ userId }).lean();
    const cart = dbCart
      ? { userId, items: [...(dbCart.items || [])], appliedCoupon: dbCart.appliedCoupon || null }
      : { userId, items: [], appliedCoupon: null };

    cart.items = cart.items.filter(
      (it) => !(it.productId === productId && (it.variantId || null) === (variantId || null))
    );

    await Cart.findOneAndUpdate({ userId }, cart, { upsert: true });
    const calculated = await calculateCartDetails(cart.items, cart.appliedCoupon);

    res.json({
      success: true,
      message: 'Item removed from cart.',
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart remove error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to remove item.' });
  }
});

// DELETE /api/cart/clear (Empty Cart)
router.delete('/clear', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const emptyCart = { userId, items: [], appliedCoupon: null };
    await Cart.findOneAndUpdate({ userId }, emptyCart, { upsert: true });

    res.json({
      success: true,
      message: 'Cart cleared.',
      cart: { userId, items: [], itemCount: 0, subtotal: 0, total: 0 }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart clear error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to clear cart.' });
  }
});

// POST /api/cart/sync (Merge Guest LocalStorage Cart into User DB Cart)
router.post('/sync', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { items = [] } = req.body;

    const dbCart = await Cart.findOne({ userId }).lean();
    const cart = dbCart
      ? { userId, items: [...(dbCart.items || [])], appliedCoupon: dbCart.appliedCoupon || null }
      : { userId, items: [], appliedCoupon: null };

    for (const guestItem of items) {
      const existing = cart.items.find(
        (it) => it.productId === guestItem.productId && (it.variantId || null) === (guestItem.variantId || null)
      );
      if (existing) {
        existing.quantity += Math.max(1, Number(guestItem.quantity) || 1);
      } else {
        cart.items.push({
          productId: guestItem.productId,
          variantId: guestItem.variantId || null,
          quantity: Math.max(1, Number(guestItem.quantity) || 1)
        });
      }
    }

    await Cart.findOneAndUpdate({ userId }, cart, { upsert: true });
    const calculated = await calculateCartDetails(cart.items, cart.appliedCoupon);

    res.json({
      success: true,
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart sync error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to sync cart.' });
  }
});

// POST /api/cart/validate (Public / Customer Live Cart Validation for Checkout)
router.post('/validate', async (req, res) => {
  try {
    const { items = [], couponCode = null } = req.body;

    const formattedItems = (items || []).map((it) => ({
      productId: it.productId || it.id,
      variantId: it.variantId || it.variant?.id || null,
      quantity: it.quantity || 1
    }));

    const calculated = await calculateCartDetails(formattedItems, couponCode);

    res.json({
      success: true,
      ...calculated
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart validate error', { error: err.message });
    res.status(500).json({ success: false, error: 'Validation failed.' });
  }
});

export default router;
