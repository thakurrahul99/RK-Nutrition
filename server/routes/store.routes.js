import { Router } from 'express';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, Inquiry, Newsletter, StoreSettings, Order, Product, Content } from '../config/db.js';
import { authenticateToken, requireClientAdmin } from '../middleware/auth.js';
import { apiMutationLimiter } from '../middleware/rateLimiter.js';
import { isValidEmail, sanitizeInput, isSafeUrl } from '../utils/security.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const ALLOWED_STORE_SETTINGS_FIELDS = [
  'storeName',
  'contactEmail',
  'supportEmail',
  'supportPhone',
  'secondaryPhone',
  'shippingFee',
  'freeShippingThreshold',
  'dispatchHours',
  'deliveryDays',
  'taxGstPercent',
  'taxPercent',
  'gstin',
  'fssaiLicense',
  'currency',
  'currencySymbol',
  'operatingHours',
  'businessHours',
  'warehouseAddress',
  'announcement'
];

const sanitizePublicSettings = (doc) => {
  if (!doc || typeof doc !== 'object') return {};
  const out = {};
  for (const field of ALLOWED_STORE_SETTINGS_FIELDS) {
    if (doc[field] !== undefined) out[field] = doc[field];
  }
  return out;
};

// GET /api/store/settings (Public or Admin — never includes gatewayConfig)
router.get('/settings', async (req, res) => {
  try {
    const db = getDb();
    let settings = sanitizePublicSettings(db.storeSettings);
    if (mongoose.connection.readyState === 1) {
      const doc = await StoreSettings.findOne().select('-gatewayConfig').lean();
      if (doc) {
        settings = { ...settings, ...sanitizePublicSettings(doc) };
        db.storeSettings = settings;
        saveDb(db);
      }
    }
    res.json({
      success: true,
      settings
    });
  } catch (err) {
    logEvent('ERROR', 'STORE', 'Failed to read store settings', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve store settings.' });
  }
});

// PUT /api/store/settings (Client Admin updates store settings — strictly allowlisted fields)
router.put('/settings', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const db = getDb();
    const rawBody = req.body || {};
    const updates = {};

    for (const key of ALLOWED_STORE_SETTINGS_FIELDS) {
      if (rawBody[key] !== undefined) {
        updates[key] = rawBody[key];
      }
    }

    if (updates.shippingFee !== undefined) {
      const n = Number(updates.shippingFee);
      if (!Number.isFinite(n) || n < 0) {
        return res.status(400).json({ success: false, error: 'Shipping fee must be a non-negative number.' });
      }
      updates.shippingFee = n;
    }

    if (updates.freeShippingThreshold !== undefined) {
      const n = Number(updates.freeShippingThreshold);
      if (!Number.isFinite(n) || n < 0) {
        return res.status(400).json({ success: false, error: 'Free shipping threshold must be a non-negative number.' });
      }
      updates.freeShippingThreshold = n;
    }

    if (updates.taxPercent !== undefined) {
      const n = Number(updates.taxPercent);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        return res.status(400).json({ success: false, error: 'GST percentage must be between 0 and 100.' });
      }
      updates.taxPercent = n;
      updates.taxGstPercent = n;
    }

    if (updates.taxGstPercent !== undefined) {
      const n = Number(updates.taxGstPercent);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        return res.status(400).json({ success: false, error: 'GST percentage must be between 0 and 100.' });
      }
      updates.taxGstPercent = n;
      updates.taxPercent = n;
    }

    if (updates.supportEmail !== undefined) {
      const cleanEmail = String(updates.supportEmail).trim().toLowerCase();
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'Please provide a valid support email address.' });
      }
      updates.supportEmail = cleanEmail;
      updates.contactEmail = cleanEmail;
    } else if (updates.contactEmail !== undefined) {
      const cleanEmail = String(updates.contactEmail).trim().toLowerCase();
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'Please provide a valid contact email address.' });
      }
      updates.contactEmail = cleanEmail;
      updates.supportEmail = cleanEmail;
    }

    if (updates.businessHours !== undefined) {
      updates.businessHours = sanitizeInput(String(updates.businessHours).trim());
      updates.operatingHours = updates.businessHours;
    } else if (updates.operatingHours !== undefined) {
      updates.operatingHours = sanitizeInput(String(updates.operatingHours).trim());
      updates.businessHours = updates.operatingHours;
    }

    if (updates.warehouseAddress !== undefined) {
      updates.warehouseAddress = sanitizeInput(String(updates.warehouseAddress).trim());
    }
    if (updates.supportPhone !== undefined) {
      updates.supportPhone = sanitizeInput(String(updates.supportPhone).trim());
    }
    if (updates.secondaryPhone !== undefined) {
      updates.secondaryPhone = sanitizeInput(String(updates.secondaryPhone).trim());
    }
    if (updates.gstin !== undefined) {
      updates.gstin = sanitizeInput(String(updates.gstin).trim().toUpperCase());
    }
    if (updates.fssaiLicense !== undefined) {
      updates.fssaiLicense = sanitizeInput(String(updates.fssaiLicense).trim());
    }
    if (updates.dispatchHours !== undefined) {
      updates.dispatchHours = sanitizeInput(String(updates.dispatchHours).trim());
    }
    if (updates.deliveryDays !== undefined) {
      updates.deliveryDays = sanitizeInput(String(updates.deliveryDays).trim());
    }

    if (updates.announcement && typeof updates.announcement === 'object') {
      const enabledFlag = Boolean(updates.announcement.enabled ?? updates.announcement.isActive);
      const candidateLink = String(updates.announcement.linkHref || updates.announcement.link || updates.announcement.ctaHref || '/products').trim();
      const safeLink = isSafeUrl(candidateLink) ? candidateLink : '/products';
      const ctaTextVal = sanitizeInput(String(updates.announcement.linkText || updates.announcement.ctaText || 'SHOP NOW'));
      updates.announcement = {
        ...(db.storeSettings?.announcement || {}),
        text: sanitizeInput(String(updates.announcement.text ?? db.storeSettings?.announcement?.text ?? '')),
        heading: sanitizeInput(String(updates.announcement.heading ?? db.storeSettings?.announcement?.heading ?? '')),
        enabled: enabledFlag,
        isActive: enabledFlag,
        link: safeLink,
        linkHref: safeLink,
        ctaHref: safeLink,
        ctaText: ctaTextVal,
        linkText: ctaTextVal
      };
    }

    const nextSettings = sanitizePublicSettings({
      ...db.storeSettings,
      ...updates
    });

    const updatedDoc = await StoreSettings.findOneAndUpdate(
      {},
      { $set: nextSettings },
      { returnDocument: 'after', upsert: true }
    ).lean();

    if (updates.announcement) {
      if (!db.content) db.content = {};
      if (!db.content.homepage) db.content.homepage = {};
      db.content.homepage.banner = {
        ...db.content.homepage.banner,
        ...updates.announcement
      };
      await Content.findOneAndUpdate(
        {},
        { $set: { 'homepage.banner': db.content.homepage.banner } },
        { upsert: true }
      );
    }

    if (
      updates.contactEmail !== undefined ||
      updates.supportPhone !== undefined ||
      updates.warehouseAddress !== undefined ||
      updates.operatingHours !== undefined
    ) {
      if (!db.content) db.content = {};
      if (!db.content.pages) db.content.pages = {};
      const nextContact = { ...(db.content.pages.contact || {}) };
      if (updates.contactEmail !== undefined) {
        nextContact.email = updates.contactEmail;
        nextContact.officialEmail = updates.contactEmail;
      }
      if (updates.supportPhone !== undefined) {
        nextContact.phone = updates.supportPhone;
        nextContact.supportPhone = updates.supportPhone;
      }
      if (updates.warehouseAddress !== undefined) {
        nextContact.address = updates.warehouseAddress;
      }
      if (updates.operatingHours !== undefined) {
        nextContact.businessHours = updates.operatingHours;
        nextContact.deskHours = updates.operatingHours;
      }
      db.content.pages.contact = nextContact;
      await Content.findOneAndUpdate(
        {},
        { $set: { 'pages.contact': nextContact } },
        { upsert: true }
      );
    }

    const sanitizedResponse = sanitizePublicSettings(updatedDoc || nextSettings);
    db.storeSettings = sanitizedResponse;
    saveDb(db);

    addLog('INFO', 'STORE', `Store operations settings updated by ${req.user.name}`);

    res.json({
      success: true,
      settings: sanitizedResponse
    });
  } catch (err) {
    logEvent('ERROR', 'STORE', 'Failed to update store settings', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update store settings.' });
  }
});

