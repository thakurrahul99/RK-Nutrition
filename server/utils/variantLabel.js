/**
 * Shared server-side product variant label formatter.
 * Keeps flavour and size/weight independently identifiable across API responses,
 * cart validation, stock error messages, and order item snapshots.
 */
export function formatVariantLabel(variant, fallback = 'Standard') {
  if (!variant) return fallback;
  if (typeof variant === 'string') return variant.trim() || fallback;

  const flavour = String(variant.flavour || variant.flavor || '').trim();
  const size = String(variant.size || '').trim();
  const rawName = String(variant.name || '').trim();

  if (flavour && size) {
    return `${flavour} · ${size}`;
  }
  if (flavour && rawName) {
    if (rawName.toLowerCase().includes(flavour.toLowerCase())) {
      return rawName;
    }
    return `${flavour} · ${rawName}`;
  }
  if (flavour) return flavour;
  if (size) return size;
  return rawName || fallback;
}

export default formatVariantLabel;
