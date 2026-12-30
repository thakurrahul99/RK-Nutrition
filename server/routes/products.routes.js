import { Router } from 'express';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, Product, Review, Order } from '../config/db.js';
import { authenticateToken, requireClientAdmin, optionalAuthenticateToken } from '../middleware/auth.js';
import { apiMutationLimiter } from '../middleware/rateLimiter.js';
import { sanitizeInput, isSafeUrl } from '../utils/security.js';
import { extractIdempotencyKey, executeIdempotent } from '../utils/idempotency.js';
import {
  computeProductTotalStock,
  resolveAvailabilityAfterStockChange,
  auditInventoryConsistency
} from '../utils/inventory.js';
import {
  allocateNextProductSku,
  peekNextProductSequence,
  formatSku,
  getCategorySkuPrefix
} from '../utils/skuGenerator.js';
import { logEvent } from '../utils/logger.js';
import {
  normalizeReturnPolicy,
  validateAndBuildReturnPolicy,
  withNormalizedReturnPolicy
} from '../utils/returnPolicy.js';
import { formatVariantLabel } from '../utils/variantLabel.js';

const router = Router();

const sanitizeImages = (images) => {
  if (!Array.isArray(images)) return [];
  return images
    .map((img) => (typeof img === 'string' ? img.trim() : ''))
    .filter((img) => img && isSafeUrl(img));
};

const syncProductsCache = async () => {
  if (mongoose.connection.readyState !== 1) return;
  try {
    const all = await Product.find().lean();
    const db = getDb();
    db.products = all;
    saveDb(db);
  } catch {
    // Non-fatal cache refresh
  }
};

const normalizeBrand = (raw) => {
  if (typeof raw !== 'string') return 'RK Nutrition';
  const trimmed = raw.trim().slice(0, 80);
  if (!trimmed) return 'RK Nutrition';
  return sanitizeInput(trimmed);
};

const parseStrictBrand = (raw) => {
  if (raw === undefined) return 'RK Nutrition';
  if (typeof raw !== 'string') {
    const err = new Error('Brand name must be a text string.');
    err.statusCode = 400;
    throw err;
  }
  return normalizeBrand(raw);
};

const withProductDefaults = (product) => {
  const normalized = withNormalizedReturnPolicy(product);
  return normalized ? { ...normalized, brand: normalizeBrand(normalized.brand) } : normalized;
};

// GET /api/products (Public & Admin Storefront — reads authoritative MongoDB)
router.get('/', optionalAuthenticateToken, async (req, res) => {
  try {
    const { scope, category, brand, featured, search, sort, page = 1, limit = 50 } = req.query;
    const isAdmin = req.user?.role === 'CLIENT_ADMIN' || req.user?.role === 'SUPER_ADMIN';

    let items = await Product.find().lean();
    const db = getDb();
    db.products = items;
    saveDb(db);

    if (!isAdmin || scope === 'public') {
      items = items.filter((p) => p.status === 'published' && p.visibility !== false);
    }

    if (category && category !== 'all') {
      items = items.filter((p) => p.category?.toLowerCase() === String(category).toLowerCase());
    }

    if (brand && brand !== 'all') {
      const targetBrand = String(brand).trim().toLowerCase();
      items = items.filter((p) => normalizeBrand(p.brand).toLowerCase() === targetBrand);
    }

    if (featured === 'true') {
      const featuredItems = items.filter((p) => p.featured);
      items = featuredItems.length > 0 ? featuredItems : items.slice(0, 3);
    }

    if (search) {
      const q = String(search).trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          normalizeBrand(p.brand).toLowerCase().includes(q) ||
          p.sku?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q) ||
          p.shortDescription?.toLowerCase().includes(q)
      );
    }

    if (sort === 'price-low') {
      items.sort((a, b) => (a.salePrice || a.price) - (b.salePrice || b.price));
    } else if (sort === 'price-high') {
      items.sort((a, b) => (b.salePrice || b.price) - (a.salePrice || a.price));
    } else if (sort === 'newest') {
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const totalCount = items.length;
    const paginatedItems = items
      .slice((pageNum - 1) * limitNum, pageNum * limitNum)
      .map(withProductDefaults);

    res.json({
      success: true,
      count: totalCount,
      page: pageNum,
      totalPages: Math.ceil(totalCount / limitNum),
      products: paginatedItems
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Products fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve products.' });
  }
});

// GET /api/products/next-sku (Preview next automatic SKU based on category)
router.get('/next-sku', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { category = 'protein' } = req.query;
    const db = getDb();
    const nextSeq = await peekNextProductSequence(db);
    const sku = formatSku(category, nextSeq);
    const prefix = getCategorySkuPrefix(category);

    res.json({
      success: true,
      sku,
      sequence: nextSeq,
      prefix
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Error getting next SKU preview', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to generate SKU preview.' });
  }
});

