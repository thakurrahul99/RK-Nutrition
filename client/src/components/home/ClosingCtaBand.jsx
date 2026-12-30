import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

export default function ClosingCtaBand() {
  const containerRef = useScrollReveal();

  return (
    <section 
      ref={containerRef}
      aria-label="Call to Action Banner"
      className="relative pt-8 pb-12 sm:pt-11 sm:pb-16 lg:pt-14 lg:pb-20 bg-transparent overflow-hidden"
    >
      {/* Background Ambience */}
      <div 
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(225,29,46,0.09)_0%,transparent_70%)] pointer-events-none" 
        aria-hidden="true" 
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="relative float-surface p-4 sm:p-10 lg:p-16 overflow-hidden">
          {/* Signature RK Corner Notches */}
          <div className="absolute top-0 right-0 w-3 h-3 lg:w-4 lg:h-4 bg-[#E11D2E] pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-3 h-3 lg:w-4 lg:h-4 bg-[#E11D2E] pointer-events-none" />

          {/* Watermark RK */}
          <span 
            className="absolute right-0 bottom-0 font-heading font-black text-7xl sm:text-9xl lg:text-[180px] text-white/[0.02] select-none pointer-events-none leading-none tracking-tighter"
            aria-hidden="true"
          >
            RK
          </span>

          <div className="grid grid-cols-12 gap-3 sm:gap-6 lg:gap-8 items-center relative z-10">
            
            {/* Text & CTAs (8 cols on both mobile & desktop) */}
            <div className="reveal-init col-span-8 space-y-2.5 sm:space-y-5 lg:space-y-6">
              <div className="inline-flex items-center gap-1.5 sm:gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
                <span className="text-[9px] sm:text-[11px] font-mono uppercase tracking-[0.16em] sm:tracking-[0.2em] text-[#E11D2E] font-bold">
                  BROWSE THE STORE
                </span>
              </div>

              <h2 className="font-heading text-xl min-[360px]:text-2xl sm:text-4xl md:text-5xl lg:text-6xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95]">
                FIND WHAT FITS <span className="text-[#E11D2E]">YOUR ROUTINE.</span>
              </h2>

              <p className="max-w-2xl text-[11px] sm:text-sm lg:text-base text-[#9CA3AF] font-body leading-snug sm:leading-relaxed">
                Explore our four supplement categories or read our independent nutrition guide before choosing.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3.5 pt-1 sm:pt-2">
                <Link
                  to="/products"
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-8 sm:py-3.5 bg-gradient-to-br from-[#E11D2E] to-[#B91422] hover:from-[#F02839] hover:to-[#C81927] text-[#F5F4F2] font-heading text-[10px] sm:text-xs lg:text-sm font-bold uppercase tracking-wider transition-all shadow-lg shadow-[#E11D2E]/25 btn-shimmer active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <span>Browse All Products</span>
                  <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                </Link>

                <Link
                  to="/categories"
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-7 sm:py-3.5 bg-[#181818] hover:bg-[#202020] border border-[#2A2A2A] hover:border-[#E11D2E]/60 text-[#F5F4F2] font-heading text-[10px] sm:text-xs lg:text-sm font-bold uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <span>Explore Categories</span>
                  <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                </Link>
              </div>
            </div>

            {/* Visual Product Tub (4 cols on both mobile & desktop) */}
            <div className="reveal-init col-span-4 flex items-center justify-center">
              <div className="relative w-20 min-[360px]:w-24 sm:w-48 lg:w-64 aspect-[4/5] flex items-center justify-center">
                <div 
                  className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(225,29,46,0.3)_0%,transparent_70%)] pointer-events-none" 
                  aria-hidden="true" 
                />
                <img
                  src="/images/hero-tub.webp"
                  alt="RK Nutrition Premium Tub"
                  width="256"
                  height="320"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain filter drop-shadow-[0_14px_26px_rgba(0,0,0,0.9)] lg:drop-shadow-[0_20px_40px_rgba(0,0,0,0.9)] hover:scale-105 transition-transform duration-500"
                />
              </div>
            </div>

          </div>
        </div>
      </div>
    </section>
  );
}
