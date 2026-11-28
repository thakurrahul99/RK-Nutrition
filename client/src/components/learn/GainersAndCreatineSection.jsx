import { useState } from 'react';
import { ChevronDown, ArrowRight, ShieldAlert } from 'lucide-react';

export default function GainersAndCreatineSection() {
  const [showGainerTypes, setShowGainerTypes] = useState(false);
  const [showCreatineDeep, setShowCreatineDeep] = useState(false);

  return (
    <>
      {/* Chapter 03 — Weight Gain & Mass Gainers */}
      <section id="gainers" className="scroll-mt-8 bg-[#141414] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
                Chapter 03 • Weight Gain &amp; Mass Gainers
              </span>
              <h2 className="font-heading text-3xl sm:text-5xl font-black uppercase tracking-tight text-[#F5F4F2]">
                What Is Inside a <span className="text-[#E11D2E]">Gainer?</span>
              </h2>
              <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
                Weight changes happen over time based on total daily calories—not from drinking one type of powder. Mass gainers are simply high-calorie shakes combining carbohydrates and protein.
              </p>
            </div>
            <div className="lg:col-span-5 text-xs font-mono text-[#8C8C8C] lg:text-right">
              No single product is required to gain weight.
            </div>
          </div>

          {/* Visual Composition Breakdown Bar */}
          <div className="bg-[#0D0D0D] border border-[#242424] p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C]">
              <span>Typical Mass Gainer Macro Split (Illustrative)</span>
              <span>Mostly Carbohydrates</span>
            </div>

            <div className="w-full h-8 flex overflow-hidden border border-[#262626]">
              <div
                className="bg-[#F59E0B]/85 h-full flex items-center justify-center text-[10px] font-mono font-bold text-[#0B0B0B]"
                style={{ width: '68%' }}
              >
                CARBS (~65–75%)
              </div>
              <div
                className="bg-[#E11D2E] h-full flex items-center justify-center text-[10px] font-mono font-bold text-[#F5F4F2]"
                style={{ width: '22%' }}
              >
                PROTEIN (~15–25%)
              </div>
              <div
                className="bg-[#2C2C2C] h-full flex items-center justify-center text-[10px] font-mono text-[#CCCCCC]"
                style={{ width: '10%' }}
              >
                OTHER
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs font-body text-[#9CA3AF]">
              <div>
                <span className="text-[#F59E0B] font-bold block mb-1">Carbohydrate Base</span>
                Usually maltodextrin, dextrose, oat flour, or sweet potato powder—this is where most of the calories come from.
              </div>
              <div>
                <span className="text-[#E11D2E] font-bold block mb-1">Protein Fraction</span>
                Often a mix of whey, casein, or plant protein to contribute protein alongside the carbs.
              </div>
              <div>
                <span className="text-[#F5F4F2] font-bold block mb-1">Food-First Alternative</span>
                Home shakes using milk, bananas, oats, and peanut butter offer calories along with fibre and natural nutrients.
              </div>
            </div>

            {/* Level 3 Expandable */}
            <div className="pt-2 border-t border-[#1D1D1D]">
              <button
                type="button"
                aria-expanded={showGainerTypes}
                onClick={() => setShowGainerTypes((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer"
              >
                <span>{showGainerTypes ? 'Hide' : 'Read more:'} Formulation types &amp; limitations</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showGainerTypes ? 'rotate-180 text-[#E11D2E]' : ''}`} />
              </button>

              {showGainerTypes && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-body text-[#A8A8A8] leading-relaxed">
                  <div className="p-4 bg-[#141414] border border-[#222222]">
                    <strong className="text-[#F5F4F2] block mb-1">Two Common Types</strong>
                    High-ratio gainers lean heavily on simple/fast carbs for maximum calories, while "leaner" blends use oats or whole-grain carbs with a higher share of protein.
                  </div>
                  <div className="p-4 bg-[#141414] border border-[#222222]">
                    <strong className="text-[#F5F4F2] block mb-1">Main Limitations</strong>
                    Serving sizes are often huge (100g–300g), which can feel heavy on digestion and easily push daily sugar or calorie intake higher than intended.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 04 — Creatine */}
      <section id="creatine" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              Chapter 04 • Creatine Explained
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black uppercase tracking-tight text-[#F5F4F2]">
              Cellular Energy, <span className="text-[#E11D2E]">Simplified.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
              Creatine is a natural compound made by your body and found in foods like meat and fish. Most of it is stored in muscle, where it helps recycle quick energy during short, intense bursts of effort.
            </p>
          </div>

          {/* 3-Step Visual Energy Cycle */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <div className="p-5 bg-[#121212] border border-[#222222] flex flex-col justify-between">
              <span className="text-[10px] font-mono text-[#E11D2E] font-bold">STEP 01</span>
              <div className="my-3">
                <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2]">Stored in Muscle</h3>
                <p className="text-xs text-[#9CA3AF] font-body mt-1 leading-relaxed">
                  Skeletal muscle holds creatine as a ready-to-use reserve for rapid energy demand.
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#444444] hidden md:block self-end" />
            </div>

            <div className="p-5 bg-[#121212] border border-[#222222] flex flex-col justify-between">
              <span className="text-[10px] font-mono text-[#E11D2E] font-bold">STEP 02</span>
              <div className="my-3">
                <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2]">Quick-Burst Effort</h3>
                <p className="text-xs text-[#9CA3AF] font-body mt-1 leading-relaxed">
                  Heavy lifts or short sprints burn through immediate cellular energy within seconds.
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#444444] hidden md:block self-end" />
            </div>

            <div className="p-5 bg-[#121212] border border-[#222222] flex flex-col justify-between">
              <span className="text-[10px] font-mono text-[#E11D2E] font-bold">STEP 03</span>
              <div className="my-3">
                <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2]">Rapid Recycling</h3>
                <p className="text-xs text-[#9CA3AF] font-body mt-1 leading-relaxed">
                  Creatine donates a phosphate group to help regenerate quick energy for repeated efforts.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#6E6E6E]">Studied in sports science</span>
            </div>
          </div>

          {/* Forms & Expandable Research/Safety */}
          <div className="bg-[#111111] border border-[#202020] p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm font-body">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#E11D2E] font-bold block mb-1">
                  Common Forms
                </span>
                <p className="text-[#CCCCCC] leading-relaxed">
                  <strong>Creatine Monohydrate</strong> is the most widely researched form. Newer variants (HCl, buffered) claim better solubility, though strong evidence showing superior results remains limited.
                </p>
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8C8C8C] font-bold block mb-1">
                  What Research Examines
                </span>
                <p className="text-[#9CA3AF] leading-relaxed">
                  Studies focus on repeated high-intensity exercise, strength output, and muscle water retention—while noting that individual responses vary.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#1D1D1D]">
              <button
                type="button"
                aria-expanded={showCreatineDeep}
                onClick={() => setShowCreatineDeep((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer"
              >
                <span>{showCreatineDeep ? 'Hide' : 'Show'} misconceptions &amp; safety notes</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showCreatineDeep ? 'rotate-180 text-[#E11D2E]' : ''}`} />
              </button>

              {showCreatineDeep && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-body text-[#A8A8A8]">
                  <div className="p-4 bg-[#161616] border border-[#242424]">
                    <strong className="text-[#F5F4F2] block mb-1">Common Misconceptions</strong>
                    Creatine is not a steroid or hormone. Small scale-weight changes are typically from extra water held inside muscle tissue, not sudden body fat.
                  </div>
                  <div className="p-4 bg-[#181213] border border-[#E11D2E]/35 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-[#F5F4F2] block mb-1">Safety &amp; Age Context</strong>
                      Mild stomach upset can occur in some people. Anyone under 18 or with kidney or medical conditions should consult a qualified doctor first.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