// GET /api/products/inventory-audit (Audit parent vs variant stock & availability consistency)
router.get('/inventory-audit', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const report = await auditInventoryConsistency({ fix: false });
    res.json({
      success: true,
      audit: report
    });
  } catch (err) {
    logEvent('ERROR', 'INVENTORY', 'Inventory audit error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to run inventory consistency audit.' });
  }
});

// POST /api/products/reconcile-inventory (Safely reconcile drifted parent stock / availability from authoritative variants)
router.post('/reconcile-inventory', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const report = await auditInventoryConsistency({ fix: true });
    await syncProductsCache();
    addLog('INFO', 'INVENTORY', `Inventory reconciliation ran by ${req.user.name}: fixed ${report.inconsistentCount} items.`);
    res.json({
      success: true,
      reconciliation: report
    });
  } catch (err) {
    logEvent('ERROR', 'INVENTORY', 'Inventory reconciliation error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to reconcile inventory.' });
  }
});

const sanitizePublicReview = (doc, viewerUserId = null) => {
  if (!doc) return null;
  const resolvedId = doc.id || (doc._id ? String(doc._id) : '');
  const {
    userEmail: _omitEmail,
    userId,
    __v: _omitV,
    ...rest
  } = doc;
  return {
    ...rest,
    id: resolvedId,
    isOwnReview: Boolean(viewerUserId && userId && userId === viewerUserId)
  };
};

const checkVerifiedPurchase = async (userId, product) => {
  if (!userId || !product) return false;
  // Eligibility rule: owned by userId, not deleted/cancelled, matches product, and either DELIVERED or PAID prepaid order.
  // Policy note: badge reflects verified purchase status at submission/edit time; later order cancellations do not
  // retroactively mutate historical review documents automatically (admins may moderate status if abused; edits re-check).
  return Boolean(
    await Order.exists({
      userId,
      isDeleted: { $ne: true },
      orderStatus: { $ne: 'CANCELLED' },
      'items.productId': { $in: [product.id, product.slug].filter(Boolean) },
      $or: [
        { orderStatus: 'DELIVERED' },
        { paymentMethod: { $in: ['UPI', 'CARD'] }, paymentStatus: 'PAID' }
      ]
    })
  );
};

// GET /api/products/reviews/admin (Client Admin — list reviews across all statuses for moderation)
router.get('/reviews/admin', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { status, productId } = req.query;
    const filter = {};
    if (status && ['approved', 'pending', 'rejected'].includes(String(status))) {
      filter.status = String(status);
    }
    if (productId && String(productId).trim()) {
      filter.productId = String(productId).trim();
    }

    const reviews = await Review.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    res.json({
      success: true,
      count: reviews.length,
      reviews: reviews.map((r) => {
        const { userEmail: _omitEmail, userId, __v: _omitV, ...safe } = r;
        return {
          ...safe,
          id: r.id || (r._id ? String(r._id) : ''),
          hasAccount: Boolean(userId)
        };
      })
    });
  } catch (err) {
    logEvent('ERROR', 'REVIEWS', 'Admin reviews list error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to load reviews.' });
  }
});