// GET /api/store/reports & /api/store/analytics (Sales & Inventory Analytics from fresh MongoDB)
const handleReports = async (req, res) => {
  try {
    const [orders, products] = await Promise.all([
      Order.find().lean(),
      Product.find().lean()
    ]);

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => {
      if (['PAID', 'PARTIALLY_REFUNDED'].includes(o.paymentStatus)) {
        const net = Math.max(0, (Number(o.total) || 0) - (Number(o.refundedAmount) || 0));
        return sum + net;
      }
      return sum;
    }, 0);
    const totalRefunded = orders.reduce((sum, o) => sum + (Number(o.refundedAmount) || 0), 0);
    const pendingOrders = orders.filter((o) => o.orderStatus === 'PENDING' || o.orderStatus === 'CONFIRMED').length;
    const completedOrders = orders.filter((o) => o.orderStatus === 'DELIVERED').length;

    const codOrders = orders.filter((o) => o.paymentMethod === 'COD').length;
    const prepaidOrders = orders.filter((o) => o.paymentMethod === 'UPI' || o.paymentMethod === 'CARD' || o.paymentMethod === 'RAZORPAY').length;

    const categorySales = { protein: 0, 'mass-gainer': 0, 'pre-workout': 0, creatine: 0 };
    for (const o of orders) {
      if (o.orderStatus === 'CANCELLED') continue;
      for (const it of o.items || []) {
        const p = products.find((prod) => prod.id === it.productId || prod.slug === it.productId);
        if (p && categorySales[p.category] !== undefined) {
          categorySales[p.category] += it.quantity || 1;
        }
      }
    }

    const lowStockProducts = products.filter(
      (p) => typeof p.stock === 'number' && p.stock <= (p.lowStockThreshold || 10)
    );

    res.json({
      success: true,
      reports: {
        totalOrders,
        totalRevenue,
        totalRefunded,
        pendingOrders,
        completedOrders,
        codOrders,
        prepaidOrders,
        categorySales,
        lowStockProducts: lowStockProducts.map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          stock: p.stock,
          threshold: p.lowStockThreshold
        }))
      }
    });
  } catch (err) {
    logEvent('ERROR', 'STORE', 'Reports generation failed', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to compute store reports.' });
  }
};

