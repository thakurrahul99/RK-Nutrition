/**
 * Shared product variant display helpers.
 * Ensures flavour and size/weight remain independently identifiable
 * across Product Info, Cart, Checkout, Order Confirmation, Account, and Admin Orders.
 */

export function getVariantParts(variant) {
  if (!variant || typeof variant !== 'object') {
    return { flavour: '', size: '', rawName: '' };
  }
  const flavour = String(variant.flavour || variant.flavor || '').trim();
  const size = String(variant.size || '').trim();
  const rawName = String(variant.name || '').trim();
  return { flavour, size, rawName };
}

/**
 * Formats a product variant cleanly as "Flavour · Size" when both exist,
 * falls back gracefully to whichever field is present, or raw name for legacy variants.
 */
export function formatVariantLabel(variant, fallback = 'Standard') {
  if (!variant) return fallback;
  if (typeof variant === 'string') {
    return variant.trim() || fallback;
  }

  const { flavour, size, rawName } = getVariantParts(variant);

  if (flavour && size) {
    return `${flavour} · ${size}`;
  }
  if (flavour && rawName) {
    const lowerName = rawName.toLowerCase();
    const lowerFlavour = flavour.toLowerCase();
    if (lowerName.includes(lowerFlavour)) {
      return rawName;
    }
    return `${flavour} · ${rawName}`;
  }
  if (flavour) return flavour;
  if (size) return size;
  return rawName || fallback;
}

/**
 * Formats an order line item's variant display, handling both new orders
 * (where item.variant already includes "Flavour · Size") and legacy orders
 * (where item.variant had only "1 KG" while item.flavour had "Chocolate").
 */
export function formatOrderItemVariant(item, fallback = 'Standard') {
  if (!item || typeof item !== 'object') return fallback;
  const rawVariant = String(item.variant || item.variantName || '').trim();
  const flavour = String(item.flavour || item.flavor || '').trim();
  const size = String(item.size || '').trim();

  if (flavour && size) {
    return `${flavour} · ${size}`;
  }
  if (flavour && rawVariant && rawVariant !== 'Standard') {
    if (rawVariant.toLowerCase().includes(flavour.toLowerCase())) {
      return rawVariant;
    }
    return `${flavour} · ${rawVariant}`;
  }
  if (flavour && (!rawVariant || rawVariant === 'Standard')) {
    return flavour;
  }
  return rawVariant || size || fallback;
}
