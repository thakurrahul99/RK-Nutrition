import { Router } from 'express';
import { getDb, saveDb, addLog, Category, Product } from '../config/db.js';
import { authenticateToken, requireClientAdmin } from '../middleware/auth.js';
import { sanitizeInput, isSafeUrl } from '../utils/security.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const generateSlug = (text) => {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

const syncCategoriesCache = async () => {
  try {
    const all = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();
    const db = getDb();
    db.categories = all;
    saveDb(db);
  } catch {
    // Non-fatal
  }
};

// GET /api/categories (Public Storefront)
router.get('/', async (req, res) => {
  try {
    const { search } = req.query;
    const [allCategories, allProducts] = await Promise.all([
      Category.find({ isActive: { $ne: false } }).sort({ displayOrder: 1, name: 1 }).lean(),
      Product.find({ status: 'published', visibility: { $ne: false } }).select('category categoryId').lean()
    ]);

    let categories = allCategories.filter(
      (c) =>
        !c.id?.startsWith('cat-test-') &&
        !c.slug?.startsWith('test-cat-') &&
        !c.slug?.includes('test-cat') &&
        c.name?.toLowerCase() !== 'specialty creatine'
    );

    if (search) {
      const q = String(search).trim().toLowerCase();
      categories = categories.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q)
      );
    }

    const enriched = categories.map((cat) => {
      const productCount = allProducts.filter(
        (p) =>
          p.category?.toLowerCase() === cat.slug.toLowerCase() ||
          p.category?.toLowerCase() === cat.id.toLowerCase() ||
          p.categoryId === cat.id
      ).length;

      let image = cat.image || '';
      if (!image || image.includes('/images/products/')) {
        image = `/images/category-${cat.slug}.webp`;
      }

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description || '',
        tagline: cat.tagline || '',
        image,
        displayOrder: cat.displayOrder || 1,
        productCount
      };
    });

    res.json({
      success: true,
      count: enriched.length,
      categories: enriched
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Categories fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve categories.' });
  }
});

// GET /api/categories/admin (Client Admin - All categories with full metrics)
router.get('/admin', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { search } = req.query;
    const [allCategories, allProducts] = await Promise.all([
      Category.find().sort({ displayOrder: 1, name: 1 }).lean(),
      Product.find().select('category categoryId status visibility').lean()
    ]);

    let categories = allCategories;
    if (search) {
      const q = String(search).trim().toLowerCase();
      categories = categories.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q)
      );
    }

    const enriched = categories.map((cat) => {
      const assignedProducts = allProducts.filter(
        (p) =>
          p.category?.toLowerCase() === cat.slug.toLowerCase() ||
          p.category?.toLowerCase() === cat.id.toLowerCase() ||
          p.categoryId === cat.id
      );

      const publishedCount = assignedProducts.filter(
        (p) => p.status === 'published' && p.visibility !== false
      ).length;

      return {
        ...cat,
        productCount: assignedProducts.length,
        publishedProductCount: publishedCount
      };
    });

    res.json({
      success: true,
      count: enriched.length,
      categories: enriched
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Admin categories fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve admin categories.' });
  }
});

// PUT /api/categories/reorder (Client Admin - Batch update display order)
router.put('/reorder', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { orderedIds } = req.body;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ success: false, error: 'orderedIds array is required.' });
    }

    const now = new Date().toISOString();
    const bulkOps = orderedIds.map((id, index) => ({
      updateOne: {
        filter: { id: String(id) },
        update: { $set: { displayOrder: index + 1, updatedAt: now } }
      }
    }));

    if (bulkOps.length > 0) {
      await Category.bulkWrite(bulkOps);
    }

    await syncCategoriesCache();
    const updatedList = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();
    addLog('INFO', 'CATEGORIES', `Category display order updated by ${req.user.name}`);

    res.json({
      success: true,
      message: 'Categories reordered successfully.',
      categories: updatedList
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Reorder categories error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to reorder categories.' });
  }
});

// GET /api/categories/:idOrSlug (Single Category)
router.get('/:idOrSlug', async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const q = String(idOrSlug).trim().toLowerCase();

    const category = await Category.findOne({
      $or: [{ id: q }, { slug: q }],
      isActive: { $ne: false }
    }).lean();

    if (!category) {
      return res.status(404).json({ success: false, error: 'Category not found.' });
    }

    const productCount = await Product.countDocuments({
      status: 'published',
      visibility: { $ne: false },
      $or: [
        { category: category.slug.toLowerCase() },
        { category: category.id.toLowerCase() },
        { categoryId: category.id }
      ]
    });

    res.json({
      success: true,
      category: {
        ...category,
        productCount
      }
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Single category fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve category.' });
  }
});

