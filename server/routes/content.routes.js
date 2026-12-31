import { Router } from 'express';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, Content, StoreSettings, AuditLog } from '../config/db.js';
import { authenticateToken, requireSuperAdmin, requireClientAdmin, optionalAuthenticateToken } from '../middleware/auth.js';
import { isSafeUrl, sanitizeInput } from '../utils/security.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const sanitizeContentResponse = (contentDoc, { isSuperAdmin = false } = {}) => {
  if (!contentDoc || typeof contentDoc !== 'object') return contentDoc;
  const copy = JSON.parse(JSON.stringify(contentDoc));
  if (copy.advanced && typeof copy.advanced === 'object') {
    if (!isSuperAdmin) {
      // Never expose server SMTP details to public visitors or non-super-admins
      delete copy.advanced.smtp;
    } else if (copy.advanced.smtp && typeof copy.advanced.smtp === 'object') {
      const { pass: _omitPass, ...safeSmtp } = copy.advanced.smtp;
      copy.advanced.smtp = safeSmtp;
    }
  }
  return copy;
};

const sanitizeStringMap = (obj, allowedKeys = null) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (allowedKeys && !allowedKeys.includes(k)) continue;
    if (typeof v === 'string') out[k] = sanitizeInput(v);
    else if (typeof v === 'boolean' || typeof v === 'number') out[k] = v;
  }
  return out;
};

const syncContentToMongo = async (db) => {
  if (mongoose.connection.readyState === 1) {
    const { _id, __v, ...cleanContent } = db.content || {};
    await Content.findOneAndUpdate({}, { $set: cleanContent }, { upsert: true });
  }
};

// GET /api/content (Public read — excludes sensitive server SMTP settings)
router.get('/', optionalAuthenticateToken, async (req, res) => {
  try {
    const db = getDb();
    let content = db.content;
    if (mongoose.connection.readyState === 1) {
      const doc = await Content.findOne().lean();
      if (doc) {
        content = doc;
        db.content = doc;
        saveDb(db);
      }
    }
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
    res.json({
      success: true,
      content: sanitizeContentResponse(content, { isSuperAdmin })
    });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Content fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve content.' });
  }
});

// PUT /api/content/homepage (SUPER_ADMIN ONLY)
router.put('/homepage', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    const { hero, sectionOrder, sectionVisibility, banner } = req.body;

    if (!db.content) db.content = {};
    if (!db.content.homepage) db.content.homepage = {};

    if (hero) {
      const h1 = hero.headingLine1 ?? hero.headlineWhite ?? db.content.homepage.hero?.headingLine1;
      const h2 = hero.headingLine2 ?? hero.headlineRed ?? db.content.homepage.hero?.headingLine2;
      const pHrefRaw = hero.primaryCtaHref ?? hero.primaryCtaLink ?? db.content.homepage.hero?.primaryCtaHref ?? '/products';
      const sHrefRaw = hero.secondaryCtaHref ?? hero.secondaryCtaLink ?? db.content.homepage.hero?.secondaryCtaHref ?? '/categories';
      const safePrimaryHref = isSafeUrl(String(pHrefRaw)) ? String(pHrefRaw).trim() : '/products';
      const safeSecondaryHref = isSafeUrl(String(sHrefRaw)) ? String(sHrefRaw).trim() : '/categories';

      db.content.homepage.hero = {
        ...db.content.homepage.hero,
        ...hero,
        ...(h1 !== undefined ? { headingLine1: h1, headlineWhite: h1 } : {}),
        ...(h2 !== undefined ? { headingLine2: h2, headlineRed: h2 } : {}),
        primaryCtaHref: safePrimaryHref,
        primaryCtaLink: safePrimaryHref,
        secondaryCtaHref: safeSecondaryHref,
        secondaryCtaLink: safeSecondaryHref
      };
    }
    if (Array.isArray(sectionOrder)) db.content.homepage.sectionOrder = sectionOrder;
    if (sectionVisibility) db.content.homepage.sectionVisibility = { ...db.content.homepage.sectionVisibility, ...sectionVisibility };
    if (banner) {
      const nextEnabled = Boolean(banner.enabled ?? banner.isActive);
      const rawHref = String(banner.ctaHref || banner.linkHref || banner.link || db.content.homepage.banner?.ctaHref || '/products').trim();
      const safeHref = isSafeUrl(rawHref) ? rawHref : '/products';
      const ctaLabel = String(banner.ctaText || banner.linkText || db.content.homepage.banner?.ctaText || 'SHOP NOW').trim();

      db.content.homepage.banner = {
        ...db.content.homepage.banner,
        ...banner,
        enabled: nextEnabled,
        isActive: nextEnabled,
        ctaHref: safeHref,
        linkHref: safeHref,
        link: safeHref,
        ctaText: ctaLabel,
        linkText: ctaLabel
      };
      if (!db.storeSettings) db.storeSettings = {};
      db.storeSettings.announcement = {
        ...db.storeSettings.announcement,
        ...db.content.homepage.banner
      };
      if (mongoose.connection.readyState === 1) {
        await StoreSettings.findOneAndUpdate(
          {},
          { $set: { announcement: db.storeSettings.announcement } },
          { upsert: true }
        );
      }
    }

    await syncContentToMongo(db);
    saveDb(db);
    addLog('INFO', 'CONTENT', `Homepage composition updated by Super Admin (${req.user.name})`);

    res.json({ success: true, homepage: db.content.homepage });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Homepage update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update homepage content.' });
  }
});

