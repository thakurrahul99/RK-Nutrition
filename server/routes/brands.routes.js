import { Router } from 'express';
import Brand, { normalizeBrandKey } from '../models/Brand.js';
import Product from '../models/Product.js';
import { authenticateToken, requireClientAdmin, optionalAuthenticateToken } from '../middleware/auth.js';
import { sanitizeInput, isSafeUrl } from '../utils/security.js';
import { addLog } from '../config/db.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const toSlug = (raw = '') =>
  String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// GET /api/brands (Public gets active brands; Admin gets all with product counts)
router.get('/', optionalAuthenticateToken, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'CLIENT_ADMIN' || req.user?.role === 'SUPER_ADMIN';
    const filter = isAdmin ? {} : { isActive: { $ne: false } };
    const brands = await Brand.find(filter).sort({ name: 1 }).lean();

    if (!isAdmin) {
      return res.json({
        success: true,
        brands: brands.map((b) => ({
          id: b.id,
          name: b.name,
          slug: b.slug,
          logo: b.logo || '',
          isActive: b.isActive !== false
        }))
      });
    }

    const products = await Product.find({}, { brand: 1, brandId: 1 }).lean();
    const enriched = brands.map((b) => {
      const productCount = products.filter(
        (p) => (p.brandId && p.brandId === b.id) || normalizeBrandKey(p.brand) === b.normalizedKey
      ).length;
      return {
        id: b.id,
        name: b.name,
        slug: b.slug,
        normalizedKey: b.normalizedKey,
        logo: b.logo || '',
        isActive: b.isActive !== false,
        productCount,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt
      };
    });

    res.json({ success: true, brands: enriched });
  } catch (err) {
    logEvent('ERROR', 'BRANDS', 'Failed to list brands', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve brands.' });
  }
});

// POST /api/brands (Admin - Create Brand)
router.post('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const rawName = req.body?.name;
    if (typeof rawName !== 'string' || !rawName.trim()) {
      return res.status(400).json({ success: false, error: 'Brand name is required.' });
    }
    const cleanName = sanitizeInput(rawName.trim().slice(0, 80));
    const normalizedKey = normalizeBrandKey(cleanName);
    if (!normalizedKey) {
      return res.status(400).json({ success: false, error: 'Brand name must contain letters or numbers.' });
    }

    const duplicate = await Brand.findOne({ normalizedKey }).lean();
    if (duplicate) {
      return res.status(409).json({
        success: false,
        error: `A brand matching "${duplicate.name}" already exists.`
      });
    }

    const rawLogo = typeof req.body?.logo === 'string' ? req.body.logo.trim() : '';
    if (rawLogo && !isSafeUrl(rawLogo)) {
      return res.status(400).json({ success: false, error: 'Invalid brand logo URL.' });
    }

    const slug = toSlug(req.body?.slug || cleanName) || `brand-${Date.now()}`;
    const id = `brd-${slug}`;
    const existingSlug = await Brand.findOne({ $or: [{ slug }, { id }] }).lean();
    if (existingSlug) {
      return res.status(409).json({ success: false, error: `Brand slug "${slug}" is already in use.` });
    }

    const created = (await Brand.create({
      id,
      name: cleanName,
      slug,
      normalizedKey,
      logo: rawLogo,
      isActive: req.body?.isActive !== false
    })).toObject();

    addLog('INFO', 'BRANDS', `Created brand: ${created.name} by ${req.user.name}`);
    res.status(201).json({ success: true, brand: { ...created, productCount: 0 } });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, error: 'Brand already exists.' });
    }
    logEvent('ERROR', 'BRANDS', 'Failed to create brand', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to create brand.' });
  }
});

// PUT /api/brands/:id (Admin - Update / Rename Brand & Cascade to Products)
router.put('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await Brand.findOne({ $or: [{ id }, { slug: id }] }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Brand not found.' });
    }

    const updates = {};
    let renamed = false;

    if (req.body?.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
        return res.status(400).json({ success: false, error: 'Brand name must be a non-empty string.' });
      }
      const cleanName = sanitizeInput(req.body.name.trim().slice(0, 80));
      const nextKey = normalizeBrandKey(cleanName);
      if (!nextKey) {
        return res.status(400).json({ success: false, error: 'Brand name must contain letters or numbers.' });
      }
      const duplicate = await Brand.findOne({ normalizedKey: nextKey, id: { $ne: existing.id } }).lean();
      if (duplicate) {
        return res.status(409).json({
          success: false,
          error: `Another brand matching "${duplicate.name}" already exists.`
        });
      }
      updates.name = cleanName;
      updates.normalizedKey = nextKey;
      renamed = cleanName !== existing.name;
    }

    if (req.body?.logo !== undefined) {
      const rawLogo = typeof req.body.logo === 'string' ? req.body.logo.trim() : '';
      if (rawLogo && !isSafeUrl(rawLogo)) {
        return res.status(400).json({ success: false, error: 'Invalid brand logo URL.' });
      }
      updates.logo = rawLogo;
    }

    if (req.body?.isActive !== undefined) {
      updates.isActive = Boolean(req.body.isActive);
    }

    const updated = await Brand.findOneAndUpdate(
      { id: existing.id },
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();

    let updatedProductsCount = 0;
    if (renamed) {
      const allProds = await Product.find({}, { _id: 1, brand: 1, brandId: 1 }).lean();
      const targetIds = allProds
        .filter((p) => (p.brandId && p.brandId === existing.id) || normalizeBrandKey(p.brand) === existing.normalizedKey)
        .map((p) => p._id);

      if (targetIds.length > 0) {
        const resUpd = await Product.updateMany(
          { _id: { $in: targetIds } },
          { $set: { brand: updated.name, brandId: updated.id } }
        );
        updatedProductsCount = resUpd.modifiedCount || 0;
      }
    }

    addLog('INFO', 'BRANDS', `Updated brand: ${existing.name} -> ${updated.name} (active=${updated.isActive}, productsUpdated=${updatedProductsCount}) by ${req.user.name}`);
    res.json({ success: true, brand: updated, updatedProductsCount });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, error: 'Brand name already exists.' });
    }
    logEvent('ERROR', 'BRANDS', 'Failed to update brand', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update brand.' });
  }
});

// DELETE /api/brands/:id (Admin - Blocked if any product uses this brand)
router.delete('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await Brand.findOne({ $or: [{ id }, { slug: id }] }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Brand not found.' });
    }

    const allProds = await Product.find({}, { brand: 1, brandId: 1 }).lean();
    const attachedCount = allProds.filter(
      (p) => (p.brandId && p.brandId === existing.id) || normalizeBrandKey(p.brand) === existing.normalizedKey
    ).length;

    if (attachedCount > 0) {
      return res.status(400).json({
        success: false,
        error: `Cannot delete "${existing.name}" because ${attachedCount} product(s) use it. Deactivate the brand instead.`
      });
    }

    await Brand.deleteOne({ id: existing.id });
    addLog('INFO', 'BRANDS', `Deleted brand: ${existing.name} by ${req.user.name}`);
    res.json({ success: true, deletedId: existing.id });
  } catch (err) {
    logEvent('ERROR', 'BRANDS', 'Failed to delete brand', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete brand.' });
  }
});

export default router;
