import { X, RotateCcw, Filter } from 'lucide-react';

export default function ProductFilters({
  categories = [],
  selectedCategory,
  onSelectCategory,
  availableBrands = [],
  selectedBrand = 'all',
  onSelectBrand,
  availableVariants = [],
  selectedVariant,
  onSelectVariant,
  hasPrices = false,
  priceRange,
  selectedPriceRange,
  onSelectPriceRange,
  onResetFilters,
  hasActiveFilters,
  isMobileDrawerOpen,
  onCloseMobileDrawer
}) {
  const content = (
    <div className="space-y-8 font-body">
      
      {/* Header & Reset Action */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-[#E11D2E]" />
          <span className="font-heading uppercase text-sm tracking-widest text-[#F5F4F2] font-bold">
            Filters
          </span>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="text-xs text-[#E11D2E] hover:text-[#F5F4F2] font-mono uppercase tracking-wider flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div className="space-y-3">
        <h4 className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C]">
          Category
        </h4>
        <div className="space-y-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-heading uppercase tracking-wider transition-colors text-left cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                  : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
              }`}
            >
              <span>{cat.label}</span>
              {selectedCategory === cat.id && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Brand Filter (Derived dynamically from published products) */}
      {availableBrands.length > 0 && onSelectBrand && (
        <div className="space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C]">
            Brand
          </h4>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectBrand('all')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-heading uppercase tracking-wider transition-colors text-left cursor-pointer ${
                selectedBrand === 'all'
                  ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                  : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
              }`}
            >
              <span>All Brands</span>
              {selectedBrand === 'all' && <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />}
            </button>
            {availableBrands.map((brandName) => (
              <button
                key={brandName}
                type="button"
                onClick={() => onSelectBrand(brandName)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-heading uppercase tracking-wider transition-colors text-left cursor-pointer ${
                  selectedBrand.toLowerCase() === brandName.toLowerCase()
                    ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                    : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
                }`}
              >
                <span className="truncate">{brandName}</span>
                {selectedBrand.toLowerCase() === brandName.toLowerCase() && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E] shrink-0" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Variant Filter (Only if actual variants exist in available data) */}
      {availableVariants.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C]">
            Available Sizes / Variants
          </h4>
          <div className="flex flex-wrap gap-2">
            {availableVariants.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onSelectVariant(selectedVariant === v ? '' : v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors border cursor-pointer ${
                  selectedVariant === v
                    ? 'bg-[#E11D2E] text-[#F5F4F2] border-[#E11D2E]'
                    : 'bg-white/[0.03] text-[#8C8C8C] border-white/[0.08] hover:border-white/[0.25] hover:text-[#F5F4F2]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Price Range Filter (Only if prices exist in data) */}
      {hasPrices && priceRange && (
        <div className="space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C]">
            Price Threshold
          </h4>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onSelectPriceRange('all')}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                selectedPriceRange === 'all'
                  ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                  : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
              }`}
            >
              All Prices
            </button>
            <button
              type="button"
              onClick={() => onSelectPriceRange('under-3000')}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                selectedPriceRange === 'under-3000'
                  ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                  : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
              }`}
            >
              Under ₹3,000
            </button>
            <button
              type="button"
              onClick={() => onSelectPriceRange('3000-plus')}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                selectedPriceRange === '3000-plus'
                  ? 'bg-white/[0.06] text-[#F5F4F2] border-l-2 border-[#E11D2E]'
                  : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03]'
              }`}
            >
              ₹3,000 & Above
            </button>
          </div>
        </div>
      )}

    </div>
  );

  return (
    <>
      {/* Desktop Sidebar Filters */}
      <aside 
        aria-label="Catalogue filters" 
        className="hidden lg:block w-64 shrink-0 float-surface p-6 h-fit"
      >
        {content}
      </aside>

      {/* Mobile Filters Drawer */}
      {isMobileDrawerOpen && (
        <div 
          className="fixed inset-0 z-50 lg:hidden bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="absolute inset-y-0 right-0 w-full max-w-xs bg-[#0F0F0F]/95 backdrop-blur-xl border-l border-white/[0.08] p-5 sm:p-6 flex flex-col justify-between shadow-2xl max-h-screen">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] mb-4 shrink-0">
              <span className="font-heading uppercase text-lg text-[#F5F4F2] font-bold tracking-wider">
                Filter Products
              </span>
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                aria-label="Close filters"
                className="p-1.5 rounded-lg text-[#8C8C8C] hover:text-[#F5F4F2] bg-white/[0.04]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {content}
            </div>

            <div className="pt-4 border-t border-white/[0.06] shrink-0 mt-4">
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                className="w-full py-3 rounded-lg bg-[#E11D2E] hover:bg-[#AC1721] text-[#F5F4F2] font-heading uppercase text-sm tracking-wider transition-colors"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
