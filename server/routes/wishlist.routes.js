import { Router } from 'express';
import { Wishlist, Product } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

// GET /api/wishlist (Customer Wishlist)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const dbWish = await Wishlist.findOne({ userId }).lean();
    const productIds = dbWish?.productIds || [];

    const items = productIds.length > 0
      ? await Product.find({
          id: { $in: productIds },
          status: 'published',
          visibility: { $ne: false }
        }).lean()
      : [];

    res.json({
      success: true,
      count: items.length,
      productIds,
      products: items
    });
  } catch (err) {
    logEvent('ERROR', 'WISHLIST', 'Wishlist fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve wishlist.' });
  }
});

// POST /api/wishlist/toggle (Toggle Item in Wishlist)
router.post('/toggle', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.body;

    if (!productId || typeof productId !== 'string') {
      return res.status(400).json({ success: false, error: 'Product ID is required.' });
    }

    const dbWish = await Wishlist.findOne({ userId }).lean();
    const set = new Set(Array.isArray(dbWish?.productIds) ? dbWish.productIds : []);
    let action = 'added';

    if (set.has(productId)) {
      set.delete(productId);
      action = 'removed';
    } else {
      set.add(productId);
      action = 'added';
    }

    const updatedIds = Array.from(set);
    await Wishlist.findOneAndUpdate(
      { userId },
      { $set: { userId, productIds: updatedIds } },
      { upsert: true }
    );

    res.json({
      success: true,
      action,
      productId,
      wishlistIds: updatedIds
    });
  } catch (err) {
    logEvent('ERROR', 'WISHLIST', 'Wishlist toggle error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update wishlist.' });
  }
});

export default router;
