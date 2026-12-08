import { Link } from 'react-router-dom';
import { Dumbbell, Sparkles, Zap, Flame, ArrowRight } from 'lucide-react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

const TEASER_TILES = [
  {
    title: 'Nutrition Basics',
    benefit: 'How protein, carbs, and fats work together before any supplement.',
    icon: Dumbbell,
    badge: 'Food First'
  },
  {
    title: 'Protein Types',
    benefit: 'Comparing whey concentrate, isolate, casein, and plant proteins.',
    icon: Sparkles,
    badge: 'Macros'
  },
  {
    title: 'Creatine & Energy',
    benefit: 'What creatine is, how it works in muscle, and what studies look at.',
    icon: Zap,
    badge: 'Research'
  },
  {
    title: 'Reading Labels',
    benefit: 'How to check serving sizes, added sugar, and blend disclosures.',
    icon: Flame,
    badge: 'Guide'
  }
];

export default function SupplementEducationSection() {
  const containerRef = useScrollReveal();

  return (
    <section 
      id="supplement-education"
      ref={containerRef}
      aria-label="Supplement Education Teaser"
      className="py-8 sm:py-11 lg:py-14 bg-transparent relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="reveal-init flex flex-col md:flex-row md:items-end justify-between mb-7 sm:mb-10 gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9CA3AF] font-bold">
                THE NUTRITION GUIDE
              </span>
            </div>
            <h2 className="font-heading text-3xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-bold tracking-tight">
              UNDERSTAND <span className="text-[#E11D2E]">WHAT YOU TAKE.</span>
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#8C8C8C] font-body leading-relaxed">
              Independent guides on protein, weight gain, creatine, pre-workouts, and how to read any supplement label.
            </p>
          </div>

          <Link
            to="/learn"
            className="group inline-flex items-center gap-2 text-xs font-heading uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors font-bold self-start md:self-end py-1"
          >
            <span>Learn More in Our Guide</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1.5" />
          </Link>
        </div>

        {/* 4 Compact Interactive Tiles with Staggered Scroll Reveal */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {TEASER_TILES.map((tile, idx) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.title}
                to="/learn"
                className={`reveal-init stagger-${idx + 1} float-card-category group relative p-4 sm:p-5 flex flex-col justify-between overflow-hidden cursor-pointer`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-9 h-9 rounded-lg bg-[#E11D2E]/10 border border-[#E11D2E]/20 text-[#E11D2E] group-hover:bg-[#E11D2E]/15 group-hover:border-[#E11D2E]/45 flex items-center justify-center transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="rounded-md text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF] bg-white/[0.04] px-2 py-0.5 border border-white/[0.06]">
                      {tile.badge}
                    </span>
                  </div>
                  <h3 className="font-heading text-base sm:text-lg uppercase font-bold text-[#F5F4F2] tracking-tight group-hover:text-white transition-colors">
                    {tile.title}
                  </h3>
                  <p className="text-xs text-[#8C8C8C] font-body mt-1.5 leading-relaxed line-clamp-2">
                    {tile.benefit}
                  </p>
                </div>

                <div className="pt-3 mt-4 border-t border-white/[0.05] flex items-center justify-between text-[11px] font-mono text-[#8C8C8C] group-hover:text-[#F5F4F2] transition-colors">
                  <span>Read Guide</span>
                  <span className="text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1">→</span>
                </div>
              </Link>
            );
          })}
        </div>

      </div>
    </section>
  );
}
