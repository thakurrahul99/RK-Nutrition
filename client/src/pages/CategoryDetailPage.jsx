import { useParams, Link, useNavigate } from 'react-router-dom';
import { useCategories } from '../context/CategoryContext';
import { useProducts } from '../context/ProductContext';
import ProductGrid from '../components/shop/ProductGrid';
import { ArrowLeft, Dumbbell, Flame, Sparkles, Layers, Package, Zap, Utensils } from 'lucide-react';

export default function CategoryDetailPage() {
  const { categoryId } = useParams();
  const navigate = useNavigate();
  const { getCategoryBySlug } = useCategories();
  const { publicProducts } = useProducts();

  // Find matching dynamic category metadata
  const categoryMeta = getCategoryBySlug(categoryId);

  // Filter actual products for this category (matching slug or id)
  const categoryProducts = publicProducts.filter((p) => {
    const pCat = p.category?.toLowerCase();
    const targetSlug = categoryId?.toLowerCase();
    const metaSlug = categoryMeta?.slug?.toLowerCase();
    const metaId = categoryMeta?.id?.toLowerCase();
    return pCat === targetSlug || pCat === metaSlug || pCat === metaId || p.categoryId === categoryMeta?.id;
  });

  const getCategoryIcon = (slug = '') => {
    const s = slug.toLowerCase();
    if (s.includes('protein')) return <Dumbbell className="w-6 h-6 text-[#E11D2E]" />;
    if (s.includes('mass') || s.includes('gainer')) return <Sparkles className="w-6 h-6 text-[#E11D2E]" />;
    if (s.includes('pre') || s.includes('workout') || s.includes('energy')) return <Flame className="w-6 h-6 text-[#E11D2E]" />;
    if (s.includes('creatine')) return <Zap className="w-6 h-6 text-[#E11D2E]" />;
    if (s.includes('peanut') || s.includes('butter')) return <Utensils className="w-6 h-6 text-[#E11D2E]" />;
    return <Layers className="w-6 h-6 text-[#E11D2E]" />;
  };

  if (!categoryMeta) {
    return (
      <div className="min-h-[70vh] bg-[#0B0B0B] text-[#F5F4F2] flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-4">
          <Layers className="w-12 h-12 text-[#E11D2E] mx-auto" />
          <h2 className="font-heading text-3xl uppercase font-bold text-[#F5F4F2]">
            Category Not Found
          </h2>
          <p className="text-sm text-[#8C8C8C]">
            The requested category does not exist or is currently unlisted.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/categories"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#E11D2E] text-[#F5F4F2] font-heading uppercase tracking-wider text-xs font-bold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Categories</span>
            </Link>
            <Link
              to="/products"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-white/[0.04] text-[#8C8C8C] hover:text-[#F5F4F2] border border-white/[0.08] font-mono uppercase tracking-wider text-xs"
            >
              <span>View All Products</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F5F4F2]">
      
      {/* Category Header */}
      <section className="bg-transparent py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-6 uppercase">
            <Link to="/" className="hover:text-[#F5F4F2] transition-colors">
              HOME
            </Link>
            <span>/</span>
            <Link to="/categories" className="hover:text-[#F5F4F2] transition-colors">
              CATEGORIES
            </Link>
            <span>/</span>
            <span className="text-[#E11D2E]">{categoryMeta.name.toUpperCase()}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pb-4">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E11D2E]/10 border border-[#E11D2E]/25 flex items-center justify-center">
                  {getCategoryIcon(categoryMeta.slug)}
                </div>
                <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-semibold">
                  CATEGORY // {categoryMeta.slug.toUpperCase()}
                </span>
              </div>

              <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95]">
                {categoryMeta.name}
              </h1>

              {categoryMeta.tagline && (
                <p className="font-heading text-base text-[#E11D2E] uppercase tracking-wider font-semibold">
                  {categoryMeta.tagline}
                </p>
              )}

              <p className="text-sm sm:text-base text-[#8C8C8C] max-w-2xl font-body leading-relaxed">
                {categoryMeta.description || 'Everyday supplements picked to support your workouts, recovery, and daily nutrition.'}
              </p>
            </div>

            <div className="lg:col-span-4">
              <div className="aspect-[4/3] w-full max-w-sm rounded-2xl border border-white/[0.08] overflow-hidden bg-[#141414] relative shadow-2xl">
                <img
                  src={categoryMeta.image || `/images/category-${categoryMeta.slug}.webp`}
                  alt={categoryMeta.name}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const fallback = `/images/category-${categoryMeta.slug}.webp`;
                    if (!e.currentTarget.src.includes(fallback)) {
                      e.currentTarget.src = fallback;
                    } else {
                      e.currentTarget.style.display = 'none';
                    }
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B]/70 via-transparent to-transparent pointer-events-none" />
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* Product Grid Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-8 border-b border-white/[0.06] text-xs font-mono text-[#8C8C8C]">
          <span className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#E11D2E]" />
            <strong className="text-[#F5F4F2]">{categoryProducts.length}</strong> {categoryProducts.length === 1 ? 'Product' : 'Products'} available in {categoryMeta.name}
          </span>

          <div className="flex items-center gap-4">
            <Link
              to="/categories"
              className="hover:text-[#F5F4F2] transition-colors"
            >
              ← Other Categories
            </Link>
            <span className="text-[#333333]">|</span>
            <Link
              to="/products"
              className="text-[#E11D2E] hover:text-[#F5F4F2] transition-colors"
            >
              View Full Catalogue →
            </Link>
          </div>
        </div>

        {categoryProducts.length === 0 ? (
          <div className="p-8 sm:p-12 bg-[#141414] border border-white/[0.08] rounded-2xl text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center">
              {getCategoryIcon(categoryMeta.slug)}
            </div>
            <h2 className="font-heading text-2xl sm:text-3xl text-[#F5F4F2] uppercase font-bold">
              {categoryMeta.name} — Coming Soon
            </h2>
            <p className="text-sm text-[#8C8C8C] max-w-md mx-auto font-body leading-relaxed">
              No published products are currently listed in {categoryMeta.name}. Check back soon or explore our other available categories.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/products"
                className="px-5 py-2.5 bg-[#E11D2E] hover:bg-[#C81A27] text-white font-heading text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Browse All Products
              </Link>
              <Link
                to="/categories"
                className="px-5 py-2.5 bg-[#1C1C1C] hover:bg-[#252525] border border-[#2E2E2E] text-[#F5F4F2] font-heading text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Other Categories
              </Link>
            </div>
          </div>
        ) : (
          <ProductGrid
          products={categoryProducts}
          onSelectProduct={(p) => navigate(`/product/${p.slug || p.id}`)}
          emptyStateType="category"
          onResetFilters={() => navigate('/products')}
          onBackToHome={() => navigate('/')}
        />
        )}
      </div>

    </div>
  );
}
