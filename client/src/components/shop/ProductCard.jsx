import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Heart } from 'lucide-react';
import { useWishlist } from '../../context/WishlistContext';
import { resolveProductPricing } from '../../utils/pricing';
import { optimizeImageUrl, buildCloudinarySrcSet } from '../../utils/imageOptimize';

export default function ProductCard({ product, onSelectProduct }) {
  const navigate = useNavigate();
  const {
    id,
    name,
    brand,
    badge,
    category,
    shortDescription,
    description,
    servingInfo,
    availability,
    images = [],
    variants = []
  } = product;

  const summaryText = (shortDescription || description || '').trim();
  const primarySpec =
    (servingInfo && servingInfo.split('|')[0]?.trim()) ||
    (variants.length === 1 ? (variants[0].size || variants[0].name || '') : '');

  const { isInWishlist, toggleWishlist } = useWishlist();
  const isSaved = isInWishlist(id);
  const [imageError, setImageError] = useState(false);

  const mainImage = images && images.length > 0 ? images[0] : null;
  const {
    regularPrice,
    effectivePrice,
    hasSale,
    discountPercent
  } = resolveProductPricing(product);

  const targetIdentifier = product?.slug || product?.id || product?._id;
  const productDetailPageUrl = `/product/${targetIdentifier}`;

  const handleProductNavigation = () => {
    if (onSelectProduct) {
      onSelectProduct(product);
    } else if (targetIdentifier) {
      navigate(productDetailPageUrl);
    }
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(val);
  };

  const handleWishlistClick = (e) => {
    e.stopPropagation();
    toggleWishlist(id);
  };

  const getInitials = (str = '') => {
    return str
      .split(' ')
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 3)
      .join('')
      .toUpperCase() || 'RK';
  };

  return (
    <article
      onClick={handleProductNavigation}
      className="float-card-product group relative flex flex-col justify-between overflow-hidden cursor-pointer"
    >
      {/* Media Container: Spacious Floating Product Stage */}
      <div className="relative aspect-[1/1.04] w-full overflow-hidden flex items-center justify-center p-4 sm:p-6">
        <div
          className="absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(255,255,255,0.04)_0%,transparent_68%)] pointer-events-none"
          aria-hidden="true"
        />
        {/* Soft Radial Ambient Glow that breathes on card hover */}
        <div 
          className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(225,29,46,0.22)_0%,transparent_70%)] opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" 
          aria-hidden="true"
        />

        {/* Technical Watermark Monogram (only for own RK products) */}
        {product.productSource !== 'third_party' && (
          <span 
            className="absolute font-heading font-black text-7xl sm:text-8xl text-white/[0.02] select-none pointer-events-none tracking-tighter"
            aria-hidden="true"
          >
            RK
          </span>
        )}

        {mainImage && !imageError ? (
          <img
            src={optimizeImageUrl(mainImage, { width: 480 })}
            srcSet={buildCloudinarySrcSet(mainImage, [320, 480, 640])}
            sizes="(max-width: 639px) 46vw, (max-width: 1023px) 32vw, 280px"
            alt={name}
            loading="lazy"
            decoding="async"
            width="320"
            height="320"
            onError={() => setImageError(true)}
            className="w-full h-full object-contain transition-transform duration-500 ease-out group-hover:scale-[1.06] filter drop-shadow-[0_16px_26px_rgba(0,0,0,0.8)] relative z-[1]"
          />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-white/[0.03] border border-white/[0.08] flex flex-col items-center justify-center text-center p-2 group-hover:border-[#E11D2E]/40 transition-colors">
            <span className="font-heading font-black text-base sm:text-lg text-[#F5F4F2] tracking-wider">
              {getInitials(name)}
            </span>
            <span className="text-[9px] font-mono text-[#8C8C8C] uppercase tracking-wider">
              FORMULA
            </span>
          </div>
        )}

        {/* Save Discount / Custom Badge: Top Left */}
        {(hasSale || (badge && badge.trim())) && (
          <div className="absolute top-3 left-3 z-10 flex flex-col items-start gap-1">
            {hasSale && (
              <span className="inline-block rounded-md text-[10px] font-mono uppercase tracking-wider text-white bg-[#E11D2E] px-2.5 py-0.5 font-bold shadow-md shadow-[#E11D2E]/25">
                Save {discountPercent}%
              </span>
            )}
            {badge && badge.trim() && (
              <span className="inline-block rounded-md text-[10px] font-mono uppercase tracking-wider text-[#F5F4F2] bg-black/75 border border-white/15 backdrop-blur-sm px-2.5 py-0.5 font-bold shadow-md">
                {badge.trim()}
              </span>
            )}
          </div>
        )}

        {/* Wishlist Button: Top Right with tactile feedback */}
        <button
          type="button"
          onClick={handleWishlistClick}
          aria-label={isSaved ? `Remove ${name} from saved items` : `Save ${name} to wishlist`}
          className={`absolute top-3 right-3 z-20 w-8 h-8 rounded-lg flex items-center justify-center border transition-all duration-200 active:scale-90 cursor-pointer ${
            isSaved 
              ? 'bg-[#E11D2E] text-white border-[#E11D2E] shadow-md shadow-[#E11D2E]/30' 
              : 'bg-black/55 text-[#A1A1AA] border-white/[0.09] hover:text-[#E11D2E] hover:border-[#E11D2E]/60 backdrop-blur-md'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
        </button>

        {/* Desktop Quick Specs Overlay on Hover */}
        <div 
          onClick={handleProductNavigation}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleProductNavigation();
            }
          }}
          className="hidden sm:flex absolute inset-x-3 bottom-2.5 py-2 rounded-lg bg-[#0E0E0E]/85 backdrop-blur-md border border-white/[0.08] opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-250 ease-out items-center justify-center gap-2 text-xs font-heading font-bold uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] cursor-pointer z-20 shadow-lg"
        >
          <span>View Formulation</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1" />
        </div>
      </div>

      {/* Product Information Details */}
      <div className="px-3.5 pb-4 pt-1 sm:px-5 sm:pb-5 flex-1 flex flex-col justify-between gap-3 relative">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] block truncate">
              {(brand && brand.trim()) || 'RK Nutrition'} · {category || 'Performance Formulation'}
            </span>
            {availability === 'out-of-stock' && (
              <span className="text-[9px] font-mono uppercase tracking-wider text-red-400 shrink-0">
                Out of Stock
              </span>
            )}
          </div>
          <h3 className="text-xs sm:text-sm font-body font-semibold text-[#F5F4F2] leading-snug line-clamp-2 group-hover:text-white transition-colors">
            {name}
          </h3>
          {summaryText && (
            <p className="text-[11px] sm:text-xs font-body text-[#8C8C8C] leading-snug line-clamp-2">
              {summaryText}
            </p>
          )}
          {primarySpec && (
            <span className="text-[10px] font-mono text-[#A3A3A3] block truncate">
              {primarySpec}
            </span>
          )}
        </div>

        {/* Price Row */}
        <div className="pt-2.5 border-t border-white/[0.05] flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 sm:gap-2">
            {effectivePrice > 0 ? (
              hasSale ? (
                <>
                  <span className="font-heading text-sm sm:text-base text-[#E11D2E] font-bold">
                    {formatCurrency(effectivePrice)}
                  </span>
                  <span className="text-[11px] sm:text-xs text-[#666666] line-through font-mono">
                    {formatCurrency(regularPrice)}
                  </span>
                </>
              ) : (
                <span className="font-heading text-sm sm:text-base text-[#F5F4F2] font-bold">
                  {formatCurrency(effectivePrice)}
                </span>
              )
            ) : (
              <span className="text-xs font-mono text-[#8C8C8C]">
                Pricing on Launch
              </span>
            )}
          </div>

          {/* Variants Count / Pack Info */}
          {variants.length > 1 ? (
            <span className="hidden sm:inline-block rounded-md text-[10px] font-mono text-[#9CA3AF] uppercase bg-white/[0.04] px-2 py-0.5 border border-white/[0.06]">
              {variants.length} Options
            </span>
          ) : variants.length === 1 && variants[0]?.name ? (
            <span className="hidden sm:inline-block rounded-md text-[10px] font-mono text-[#9CA3AF] uppercase bg-white/[0.04] px-2 py-0.5 border border-white/[0.06]">
              {variants[0].name}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
