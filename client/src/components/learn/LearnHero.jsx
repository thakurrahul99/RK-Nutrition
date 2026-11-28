import { Link } from 'react-router-dom';
import { ArrowDown, BookOpen, Layers, Search, ShieldCheck, Sparkles } from 'lucide-react';

const CHAPTER_GROUPS = [
  {
    num: '01',
    title: 'Foundations',
    desc: 'Food-first nutrition, macros, and calories',
    href: '#basics',
    icon: BookOpen
  },
  {
    num: '02',
    title: 'Categories',
    desc: 'Protein, gainers, creatine, and pre-workouts',
    href: '#protein',
    icon: Layers
  },
  {
    num: '03',
    title: 'Label & Compare',
    desc: 'Compare categories and inspect a sample label',
    href: '#comparison',
    icon: Search
  },
  {
    num: '04',
    title: 'Reality & Safety',
    desc: 'Timing context, myths vs facts, and age safety',
    href: '#myths',
    icon: ShieldCheck
  }
];

export default function LearnHero() {
  return (
    <section className="relative bg-[#0B0B0B] border-b border-[#1E1E1E] overflow-hidden">
      {/* Subtle architectural background lines */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none select-none bg-tech-grid"
        aria-hidden="true"
      />
      <div
        className="absolute -top-24 right-0 w-[420px] h-[420px] bg-[radial-gradient(circle,rgba(225,29,46,0.12)_0%,transparent_70%)] pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-16 sm:pb-16">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] font-mono text-[#7C7C7C] mb-8 uppercase tracking-wider">
          <Link to="/" className="hover:text-[#F5F4F2] transition-colors">
            Home
          </Link>
          <span>/</span>
          <span className="text-[#E11D2E]">Nutrition Discovery Center</span>
        </nav>

        {/* Asymmetric Editorial Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Editorial Typography (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2.5 text-[11px] font-mono uppercase tracking-[0.22em] text-[#E11D2E] font-semibold">
              <span className="w-6 h-[1.5px] bg-[#E11D2E]" />
              <span>Independent Learning Resource</span>
            </div>

            <h1 className="font-heading text-4xl min-[380px]:text-5xl sm:text-6xl lg:text-7xl font-black uppercase tracking-tight leading-[0.94] text-[#F5F4F2]">
              Beyond the <br />
              <span className="text-[#E11D2E]">Supplement</span> <br />
              Label.
            </h1>

            <p className="max-w-xl text-sm sm:text-base md:text-lg text-[#B5B5B5] font-body leading-relaxed">
              Supplements are often sold with loud promises and fine print. Explore how everyday nutrition works, what common supplement categories actually do, and where their limits lie.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="#basics"
                className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-widest text-[#F5F4F2] hover:text-[#E11D2E] transition-colors group"
              >
                <span className="w-8 h-8 rounded-full border border-[#2C2C2C] group-hover:border-[#E11D2E] flex items-center justify-center transition-colors">
                  <ArrowDown className="w-3.5 h-3.5 text-[#E11D2E]" />
                </span>
                <span>Start Exploring</span>
              </a>
              <span className="text-[11px] font-mono text-[#6E6E6E]">
                • No product pitches • No personalised dosing
              </span>
            </div>
          </div>

          {/* Right: Editorial Nutrition Science SVG Diagram (5 cols) */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-sm bg-[#111111] border border-[#222222] p-6 sm:p-8 relative">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#777777] mb-5">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-[#E11D2E]" />
                  Framework
                </span>
                <span>4 Lenses</span>
              </div>

              <svg
                viewBox="0 0 320 230"
                className="w-full h-auto"
                role="img"
                aria-label="Diagram showing Food Foundation, Category Purpose, Label Literacy, and Safety Context"
              >
                {/* Connecting lines */}
                <line x1="160" y1="54" x2="72" y2="122" stroke="#2D2D2D" strokeWidth="1.5" strokeDasharray="4 4" />
                <line x1="160" y1="54" x2="248" y2="122" stroke="#2D2D2D" strokeWidth="1.5" strokeDasharray="4 4" />
                <line x1="72" y1="122" x2="160" y2="188" stroke="#2D2D2D" strokeWidth="1.5" />
                <line x1="248" y1="122" x2="160" y2="188" stroke="#2D2D2D" strokeWidth="1.5" />

                {/* Top Node: Food First */}
                <rect x="88" y="14" width="144" height="44" rx="4" fill="#181818" stroke="#E11D2E" strokeWidth="1.5" />
                <text x="160" y="34" textAnchor="middle" fill="#F5F4F2" fontSize="11" fontWeight="700" fontFamily="sans-serif">
                  FOOD FOUNDATION
                </text>
                <text x="160" y="49" textAnchor="middle" fill="#9CA3AF" fontSize="9" fontFamily="monospace">
                  Meals • Sleep • Hydration
                </text>

                {/* Left Node: Ingredients */}
                <rect x="14" y="98" width="116" height="44" rx="4" fill="#161616" stroke="#2D2D2D" strokeWidth="1.2" />
                <text x="72" y="118" textAnchor="middle" fill="#F5F4F2" fontSize="10" fontWeight="700" fontFamily="sans-serif">
                  INGREDIENTS
                </text>
                <text x="72" y="132" textAnchor="middle" fill="#8C8C8C" fontSize="8.5" fontFamily="monospace">
                  Role &amp; Limits
                </text>

                {/* Right Node: Labels */}
                <rect x="190" y="98" width="116" height="44" rx="4" fill="#161616" stroke="#2D2D2D" strokeWidth="1.2" />
                <text x="248" y="118" textAnchor="middle" fill="#F5F4F2" fontSize="10" fontWeight="700" fontFamily="sans-serif">
                  LABEL LITERACY
                </text>
                <text x="248" y="132" textAnchor="middle" fill="#8C8C8C" fontSize="8.5" fontFamily="monospace">
                  Serving vs. Scoop
                </text>

                {/* Bottom Node: Context & Safety */}
                <rect x="80" y="168" width="160" height="44" rx="4" fill="#181818" stroke="#333333" strokeWidth="1.2" />
                <text x="160" y="188" textAnchor="middle" fill="#F5F4F2" fontSize="10.5" fontWeight="700" fontFamily="sans-serif">
                  AGE &amp; HEALTH CONTEXT
                </text>
                <text x="160" y="202" textAnchor="middle" fill="#E11D2E" fontSize="8.5" fontFamily="monospace">
                  Individual Suitability
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* 4-Group Visual Chapter Explorer */}
        <div className="mt-12 pt-8 border-t border-[#1D1D1D] grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {CHAPTER_GROUPS.map((chapter) => {
            const Icon = chapter.icon;
            return (
              <a
                key={chapter.num}
                href={chapter.href}
                className="group p-4 bg-[#121212] hover:bg-[#171717] border border-[#202020] hover:border-[#E11D2E]/50 transition-all duration-200 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono text-[#E11D2E] font-bold">{chapter.num}</span>
                  <Icon className="w-4 h-4 text-[#6E6E6E] group-hover:text-[#E11D2E] transition-colors" />
                </div>
                <div>
                  <h2 className="font-heading text-base sm:text-lg uppercase font-bold text-[#F5F4F2] tracking-wide">
                    {chapter.title}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-[#8C8C8C] font-body mt-0.5 leading-snug">
                    {chapter.desc}
                  </p>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