// POST /api/categories (Client Admin - Create new category)
router.post('/', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { name, slug, description, tagline, image, isActive, displayOrder } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Category name must be at least 2 characters long.'
      });
    }

    const cleanName = sanitizeInput(name.trim());
    const finalSlug = slug && String(slug).trim() ? generateSlug(slug) : generateSlug(cleanName);
    if (!finalSlug) {
      return res.status(400).json({
        success: false,
        error: 'Valid category slug could not be generated from the name.'
      });
    }

    const existingConflict = await Category.findOne({
      $or: [
        { slug: finalSlug },
        { name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
      ]
    }).lean();

    if (existingConflict) {
      return res.status(400).json({
        success: false,
        error: existingConflict.slug === finalSlug
          ? `Category slug "${finalSlug}" is already in use.`
          : `A category named "${cleanName}" already exists.`
      });
    }

    let order = Number(displayOrder);
    if (!Number.isFinite(order) || order <= 0) {
      const maxCat = await Category.findOne().sort({ displayOrder: -1 }).select('displayOrder').lean();
      order = (maxCat?.displayOrder || 0) + 1;
    }

    const safeImg = image && isSafeUrl(image) ? image.trim() : '';
    const now = new Date().toISOString();
    const newCategory = {
      id: `cat-${finalSlug}`,
      name: cleanName,
      slug: finalSlug,
      description: sanitizeInput(String(description || '').trim()),
      tagline: sanitizeInput(String(tagline || '').trim()),
      image: safeImg,
      isActive: isActive !== false,
      displayOrder: order,
      createdAt: now,
      updatedAt: now
    };

    const created = (await Category.create(newCategory)).toObject();
    await syncCategoriesCache();
    addLog('INFO', 'CATEGORIES', `Category created: "${created.name}" (${created.slug}) by ${req.user.name}`);

    res.status(201).json({
      success: true,
      category: created
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ success: false, error: 'Category slug or ID already exists.' });
    }
    logEvent('ERROR', 'CATEGORIES', 'Create category error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to create category.' });
  }
});

// PUT /api/categories/:id (Client Admin - Update category & cascade slug to MongoDB products)
router.put('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, slug, description, tagline, image, isActive, displayOrder } = req.body;

    const existing = await Category.findOne({ $or: [{ id }, { slug: id }] }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Category not found.' });
    }

    const oldSlug = existing.slug;
    const updates = {};

    if (name !== undefined) {
      const cleanName = sanitizeInput(String(name).trim());
      if (cleanName.length < 2) {
        return res.status(400).json({ success: false, error: 'Category name must be at least 2 characters.' });
      }
      const nameConflict = await Category.findOne({
        id: { $ne: existing.id },
        name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      }).lean();
      if (nameConflict) {
        return res.status(400).json({ success: false, error: `Another category named "${cleanName}" already exists.` });
      }
      updates.name = cleanName;
    }

    if (slug !== undefined && String(slug).trim() && String(slug).trim().toLowerCase() !== oldSlug.toLowerCase()) {
      const newSlug = generateSlug(slug);
      const slugConflict = await Category.findOne({ id: { $ne: existing.id }, slug: newSlug }).lean();
      if (slugConflict) {
        return res.status(400).json({ success: false, error: `Category slug "${newSlug}" is already in use by another category.` });
      }
      updates.slug = newSlug;

      // Cascade category slug change to MongoDB products
      const cascadeRes = await Product.updateMany(
        { $or: [{ category: oldSlug.toLowerCase() }, { category: existing.id }] },
        { $set: { category: newSlug, updatedAt: new Date().toISOString() } }
      );
      if (cascadeRes.modifiedCount > 0) {
        addLog('INFO', 'CATEGORIES', `Updated ${cascadeRes.modifiedCount} products from category "${oldSlug}" to "${newSlug}"`);
      }
    }

    if (description !== undefined) updates.description = sanitizeInput(String(description).trim());
    if (tagline !== undefined) updates.tagline = sanitizeInput(String(tagline).trim());
    if (image !== undefined) updates.image = image && isSafeUrl(image) ? String(image).trim() : '';
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) {
      updates.displayOrder = Number(displayOrder);
    }
    updates.updatedAt = new Date().toISOString();

    const updated = await Category.findOneAndUpdate(
      { id: existing.id },
      { $set: updates },
      { returnDocument: 'after' }
    ).lean();

    await syncCategoriesCache();
    addLog('INFO', 'CATEGORIES', `Category updated: "${updated.name}" by ${req.user.name}`);

    res.json({
      success: true,
      category: updated
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Update category error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update category.' });
  }
});

// DELETE /api/categories/:id (Client Admin - Delete category with safety check)
router.delete('/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const categoryToDelete = await Category.findOne({ $or: [{ id }, { slug: id }] }).lean();

    if (!categoryToDelete) {
      return res.status(404).json({ success: false, error: 'Category not found.' });
    }

    const assignedProducts = await Product.find({
      $or: [
        { category: categoryToDelete.slug.toLowerCase() },
        { category: categoryToDelete.id.toLowerCase() },
        { categoryId: categoryToDelete.id }
      ]
    })
      .select('id name sku')
      .lean();

    if (assignedProducts.length > 0) {
      return res.status(400).json({
        success: false,
        error: `Cannot delete category "${categoryToDelete.name}". It is currently assigned to ${assignedProducts.length} product(s). Please reassign or delete these products first.`,
        assignedCount: assignedProducts.length,
        assignedProducts
      });
    }

    await Category.deleteOne({ id: categoryToDelete.id });
    const remaining = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();
    if (remaining.length > 0) {
      await Category.bulkWrite(
        remaining.map((cat, idx) => ({
          updateOne: { filter: { id: cat.id }, update: { $set: { displayOrder: idx + 1 } } }
        }))
      );
    }

    await syncCategoriesCache();
    addLog('INFO', 'CATEGORIES', `Category deleted: "${categoryToDelete.name}" (${categoryToDelete.slug}) by ${req.user.name}`);

    res.json({
      success: true,
      message: `Category "${categoryToDelete.name}" deleted successfully.`,
      deletedCategory: categoryToDelete
    });
  } catch (err) {
    logEvent('ERROR', 'CATEGORIES', 'Delete category error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete category.' });
  }
});

export default router;