// PUT /api/content/announcement (Client Admin or Super Admin)
router.put('/announcement', authenticateToken, requireClientAdmin, async (req, res) => {
  try {
    const db = getDb();
    const banner = req.body || {};

    if (!db.content) db.content = {};
    if (!db.content.homepage) db.content.homepage = {};
    const nextEnabled = Boolean(banner.enabled ?? banner.isActive);
    const candidateHref = String(banner.ctaHref || banner.linkHref || db.content.homepage.banner?.ctaHref || '/products').trim();
    const safeHref = isSafeUrl(candidateHref) ? candidateHref : '/products';

    db.content.homepage.banner = {
      ...db.content.homepage.banner,
      ...banner,
      ctaHref: safeHref,
      linkHref: safeHref,
      enabled: nextEnabled,
      isActive: nextEnabled
    };

    if (!db.storeSettings) db.storeSettings = {};
    db.storeSettings.announcement = {
      ...db.content.homepage.banner
    };

    await syncContentToMongo(db);
    await StoreSettings.findOneAndUpdate({}, { $set: { announcement: db.storeSettings.announcement } }, { upsert: true });
    saveDb(db);
    addLog('INFO', 'STORE', `Announcement banner updated by ${req.user.name}`);

    res.json({ success: true, banner: db.content.homepage.banner });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Announcement update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update announcement banner.' });
  }
});

// PUT /api/content/pages (SUPER_ADMIN ONLY)
router.put('/pages', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    const { about, contact, faq, shippingPolicy, returnPolicy, privacyPolicy, termsOfService } = req.body;

    if (!db.content) db.content = {};
    if (!db.content.pages) db.content.pages = {};

    if (about) db.content.pages.about = { ...db.content.pages.about, ...about };
    if (contact) {
      const mergedContact = { ...db.content.pages.contact, ...contact };
      if (contact.officialEmail && !contact.email) mergedContact.email = contact.officialEmail;
      if (contact.email && !contact.officialEmail) mergedContact.officialEmail = contact.email;
      if (contact.supportPhone && !contact.phone) mergedContact.phone = contact.supportPhone;
      if (contact.phone && !contact.supportPhone) mergedContact.supportPhone = contact.phone;
      if (contact.deskHours && !contact.businessHours) mergedContact.businessHours = contact.deskHours;
      if (contact.businessHours && !contact.deskHours) mergedContact.deskHours = contact.businessHours;
      db.content.pages.contact = mergedContact;

      if (!db.storeSettings) db.storeSettings = {};
      const settingsSync = {};
      if (mergedContact.email) {
        settingsSync.contactEmail = mergedContact.email;
        settingsSync.supportEmail = mergedContact.email;
      }
      if (mergedContact.phone) settingsSync.supportPhone = mergedContact.phone;
      if (mergedContact.address) settingsSync.warehouseAddress = mergedContact.address;
      if (mergedContact.businessHours) {
        settingsSync.operatingHours = mergedContact.businessHours;
        settingsSync.businessHours = mergedContact.businessHours;
      }
      if (Object.keys(settingsSync).length > 0) {
        db.storeSettings = { ...db.storeSettings, ...settingsSync };
        if (mongoose.connection.readyState === 1) {
          await StoreSettings.findOneAndUpdate({}, { $set: settingsSync }, { upsert: true });
        }
      }
    }
    if (Array.isArray(faq)) db.content.pages.faq = faq;
    if (shippingPolicy) db.content.pages.shippingPolicy = { ...db.content.pages.shippingPolicy, ...shippingPolicy };
    if (returnPolicy) db.content.pages.returnPolicy = { ...db.content.pages.returnPolicy, ...returnPolicy };
    if (privacyPolicy) db.content.pages.privacyPolicy = { ...db.content.pages.privacyPolicy, ...privacyPolicy };
    if (termsOfService) db.content.pages.termsOfService = { ...db.content.pages.termsOfService, ...termsOfService };

    await syncContentToMongo(db);
    saveDb(db);
    addLog('INFO', 'CONTENT', `Informational pages updated by Super Admin (${req.user.name})`);

    res.json({ success: true, pages: db.content.pages });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Pages update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update informational pages.' });
  }
});

