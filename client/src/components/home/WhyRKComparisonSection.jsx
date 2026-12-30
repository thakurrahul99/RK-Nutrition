import { Check, X } from 'lucide-react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

export default function WhyRKComparisonSection() {
  const containerRef = useScrollReveal();

  const comparisonRows = [
    {
      metric: "Protein Source",
      rk: "Whey protein isolate and concentrate with clear protein-per-scoop numbers.",
      industry: "Unclear protein blends where exact ratios are not listed."
    },
    {
      metric: "Ingredient List",
      rk: "Every ingredient and serving amount printed clearly on the label.",
      industry: "Vague proprietary blends that hide how much of each ingredient you get."
    },
    {
      metric: "Daily Mixability",
      rk: "Smooth mixing in water or milk for everyday shakes.",
      industry: "Clumpy powders or heavy thickeners that feel tough on the stomach."
    },
    {
      metric: "Added Extras",
      rk: "No unnecessary gums or cheap bulking powders.",
      industry: "Extra thickeners and fillers added just to make the scoop look bigger."
    },
    {
      metric: "Support & Orders",
      rk: "Direct WhatsApp support and clear batch details on the pack.",
      industry: "Hard-to-reach support when you have a simple question about your order."
    }
  ];

  return (
    <section 
      id="why-rk"
      ref={containerRef}
      aria-label="RK Nutrition Formulation Standards Comparison"
      className="py-8 sm:py-11 lg:py-14 bg-transparent relative overflow-hidden"
    >
      {/* Background Ambience */}
      <div 
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-[radial-gradient(circle,rgba(225,29,46,0.07)_0%,transparent_70%)] pointer-events-none" 
        aria-hidden="true" 
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="reveal-init text-center max-w-3xl mx-auto mb-6 sm:mb-8 md:mb-10 space-y-2 md:space-y-3">
          <div className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9CA3AF] font-bold">
              WHAT TO CHECK
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
          </div>

          <h2 className="font-heading text-2xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-bold tracking-tight">
            HOW WE KEEP IT <span className="text-[#E11D2E]">SIMPLE.</span>
          </h2>

          <p className="text-xs sm:text-base text-[#8C8C8C] font-body leading-relaxed max-w-2xl mx-auto">
            Instead of confusing blends and fine print, here is what you can expect on every RK Nutrition tub.
          </p>
        </div>

        {/* Mobile Horizontal Slider / Tablet & Desktop 2-Column Comparison Layout */}
        <div className="reveal-init flex overflow-x-auto snap-x snap-mandatory horizontal-scroll-track gap-3 pb-3 -mx-4 px-4 md:mx-0 md:px-0 md:pb-0 md:overflow-visible md:grid md:grid-cols-2 md:gap-6 lg:gap-8 items-stretch">
          
          {/* RK Nutrition Column (Highlighted Floating Surface) */}
          <div className="w-[82vw] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:shrink float-surface !border-[#E11D2E]/45 p-4 md:p-6 lg:p-8 relative overflow-hidden flex flex-col justify-between">
            {/* Ambient Highlight */}
            <div className="absolute top-0 right-0 w-36 h-36 bg-[#E11D2E]/12 rounded-full blur-2xl pointer-events-none" />
            
            <div className="relative z-10">
              {/* Column Header */}
              <div className="flex items-center justify-between pb-3 mb-4 md:pb-5 md:mb-6 border-b border-white/[0.07] gap-2">
                <div>
                  <span className="text-[9px] md:text-[10px] font-mono text-[#E11D2E] uppercase tracking-widest font-bold block">
                    RK NUTRITION STANDARD
                  </span>
                  <h3 className="font-heading text-lg md:text-2xl lg:text-3xl font-black text-[#F5F4F2] uppercase tracking-tight mt-0.5 md:mt-1">
                    WHAT YOU GET WITH RK
                  </h3>
                </div>
                <span className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-[#E11D2E]/20 border border-[#E11D2E] flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#E11D2E]" />
                </span>
              </div>

              {/* Rows */}
              <div className="space-y-3 md:space-y-5">
                {comparisonRows.map((row, idx) => (
                  <div key={idx} className="space-y-0.5 md:space-y-1 pb-2.5 md:pb-4 border-b border-white/[0.05] last:border-0 last:pb-0">
                    <span className="text-[9px] md:text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF] font-bold block">
                      {row.metric}
                    </span>
                    <div className="flex items-start gap-2 md:gap-2.5">
                      <Check className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#22C55E] shrink-0 mt-0.5" />
                      <p className="text-[11px] md:text-xs lg:text-sm text-[#F5F4F2] font-body leading-snug md:leading-relaxed font-medium">
                        {row.rk}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 pt-3 md:mt-8 md:pt-4 border-t border-white/[0.06] text-center">
              <span className="text-[10px] md:text-[11px] font-mono text-[#22C55E] uppercase tracking-wider font-bold">
                ✓ Clear batch details & expiry on every tub
              </span>
            </div>
          </div>

          {/* Industry Standard Column (Blended Subtle Panel) */}
          <div className="w-[82vw] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:shrink blend-tile !rounded-2xl p-4 md:p-6 lg:p-8 flex flex-col justify-between">
            <div>
              {/* Column Header */}
              <div className="flex items-center justify-between pb-3 mb-4 md:pb-5 md:mb-6 border-b border-white/[0.06] gap-2">
                <div>
                  <span className="text-[9px] md:text-[10px] font-mono text-[#777777] uppercase tracking-widest font-bold block">
                    THINGS TO WATCH OUT FOR
                  </span>
                  <h3 className="font-heading text-lg md:text-2xl lg:text-3xl font-bold text-[#8C8C8C] uppercase tracking-tight mt-0.5 md:mt-1">
                    COMMON LABEL CONFUSION
                  </h3>
                </div>
                <span className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-white/[0.04] border border-white/[0.1] flex items-center justify-center shrink-0">
                  <X className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#777777]" />
                </span>
              </div>

              {/* Rows */}
              <div className="space-y-3 md:space-y-5">
                {comparisonRows.map((row, idx) => (
                  <div key={idx} className="space-y-0.5 md:space-y-1 pb-2.5 md:pb-4 border-b border-white/[0.04] last:border-0 last:pb-0">
                    <span className="text-[9px] md:text-[10px] font-mono uppercase tracking-wider text-[#666666] font-semibold block">
                      {row.metric}
                    </span>
                    <div className="flex items-start gap-2 md:gap-2.5">
                      <X className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#EF4444] shrink-0 mt-0.5" />
                      <p className="text-[11px] md:text-xs lg:text-sm text-[#777777] font-body leading-snug md:leading-relaxed">
                        {row.industry}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 pt-3 md:mt-8 md:pt-4 border-t border-white/[0.05] text-center">
              <span className="text-[10px] md:text-[11px] font-mono text-[#777777] uppercase tracking-wider">
                ✕ Guesswork on dosages & ingredients
              </span>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
