import ProductGallery from './ProductGallery';
import { formatVariantLabel } from '../../utils/variantLabel';
import ProductInfo from './ProductInfo';
import ProductAccordion from './ProductAccordion';
import ProductReviews from './ProductReviews';
import { ArrowLeft } from 'lucide-react';

function renderPipeOrTextBlock(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // Render "Serving Size: 30g | Protein: 27g | ..." as clean structured key-value rows
  if (text.includes('|') && !text.includes('\n')) {
    const entries = text
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean);

    const parsedPairs = entries.map((entry) => {
      const colonIdx = entry.indexOf(':');
      if (colonIdx > 0 && colonIdx < entry.length - 1) {
        return {
          label: entry.slice(0, colonIdx).trim(),
          value: entry.slice(colonIdx + 1).trim()
        };
      }
      return { label: null, value: entry };
    });

    if (parsedPairs.every((p) => p.label)) {
      return (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-sm">
          {parsedPairs.map((pair, idx) => (
            <div key={`${pair.label}-${idx}`} className="flex items-baseline justify-between gap-3 py-1 border-b border-white/[0.05]">
              <dt className="text-[#8C8C8C]">{pair.label}</dt>
              <dd className="text-[#E5E5E5] font-medium text-right">{pair.value}</dd>
            </div>
          ))}
        </dl>
      );
    }
  }

  return <p className="whitespace-pre-line">{text}</p>;
}