// PUT /api/content/branding (SUPER_ADMIN ONLY)
router.put('/branding', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    const updates = req.body || {};
    const mergedColors = { ...(db.content?.branding?.colors || {}), ...(updates.colors || {}) };
    if (updates.colors?.primaryBlack && !updates.colors?.black) mergedColors.black = updates.colors.primaryBlack;
    if (updates.colors?.black && !updates.colors?.primaryBlack) mergedColors.primaryBlack = updates.colors.black;
    if (updates.colors?.accentRed && !updates.colors?.boldRed) mergedColors.boldRed = updates.colors.accentRed;
    if (updates.colors?.boldRed && !updates.colors?.accentRed) mergedColors.accentRed = updates.colors.boldRed;

    if (!db.content) db.content = {};
    db.content.branding = {
      ...db.content.branding,
      ...updates,
      ...(updates.typography?.headingFont ? { headingFont: updates.typography.headingFont } : {}),
      ...(updates.typography?.bodyFont ? { bodyFont: updates.typography.bodyFont } : {}),
      ...(updates.typography?.monoFont ? { monoFont: updates.typography.monoFont } : {}),
      colors: mergedColors
    };

    await syncContentToMongo(db);
    saveDb(db);
    addLog('INFO', 'BRANDING', `Visual identity palette & typography updated by Super Admin (${req.user.name})`);

    res.json({ success: true, branding: db.content.branding });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Branding update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update branding.' });
  }
});

// PUT /api/content/navigation (SUPER_ADMIN ONLY)
router.put('/navigation', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    const { headerLinks, footerLinks, socialLinks } = req.body;

    if (!db.content) db.content = {};
    if (!db.content.navigation) db.content.navigation = {};

    const sanitizeLinkList = (list) =>
      list.map((item) => ({
        ...item,
        path: item?.path && isSafeUrl(String(item.path)) ? String(item.path).trim() : '/'
      }));

    if (Array.isArray(headerLinks)) db.content.navigation.headerLinks = sanitizeLinkList(headerLinks);
    if (Array.isArray(footerLinks)) db.content.navigation.footerLinks = sanitizeLinkList(footerLinks);
    if (socialLinks && typeof socialLinks === 'object') {
      const safeSocial = { ...db.content.navigation.socialLinks };
      for (const [k, v] of Object.entries(socialLinks)) {
        if (!v || isSafeUrl(String(v))) safeSocial[k] = v;
      }
      db.content.navigation.socialLinks = safeSocial;
    }

    await syncContentToMongo(db);
    saveDb(db);
    addLog('INFO', 'NAVIGATION', `Header & footer navigation updated by Super Admin (${req.user.name})`);

    res.json({ success: true, navigation: db.content.navigation });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Navigation update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update navigation.' });
  }
});

