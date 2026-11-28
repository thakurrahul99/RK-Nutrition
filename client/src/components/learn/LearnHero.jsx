import { Link } from 'react-router-dom';
import { ArrowDown, BookOpen, Layers, Search, ShieldCheck } from 'lucide-react';

const CHAPTER_GROUPS = [
  {
    num: '01',
    title: 'Foundations',
    desc: 'Food-first nutrition & macros',
    href: '#basics',
    icon: BookOpen
  },
  {
    num: '02',
    title: 'Categories',
    desc: 'Protein, gainers, creatine & pre-workouts',
    href: '#protein',
    icon: Layers
  },
  {
    num: '03',
    title: 'Compare & Labels',
    desc: 'Side-by-side overview & sample label',
    href: '#comparison',
    icon: Search
  },
  {
    num: '04',
    title: 'Myths & Safety',
    desc: 'Timing context, myth-busting & age safety',
    href: '#myths',
    icon: ShieldCheck
  }
];

export default function LearnHero() {
  return (
    <section className="relative bg-[#0B0B0B] border-b border-[#1D1D1D] overflow-hidden">
      <div
        className="absolute -top-24 right-0 w-[420px] h-[420px] bg-[radial-gradient(circle,rgba(225,29,46,0.1)_0%,transparent_70%)] pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-16 sm:pb-16">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-8">
          <Link
            to="/"
            className="hover:text-[#F5F4F2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
          >
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[#E11D2E]">Nutrition Discovery Center</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Editorial Typography */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2.5 text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-semibold">
              <span className="w-6 h-[1.5px] bg-[#E11D2E]" aria-hidden="true" />
              <span>Independent Nutrition Guide</span>
            </div>

            <h1 className="font-heading text-3xl min-[380px]:text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight leading-[0.98] text-[#F5F4F2]">
              Beyond the <br />
              <span className="text-[#E11D2E]">Supplement</span> <br />
              Label.
            </h1>

            <p className="max-w-xl text-sm sm:text-base md:text-lg text-[#B5B5B5] font-body leading-relaxed">
              Supplements are often sold with loud promises and fine print. Explore how everyday nutrition works, what common categories do, and where their limits lie.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="#basics"
                className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-mono uppercase tracking-widest text-[#F5F4F2] hover:text-[#E11D2E] transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
              >
                <span className="w-8 h-8 rounded-full border border-[#2C2C2C] group-hover:border-[#E11D2E] flex items-center justify-center transition-colors motion-reduce:transition-none">
                  <ArrowDown className="w-3.5 h-3.5 text-[#E11D2E]" aria-hidden="true" />
                </span>
                <span>Start exploring</span>
              </a>
              <span className="text-xs font-mono text-[#7C7C7C]">
                Educational only • No product pitches
              </span>
            </div>
          </div>

          {/* Right: Conceptual 4-Lens Framework Diagram */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-sm bg-[#111111] border border-[#222222] p-6 sm:p-7">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] mb-4">
                <span>How to evaluate any supplement</span>
              </div>

              <svg
                viewBox="0 0 320 220"
                className="w-full h-auto"
                role="img"
                aria-label="Conceptual diagram: Food Foundation connects to Ingredients and Label Literacy, leading to Age and Health Context"
              >
                <line x1="160" y1="54" x2="74" y2="112" stroke="#2E2E2E" strokeWidth="1.5" strokeDasharray="4 4" />
                <line x1="160" y1="54" x2="246" y2="112" stroke="#2E2E2E" strokeWidth="1.5" strokeDasharray="4 4" />
                <line x1="74" y1="136" x2="160" y2="176" stroke="#2E2E2E" strokeWidth="1.5" />
                <line x1="246" y1="136" x2="160" y2="176" stroke="#2E2E2E" strokeWidth="1.5" />

                <rect x="84" y="12" width="152" height="44" rx="4" fill="#181818" stroke="#E11D2E" strokeWidth="1.5" />
                <text x="160" y="32" textAnchor="middle" fill="#F5F4F2" fontSize="11" fontWeight="700" fontFamily="sans-serif">
                  Food Foundation
                </text>
                <text x="160" y="47" textAnchor="middle" fill="#9CA3AF" fontSize="9" fontFamily="monospace">
                  Meals • Sleep • Water
                </text>

                <rect x="14" y="96" width="120" height="42" rx="4" fill="#161616" stroke="#2E2E2E" strokeWidth="1.2" />
                <text x="74" y="115" textAnchor="middle" fill="#F5F4F2" fontSize="10.5" fontWeight="700" fontFamily="sans-serif">
                  Ingredients
                </text>
                <text x="74" y="129" textAnchor="middle" fill="#8C8C8C" fontSize="9" fontFamily="monospace">
                  Role &amp; Limits
                </text>

                <rect x="186" y="96" width="120" height="42" rx="4" fill="#161616" stroke="#2E2E2E" strokeWidth="1.2" />
                <text x="246" y="115" textAnchor="middle" fill="#F5F4F2" fontSize="10.5" fontWeight="700" fontFamily="sans-serif">
                  Label Literacy
                </text>
                <text x="246" y="129" textAnchor="middle" fill="#8C8C8C" fontSize="9" fontFamily="monospace">
                  Serving vs. Scoop
                </text>

                <rect x="74" y="168" width="172" height="42" rx="4" fill="#181818" stroke="#333333" strokeWidth="1.2" />
                <text x="160" y="187" textAnchor="middle" fill="#F5F4F2" fontSize="10.5" fontWeight="700" fontFamily="sans-serif">
                  Age &amp; Health Context
                </text>
                <text x="160" y="201" textAnchor="middle" fill="#E11D2E" fontSize="9" fontFamily="monospace">
                  Individual Suitability
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* 4-Group Chapter Explorer */}
        <nav aria-label="Learn chapters" className="mt-12 pt-8 border-t border-[#1D1D1D] grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {CHAPTER_GROUPS.map((chapter) => {
            const Icon = chapter.icon;
            return (
              <a
                key={chapter.num}
                href={chapter.href}
                className="group p-4 bg-[#111111] hover:bg-[#171717] border-t-2 border-t-[#242424] hover:border-t-[#E11D2E] transition-colors motion-reduce:transition-none flex flex-col justify-between min-h-[92px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono text-[#E11D2E] font-bold">{chapter.num}</span>
                  <Icon className="w-4 h-4 text-[#7C7C7C] group-hover:text-[#E11D2E] transition-colors motion-reduce:transition-none" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-heading text-base sm:text-lg font-bold text-[#F5F4F2]">
                    {chapter.title}
                  </h2>
                  <p className="text-xs text-[#9CA3AF] font-body mt-0.5 leading-snug">
                    {chapter.desc}
                  </p>
                </div>
              </a>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
