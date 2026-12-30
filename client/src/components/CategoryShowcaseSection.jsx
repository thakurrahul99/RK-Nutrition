import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { useCategories } from '../context/CategoryContext';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { optimizeImageUrl, buildCloudinarySrcSet } from '../utils/imageOptimize';
import { Dumbbell, Flame, Sparkles, Layers, ArrowRight, Zap, Utensils, ChevronLeft, ChevronRight } from 'lucide-react';

export default function CategoryShowcaseSection() {
  const { categories } = useCategories();
  const containerRef = useScrollReveal();
  const sliderRef = useRef(null);

  const handleSlide = (direction) => {
    if (!sliderRef.current) return;
    const step = Math.max(280, Math.round(sliderRef.current.clientWidth * 0.72));
    sliderRef.current.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  const getCategoryIcon = (slug = '') => {
    const s = slug.toLowerCase();
    if (s.includes('protein')) return <Dumbbell className="w-5 h-5 text-[#E11D2E]" />;
    if (s.includes('mass') || s.includes('gainer')) return <Sparkles className="w-5 h-5 text-[#E11D2E]" />;
    if (s.includes('pre') || s.includes('workout') || s.includes('energy')) return <Flame className="w-5 h-5 text-[#E11D2E]" />;
    if (s.includes('creatine')) return <Zap className="w-5 h-5 text-[#E11D2E]" />;
    if (s.includes('peanut') || s.includes('butter')) return <Utensils className="w-5 h-5 text-[#E11D2E]" />;
    return <Layers className="w-5 h-5 text-[#E11D2E]" />;
  };

  if (!categories || categories.length === 0) return null;

  return (
    <section 
      id="categories" 
      ref={containerRef}
      aria-label="Product Category Showcase"
      className="py-8 sm:py-11 lg:py-14 bg-transparent relative overflow-hidden"
    >
      {/* Background Ambience */}
      <div 
        className="absolute right-0 bottom-0 w-[520px] h-[320px] bg-[radial-gradient(ellipse_at_bottom_right,rgba(225,29,46,0.08)_0%,transparent_70%)] pointer-events-none" 
        aria-hidden="true" 
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="reveal-init flex flex-col sm:flex-row sm:items-end justify-between mb-7 sm:mb-10 gap-4">
          <div>
            <div className="inline-flex items-center gap-2 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9CA3AF] font-bold">
                TRAINING CATEGORIES
              </span>
            </div>
            <h2 className="font-heading text-3xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-bold tracking-tight">
              SHOP BY <span className="text-[#E11D2E]">CATEGORY.</span>
            </h2>
          </div>

          <div className="flex items-center gap-4 self-start sm:self-end">
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSlide('left')}
                aria-label="Scroll categories left"
                className="w-8 h-8 rounded-lg bg-[#141414] hover:bg-[#1E1E1E] border border-white/[0.09] hover:border-[#E11D2E]/50 flex items-center justify-center text-[#D4D4D4] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleSlide('right')}
                aria-label="Scroll categories right"
                className="w-8 h-8 rounded-lg bg-[#141414] hover:bg-[#1E1E1E] border border-white/[0.09] hover:border-[#E11D2E]/50 flex items-center justify-center text-[#D4D4D4] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <Link
              to="/categories"
              className="group inline-flex items-center gap-2 text-xs font-heading uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors font-bold whitespace-nowrap py-1"
            >
              <span>Category Overview</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1.5" />
            </Link>
          </div>
        </div>

        {/* Horizontal Snap Slider across Mobile, Tablet & Desktop */}
        <div
          ref={sliderRef}
          className="flex overflow-x-auto gap-4 sm:gap-5 lg:gap-6 scroll-smooth snap-x snap-mandatory scrollbar-hide pb-2 pt-1"
        >
          {categories.map((category, idx) => (
            <Link 
              key={category.id || category.slug} 
              id={`cat-${category.slug}`}
              to={`/categories/${category.slug}`}
              className={`reveal-init stagger-${(idx % 4) + 1} shrink-0 w-[260px] min-[360px]:w-[280px] sm:w-[270px] lg:w-[286px] snap-start float-card-category group relative flex flex-col justify-between overflow-hidden cursor-pointer`}
            >
              {/* Cover Banner (4:3 aspect ratio) */}
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#141414]">
                <img
                  src={optimizeImageUrl(category.image || `/images/category-${category.slug}.webp`, { width: 640 })}
                  srcSet={buildCloudinarySrcSet(category.image, [360, 480, 640])}
                  sizes="(max-width: 639px) 280px, (max-width: 1023px) 48vw, 320px"
                  alt={category.name}
                  loading="lazy"
                  decoding="async"
                  width="400"
                  height="300"
                  onError={(e) => {
                    const fallback = `/images/category-${category.slug}.webp`;
                    if (!e.currentTarget.src.includes(fallback)) {
                      e.currentTarget.src = fallback;
                    } else {
                      e.currentTarget.style.display = 'none';
                    }
                  }}
                  className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
                <div 
                  className="absolute inset-0 bg-gradient-to-t from-[#121212] via-[#121212]/40 to-transparent" 
                  aria-hidden="true" 
                />
                <div className="absolute top-3 left-3 w-9 h-9 rounded-lg bg-black/55 backdrop-blur-md border border-white/[0.1] flex items-center justify-center shadow-lg group-hover:border-[#E11D2E]/50 transition-colors">
                  {getCategoryIcon(category.slug)}
                </div>
                <div className="absolute top-3 right-3">
                  <span className="rounded-md text-[10px] font-mono text-[#E5E7EB] uppercase bg-black/55 backdrop-blur-md px-2.5 py-0.5 border border-white/[0.1]">
                    {category.productCount ? `${category.productCount} Items` : 'Explore'}
                  </span>
                </div>
              </div>

              {/* Card Content */}
              <div className="p-4 sm:p-5 flex flex-col justify-between flex-grow relative z-10">
                <div>
                  <h3 className="font-heading text-lg sm:text-xl text-[#F5F4F2] uppercase font-bold tracking-tight group-hover:text-white transition-colors">
                    {category.name}
                  </h3>
                  <p className="text-xs text-[#8C8C8C] font-body mt-1.5 leading-relaxed line-clamp-2">
                    {category.description || 'Everyday supplements picked to support your workouts, recovery, and daily nutrition.'}
                  </p>
                </div>

                <div className="pt-3 mt-4 border-t border-white/[0.05] flex items-center justify-between text-[11px] font-mono text-[#8C8C8C] group-hover:text-[#F5F4F2] transition-colors">
                  <span>Explore Category</span>
                  <span className="text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1">→</span>
                </div>
              </div>
            </Link>
          ))}
        </div>

      </div>
    </section>
  );
}