export default function ProductDetailPage({ product, onBackToShop }) {
  if (!product) return null;

  const {
    additionalInfo,
    shortDescription,
    fullDescription,
    description,
    servingInfo,
    ingredients,
    nutritionFacts,
    allergenInfo,
    usageInstructions,
    storageInstructions,
    brand,
    category,
    variants = []
  } = product;

  // Prepare expandable sections from real MongoDB/Admin fields with legacy additionalInfo fallback
  const accordionItems = [];

  const overviewText =
    (fullDescription && fullDescription.trim()) ||
    (additionalInfo?.productInfo && additionalInfo.productInfo.trim()) ||
    (shortDescription && shortDescription.trim() !== String(description || '').trim() ? shortDescription.trim() : '') ||
    (description && description.trim()) ||
    '';

  const specRows = [
    brand ? { label: 'Brand', value: brand } : null,
    category ? { label: 'Category', value: String(category).replace(/-/g, ' ') } : null,
    servingInfo ? { label: 'Serving Info', value: servingInfo } : null,
    variants.length > 0
      ? {
          label: 'Available Options',
          value: variants.map((v) => formatVariantLabel(v, '')).filter(Boolean).join(', ')
        }
      : null
  ].filter(Boolean);

  if (overviewText || specRows.length > 0) {
    accordionItems.push({
      title: 'Product Information',
      content: (
        <div className="space-y-4">
          {overviewText && <p className="whitespace-pre-line text-[#A3A3A3]">{overviewText}</p>}
          {specRows.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-sm pt-1">
              {specRows.map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-3 py-1 border-b border-white/[0.05]">
                  <dt className="text-[#8C8C8C] shrink-0">{row.label}</dt>
                  <dd className="text-[#E5E5E5] font-medium text-right capitalize">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )
    });
  }

  const resolvedNutrition = (nutritionFacts && nutritionFacts.trim()) || (additionalInfo?.nutrition && additionalInfo.nutrition.trim()) || '';
  const resolvedServing = servingInfo && servingInfo.trim();

  if (resolvedNutrition || resolvedServing) {
    accordionItems.push({
      title: 'Nutrition Information',
      content: (
        <div className="space-y-3">
          {resolvedServing && resolvedServing !== resolvedNutrition && (
            <div className="text-xs sm:text-sm text-[#D4D4D4]">
              <span className="text-[#8C8C8C] mr-2">Serving:</span>
              <span className="font-medium">{resolvedServing}</span>
            </div>
          )}
          {resolvedNutrition && renderPipeOrTextBlock(resolvedNutrition)}
        </div>
      )
    });
  }

  const resolvedIngredients = (ingredients && ingredients.trim()) || (additionalInfo?.ingredients && additionalInfo.ingredients.trim()) || '';
  const resolvedAllergen = allergenInfo && allergenInfo.trim();

  if (resolvedIngredients || resolvedAllergen) {
    accordionItems.push({
      title: 'Ingredients & Allergen Info',
      content: (
        <div className="space-y-3">
          {resolvedIngredients && <p className="whitespace-pre-line">{resolvedIngredients}</p>}
          {resolvedAllergen && (
            <div className="text-xs sm:text-sm pt-1 border-t border-white/[0.05]">
              <span className="text-[#A3A3A3] font-medium">Allergen Info: </span>
              <span className="text-[#8C8C8C]">{resolvedAllergen}</span>
            </div>
          )}
        </div>
      )
    });
  }

  const resolvedUsage = (usageInstructions && usageInstructions.trim()) || (additionalInfo?.usage && additionalInfo.usage.trim()) || '';
  if (resolvedUsage) {
    accordionItems.push({
      title: 'Usage / Label Directions',
      content: resolvedUsage
    });
  }

  const resolvedStorage = (storageInstructions && storageInstructions.trim()) || (additionalInfo?.storage && additionalInfo.storage.trim()) || '';
  if (resolvedStorage) {
    accordionItems.push({
      title: 'Storage Information',
      content: resolvedStorage
    });
  }

  if (product.productSource === 'third_party') {
    const tpd = product.thirdPartyDetails || {};
    const labelRows = [
      brand ? { label: 'Brand', value: brand } : null,
      { label: 'Sold By', value: 'RK Nutrition' },
      product.netQuantity ? { label: 'Net Quantity', value: product.netQuantity } : null,
      Number(product.mrp) > 0 ? { label: 'MRP', value: `₹${Number(product.mrp).toLocaleString('en-IN')}` } : null,
      tpd.manufacturerName ? { label: 'Manufacturer', value: tpd.manufacturerName } : null,
      tpd.manufacturerAddress ? { label: 'Manufacturer Address', value: tpd.manufacturerAddress } : null,
      tpd.packerOrImporter ? { label: 'Packer / Importer', value: tpd.packerOrImporter } : null,
      tpd.countryOfOrigin ? { label: 'Country of Origin', value: tpd.countryOfOrigin } : null,
      tpd.bestBeforeOrExpiry ? { label: 'Best Before / Expiry', value: tpd.bestBeforeOrExpiry } : null,
      tpd.batchNumber ? { label: 'Batch Number', value: tpd.batchNumber } : null,
      tpd.manufacturerFssai ? { label: 'Manufacturer FSSAI Lic. No.', value: tpd.manufacturerFssai } : null,
      tpd.consumerCareContact ? { label: 'Consumer Care', value: tpd.consumerCareContact } : null
    ].filter(Boolean);

    if (labelRows.length > 0) {
      accordionItems.push({
        title: 'Manufacturer & Label Details',
        content: (
          <dl className="space-y-1.5 text-xs sm:text-sm">
            {labelRows.map((row) => (
              <div key={row.label} className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 py-1 border-b border-white/[0.05]">
                <dt className="text-[#8C8C8C] shrink-0">{row.label}</dt>
                <dd className="text-[#E5E5E5] sm:text-right break-words">{row.value}</dd>
              </div>
            ))}
          </dl>
        )
      });
    }
  }

  if (additionalInfo?.faq && additionalInfo.faq.length > 0) {
    accordionItems.push({
      title: 'Frequently Asked Questions',
      content: (
        <div className="space-y-4 pt-1">
          {additionalInfo.faq.map((item, idx) => (
            <div key={idx} className="space-y-1">
              <span className="font-semibold text-[#F5F4F2] text-xs block">{item.q}</span>
              <p className="text-xs text-[#8C8C8C]">{item.a}</p>
            </div>
          ))}
        </div>
      )
    });
  }

  return (
    <div className="bg-[#0B0B0B] min-h-screen py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        
        {/* Navigation Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-8 flex items-center gap-2 text-xs font-mono uppercase text-[#8C8C8C]">
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1.5 hover:text-[#F5F4F2] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>COLLECTION</span>
          </button>
          <span>/</span>
          <span className="text-[#8C8C8C]">{product.category}</span>
          <span>/</span>
          <span className="text-[#E11D2E] truncate max-w-xs">{product.name}</span>
        </nav>

        {/* 2-Column Product Detail Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          
          {/* Media Column (6 cols) */}
          <div className="lg:col-span-6 lg:sticky lg:top-28">
            <ProductGallery
              images={product.images}
              name={product.name}
              productId={product.id}
              productSource={product.productSource}
              brand={product.brand}
            />
          </div>

          {/* Product Information, Accordions & Reviews Column (6 cols) */}
          <div className="lg:col-span-6 space-y-10">
            <ProductInfo product={product} />

            {/* Expandable Information Sections */}
            {accordionItems.length > 0 && (
              <div className="pt-6">
                <ProductAccordion items={accordionItems} />
              </div>
            )}

            {/* Authentic Customer Reviews & Feedback */}
            <ProductReviews productId={product.id} productName={product.name} />
          </div>

        </div>

      </div>
    </div>
  );
}