// GET /api/products/:id (Single Product Details from authoritative MongoDB)
router.get('/:id', optionalAuthenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const product = await Product.findOne({ $or: [{ id }, { slug: id }] }).lean();

    const isAdmin = req.user?.role === 'CLIENT_ADMIN' || req.user?.role === 'SUPER_ADMIN';
    if (!product || (!isAdmin && (product.status !== 'published' || product.visibility === false))) {
      return res.status(404).json({ success: false, error: 'Product not found.' });
    }

    const reviews = await Review.find({
      $or: [{ productId: product.id }, { productId: product.slug }],
      status: 'approved'
    })
      .sort({ createdAt: -1 })
      .lean();

    const avgRating = reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
      : null;

    res.json({
      success: true,
      product: {
        ...withProductDefaults(product),
        reviewsCount: reviews.length,
        rating: avgRating
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Product detail fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve product.' });
  }
});

// Helper to sanitize and normalize formulation variants
const sanitizeVariantsList = (rawVariants, productSku, productPrice, defaultStock = 20) => {
  if (!Array.isArray(rawVariants)) return [];
  return rawVariants
    .filter((v) => v && (v.name || v.flavour || v.size || v.sku || v.price !== undefined))
    .map((v, idx) => {
      const flavour = sanitizeInput(v.flavour?.trim() || '');
      const size = sanitizeInput(v.size?.trim() || '');
      const rawName = sanitizeInput(v.name?.trim() || '');
      const name = (flavour || size)
        ? formatVariantLabel({ flavour, size, name: rawName }, `Option ${idx + 1}`)
        : (rawName || `Option ${idx + 1}`);
      const autoSku = `${productSku}-V${idx + 1}${flavour ? '-' + flavour.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() : ''}`;
      const sku = sanitizeInput(v.sku?.trim() || autoSku).toUpperCase();
      const price = (v.price !== undefined && v.price !== null && v.price !== '' && Number.isFinite(Number(v.price)))
        ? Math.max(0, Number(v.price))
        : Math.max(0, Number(productPrice) || 0);
      const parsedSale = (v.salePrice !== undefined && v.salePrice !== null && v.salePrice !== '' && Number.isFinite(Number(v.salePrice)))
        ? Math.max(0, Number(v.salePrice))
        : null;
      const salePrice = parsedSale !== null && parsedSale < price ? parsedSale : null;
      const stock = (v.stock !== undefined && v.stock !== null && v.stock !== '' && Number.isFinite(Number(v.stock)))
        ? Math.max(0, Math.floor(Number(v.stock)))
        : Math.max(0, Math.floor(Number(defaultStock) || 0));

      return {
        id: v.id || `var-${Date.now()}-${idx + 1}`,
        name,
        flavour,
        size,
        sku,
        price,
        salePrice,
        stock
      };
    });
};

// POST /api/products (Create Product - Admin)
router.post('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const data = req.body || {};
    const idempotencyKey = extractIdempotencyKey(req);

    if (!data.name || typeof data.name !== 'string' || data.name.trim().length < 3) {
      return res.status(400).json({ success: false, error: 'Product name must be at least 3 characters.' });
    }

    const price = Number(data.price);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, error: 'Valid non-negative price is required.' });
    }

    let salePrice = null;
    if (data.salePrice !== undefined && data.salePrice !== null && data.salePrice !== '') {
      const parsedSale = Number(data.salePrice);
      if (!Number.isFinite(parsedSale) || parsedSale < 0 || parsedSale >= price) {
        return res.status(400).json({ success: false, error: 'Sale price must be non-negative and lower than regular price.' });
      }
      salePrice = parsedSale;
    }

    const slug = String(data.slug || data.name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!slug) {
      return res.status(400).json({ success: false, error: 'Valid product slug is required.' });
    }

    let normalizedBrand;
    try {
      normalizedBrand = parseStrictBrand(data.brand);
    } catch (brandErr) {
      return res.status(brandErr.statusCode || 400).json({ success: false, error: brandErr.message });
    }

    let normalizedReturnPolicy;
    try {
      normalizedReturnPolicy = validateAndBuildReturnPolicy(data.returnPolicy);
    } catch (policyErr) {
      return res.status(policyErr.statusCode || 400).json({ success: false, error: policyErr.message });
    }

    return await executeIdempotent({
      req,
      res,
      scope: 'product_create',
      userId: req.user.id,
      key: idempotencyKey,
      payloadForHash: { ...data, slug },
      handler: async ({ updateProgress }) => {
        const db = getDb();
        const existingInMongo = await Product.findOne({ $or: [{ slug }, { id: slug }] }).select('name slug').lean();
        if (existingInMongo) {
          return res.status(400).json({
            success: false,
            error: `Product slug "${slug}" is already in use by "${existingInMongo.name}".`
          });
        }

        const category = String(data.category || 'protein').toLowerCase().trim();
        let allocated = await allocateNextProductSku(category, db);
        let sku = allocated.sku;

        const baseStock = data.stock !== undefined && Number.isFinite(Number(data.stock))
          ? Math.max(0, Math.floor(Number(data.stock)))
          : 50;

        const normalizedVariants = sanitizeVariantsList(data.variants, sku, price, baseStock);
        const authoritativeStock = normalizedVariants.length > 0
          ? normalizedVariants.reduce((sum, v) => sum + v.stock, 0)
          : baseStock;
        const authoritativeAvailability = resolveAvailabilityAfterStockChange(data.availability || 'in-stock', authoritativeStock);

        const now = new Date().toISOString();
        const newProduct = {
          id: slug,
          name: sanitizeInput(data.name.trim()),
          slug,
          brand: normalizedBrand,
          category,
          sku,
          price,
          salePrice,
          stock: authoritativeStock,
          lowStockThreshold: data.lowStockThreshold !== undefined && Number.isFinite(Number(data.lowStockThreshold))
            ? Math.max(0, Number(data.lowStockThreshold))
            : 10,
          shippingWeightKg: data.shippingWeightKg !== undefined && Number.isFinite(Number(data.shippingWeightKg))
            ? Math.max(0, Number(data.shippingWeightKg))
            : 1.0,
          paymentRule: ['ALL', 'PREPAID_ONLY', 'COD_ONLY', 'COD_DISABLED'].includes(data.paymentRule) ? data.paymentRule : 'ALL',
          shortDescription: sanitizeInput(data.shortDescription?.trim() || ''),
          fullDescription: sanitizeInput(data.fullDescription?.trim() || ''),
          description: sanitizeInput(data.shortDescription?.trim() || data.fullDescription?.trim() || ''),
          images: sanitizeImages(data.images),
          variants: normalizedVariants,
          servingInfo: sanitizeInput(data.servingInfo?.trim() || ''),
          ingredients: sanitizeInput(data.ingredients?.trim() || ''),
          nutritionFacts: sanitizeInput(data.nutritionFacts?.trim() || ''),
          allergenInfo: sanitizeInput(data.allergenInfo?.trim() || ''),
          usageInstructions: sanitizeInput(data.usageInstructions?.trim() || ''),
          storageInstructions: sanitizeInput(data.storageInstructions?.trim() || ''),
          status: ['published', 'draft', 'archived'].includes(data.status) ? data.status : 'published',
          badge: typeof data.badge === 'string' ? sanitizeInput(data.badge.trim().slice(0, 40)) : '',
          featured: Boolean(data.featured),
          visibility: data.visibility !== false,
          availability: authoritativeAvailability,
          seoTitle: sanitizeInput(data.seoTitle?.trim() || `${data.name.trim()} — RK Nutrition`),
          seoDescription: sanitizeInput(data.seoDescription?.trim() || data.shortDescription?.trim() || ''),
          returnPolicy: normalizedReturnPolicy,
          createdAt: now,
          updatedAt: now
        };

        let createdDoc = null;
        let attempts = 0;
        while (!createdDoc && attempts < 5) {
          attempts++;
          try {
            createdDoc = (await Product.create(newProduct)).toObject();
          } catch (err) {
            if (err.code === 11000 && (err.keyPattern?.sku || JSON.stringify(err).includes('sku'))) {
              allocated = await allocateNextProductSku(category, db);
              newProduct.sku = allocated.sku;
              newProduct.variants = sanitizeVariantsList(data.variants, newProduct.sku, price, baseStock);
            } else {
              throw err;
            }
          }
        }

        await syncProductsCache();
        await updateProgress(createdDoc.id);
        addLog('INFO', 'PRODUCTS', `Created product: ${newProduct.name} (${newProduct.sku}) by ${req.user.name}`);

        return res.status(201).json({
          success: true,
          product: createdDoc
        });
      }
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Product create error', { error: err.message });
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || 'field';
      return res.status(400).json({
        success: false,
        error: `A product with this ${field.toUpperCase()} already exists.`
      });
    }
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors || {}).map((e) => e.message);
      return res.status(400).json({
        success: false,
        error: messages.join('. ') || 'Validation error saving product.'
      });
    }
    res.status(500).json({ success: false, error: 'Failed to create product.' });
  }
});