// PUT /api/content/advanced (SUPER_ADMIN ONLY: Maintenance mode, analytics, SMTP, SEO)
router.put('/advanced', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    const { analytics, smtp, maintenanceMode, maintenanceMessage, seo } = req.body;

    if (!db.content) db.content = {};
    if (!db.content.advanced) db.content.advanced = {};

    if (seo && typeof seo === 'object') {
      const safeSeo = sanitizeStringMap(seo, ['siteTitle', 'metaDescription', 'canonicalUrl', 'ogTitle', 'ogDescription', 'ogImage']);
      if (safeSeo.canonicalUrl && !isSafeUrl(safeSeo.canonicalUrl)) delete safeSeo.canonicalUrl;
      if (safeSeo.ogImage && !isSafeUrl(safeSeo.ogImage)) delete safeSeo.ogImage;
      db.content.advanced.seo = { ...(db.content.advanced.seo || {}), ...safeSeo };
    }
    if (analytics && typeof analytics === 'object') {
      db.content.advanced.analytics = {
        ...(db.content.advanced.analytics || {}),
        ...sanitizeStringMap(analytics, ['googleAnalyticsId', 'metaPixelId', 'enabled'])
      };
    }
    if (smtp && typeof smtp === 'object') {
      // Allow only non-secret SMTP metadata; secrets live in server env vars
      db.content.advanced.smtp = {
        ...(db.content.advanced.smtp || {}),
        ...sanitizeStringMap(smtp, ['host', 'port', 'user', 'senderEmail', 'fromEmail'])
      };
      delete db.content.advanced.smtp.pass;
    }
    if (maintenanceMode !== undefined) db.content.advanced.maintenanceMode = Boolean(maintenanceMode);
    if (maintenanceMessage !== undefined) db.content.advanced.maintenanceMessage = sanitizeInput(String(maintenanceMessage).trim());

    await syncContentToMongo(db);
    saveDb(db);
    addLog('WARN', 'CONFIG', `Advanced configuration & SEO metadata updated by Super Admin (${req.user.name})`);

    res.json({ success: true, advanced: sanitizeContentResponse(db.content, { isSuperAdmin: true }).advanced });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Advanced config update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update advanced settings.' });
  }
});

// GET /api/super-admin/logs & /api/content/logs (SUPER_ADMIN ONLY)
router.get('/logs', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    let logs = (db.logs || []).map(({ userEmail: _omitEmail, ...safeLog }) => safeLog);
    if (mongoose.connection.readyState === 1) {
      const mongoLogs = await AuditLog.find().sort({ createdAt: -1 }).limit(200).lean();
      if (Array.isArray(mongoLogs) && mongoLogs.length > 0) {
        logs = mongoLogs.map((l) => ({
          id: l._id?.toString() || l.id,
          timestamp: l.createdAt || l.timestamp,
          level: l.level,
          module: l.module,
          category: l.module,
          message: l.message,
          userId: l.userId || null
        }));
      }
    }
    res.json({
      success: true,
      logs
    });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Logs fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to retrieve audit logs.' });
  }
});

// GET /api/content/backup (SUPER_ADMIN ONLY: Redacted Database JSON Export)
router.get('/backup', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    addLog('INFO', 'BACKUP', `Database backup snapshot generated by Super Admin (${req.user.name})`);

    const { Product, Brand } = await import('../config/db.js');
    const [authoritativeProducts, authoritativeBrands] = mongoose.connection.readyState === 1
      ? await Promise.all([
          Product.find().select('+privateProcurement').lean(),
          Brand.find().lean()
        ])
      : [db.products || [], db.brands || []];

    const sanitizedUsers = (db.users || []).map((u) => {
      const { passwordHash: _ph, resetPasswordToken: _rt, resetPasswordExpires: _re, ...safeUser } = u;
      return safeUser;
    });

    const sanitizedReviews = (db.reviews || []).map(({ userEmail: _ue, ...safeRev }) => safeRev);

    const sanitizedGateway = db.gatewayConfig
      ? {
          ...db.gatewayConfig,
          keySecret: db.gatewayConfig.keySecret ? '[REDACTED]' : '',
          webhookSecret: db.gatewayConfig.webhookSecret ? '[REDACTED]' : ''
        }
      : undefined;

    res.json({
      success: true,
      database: {
        ...db,
        products: authoritativeProducts,
        brands: authoritativeBrands,
        users: sanitizedUsers,
        reviews: sanitizedReviews,
        content: sanitizeContentResponse(db.content, { isSuperAdmin: true }),
        ...(sanitizedGateway ? { gatewayConfig: sanitizedGateway } : {})
      }
    });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Database backup error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to generate database backup.' });
  }
});

