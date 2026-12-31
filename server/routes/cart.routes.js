import { Router } from 'express';
import { getDb, Cart, Product, Coupon, StoreSettings } from '../config/db.js';
import { authenticateToken, optionalAuthenticateToken } from '../middleware/auth.js';
import { extractIdempotencyKey, executeIdempotent } from '../utils/idempotency.js';
import { logEvent } from '../utils/logger.js';
import { normalizeReturnPolicy } from '../utils/returnPolicy.js';
import {
  normalizeCouponCode,
  isCouponDateValid,
  validateCouponEligibility
} from '../utils/coupons.js';
import { formatVariantLabel } from '../utils/variantLabel.js';
import { isProductExpired, isBrandInactiveForProduct } from '../utils/thirdParty.js';

const router = Router();

const MAX_CAS_RETRIES = 8;

const parseStrictCartQuantity = (rawVal, { allowZero = false } = {}) => {
  if (rawVal === undefined || rawVal === null || rawVal === '' || typeof rawVal === 'boolean') {
    return { valid: false, error: 'Quantity must be a whole number between 1 and 100.' };
  }
  const num = Number(rawVal);
  if (!Number.isInteger(num)) {
    return { valid: false, error: 'Quantity must be a valid whole number.' };
  }
  if (allowZero && num === 0) {
    return { valid: true, quantity: 0 };
  }
  if (num < 1 || num > 100) {
    return { valid: false, error: 'Quantity must be between 1 and 100.' };
  }
  return { valid: true, quantity: num };
};

const resolveCatalogSelection = async (productId, rawVariantId) => {
  const cleanPid = String(productId || '').trim();
  const cleanVid = rawVariantId ? String(rawVariantId).trim() : null;

  const productDoc = await Product.findOne({ $or: [{ id: cleanPid }, { slug: cleanPid }] }).lean();
  if (!productDoc) {
    const err = new Error('Product not found.');
    err.statusCode = 404;
    throw err;
  }

  if (productDoc.status !== 'published' || productDoc.visibility === false) {
    const err = new Error('Product is not available for purchase.');
    err.statusCode = 400;
    throw err;
  }

  if (productDoc.availability === 'coming-soon') {
    const err = new Error(`"${productDoc.name}" is coming soon and cannot be added to cart yet.`);
    err.statusCode = 400;
    throw err;
  }

  if (productDoc.productSource === 'third_party' && isProductExpired(productDoc.thirdPartyDetails?.bestBeforeOrExpiry)) {
    const err = new Error(`"${productDoc.name}" has expired and cannot be added to cart.`);
    err.statusCode = 400;
    throw err;
  }

  if (await isBrandInactiveForProduct(productDoc)) {
    const err = new Error(`"${productDoc.name}" is unavailable because its brand is inactive.`);
    err.statusCode = 400;
    throw err;
  }

  const variants = Array.isArray(productDoc.variants) ? productDoc.variants : [];
  if (variants.length > 0) {
    if (!cleanVid) {
      const err = new Error('Please select a valid product variant.');
      err.statusCode = 400;
      throw err;
    }
    const matchedVariant = variants.find((v) => v.id === cleanVid);
    if (!matchedVariant) {
      const err = new Error(`Selected variant "${cleanVid}" does not exist for this product.`);
      err.statusCode = 400;
      throw err;
    }
    return {
      productId: productDoc.id,
      variantId: matchedVariant.id,
      availableStock: Math.max(0, Number(matchedVariant.stock) || 0)
    };
  }

  if (cleanVid) {
    const err = new Error(`Variant "${cleanVid}" is invalid for a product without variants.`);
    err.statusCode = 400;
    throw err;
  }

  return {
    productId: productDoc.id,
    variantId: null,
    availableStock: Math.max(0, Number(productDoc.stock) || 0)
  };
};

