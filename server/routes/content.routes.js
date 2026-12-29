import { Router } from 'express';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, Content, StoreSettings, AuditLog } from '../config/db.js';
import { authenticateToken, requireSuperAdmin, requireClientAdmin } from '../middleware/auth.js';
import { isSafeUrl } from '../utils/security.js';
import { logEvent } from '../utils/logger.js';

const router = Router();

const syncContentToMongo = async (db) => {
  if (mongoose.connection.readyState === 1) {
    const { _id, __v, ...cleanContent } = db.content || {};
    await Content.findOneAndUpdate({}, { $set: cleanContent }, { upsert: true });
  }
};

// GET /api/content (Public read of website branding and copy)
router.get('/', async (req, res) => {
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
    res.json({
      success: true,
      content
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

    if (seo) db.content.advanced.seo = { ...(db.content.advanced.seo || {}), ...seo };
    if (analytics) db.content.advanced.analytics = { ...(db.content.advanced.analytics || {}), ...analytics };
    if (smtp) db.content.advanced.smtp = { ...(db.content.advanced.smtp || {}), ...smtp };
    if (maintenanceMode !== undefined) db.content.advanced.maintenanceMode = Boolean(maintenanceMode);
    if (maintenanceMessage !== undefined) db.content.advanced.maintenanceMessage = String(maintenanceMessage).trim();

    await syncContentToMongo(db);
    saveDb(db);
    addLog('WARN', 'CONFIG', `Advanced configuration & SEO metadata updated by Super Admin (${req.user.name})`);

    res.json({ success: true, advanced: db.content.advanced });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Advanced config update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update advanced settings.' });
  }
});

// GET /api/super-admin/logs & /api/content/logs (SUPER_ADMIN ONLY)
router.get('/logs', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const db = getDb();
    let logs = db.logs || [];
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
router.get('/backup', authenticateToken, requireSuperAdmin, (req, res) => {
  const db = getDb();
  addLog('INFO', 'BACKUP', `Database backup snapshot generated by Super Admin (${req.user.name})`);

  const sanitizedUsers = (db.users || []).map((u) => {
    const { passwordHash, resetPasswordToken, resetPasswordExpires, ...safeUser } = u;
    return safeUser;
  });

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
      users: sanitizedUsers,
      ...(sanitizedGateway ? { gatewayConfig: sanitizedGateway } : {})
    }
  });
});

// POST /api/content/restore (SUPER_ADMIN ONLY: Restore Database from Snapshot)
router.post('/restore', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { database } = req.body;
    if (!database || typeof database !== 'object' || !Array.isArray(database.products)) {
      return res.status(400).json({ success: false, error: 'Invalid database backup structure. Products array is required.' });
    }

    const currentDb = getDb();
    const restoredDb = {
      ...currentDb,
      ...database,
      users: currentDb.users,
      gatewayConfig: currentDb.gatewayConfig
    };

    await syncContentToMongo(restoredDb);
    saveDb(restoredDb);
    addLog('WARN', 'BACKUP', `Database restored from backup snapshot by Super Admin (${req.user.name})`);

    res.json({
      success: true,
      message: 'Database backup snapshot successfully restored.'
    });
  } catch (err) {
    logEvent('ERROR', 'CONTENT', 'Database restore error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to restore database backup.' });
  }
});

export default router;
