import { useState } from 'react';
import { ChevronDown, ShieldAlert } from 'lucide-react';

export default function GainersAndCreatineSection() {
  const [showGainerTypes, setShowGainerTypes] = useState(false);
  const [showCreatineDeep, setShowCreatineDeep] = useState(false);

  return (
    <>
      {/* 03 — Weight Gain & Mass Gainers */}
      <section id="gainers" className="scroll-mt-8 bg-[#141414] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              03 • Weight Gain &amp; Mass Gainers
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
              What is inside a <span className="text-[#E11D2E]">gainer?</span>
            </h2>
            <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
              Weight changes depend on total daily calories over time—not on any single powder. Mass gainers are simply calorie-dense shakes that combine carbohydrates and protein.
            </p>
          </div>

          {/* Conceptual Ingredient Proportion Illustration (no arbitrary % claims) */}
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#8C8C8C]">
              <span>Conceptual Ingredient Mix</span>
              <span>Exact ratios vary widely by product</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-7 bg-[#F59E0B]/20 border-l-4 border-[#F59E0B] p-4">
                <span className="text-xs font-mono uppercase text-[#F59E0B] font-bold block">Primary Share</span>
                <span className="font-heading text-lg font-bold text-[#F5F4F2] block mt-0.5">Carbohydrate Base</span>
                <p className="text-xs text-[#B0B0B0] font-body mt-1">
                  Maltodextrin, dextrose, oat flour, or sweet potato—where most calories come from.
                </p>
              </div>
              <div className="sm:col-span-3 bg-[#E11D2E]/15 border-l-4 border-[#E11D2E] p-4">
                <span className="text-xs font-mono uppercase text-[#E11D2E] font-bold block">Secondary</span>
                <span className="font-heading text-lg font-bold text-[#F5F4F2] block mt-0.5">Protein</span>
                <p className="text-xs text-[#B0B0B0] font-body mt-1">
                  Whey, casein, or plant protein.
                </p>
              </div>
              <div className="sm:col-span-2 bg-[#1D1D1D] border-l-4 border-[#4A4A4A] p-4">
                <span className="text-xs font-mono uppercase text-[#9CA3AF] font-bold block">Small</span>
                <span className="font-heading text-lg font-bold text-[#F5F4F2] block mt-0.5">Extras</span>
                <p className="text-xs text-[#9CA3AF] font-body mt-1">
                  Fats, flavours, gums.
                </p>
              </div>
            </div>

            <div>
              <button
                type="button"
                aria-expanded={showGainerTypes}
                aria-controls="gainer-types-panel"
                onClick={() => setShowGainerTypes((prev) => !prev)}
                className="inline-flex items-center gap-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
              >
                <span>{showGainerTypes ? 'Hide details' : 'Formulation types, food options & limitations'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${showGainerTypes ? 'rotate-180 text-[#E11D2E]' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {showGainerTypes && (
                <div
                  id="gainer-types-panel"
                  className="mt-3 pt-4 border-t border-[#222222] grid grid-cols-1 md:grid-cols-3 gap-5 text-xs sm:text-sm font-body text-[#B0B0B0] leading-relaxed"
                >
                  <div>
                    <strong className="text-[#F5F4F2] block mb-1">Two Common Styles</strong>
                    High-carb formulas lean on fast-digesting sugars/starches; oat-based blends include more protein and slower carbs.
                  </div>
                  <div>
                    <strong className="text-[#F5F4F2] block mb-1">Food-First Calories</strong>
                    Milk, bananas, oats, rice, nuts, and peanut butter add energy alongside fibre and micronutrients.
                  </div>
                  <div>
                    <strong className="text-[#F5F4F2] block mb-1">Limitations</strong>
                    Large scoop sizes can feel heavy on digestion and easily push daily sugar higher than intended.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 04 — Creatine */}
      <section id="creatine" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              04 • Creatine Explained
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
              Cellular energy, <span className="text-[#E11D2E]">simplified.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
              Creatine is a natural compound made in the body and found in foods like meat and fish. Most of it sits in muscle, helping recycle quick energy during brief, intense effort.
            </p>
          </div>

          {/* Horizontal Stepped Timeline (distinct from boxed cards) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 relative">
            <div className="pl-4 border-l-2 border-[#E11D2E] md:border-l-0 md:border-t-2 md:pt-4 md:pl-0">
              <span className="text-xs font-mono text-[#E11D2E] font-bold">01 • Stored in Muscle</span>
              <h3 className="font-heading text-xl font-bold text-[#F5F4F2] mt-1">Energy Reserve</h3>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body mt-1 leading-relaxed">
                Skeletal muscle holds creatine as a ready-to-use reserve for sudden energy demand.
              </p>
            </div>

            <div className="pl-4 border-l-2 border-[#333333] md:border-l-0 md:border-t-2 md:pt-4 md:pl-0">
              <span className="text-xs font-mono text-[#8C8C8C] font-bold">02 • Quick-Burst Effort</span>
              <h3 className="font-heading text-xl font-bold text-[#F5F4F2] mt-1">Rapid Demand</h3>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body mt-1 leading-relaxed">
                Heavy lifts or short sprints burn through immediate cellular energy within seconds.
              </p>
            </div>

            <div className="pl-4 border-l-2 border-[#333333] md:border-l-0 md:border-t-2 md:pt-4 md:pl-0">
              <span className="text-xs font-mono text-[#8C8C8C] font-bold">03 • Rapid Recycling</span>
              <h3 className="font-heading text-xl font-bold text-[#F5F4F2] mt-1">Energy Turnover</h3>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body mt-1 leading-relaxed">
                Creatine helps regenerate quick cellular energy for repeated high-intensity sets.
              </p>
            </div>
          </div>

          {/* Forms & Expandable Safety/Misconceptions */}
          <div className="pt-6 border-t border-[#1D1D1D] space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm font-body">
              <p className="text-[#CCCCCC] leading-relaxed">
                <strong className="text-[#F5F4F2]">Common forms:</strong> Creatine monohydrate is the most widely studied form. Newer forms (such as HCl or buffered) claim better solubility, though evidence showing clear advantages remains limited.
              </p>
              <p className="text-[#9CA3AF] leading-relaxed">
                <strong className="text-[#F5F4F2]">What research examines:</strong> Studies look at repeated short bursts of strength work and muscle water retention—while noting that individual responses vary.
              </p>
            </div>

            <button
              type="button"
              aria-expanded={showCreatineDeep}
              aria-controls="creatine-notes-panel"
              onClick={() => setShowCreatineDeep((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
            >
              <span>{showCreatineDeep ? 'Hide notes' : 'Misconceptions & safety notes'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${showCreatineDeep ? 'rotate-180 text-[#E11D2E]' : ''}`}
                aria-hidden="true"
              />
            </button>

            {showCreatineDeep && (
              <div
                id="creatine-notes-panel"
                className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm font-body text-[#B0B0B0]"
              >
                <div className="p-4 bg-[#121212]">
                  <strong className="text-[#F5F4F2] block mb-1">Not a steroid or hormone</strong>
                  Small scale-weight changes are usually from extra water held inside muscle cells, not sudden body fat.
                </div>
                <div className="p-4 bg-[#181213] border-l-2 border-[#E11D2E] flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <strong className="text-[#F5F4F2] block mb-1">Age &amp; health context</strong>
                    Mild stomach discomfort can occur. Anyone under 18 or with kidney or medical conditions should consult a qualified doctor first.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