// Optimistic concurrency wrapper preventing lost updates across concurrent /sync, /add, /update, /remove, /clear, /coupon
const mutateUserCartOptimistically = async (userId, mutator) => {
  try {
    await Cart.updateOne(
      { userId },
      { $setOnInsert: { userId, items: [], appliedCoupon: null, version: 0 } },
      { upsert: true }
    );
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }

  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const currentCart = await Cart.findOne({ userId }).lean();
    if (!currentCart) {
      await new Promise((r) => setTimeout(r, 10));
      continue;
    }

    const currentVersion = Number(currentCart.version ?? 0);
    const versionFilter = currentVersion === 0
      ? { $or: [{ version: 0 }, { version: { $exists: false } }] }
      : { version: currentVersion };

    const nextState = await mutator({
      items: (currentCart.items || []).map((it) => ({
        productId: it.productId,
        variantId: it.variantId || null,
        quantity: Math.max(1, Number(it.quantity) || 1)
      })),
      appliedCoupon: currentCart.appliedCoupon || null
    });

    const updated = await Cart.findOneAndUpdate(
      { userId, ...versionFilter },
      {
        $set: {
          items: nextState.items,
          appliedCoupon: nextState.appliedCoupon ?? null
        },
        $inc: { version: 1 }
      },
      { returnDocument: 'after' }
    ).lean();

    if (updated) {
      return updated;
    }

    await new Promise((r) => setTimeout(r, 5 + Math.floor(Math.random() * 15)));
  }

  const conflictErr = new Error('Cart was updated concurrently. Please retry.');
  conflictErr.statusCode = 409;
  conflictErr.code = 'CART_CONFLICT';
  throw conflictErr;
};