// PUT /api/products/:id (Update Product - Admin — Reads Fresh MongoDB & Prevents Stale Overwrite)
router.put('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body || {};

    const existing = await Product.findOne({ $or: [{ id }, { slug: id }] }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Product not found.' });
    }

    // Optional optimistic concurrency lock to prevent overwriting simultaneous customer orders
    if (data.expectedUpdatedAt && existing.updatedAt) {
      const expectedMs = new Date(data.expectedUpdatedAt).getTime();
      const actualMs = new Date(existing.updatedAt).getTime();
      if (Number.isFinite(expectedMs) && Number.isFinite(actualMs) && expectedMs !== actualMs) {
        return res.status(409).json({
          success: false,
          code: 'CONCURRENT_MODIFICATION',
          error: 'Product inventory or details were modified by a recent order or another admin. Latest values have been refreshed.',
          latestProduct: existing
        });
      }
    }

    const updates = {};

    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim().length < 3) {
        return res.status(400).json({ success: false, error: 'Product name must be at least 3 characters.' });
      }
      updates.name = sanitizeInput(data.name.trim());
    }
    if (data.category !== undefined) updates.category = String(data.category).toLowerCase().trim();
    if (data.brand !== undefined) {
      try {
        updates.brand = parseStrictBrand(data.brand);
      } catch (brandErr) {
        return res.status(brandErr.statusCode || 400).json({ success: false, error: brandErr.message });
      }
    }

    const effectivePrice = data.price !== undefined ? Number(data.price) : Number(existing.price);
    if (data.price !== undefined) {
      if (!Number.isFinite(effectivePrice) || effectivePrice < 0) {
        return res.status(400).json({ success: false, error: 'Price must be a valid non-negative number.' });
      }
      updates.price = effectivePrice;
    }

    if (data.salePrice !== undefined) {
      if (data.salePrice === '' || data.salePrice === null) {
        updates.salePrice = null;
      } else {
        const sp = Number(data.salePrice);
        if (!Number.isFinite(sp) || sp < 0 || sp >= effectivePrice) {
          return res.status(400).json({ success: false, error: 'Sale price must be non-negative and less than regular price.' });
        }
        updates.salePrice = sp;
      }
    }

    // Handle inventory & pricing consistency cleanly without drifting parent vs variants
    if (Array.isArray(data.variants)) {
      const normalizedVariants = sanitizeVariantsList(
        data.variants,
        existing.sku,
        effectivePrice,
        data.stock !== undefined ? Number(data.stock) : existing.stock
      );
      if (normalizedVariants.length === 1 && data.price !== undefined) {
        const incomingFirstPrice = data.variants[0]?.price !== undefined ? Number(data.variants[0].price) : null;
        const existingFirstPrice = existing.variants?.[0]?.price !== undefined ? Number(existing.variants[0].price) : null;
        // If caller updated master price without touching the sole variant's price, keep variant synced
        if (incomingFirstPrice === existingFirstPrice && effectivePrice !== existing.price) {
          normalizedVariants[0].price = effectivePrice;
        }
        if (data.salePrice !== undefined) {
          const incomingFirstSale = data.variants[0]?.salePrice ?? null;
          const existingFirstSale = existing.variants?.[0]?.salePrice ?? null;
          if (incomingFirstSale === existingFirstSale) {
            const nextSale = updates.salePrice !== undefined ? updates.salePrice : existing.salePrice;
            normalizedVariants[0].salePrice =
              nextSale !== null && nextSale !== undefined && nextSale < normalizedVariants[0].price ? nextSale : null;
          }
        }
      }
      updates.variants = normalizedVariants;
      if (normalizedVariants.length > 0) {
        updates.stock = normalizedVariants.reduce((sum, v) => sum + v.stock, 0);
      } else if (data.stock !== undefined) {
        const s = Math.floor(Number(data.stock));
        if (!Number.isFinite(s) || s < 0) {
          return res.status(400).json({ success: false, error: 'Stock must be a valid non-negative integer.' });
        }
        updates.stock = s;
      }
    } else {
      if ((data.price !== undefined || data.salePrice !== undefined) && Array.isArray(existing.variants) && existing.variants.length === 1) {
        const soleVariant = { ...existing.variants[0] };
        if (data.price !== undefined) soleVariant.price = effectivePrice;
        if (data.salePrice !== undefined) {
          soleVariant.salePrice = updates.salePrice !== null && updates.salePrice < soleVariant.price ? updates.salePrice : null;
        } else if (soleVariant.salePrice !== null && soleVariant.salePrice >= soleVariant.price) {
          soleVariant.salePrice = null;
        }
        updates.variants = [soleVariant];
      }
      if (data.stock !== undefined) {
        const newStock = Math.floor(Number(data.stock));
        if (!Number.isFinite(newStock) || newStock < 0) {
          return res.status(400).json({ success: false, error: 'Stock must be a valid non-negative integer.' });
        }
        const sourceVariants = Array.isArray(updates.variants) ? updates.variants : existing.variants;
        if (Array.isArray(sourceVariants) && sourceVariants.length > 0) {
          // Reconcile variant stocks proportionally/deterministically with scalar admin update
          const updatedVariants = JSON.parse(JSON.stringify(sourceVariants));
          if (updatedVariants.length === 1) {
            updatedVariants[0].stock = newStock;
          } else {
            const currentSum = updatedVariants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
            let delta = newStock - currentSum;
            if (delta > 0) {
              updatedVariants[0].stock = Math.max(0, Number(updatedVariants[0].stock) || 0) + delta;
            } else if (delta < 0) {
              let toRemove = Math.abs(delta);
              for (const v of updatedVariants) {
                const cur = Math.max(0, Number(v.stock) || 0);
                const take = Math.min(cur, toRemove);
                v.stock = cur - take;
                toRemove -= take;
                if (toRemove <= 0) break;
              }
            }
          }
          updates.variants = updatedVariants;
          updates.stock = updatedVariants.reduce((sum, v) => sum + v.stock, 0);
        } else {
          updates.stock = newStock;
        }
      }
    }

    if (updates.stock !== undefined) {
      updates.availability = resolveAvailabilityAfterStockChange(
        data.availability || existing.availability,
        updates.stock
      );
    } else if (data.availability && ['in-stock', 'coming-soon', 'out-of-stock'].includes(data.availability)) {
      const currentStock = computeProductTotalStock(existing);
      updates.availability = currentStock <= 0 ? 'out-of-stock' : data.availability;
    }

    if (data.lowStockThreshold !== undefined && Number.isFinite(Number(data.lowStockThreshold))) {
      updates.lowStockThreshold = Math.max(0, Number(data.lowStockThreshold));
    }
    if (data.shippingWeightKg !== undefined && Number.isFinite(Number(data.shippingWeightKg))) {
      updates.shippingWeightKg = Math.max(0, Number(data.shippingWeightKg));
    }
    if (data.paymentRule && ['ALL', 'PREPAID_ONLY', 'COD_ONLY', 'COD_DISABLED'].includes(data.paymentRule)) {
      updates.paymentRule = data.paymentRule;
    }
    if (data.shortDescription !== undefined) updates.shortDescription = sanitizeInput(String(data.shortDescription).trim());
    if (data.fullDescription !== undefined) updates.fullDescription = sanitizeInput(String(data.fullDescription).trim());
    if (Array.isArray(data.images)) updates.images = sanitizeImages(data.images);
    if (data.servingInfo !== undefined) updates.servingInfo = sanitizeInput(String(data.servingInfo).trim());
    if (data.ingredients !== undefined) updates.ingredients = sanitizeInput(String(data.ingredients).trim());
    if (data.nutritionFacts !== undefined) updates.nutritionFacts = sanitizeInput(String(data.nutritionFacts).trim());
    if (data.allergenInfo !== undefined) updates.allergenInfo = sanitizeInput(String(data.allergenInfo).trim());
    if (data.usageInstructions !== undefined) updates.usageInstructions = sanitizeInput(String(data.usageInstructions).trim());
    if (data.storageInstructions !== undefined) updates.storageInstructions = sanitizeInput(String(data.storageInstructions).trim());
    if (data.status && ['published', 'draft', 'archived'].includes(data.status)) updates.status = data.status;
    if (data.badge !== undefined) {
      updates.badge = typeof data.badge === 'string' ? sanitizeInput(data.badge.trim().slice(0, 40)) : '';
    }
    if (data.featured !== undefined) updates.featured = Boolean(data.featured);
    if (data.visibility !== undefined) updates.visibility = Boolean(data.visibility);
    if (data.seoTitle !== undefined) updates.seoTitle = sanitizeInput(String(data.seoTitle).trim());
    if (data.seoDescription !== undefined) updates.seoDescription = sanitizeInput(String(data.seoDescription).trim());
    if (data.returnPolicy !== undefined) {
      try {
        updates.returnPolicy = validateAndBuildReturnPolicy(data.returnPolicy, existing.returnPolicy);
      } catch (policyErr) {
        return res.status(policyErr.statusCode || 400).json({ success: false, error: policyErr.message });
      }
    }

    updates.updatedAt = new Date().toISOString();

    const updatedProduct = await Product.findOneAndUpdate(
      { id: existing.id },
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();

    await syncProductsCache();
    addLog('INFO', 'PRODUCTS', `Updated product: ${updatedProduct.name} (${updatedProduct.sku}) by ${req.user.name}`);

    res.json({
      success: true,
      product: withProductDefaults(updatedProduct)
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Product update error', { error: err.message });
    if (err.code === 11000) {
      return res.status(400).json({ success: false, error: 'Duplicate SKU or slug conflict.' });
    }
    res.status(500).json({ success: false, error: 'Failed to update product.' });
  }
});

