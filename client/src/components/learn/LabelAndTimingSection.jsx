import { useState } from 'react';
import { Clock, Info } from 'lucide-react';

const LABEL_HOTSPOTS = [
  {
    id: 'serving',
    num: '01',
    title: 'Serving Size & Servings Per Container',
    detail: 'Always check whether the nutrition numbers are for 1 scoop, 2 scoops, or 100g. A large serving size can make protein numbers look higher than they actually are.'
  },
  {
    id: 'calories',
    num: '02',
    title: 'Total Calories, Carbs, Fats & Added Sugar',
    detail: 'Look beyond protein to see how much energy comes from carbohydrates, fats, and added sugars—especially in flavoured powders and mass gainers.'
  },
  {
    id: 'protein',
    num: '03',
    title: 'Protein Per Serving vs. Scoop Weight',
    detail: 'Divide protein grams by serving weight. For example, 24g protein in a 30g scoop is 80% protein, whereas 24g in a 60g scoop is 40%.'
  },
  {
    id: 'ingredients',
    num: '04',
    title: 'Ingredient Order (By Weight)',
    detail: 'Ingredients are listed from heaviest to lightest. The primary protein or carbohydrate source should appear at the start of the list.'
  },
  {
    id: 'blend',
    num: '05',
    title: 'Proprietary Blends',
    detail: 'A proprietary blend groups multiple ingredients under a single combined weight, hiding how much of each individual ingredient is inside.'
  },
  {
    id: 'allergens',
    num: '06',
    title: 'Allergen Declarations',
    detail: 'Check bold allergen notices for milk, soy, wheat, peanuts, tree nuts, or shared-equipment warnings.'
  },
  {
    id: 'caffeine',
    num: '07',
    title: 'Caffeine & Advisory Warnings',
    detail: 'Check exact caffeine per serving (in mg) and warnings regarding age limits, pregnancy, nursing, or medical conditions.'
  },
  {
    id: 'regulatory',
    num: '08',
    title: 'Batch, Expiry, Manufacturer & Regulatory Info',
    detail: 'Verify the batch number, manufacturing and expiry dates, manufacturer or marketer details, and valid FSSAI license number.'
  }
];