const ALLOWED_RESTORE_STORE_SETTINGS_FIELDS = [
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

// POST /api/content/restore (SUPER_ADMIN ONLY: Restore Content & Catalog Snapshot Safely Without Overwriting Auth/Payments/Orders)
router.post('/restore', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { database } = req.body;
    if (!database || typeof database !== 'object' || !Array.isArray(database.products)) {
      return res.status(400).json({ success: false, error: 'Invalid database backup structure. Products array is required.' });
    }
    if (database.categories !== undefined && !Array.isArray(database.categories)) {
      return res.status(400).json({ success: false, error: 'Invalid database backup structure. Categories must be an array.' });
    }
    if (database.coupons !== undefined && !Array.isArray(database.coupons)) {
      return res.status(400).json({ success: false, error: 'Invalid database backup structure. Coupons must be an array.' });
    }
    if (database.brands !== undefined && !Array.isArray(database.brands)) {
      return res.status(400).json({ success: false, error: 'Invalid database backup structure. Brands must be an array.' });
    }

    const { Product, Category, Coupon, Brand } = await import('../config/db.js');
    const summary = {
      products: { inserted: 0, updated: 0, skipped: 0 },
      categories: { inserted: 0, updated: 0, skipped: 0 },
      brands: { inserted: 0, updated: 0, skipped: 0 },
      coupons: { inserted: 0, updated: 0, skipped: 0 },
      contentRestored: false,
      storeSettingsRestored: false
    };

    const currentDb = getDb();

    // 0. Restore Brands if included in backup (older backups without brands leave existing brands intact)
    if (Array.isArray(database.brands) && mongoose.connection.readyState === 1) {
      for (const rawBrand of database.brands) {
        if (!rawBrand || typeof rawBrand !== 'object' || !rawBrand.name || !rawBrand.slug) {
          summary.brands.skipped += 1;
          continue;
        }
        const slug = String(rawBrand.slug).trim().toLowerCase();
        const brandId = String(rawBrand.id || `brd-${slug}`).trim();
        const normalizedKey = String(rawBrand.normalizedKey || rawBrand.name)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        if (!normalizedKey) {
          summary.brands.skipped += 1;
          continue;
        }
        const { _id: _omitId, __v: _omitV, ...safeBrand } = rawBrand;
        const existing = await Brand.findOne({
          $or: [{ id: brandId }, { slug }, { normalizedKey }]
        }).select('_id').lean();
        await Brand.findOneAndUpdate(
          existing ? { _id: existing._id } : { normalizedKey },
          {
            $set: {
              ...safeBrand,
              id: brandId,
              slug,
              normalizedKey
            }
          },
          { upsert: true }
        );
        if (existing) summary.brands.updated += 1;
        else summary.brands.inserted += 1;
      }
      currentDb.brands = await Brand.find().lean();
    }

    // 1. Restore Categories (upsert by slug/id, never duplicate)
    if (Array.isArray(database.categories) && mongoose.connection.readyState === 1) {
      for (const rawCat of database.categories) {
        if (!rawCat || typeof rawCat !== 'object' || !rawCat.name || !rawCat.slug) {
          summary.categories.skipped += 1;
          continue;
        }
        const slug = String(rawCat.slug).trim().toLowerCase();
        const catId = String(rawCat.id || `cat-${slug}`).trim();
        const { _id: _omitId, __v: _omitV, ...safeCat } = rawCat;
        const existing = await Category.findOne({ $or: [{ slug }, { id: catId }] }).select('_id').lean();
        await Category.findOneAndUpdate(
          existing ? { _id: existing._id } : { slug },
          { $set: { ...safeCat, id: catId, slug } },
          { upsert: true }
        );
        if (existing) summary.categories.updated += 1;
        else summary.categories.inserted += 1;
      }
      currentDb.categories = await Category.find().sort({ displayOrder: 1 }).lean();
    }

    // 2. Restore Products (upsert by id/slug/sku, never duplicate, never overwrite orders/users)
    if (mongoose.connection.readyState === 1) {
      for (const rawProd of database.products) {
        if (!rawProd || typeof rawProd !== 'object' || !rawProd.name || !rawProd.slug || !rawProd.sku) {
          summary.products.skipped += 1;
          continue;
        }
        const slug = String(rawProd.slug).trim().toLowerCase();
        const prodId = String(rawProd.id || slug).trim();
        const sku = String(rawProd.sku).trim().toUpperCase();
        const numericPrice = Number(rawProd.price);
        if (!Number.isFinite(numericPrice) || numericPrice < 0) {
          summary.products.skipped += 1;
          continue;
        }
        const { _id: _omitId, __v: _omitV, ...safeProd } = rawProd;
        const existing = await Product.findOne({
          $or: [{ id: prodId }, { slug }, { sku }]
        }).select('_id +privateProcurement').lean();
        const setPayload = { ...safeProd, id: prodId, slug, sku, price: numericPrice };
        // Older backups lacking privateProcurement / brandId / productSource / thirdPartyDetails must not erase existing values
        if (rawProd.privateProcurement === undefined && existing?.privateProcurement !== undefined) {
          delete setPayload.privateProcurement;
        }
        if (rawProd.brandId === undefined) delete setPayload.brandId;
        if (rawProd.productSource === undefined) delete setPayload.productSource;
        if (rawProd.thirdPartyDetails === undefined) delete setPayload.thirdPartyDetails;
        await Product.findOneAndUpdate(
          existing ? { _id: existing._id } : { slug },
          { $set: setPayload },
          { upsert: true }
        );
        if (existing) summary.products.updated += 1;
        else summary.products.inserted += 1;
      }
      const latestProducts = await Product.find().lean();
      currentDb.products = latestProducts;
    }

    // 3. Restore Coupons (upsert by code, never duplicate)
    if (Array.isArray(database.coupons) && mongoose.connection.readyState === 1) {
      for (const rawCoupon of database.coupons) {
        if (!rawCoupon || typeof rawCoupon !== 'object' || !rawCoupon.code) {
          summary.coupons.skipped += 1;
          continue;
        }
        const code = String(rawCoupon.code).trim().toUpperCase();
        const { _id: _omitId, __v: _omitV, ...safeCoupon } = rawCoupon;
        const existing = await Coupon.findOne({ code }).select('_id').lean();
        await Coupon.findOneAndUpdate(
          { code },
          { $set: { ...safeCoupon, code } },
          { upsert: true }
        );
        if (existing) summary.coupons.updated += 1;
        else summary.coupons.inserted += 1;
      }
      currentDb.coupons = await Coupon.find().lean();
    }

    // 4. Restore Content (sanitized)
    const nextContent = database.content && typeof database.content === 'object'
      ? sanitizeContentResponse(database.content, { isSuperAdmin: true })
      : currentDb.content;
    if (database.content && typeof database.content === 'object') {
      summary.contentRestored = true;
    }

    // 5. Restore allowlisted StoreSettings (never gatewayConfig)
    const safeRestoredSettings = {};
    if (database.storeSettings && typeof database.storeSettings === 'object' && !Array.isArray(database.storeSettings)) {
      for (const field of ALLOWED_RESTORE_STORE_SETTINGS_FIELDS) {
        if (database.storeSettings[field] !== undefined) {
          safeRestoredSettings[field] = database.storeSettings[field];
        }
      }
    }

    const nextStoreSettings = Object.keys(safeRestoredSettings).length > 0
      ? { ...(currentDb.storeSettings || {}), ...safeRestoredSettings }
      : currentDb.storeSettings;
    if (Object.keys(safeRestoredSettings).length > 0) {
      summary.storeSettingsRestored = true;
    }

    const restoredDb = {
      ...currentDb,
      content: nextContent,
      storeSettings: nextStoreSettings,
      users: currentDb.users,
      orders: currentDb.orders,
      logs: currentDb.logs,
      gatewayConfig: currentDb.gatewayConfig
    };

    if (restoredDb.storeSettings) {
      delete restoredDb.storeSettings.gatewayConfig;
    }

    await syncContentToMongo(restoredDb);
    if (Object.keys(safeRestoredSettings).length > 0 && mongoose.connection.readyState === 1) {
      await StoreSettings.findOneAndUpdate({}, { $set: safeRestoredSettings }, { upsert: true });
    }
    saveDb(restoredDb);
    addLog('WARN', 'BACKUP', `Database snapshot restored by Super Admin (${req.user.name})`);

    res.json({
      success: true,
      message: 'Database backup snapshot successfully restored.',
      restored: summary
    });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Database restore error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to restore database backup.' });
  }
});

export default router;
