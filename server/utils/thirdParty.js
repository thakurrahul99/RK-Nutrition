import { normalizeBrandKey } from '../models/Brand.js';
import { sanitizeInput } from './security.js';

export const RK_BRAND_KEY = normalizeBrandKey('RK Nutrition');

export function isRkBrand(raw = '') {
  const key = normalizeBrandKey(raw);
  return Boolean(key) && key === RK_BRAND_KEY;
}

export function isProductExpired(bestBeforeOrExpiry) {
  if (!bestBeforeOrExpiry || typeof bestBeforeOrExpiry !== 'string') return false;
  const trimmed = bestBeforeOrExpiry.trim();
  if (!trimmed) return false;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  // End-of-day comparison for YYYY-MM-DD strings so a product expiring today is still sellable through today
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const endOfExpiryDay = new Date(`${trimmed}T23:59:59.999+05:30`);
    return Date.now() > endOfExpiryDay.getTime();
  }
  return Date.now() > parsed.getTime();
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
  if (!(Number(product.mrp) > 0)) missing.push('mrp');
  if (!d.bestBeforeOrExpiry?.trim()) missing.push('bestBeforeOrExpiry');
  if (!d.batchNumber?.trim()) missing.push('batchNumber');
  if (!d.manufacturerFssai?.trim()) missing.push('manufacturerFssai');
  if (!d.consumerCareContact?.trim()) missing.push('consumerCareContact');

  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length > 0) {
    const variantMissingNetQty = variants.some((v) => !String(v.netQuantity || v.size || '').trim());
    if (variantMissingNetQty) missing.push('netQuantity (per variant)');
  } else if (!String(product.netQuantity || '').trim()) {
    missing.push('netQuantity');
  }

  return missing;
}

export function validatePriceAgainstMrp({ price, salePrice, mrp, variants = [] }) {
  const numericMrp = mrp !== undefined && mrp !== null && mrp !== '' ? Number(mrp) : null;
  if (numericMrp === null || !Number.isFinite(numericMrp) || numericMrp <= 0) return null;

  if (Number(price) > numericMrp) {
    return `Selling price (₹${price}) cannot exceed MRP (₹${numericMrp}).`;
  }
  if (salePrice !== null && salePrice !== undefined && Number(salePrice) > numericMrp) {
    return `Sale price (₹${salePrice}) cannot exceed MRP (₹${numericMrp}).`;
  }
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (Number(v.price) > numericMrp) {
      return `Variant #${i + 1} selling price (₹${v.price}) cannot exceed MRP (₹${numericMrp}).`;
    }
    if (v.salePrice !== null && v.salePrice !== undefined && Number(v.salePrice) > numericMrp) {
      return `Variant #${i + 1} sale price (₹${v.salePrice}) cannot exceed MRP (₹${numericMrp}).`;
    }
  }
  return null;
}

export function stripPrivateProductFields(product) {
  if (!product || typeof product !== 'object') return product;
  const { privateProcurement: _omitPriv, ...pub } = product;
  return pub;
}