export default function LabelAndTimingSection() {
  const [activeSpot, setActiveSpot] = useState('serving');
  const currentSpot = LABEL_HOTSPOTS.find((s) => s.id === activeSpot) || LABEL_HOTSPOTS[0];

  return (
    <>
      {/* Chapter 07 — When Is Timing Important? */}
      <section id="timing" className="scroll-mt-8 bg-[#131313] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left: Visual 3-Layer Priority Pyramid (5 cols) */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="mx-auto w-[72%] p-3.5 bg-[#1B1B1B] border border-[#E11D2E]/50 text-center">
                <span className="text-[10px] font-mono uppercase text-[#E11D2E] font-bold block">Top • Smallest Impact</span>
                <span className="font-heading text-sm sm:text-base uppercase font-bold text-[#F5F4F2]">Specific Timing Context</span>
              </div>
              <div className="mx-auto w-[86%] p-4 bg-[#171717] border border-[#2A2A2A] text-center">
                <span className="text-[10px] font-mono uppercase text-[#9CA3AF] font-bold block">Middle • Steady Habit</span>
                <span className="font-heading text-base sm:text-lg uppercase font-bold text-[#F5F4F2]">Weekly Consistency</span>
              </div>
              <div className="w-full p-5 bg-[#0D0D0D] border-2 border-[#E11D2E] text-center">
                <span className="text-[10px] font-mono uppercase text-[#E11D2E] font-bold block">Base • Biggest Impact</span>
                <span className="font-heading text-lg sm:text-xl uppercase font-black text-[#F5F4F2]">Total Daily Food, Sleep &amp; Hydration</span>
              </div>
            </div>

            {/* Right: Context Explanation (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold">
                <Clock className="w-3.5 h-3.5" />
                <span>Chapter 07 • Timing Context</span>
              </div>
              <h2 className="font-heading text-3xl sm:text-4xl font-black uppercase tracking-tight text-[#F5F4F2]">
                When Does Timing Actually Matter?
              </h2>
              <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
                Online fitness advice often turns timing into strict rules, like needing a shake within minutes of finishing a set. In reality, total daily nutrition and regular meals matter far more than exact clock-watching.
              </p>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                Whether timing matters depends on the ingredient, your daily routine, age, and health—for instance, caffeine late at night can hurt sleep, whereas overall daily protein matters more than an exact minute window. There is no single universal schedule for everyone.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 08 — Interactive Fictional Sample Label Explorer */}
      <section id="labels" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              Chapter 08 • Label Literacy
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black uppercase tracking-tight text-[#F5F4F2]">
              How to Read a <span className="text-[#E11D2E]">Supplement Label.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body">
              Tap any numbered hotspot on this fictional sample label to see what to check before trusting front-of-pack claims.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Fictional Sample Nutrition Label (6 cols) */}
            <div className="lg:col-span-6 bg-[#141414] border-2 border-[#2D2D2D] p-5 sm:p-6 font-mono text-xs space-y-3">
              <div className="bg-[#E11D2E]/15 border border-[#E11D2E]/40 px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#F5F4F2] font-bold text-center">
                Fictional Sample Label — Educational Example Only
              </div>

              <div className="border-b-4 border-[#F5F4F2] pb-2 flex items-center justify-between">
                <span className="font-heading text-xl uppercase font-black text-[#F5F4F2]">Nutrition Facts</span>
                <button
                  type="button"
                  onClick={() => setActiveSpot('serving')}
                  className={`px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                    activeSpot === 'serving' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                  }`}
                >
                  01 Serving Size: 1 Scoop (35g) • 28 Servings
                </button>
              </div>

              <div className="space-y-2 border-b border-[#2A2A2A] pb-3">
                <div className="flex items-center justify-between">
                  <span className="text-[#CCCCCC]">Energy / Carbohydrates / Added Sugar</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('calories')}
                    className={`px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'calories' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    02 135 kcal • 3g Sugar
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#F5F4F2] font-bold">Protein</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('protein')}
                    className={`px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'protein' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    03 24g per 35g scoop
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-[11px] text-[#B0B0B0]">
                <div className="flex items-start justify-between gap-2">
                  <span>Ingredients: Sample Dairy Protein, Cocoa, Flavour...</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('ingredients')}
                    className={`shrink-0 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'ingredients' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    04 Order
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <span>Sample "Performance Blend" (2,500mg total)</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('blend')}
                    className={`shrink-0 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'blend' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    05 Blend
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <span>Contains: Milk &amp; Soy Lecithin</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('allergens')}
                    className={`shrink-0 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'allergens' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    06 Allergens
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <span>Advisory: Caffeine / Age Restriction Notice</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('caffeine')}
                    className={`shrink-0 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'caffeine' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    07 Warnings
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2 pt-2 border-t border-[#242424]">
                  <span>Batch: XX-000 • Exp: MM/YYYY • FSSAI Lic. No.</span>
                  <button
                    type="button"
                    onClick={() => setActiveSpot('regulatory')}
                    className={`shrink-0 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      activeSpot === 'regulatory' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    08 Batch &amp; FSSAI
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Active Hotspot Inspector (6 cols) */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-[#121212] border border-[#242424] p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2 text-xs font-mono text-[#E11D2E] font-bold">
                  <Info className="w-4 h-4" />
                  <span>ITEM {currentSpot.num} OF 08</span>
                </div>
                <h3 className="font-heading text-2xl uppercase font-bold text-[#F5F4F2]">
                  {currentSpot.title}
                </h3>
                <p className="text-sm sm:text-base text-[#C8C8C8] font-body leading-relaxed">
                  {currentSpot.detail}
                </p>
              </div>

              {/* Quick Hotspot Stepper Pills */}
              <div className="flex flex-wrap gap-2">
                {LABEL_HOTSPOTS.map((spot) => (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => setActiveSpot(spot.id)}
                    className={`px-3 py-1.5 text-[11px] font-mono border transition-colors cursor-pointer ${
                      activeSpot === spot.id
                        ? 'bg-[#E11D2E] border-[#E11D2E] text-white font-bold'
                        : 'bg-[#121212] border-[#242424] text-[#8C8C8C] hover:text-[#F5F4F2]'
                    }`}
                  >
                    {spot.num}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
