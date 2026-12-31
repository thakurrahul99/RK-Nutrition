import Brand, { normalizeBrandKey } from '../models/Brand.js';
import { sanitizeInput } from './security.js';

export const RK_BRAND_KEY = normalizeBrandKey('RK Nutrition');

export function isRkBrand(raw = '') {
  const key = normalizeBrandKey(raw);
  return Boolean(key) && key === RK_BRAND_KEY;
}

export function isValidIsoDateString(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function validateBestBeforeDate(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    return 'bestBeforeOrExpiry must be a valid YYYY-MM-DD date.';
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!isValidIsoDateString(trimmed)) {
    return `Invalid bestBeforeOrExpiry "${trimmed}". Must be a real date in YYYY-MM-DD format.`;
  }
  return null;
}

export async function isBrandInactiveForProduct(product, BrandModel = Brand) {
  if (!product || product.productSource !== 'third_party') return false;
  const conditions = [];
  if (product.brandId) conditions.push({ id: product.brandId });
  const key = normalizeBrandKey(product.brand);
  if (key) conditions.push({ normalizedKey: key });
  if (conditions.length === 0) return false;
  const inactive = await BrandModel.findOne({
    $or: conditions,
    isActive: false
  }).select('id name').lean();
  return Boolean(inactive);
}

export function isProductExpired(bestBeforeOrExpiry) {
  if (!bestBeforeOrExpiry || typeof bestBeforeOrExpiry !== 'string') return false;
  const trimmed = bestBeforeOrExpiry.trim();
  if (!trimmed || !isValidIsoDateString(trimmed)) return false;
  // End-of-day comparison for YYYY-MM-DD strings so a product expiring today is still sellable through today
  const endOfExpiryDay = new Date(`${trimmed}T23:59:59.999+05:30`);
  return Date.now() > endOfExpiryDay.getTime();
}

export function sanitizeThirdPartyDetails(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const str = (v, max = 300) => (typeof v === 'string' ? sanitizeInput(v.trim().slice(0, max)) : '');
  return {
    manufacturerName: str(src.manufacturerName, 160),
    manufacturerAddress: str(src.manufacturerAddress, 400),
    packerOrImporter: str(src.packerOrImporter, 200),
    countryOfOrigin: str(src.countryOfOrigin, 80),
    bestBeforeOrExpiry: str(src.bestBeforeOrExpiry, 80),
    batchNumber: str(src.batchNumber, 80),
    manufacturerFssai: str(src.manufacturerFssai, 60),
    consumerCareContact: str(src.consumerCareContact, 200)
  };
}

export function sanitizePrivateProcurement(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const supplier = typeof src.supplier === 'string' ? sanitizeInput(src.supplier.trim().slice(0, 160)) : '';
  const purchaseInvoiceRef = typeof src.purchaseInvoiceRef === 'string' ? sanitizeInput(src.purchaseInvoiceRef.trim().slice(0, 120)) : '';
  let purchaseCost = null;
  if (src.purchaseCost !== undefined && src.purchaseCost !== null && src.purchaseCost !== '') {
    const num = Number(src.purchaseCost);
    if (Number.isFinite(num) && num >= 0) {
      purchaseCost = num;
    }
  }
  return { supplier, purchaseInvoiceRef, purchaseCost };
}

export function getMissingThirdPartyPublishFields(product) {
  const missing = [];
  if (!product || product.productSource !== 'third_party') return missing;

  const d = product.thirdPartyDetails || {};
  if (!product.brand || !String(product.brand).trim() || isRkBrand(product.brand)) {
    missing.push('brand (non-RK Nutrition)');
  }
  if (!d.manufacturerName?.trim()) missing.push('manufacturerName');
  if (!d.manufacturerAddress?.trim()) missing.push('manufacturerAddress');
  if (!d.packerOrImporter?.trim()) missing.push('packerOrImporter');
  if (!d.countryOfOrigin?.trim()) missing.push('countryOfOrigin');
  if (!d.bestBeforeOrExpiry?.trim()) missing.push('bestBeforeOrExpiry');
  if (!d.batchNumber?.trim()) missing.push('batchNumber');
  if (!d.manufacturerFssai?.trim()) missing.push('manufacturerFssai');
  if (!d.consumerCareContact?.trim()) missing.push('consumerCareContact');

  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length > 0) {
    const variantMissingNetQty = variants.some((v) => !String(v.netQuantity || v.size || '').trim());
    if (variantMissingNetQty) missing.push('netQuantity (per variant)');
    const variantMissingMrp = variants.some((v) => !(Number(v.mrp) > 0));
    if (variantMissingMrp) missing.push('mrp (per variant)');
  } else {
    if (!String(product.netQuantity || '').trim()) missing.push('netQuantity');
    if (!(Number(product.mrp) > 0)) missing.push('mrp');
  }

  return missing;
}

export function validatePriceAgainstMrp({ price, salePrice, mrp, variants = [] }) {
  if (Array.isArray(variants) && variants.length > 0) {
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const vMrp = v.mrp !== undefined && v.mrp !== null && v.mrp !== '' ? Number(v.mrp) : null;
      if (vMrp === null) continue;
      if (!Number.isFinite(vMrp) || vMrp <= 0) {
        return `Variant #${i + 1} MRP must be a positive number.`;
      }
      if (Number(v.price) > vMrp) {
        return `Variant #${i + 1} selling price (₹${v.price}) cannot exceed its MRP (₹${vMrp}).`;
      }
      if (v.salePrice !== null && v.salePrice !== undefined && Number(v.salePrice) > vMrp) {
        return `Variant #${i + 1} sale price (₹${v.salePrice}) cannot exceed its MRP (₹${vMrp}).`;
      }
    }
    return null;
  }

  const numericMrp = mrp !== undefined && mrp !== null && mrp !== '' ? Number(mrp) : null;
  if (numericMrp === null) return null;
  if (!Number.isFinite(numericMrp) || numericMrp <= 0) {
    return 'MRP must be a positive number.';
  }
  if (Number(price) > numericMrp) {
    return `Selling price (₹${price}) cannot exceed MRP (₹${numericMrp}).`;
  }
  if (salePrice !== null && salePrice !== undefined && Number(salePrice) > numericMrp) {
    return `Sale price (₹${salePrice}) cannot exceed MRP (₹${numericMrp}).`;
  }
  return null;
}

export function stripPrivateProductFields(product) {
  if (!product || typeof product !== 'object') return product;
  const { privateProcurement: _omitPriv, ...pub } = product;
  return pub;
}