// Calculate full cart state using authoritative MongoDB Product, Coupon, and StoreSettings collections
const calculateCartDetails = async (cartItems, appliedCouponCode = null, userId = null) => {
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

    if (product.availability === 'coming-soon') {
      warnings.push(`"${product.name}" is coming soon and cannot be purchased yet.`);
      continue;
    }

    const qty = Math.max(1, Number(item.quantity) || 1);
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    const requestedVid = item.variantId || item.variant?.id || null;
    let variant = null;
    if (requestedVid) {
      variant = (product.variants || []).find((v) => v.id === requestedVid) || null;
      if (!variant) {
        warnings.push(`Variant selection for "${product.name}" is no longer valid.`);
        continue;
      }
    } else if (hasVariants) {
      // Allow stateless /cart/validate callers omitting variantId to evaluate against default variant
      variant = product.variants[0];
    }

    // Check variant stock independently from parent product stock when variants exist
    const availableStock = hasVariants
      ? Math.max(0, Number(variant.stock) || 0)
      : Math.max(0, Number(product.stock) || 0);

    const variantLabel = variant ? formatVariantLabel(variant) : null;
    if (availableStock < qty) {
      warnings.push(`Only ${availableStock} units available for "${product.name}${variantLabel ? ' (' + variantLabel + ')' : ''}".`);
    }

    const price = variant?.salePrice || variant?.price || product.salePrice || product.price || 0;
    const itemTotal = price * qty;
    subtotal += itemTotal;

    verifiedItems.push({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      image: (product.images && product.images[0]) || product.image || '',
      variant: variant
        ? {
            id: variant.id,
            name: variantLabel,
            flavour: variant.flavour || '',
            size: variant.size || '',
            sku: variant.sku || '',
            price
          }
        : null,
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

  if (couponDoc && subtotal > 0) {
    const eligibility = validateCouponEligibility({
      coupon: couponDoc,
      userId: userId || null,
      subtotal
    });
    if (eligibility.valid) {
      discountAmount = eligibility.discountAmount;
      activeCoupon = {
        code: couponDoc.code,
        discountType: couponDoc.discountType,
        discountValue: couponDoc.discountValue,
        discountAmount,
        minCartValue: couponDoc.minCartValue || 0,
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
    const calculated = await calculateCartDetails(cart.items || [], cart.appliedCoupon, userId);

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

    if (!productId || typeof productId !== 'string' || !productId.trim()) {
      return res.status(400).json({ success: false, error: 'Product ID is required.' });
    }
    if (variantId !== undefined && variantId !== null && typeof variantId !== 'string') {
      return res.status(400).json({ success: false, error: 'Invalid variantId format.' });
    }

    const qtyCheck = parseStrictCartQuantity(quantity);
    if (!qtyCheck.valid) {
      return res.status(400).json({ success: false, error: qtyCheck.error });
    }
    const addQty = qtyCheck.quantity;

    const selection = await resolveCatalogSelection(productId, variantId);
    if (selection.availableStock <= 0) {
      return res.status(400).json({ success: false, error: 'This item is currently out of stock.' });
    }

    const updatedCart = await mutateUserCartOptimistically(userId, async (cart) => {
      const existingIdx = cart.items.findIndex(
        (it) => it.productId === selection.productId && (it.variantId || null) === selection.variantId
      );
      const currentQty = existingIdx > -1 ? Number(cart.items[existingIdx].quantity) || 0 : 0;
      const nextQty = currentQty + addQty;

      if (nextQty > selection.availableStock) {
        const err = new Error(`Only ${selection.availableStock} unit(s) available in stock.`);
        err.statusCode = 400;
        throw err;
      }
      if (nextQty > 100) {
        const err = new Error('Maximum quantity per item is 100.');
        err.statusCode = 400;
        throw err;
      }

      if (existingIdx > -1) {
        cart.items[existingIdx] = { ...cart.items[existingIdx], quantity: nextQty };
      } else {
        cart.items.push({
          productId: selection.productId,
          variantId: selection.variantId,
          quantity: nextQty
        });
      }
      return cart;
    });

    const calculated = await calculateCartDetails(updatedCart.items, updatedCart.appliedCoupon, userId);
    res.json({
      success: true,
      message: 'Item added to cart.',
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart add error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to add item to cart.' });
  }
});

// PUT /api/cart/update (Update Quantity)
router.put('/update', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, variantId, quantity } = req.body;

    if (!productId || typeof productId !== 'string' || !productId.trim()) {
      return res.status(400).json({ success: false, error: 'Product ID is required.' });
    }
    if (variantId !== undefined && variantId !== null && typeof variantId !== 'string') {
      return res.status(400).json({ success: false, error: 'Invalid variantId format.' });
    }

    const qtyCheck = parseStrictCartQuantity(quantity, { allowZero: true });
    if (!qtyCheck.valid) {
      return res.status(400).json({ success: false, error: qtyCheck.error });
    }
    const newQty = qtyCheck.quantity;

    let selection = null;
    if (newQty > 0) {
      selection = await resolveCatalogSelection(productId, variantId);
      if (selection.availableStock <= 0) {
        return res.status(400).json({ success: false, error: 'This item is currently out of stock.' });
      }
      if (newQty > selection.availableStock) {
        return res.status(400).json({
          success: false,
          error: `Only ${selection.availableStock} unit(s) available in stock.`
        });
      }
    }

    const cleanPid = selection ? selection.productId : productId.trim();
    const cleanVid = selection ? selection.variantId : (variantId ? variantId.trim() : null);

    const updatedCart = await mutateUserCartOptimistically(userId, async (cart) => {
      const itemIdx = cart.items.findIndex(
        (it) => it.productId === cleanPid && (it.variantId || null) === cleanVid
      );

      if (itemIdx === -1) {
        const err = new Error('Item not in cart.');
        err.statusCode = 404;
        throw err;
      }

      if (newQty === 0) {
        cart.items.splice(itemIdx, 1);
      } else {
        cart.items[itemIdx] = { ...cart.items[itemIdx], quantity: newQty };
      }
      return cart;
    });

    const calculated = await calculateCartDetails(updatedCart.items, updatedCart.appliedCoupon, userId);
    res.json({
      success: true,
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart update error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to update cart.' });
  }
});

// DELETE /api/cart/remove (Remove Item)
router.delete('/remove', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, variantId } = req.body || {};

    if (!productId || typeof productId !== 'string' || !productId.trim()) {
      return res.status(400).json({ success: false, error: 'Product ID is required.' });
    }
    if (variantId !== undefined && variantId !== null && typeof variantId !== 'string') {
      return res.status(400).json({ success: false, error: 'Invalid variantId format.' });
    }

    const cleanPid = productId.trim();
    const cleanVid = variantId ? variantId.trim() : null;

    const updatedCart = await mutateUserCartOptimistically(userId, async (cart) => {
      cart.items = cart.items.filter(
        (it) => !(it.productId === cleanPid && (it.variantId || null) === cleanVid)
      );
      return cart;
    });

    const calculated = await calculateCartDetails(updatedCart.items, updatedCart.appliedCoupon, userId);
    res.json({
      success: true,
      message: 'Item removed from cart.',
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart remove error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to remove item.' });
  }
});

// DELETE /api/cart/clear (Empty Cart)
router.delete('/clear', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    await mutateUserCartOptimistically(userId, async () => ({
      items: [],
      appliedCoupon: null
    }));

    const calculated = await calculateCartDetails([], null);
    res.json({
      success: true,
      message: 'Cart cleared.',
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart clear error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to clear cart.' });
  }
});

// PUT /api/cart/coupon (Persist or clear active coupon for authenticated customer cart)
router.put('/coupon', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const rawCode = req.body?.code;

    let validatedCode = null;
    if (rawCode && typeof rawCode === 'string' && rawCode.trim()) {
      const cleanCode = normalizeCouponCode(rawCode);
      const couponDoc = await Coupon.findOne({ code: cleanCode, isActive: true }).lean();
      const check = validateCouponEligibility({
        coupon: couponDoc,
        userId,
        ignoreMinCart: true
      });
      if (!check.valid) {
        return res.status(400).json({ success: false, error: check.error });
      }
      validatedCode = couponDoc.code;
    }

    const updatedCart = await mutateUserCartOptimistically(userId, async (cart) => ({
      ...cart,
      appliedCoupon: validatedCode
    }));

    const calculated = await calculateCartDetails(updatedCart.items, updatedCart.appliedCoupon, userId);
    res.json({
      success: true,
      cart: { userId, ...calculated }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart coupon sync error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to update cart coupon.' });
  }
});

// POST /api/cart/sync (Idempotent Guest Cart Merge/Replace using MongoDB IdempotencyRecord)
router.post('/sync', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const headerOrBodyKey = extractIdempotencyKey(req);
    let syncKey = headerOrBodyKey;
    if (!syncKey && req.body?.syncKey !== undefined && req.body?.syncKey !== null) {
      const rawSync = typeof req.body.syncKey === 'string' ? req.body.syncKey.trim() : '';
      if (!rawSync || rawSync.length > 128 || !/^[a-zA-Z0-9_.:-]+$/.test(rawSync)) {
        syncKey = { invalid: true };
      } else {
        syncKey = rawSync;
      }
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const requestedCouponCode = typeof req.body?.couponCode === 'string' && req.body.couponCode.trim()
      ? req.body.couponCode.trim().toUpperCase()
      : null;

    const normalizedPayloadItems = rawItems
      .filter((it) => it && typeof it.productId === 'string' && it.productId.trim())
      .map((it) => ({
        productId: it.productId.trim(),
        variantId: typeof it.variantId === 'string' && it.variantId.trim() ? it.variantId.trim() : null,
        quantity: it.quantity
      }));

    return await executeIdempotent({
      req,
      res,
      scope: 'cart_sync',
      userId,
      key: syncKey,
      payloadForHash: {
        mode,
        items: normalizedPayloadItems,
        couponCode: requestedCouponCode
      },
      handler: async ({ updateProgress }) => {
        const reqKeys = [...new Set(normalizedPayloadItems.map((it) => it.productId))];
        const [catalogProducts, validCouponDoc] = await Promise.all([
          reqKeys.length > 0
            ? Product.find({ $or: [{ id: { $in: reqKeys } }, { slug: { $in: reqKeys } }] }).lean()
            : [],
          requestedCouponCode
            ? Coupon.findOne({ code: requestedCouponCode, isActive: true }).lean()
            : null
        ]);

        const safeGuestCoupon = validCouponDoc && isCouponDateValid(validCouponDoc.expiryDate)
          ? validCouponDoc.code
          : null;

        const updatedCart = await mutateUserCartOptimistically(userId, async (cart) => {
          const baseItems = mode === 'replace' ? [] : [...cart.items];

          for (const guestItem of normalizedPayloadItems) {
            const qtyCheck = parseStrictCartQuantity(guestItem.quantity);
            if (!qtyCheck.valid) {
              const err = new Error(qtyCheck.error);
              err.statusCode = 400;
              throw err;
            }
            const addQty = qtyCheck.quantity;

            const catalogProd = catalogProducts.find(
              (p) => p.id === guestItem.productId || p.slug === guestItem.productId
            );
            if (!catalogProd || catalogProd.status !== 'published' || catalogProd.visibility === false || catalogProd.availability === 'coming-soon') {
              continue;
            }
            if (await isBrandInactiveForProduct(catalogProd)) {
              const err = new Error(`"${catalogProd.name}" is unavailable because its brand is inactive.`);
              err.statusCode = 400;
              throw err;
            }

            const hasVariants = Array.isArray(catalogProd.variants) && catalogProd.variants.length > 0;
            let matchedVar = null;
            if (hasVariants) {
              if (!guestItem.variantId) continue;
              matchedVar = catalogProd.variants.find((v) => v.id === guestItem.variantId) || null;
              if (!matchedVar) continue;
            } else if (guestItem.variantId) {
              continue;
            }

            const maxStock = hasVariants
              ? Math.max(0, Number(matchedVar.stock) || 0)
              : Math.max(0, Number(catalogProd.stock) || 0);

            if (maxStock <= 0) continue;

            const resolvedPid = catalogProd.id;
            const resolvedVid = matchedVar ? matchedVar.id : null;
            const existing = baseItems.find(
              (it) => it.productId === resolvedPid && (it.variantId || null) === resolvedVid
            );

            if (existing) {
              existing.quantity = Math.min(maxStock, existing.quantity + addQty, 100);
            } else {
              baseItems.push({
                productId: resolvedPid,
                variantId: resolvedVid,
                quantity: Math.min(maxStock, addQty, 100)
              });
            }
          }

          return {
            items: baseItems,
            appliedCoupon: mode === 'replace'
              ? safeGuestCoupon
              : (safeGuestCoupon || cart.appliedCoupon || null)
          };
        });

        await updateProgress(userId);
        const calculated = await calculateCartDetails(updatedCart.items, updatedCart.appliedCoupon, userId);

        return res.json({
          success: true,
          deduplicated: false,
          cart: { userId, ...calculated }
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'CART', 'Cart sync error', { error: err.message });
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Failed to sync cart.' });
  }
});

// POST /api/cart/validate (Public / Customer Live Cart Validation for Checkout)
router.post('/validate', optionalAuthenticateToken, async (req, res) => {
  try {
    const { items = [], couponCode = null } = req.body;

    const formattedItems = (items || []).map((it) => ({
      productId: it.productId || it.id,
      variantId: it.variantId || it.variant?.id || null,
      quantity: it.quantity || 1
    }));

    // Strictly derive customer identity from verified JWT (never trust client-submitted userId)
    const calculated = await calculateCartDetails(formattedItems, couponCode, req.user?.id || null);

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