// POST /api/products/:id/duplicate (Duplicate Product - Admin)
router.post('/:id/duplicate', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const source = await Product.findOne({ $or: [{ id }, { slug: id }] }).lean();

    if (!source) {
      return res.status(404).json({ success: false, error: 'Product not found to duplicate.' });
    }

    const now = new Date().toISOString();
    const suffix = `${Date.now().toString().slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
    const duplicateId = `${source.slug || source.id}-copy-${suffix}`;
    const duplicateSku = `${source.sku || 'RK'}-COPY-${suffix.toUpperCase()}`;

    const { _id, __v, ...cleanSource } = source;
    const duplicatedProduct = {
      ...JSON.parse(JSON.stringify(cleanSource)),
      id: duplicateId,
      slug: duplicateId,
      name: `${source.name} (Copy)`,
      brand: normalizeBrand(cleanSource.brand),
      sku: duplicateSku,
      status: 'draft',
      returnPolicy: normalizeReturnPolicy(cleanSource.returnPolicy),
      createdAt: now,
      updatedAt: now
    };

    const created = withProductDefaults((await Product.create(duplicatedProduct)).toObject());
    await syncProductsCache();

    addLog('INFO', 'PRODUCTS', `Duplicated product: ${source.name} -> ${created.name} by ${req.user.name}`);

    res.status(201).json({
      success: true,
      product: created
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Product duplicate error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to duplicate product.' });
  }
});

// DELETE /api/products/:id (Delete Product - Admin)
router.delete('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Product.findOneAndDelete({ $or: [{ id }, { slug: id }] }).lean();

    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Product not found.' });
    }

    await syncProductsCache();
    addLog('INFO', 'PRODUCTS', `Deleted product: ${deleted.name} (${deleted.sku}) by ${req.user.name}`);

    res.json({
      success: true,
      deletedId: deleted.id,
      deletedName: deleted.name
    });
  } catch (err) {
    logEvent('ERROR', 'PRODUCTS', 'Product delete error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete product.' });
  }
});

// GET /api/products/:id/reviews (Public Product Reviews — bounded pagination, never exposes reviewer PII)
router.get('/:id/reviews', optionalAuthenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const product = await Product.findOne({ $or: [{ id }, { slug: id }] }).select('id slug status visibility').lean();
    const matchKeys = product
      ? [product.id, product.slug].filter(Boolean)
      : [id];

    const matchFilter = {
      productId: { $in: matchKeys },
      status: 'approved'
    };

    const [statsResult, reviews] = await Promise.all([
      Review.aggregate([
        { $match: matchFilter },
        {
          $group: {
            _id: null,
            totalCount: { $sum: 1 },
            avgRating: { $avg: '$rating' }
          }
        }
      ]),
      Review.find(matchFilter)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean()
    ]);

    const totalCount = statsResult[0]?.totalCount || 0;
    const avgRating = totalCount > 0
      ? Number((statsResult[0].avgRating || 0).toFixed(1))
      : 0;

    res.json({
      success: true,
      count: totalCount,
      totalCount,
      page: pageNum,
      limit: limitNum,
      totalPages: totalCount > 0 ? Math.ceil(totalCount / limitNum) : 0,
      averageRating: avgRating,
      reviews: reviews.map((r) => sanitizePublicReview(r, req.user?.id || null))
    });
  } catch (err) {
    logEvent('ERROR', 'REVIEWS', 'Review fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to load reviews.' });
  }
});

// POST /api/products/:id/reviews (Authenticated Customer Submit Review — 1 per user per product)
router.post('/:id/reviews', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, title, comment } = req.body || {};

    const product = await Product.findOne({
      $or: [{ id }, { slug: id }],
      status: 'published',
      visibility: { $ne: false }
    }).select('id slug').lean();
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found.' });
    }

    const rateNum = Number(rating);
    if (!Number.isInteger(rateNum) || rateNum < 1 || rateNum > 5) {
      return res.status(400).json({ success: false, error: 'Rating must be a whole number between 1 and 5 stars.' });
    }

    const cleanComment = sanitizeInput(typeof comment === 'string' ? comment.trim() : '');
    if (cleanComment.length < 5 || cleanComment.length > 2000) {
      return res.status(400).json({ success: false, error: 'Review comment must be between 5 and 2000 characters.' });
    }

    const cleanTitle = sanitizeInput(typeof title === 'string' ? title.trim().slice(0, 140) : '');

    const existingDuplicate = await Review.findOne({
      productId: { $in: [product.id, product.slug] },
      userId: req.user.id
    }).select('_id id').lean();

    if (existingDuplicate) {
      return res.status(409).json({
        success: false,
        error: 'You have already reviewed this product. You can edit or delete your existing review instead.'
      });
    }

    const isVerified = await checkVerifiedPurchase(req.user.id, product);
    const reviewStatus = isVerified ? 'approved' : 'pending';
    const reviewId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const newReview = {
      id: reviewId,
      productId: product.id,
      userId: req.user.id,
      userName: sanitizeInput(String(req.user.name || 'Customer').slice(0, 80)),
      userEmail: String(req.user.email || '').trim().toLowerCase(),
      rating: rateNum,
      title: cleanTitle,
      comment: cleanComment,
      isVerifiedPurchase: isVerified,
      status: reviewStatus,
      createdAt: new Date().toISOString()
    };

    const createdDoc = (await Review.create(newReview)).toObject();
    const publicReview = sanitizePublicReview(createdDoc, req.user.id);

    const db = getDb();
    db.reviews = [publicReview, ...(db.reviews || [])];
    saveDb(db);

    addLog('INFO', 'REVIEWS', `New review (${publicReview.id}) added for product ${product.id} (${rateNum} stars, verified=${isVerified}, status=${reviewStatus})`);

    res.status(201).json({
      success: true,
      message: isVerified
        ? 'Thank you! Your verified review has been published.'
        : 'Thank you! Your review has been submitted and is pending admin approval.',
      review: publicReview
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        error: 'You have already submitted a review for this product.'
      });
    }
    logEvent('ERROR', 'REVIEWS', 'Review submit error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to submit review.' });
  }
});

// PUT /api/products/reviews/:reviewId (Review Owner Edit Own Review)
router.put('/reviews/:reviewId', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { reviewId } = req.params;
    const { rating, title, comment } = req.body || {};

    const matchQuery = {
      $or: [
        { id: reviewId },
        ...(mongoose.Types.ObjectId.isValid(reviewId) ? [{ _id: reviewId }] : [])
      ]
    };

    const existing = await Review.findOne(matchQuery).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Review not found.' });
    }

    if (!existing.userId || existing.userId !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Unauthorized: You can only edit your own review.' });
    }

    const updates = {};
    if (rating !== undefined) {
      const rateNum = Number(rating);
      if (!Number.isInteger(rateNum) || rateNum < 1 || rateNum > 5) {
        return res.status(400).json({ success: false, error: 'Rating must be a whole number between 1 and 5 stars.' });
      }
      updates.rating = rateNum;
    }

    if (title !== undefined) {
      updates.title = sanitizeInput(String(title || '').trim().slice(0, 140));
    }

    if (comment !== undefined) {
      const cleanComment = sanitizeInput(typeof comment === 'string' ? comment.trim() : '');
      if (cleanComment.length < 5 || cleanComment.length > 2000) {
        return res.status(400).json({ success: false, error: 'Review comment must be between 5 and 2000 characters.' });
      }
      updates.comment = cleanComment;
    }

    const product = await Product.findOne({ $or: [{ id: existing.productId }, { slug: existing.productId }] }).select('id slug').lean();
    if (product) {
      updates.isVerifiedPurchase = await checkVerifiedPurchase(req.user.id, product);
    }

    const updated = await Review.findOneAndUpdate(
      { _id: existing._id, userId: req.user.id },
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Review not found.' });
    }

    const safeUpdated = sanitizePublicReview(updated, req.user.id);
    const db = getDb();
    db.reviews = (db.reviews || []).map((r) => (r.id === reviewId || String(r._id) === reviewId ? safeUpdated : r));
    saveDb(db);

    res.json({ success: true, review: safeUpdated });
  } catch (err) {
    logEvent('ERROR', 'REVIEWS', 'Review edit error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update review.' });
  }
});

// PUT /api/products/reviews/:reviewId/status (Admin Moderate Review)
router.put('/reviews/:reviewId/status', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { reviewId } = req.params;
    const { status } = req.body;

    if (!['approved', 'pending', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid review status.' });
    }

    const matchQuery = {
      $or: [
        { id: reviewId },
        ...(mongoose.Types.ObjectId.isValid(reviewId) ? [{ _id: reviewId }] : [])
      ]
    };

    const rev = await Review.findOneAndUpdate(
      matchQuery,
      { $set: { status } },
      { returnDocument: 'after' }
    ).lean();

    if (!rev) return res.status(404).json({ success: false, error: 'Review not found.' });

    const { userEmail: _omitEmail, userId, __v: _omitV, ...safeRev } = rev;
    safeRev.id = rev.id || String(rev._id);
    safeRev.hasAccount = Boolean(userId);

    const db = getDb();
    db.reviews = (db.reviews || []).map((r) => (r.id === reviewId || String(r._id) === reviewId ? { ...r, status } : r));
    saveDb(db);

    res.json({ success: true, review: safeRev });
  } catch (err) {
    logEvent('ERROR', 'REVIEWS', 'Review moderation error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to moderate review.' });
  }
});

// DELETE /api/products/reviews/:reviewId (Review Owner OR Client Admin Delete Review)
router.delete('/reviews/:reviewId', authenticateToken, async (req, res) => {
  try {
    const { reviewId } = req.params;
    const matchQuery = {
      $or: [
        { id: reviewId },
        ...(mongoose.Types.ObjectId.isValid(reviewId) ? [{ _id: reviewId }] : [])
      ]
    };

    const existing = await Review.findOne(matchQuery).lean();
    if (!existing) return res.status(404).json({ success: false, error: 'Review not found.' });

    const isAdmin = req.user.role === 'CLIENT_ADMIN' || req.user.role === 'SUPER_ADMIN';
    const isOwner = Boolean(existing.userId && existing.userId === req.user.id);
    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, error: 'Unauthorized: You cannot delete another customer review.' });
    }

    await Review.deleteOne({ _id: existing._id });

    const db = getDb();
    db.reviews = (db.reviews || []).filter((r) => r.id !== reviewId && String(r._id) !== String(existing._id));
    saveDb(db);

    res.json({ success: true, message: 'Review deleted.' });
  } catch (err) {
    logEvent('ERROR', 'REVIEWS', 'Review delete error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete review.' });
  }
});

export default router;