router.get('/reports', authenticateToken, requireClientAdmin, handleReports);
router.get('/analytics', authenticateToken, requireClientAdmin, handleReports);

// GET /api/store/inquiries (Client Admin lists customer messages)
router.get('/inquiries', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const inquiries = await Inquiry.find().sort({ createdAt: -1 }).lean();
    res.json({
      success: true,
      inquiries
    });
  } catch (err) {
    logEvent('ERROR', 'INQUIRIES', 'Failed to list inquiries', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve inquiries.' });
  }
});

const handleInquirySubmit = async (req, res) => {
  try {
    const { name, email, phone, subject, message } = req.body;

    if (!name || typeof name !== 'string' || !email || typeof email !== 'string' || !message || typeof message !== 'string') {
      return res.status(400).json({ success: false, error: 'Name, email, and message are required.' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const newInquiry = {
      id: `inq-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: sanitizeInput(name.trim()),
      email: email.trim().toLowerCase(),
      phone: phone ? String(phone).trim() : '',
      subject: sanitizeInput(subject?.trim() || 'Store Inquiry'),
      message: sanitizeInput(message.trim()),
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };

    await Inquiry.create(newInquiry);
    const db = getDb();
    db.inquiries = [newInquiry, ...(db.inquiries || [])];
    saveDb(db);

    addLog('INFO', 'INQUIRIES', `New contact inquiry received from ${newInquiry.name} (${newInquiry.email})`);

    res.status(201).json({
      success: true,
      message: 'Thank you for contacting RK Nutrition. Our support staff will respond within 24 to 48 business hours.',
      inquiry: newInquiry
    });
  } catch (err) {
    logEvent('ERROR', 'INQUIRIES', 'Inquiry submit error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to submit inquiry.' });
  }
};

router.post('/inquiries', apiMutationLimiter, handleInquirySubmit);
router.post('/contact', apiMutationLimiter, handleInquirySubmit);

// PUT /api/store/inquiries/:id (Client Admin resolves inquiry)
router.put('/inquiries/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const isResolved = String(status || '').toUpperCase() === 'RESOLVED';
    const nextStatus = isResolved ? 'RESOLVED' : 'PENDING';

    const updated = await Inquiry.findOneAndUpdate(
      { id },
      { $set: { status: nextStatus, updatedAt: new Date().toISOString() } },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Inquiry not found.' });
    }

    addLog('INFO', 'INQUIRIES', `Updated customer inquiry #${id} status to ${nextStatus} by ${req.user.name}`);

    res.json({
      success: true,
      inquiry: updated
    });
  } catch (err) {
    logEvent('ERROR', 'INQUIRIES', 'Inquiry update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update inquiry.' });
  }
});

// DELETE /api/store/inquiries/:id (Client Admin deletes inquiry)
router.delete('/inquiries/:id', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Inquiry.findOneAndDelete({ id }).lean();

    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Inquiry not found.' });
    }

    addLog('INFO', 'INQUIRIES', `Deleted customer inquiry #${deleted.id} by ${req.user.name}`);

    res.json({
      success: true,
      message: 'Inquiry deleted successfully.'
    });
  } catch (err) {
    logEvent('ERROR', 'INQUIRIES', 'Inquiry delete error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to delete inquiry.' });
  }
});

// POST /api/store/newsletter (Public newsletter subscription with rate limit)
router.post('/newsletter', apiMutationLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const exists = await Newsletter.exists({ email: cleanEmail });
    if (!exists) {
      await Newsletter.create({ email: cleanEmail });
      addLog('INFO', 'NEWSLETTER', `New newsletter subscriber: ${cleanEmail}`);
    }

    res.json({
      success: true,
      message: 'You have been subscribed to RK Nutrition official product updates and announcements.'
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.json({
        success: true,
        message: 'You have been subscribed to RK Nutrition official product updates and announcements.'
      });
    }
    logEvent('ERROR', 'NEWSLETTER', 'Newsletter subscription error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to subscribe.' });
  }
});

export default router;
