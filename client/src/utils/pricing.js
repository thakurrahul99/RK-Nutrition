/**
 * Resolves consistent display and checkout pricing for a product (and optional variant).
 * Matches server-side order pricing priority (variant override first, then parent product price)
 * so product cards, product detail pages, wishlists, filters, and cart never disagree.
 */
export function resolveProductPricing(product, variant = null) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const activeVariant = variant || (variants.length > 0 ? variants[0] : null);

  const variantRegular = activeVariant?.price !== undefined && activeVariant?.price !== null && activeVariant?.price !== ''
    ? Number(activeVariant.price)
    : NaN;
  const productRegular = product?.price !== undefined && product?.price !== null && product?.price !== ''
    ? Number(product.price)
    : NaN;

  const regularPrice = Number.isFinite(variantRegular) && variantRegular > 0
    ? variantRegular
    : Number.isFinite(productRegular) && productRegular >= 0
    ? productRegular
    : 0;

  let rawSale = null;
  if (activeVariant && Number.isFinite(variantRegular) && variantRegular > 0) {
    if (activeVariant.salePrice !== undefined && activeVariant.salePrice !== null && activeVariant.salePrice !== '') {
      rawSale = Number(activeVariant.salePrice);
    }
  } else if (product?.salePrice !== undefined && product?.salePrice !== null && product?.salePrice !== '') {
    rawSale = Number(product.salePrice);
  }

  const salePrice = Number.isFinite(rawSale) && rawSale > 0 && rawSale < regularPrice
    ? rawSale
    : null;

  const effectivePrice = salePrice !== null ? salePrice : regularPrice;
  const hasSale = salePrice !== null && regularPrice > salePrice;
  const discountPercent = hasSale && regularPrice > 0
    ? Math.round(((regularPrice - salePrice) / regularPrice) * 100)
    : 0;

  return {
    activeVariant,
    regularPrice,
    salePrice,
    effectivePrice,
    hasSale,
    discountPercent
  };
}
