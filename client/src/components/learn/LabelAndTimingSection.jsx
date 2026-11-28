import { useState } from 'react';
import { Clock, Info, ExternalLink } from 'lucide-react';

const LABEL_HOTSPOTS = [
  {
    id: 'serving',
    num: '01',
    title: 'Serving Size & Servings Per Container',
    detail: 'Always check whether nutrition numbers apply to 1 scoop, 2 scoops, or 100g. A large serving size can make protein numbers appear higher than they are.'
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
    detail: 'Compare protein grams against scoop weight. A 24g protein number inside a 30g scoop is very different from 24g inside a 60g scoop.'
  },
  {
    id: 'ingredients',
    num: '04',
    title: 'Ingredient Order (By Weight)',
    detail: 'Ingredients are listed from heaviest to lightest. The main protein or carbohydrate source should appear first.'
  },
  {
    id: 'blend',
    num: '05',
    title: 'Proprietary Blends',
    detail: 'A proprietary blend groups several ingredients under one combined weight, hiding how much of each ingredient is actually inside.'
  },
  {
    id: 'allergens',
    num: '06',
    title: 'Allergen Declarations',
    detail: 'Check bold allergen notices for milk, soy, wheat, peanuts, tree nuts, or shared-equipment statements.'
  },
  {
    id: 'caffeine',
    num: '07',
    title: 'Caffeine & Advisory Warnings',
    detail: 'Check exact caffeine per serving (in mg) and advisory warnings for age limits, pregnancy, nursing, or medical conditions.'
  },
  {
    id: 'regulatory',
    num: '08',
    title: 'Batch, Expiry, Manufacturer & Regulatory Info',
    detail: 'Verify the batch number, manufacturing and expiry dates, manufacturer or marketer address, and valid FSSAI license number.'
  }
];

export default function LabelAndTimingSection() {
  const [activeSpot, setActiveSpot] = useState('serving');
  const currentSpot = LABEL_HOTSPOTS.find((s) => s.id === activeSpot) || LABEL_HOTSPOTS[0];

  return (
    <>
      {/* 07 — When Is Timing Important? */}
      <section id="timing" className="scroll-mt-20 bg-[#131313] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-2">
              <div className="mx-auto w-[72%] py-3 px-4 bg-[#1D1D1D] text-center">
                <span className="text-[10px] font-mono uppercase text-[#E11D2E] font-bold block">Top • Smallest Impact</span>
                <span className="font-heading text-sm sm:text-base font-bold text-[#F5F4F2]">Specific Timing Context</span>
              </div>
              <div className="mx-auto w-[86%] py-3.5 px-4 bg-[#181818] text-center">
                <span className="text-[10px] font-mono uppercase text-[#9CA3AF] font-bold block">Middle • Steady Habit</span>
                <span className="font-heading text-base sm:text-lg font-bold text-[#F5F4F2]">Weekly Consistency</span>
              </div>
              <div className="w-full py-4 px-5 bg-[#0B0B0B] border-t-2 border-[#E11D2E] text-center">
                <span className="text-[10px] font-mono uppercase text-[#E11D2E] font-bold block">Base • Biggest Impact</span>
                <span className="font-heading text-lg sm:text-xl font-black text-[#F5F4F2]">Total Daily Food, Sleep &amp; Hydration</span>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>07 • Timing Context</span>
              </div>
              <h2 className="font-heading text-3xl sm:text-4xl font-black tracking-tight text-[#F5F4F2]">
                When does timing actually matter?
              </h2>
              <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
                Online advice often turns timing into strict rules, like needing a shake within minutes of finishing a set. In reality, overall daily nutrition and regular meals matter far more than exact clock-watching.
              </p>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                Whether timing matters depends on the ingredient, your daily schedule, age, and health—for example, caffeine late at night can affect sleep, whereas total daily protein matters more than an exact minute window. No single schedule fits everyone.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 08 — Interactive Fictional Sample Label Explorer */}
      <section id="labels" className="scroll-mt-20 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              08 • Label Literacy
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
              How to read a <span className="text-[#E11D2E]">supplement label.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body">
              Tap any numbered hotspot on this fictional sample label to see what to check before trusting front-of-pack claims.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Fictional Sample Nutrition Label (6 cols) */}
            <div className="lg:col-span-6 bg-[#141414] border border-[#2D2D2D] p-4 sm:p-6 font-mono text-xs space-y-3">
              <div className="bg-[#E11D2E]/15 border border-[#E11D2E]/40 px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#F5F4F2] font-bold text-center">
                Fictional Sample Label — Educational Example Only
              </div>

              <div className="border-b-2 border-[#F5F4F2] pb-3 flex flex-wrap items-center justify-between gap-2.5">
                <span className="font-heading text-xl uppercase font-black text-[#F5F4F2]">Nutrition Facts</span>
                <button
                  type="button"
                  aria-pressed={activeSpot === 'serving'}
                  onClick={() => setActiveSpot('serving')}
                  className={`px-3 py-2 min-h-[44px] text-[11px] font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                    activeSpot === 'serving' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                  }`}
                >
                  01 Sample Serving Size
                </button>
              </div>

              <div className="space-y-2.5 border-b border-[#2A2A2A] pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[#CCCCCC]">Energy / Carbs / Added Sugar</span>
                  <button
                    type="button"
                    aria-pressed={activeSpot === 'calories'}
                    onClick={() => setActiveSpot('calories')}
                    className={`px-3 py-2 min-h-[44px] text-[11px] font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                      activeSpot === 'calories' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    02 Energy &amp; Sugar
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[#F5F4F2] font-bold">Protein</span>
                  <button
                    type="button"
                    aria-pressed={activeSpot === 'protein'}
                    onClick={() => setActiveSpot('protein')}
                    className={`px-3 py-2 min-h-[44px] text-[11px] font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                      activeSpot === 'protein' ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                    }`}
                  >
                    03 Protein vs. Scoop
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 text-[11px] text-[#B0B0B0]">
                {[
                  { id: 'ingredients', text: 'Ingredients: Sample Protein, Cocoa...', btn: '04 Order' },
                  { id: 'blend', text: 'Sample "Proprietary Blend"', btn: '05 Blend' },
                  { id: 'allergens', text: 'Contains: Milk & Soy Lecithin', btn: '06 Allergens' },
                  { id: 'caffeine', text: 'Advisory: Caffeine / Age Notice', btn: '07 Warnings' },
                  { id: 'regulatory', text: 'Batch • Expiry • FSSAI Lic.', btn: '08 Batch & FSSAI' }
                ].map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2.5">
                    <span className="min-w-0">{row.text}</span>
                    <button
                      type="button"
                      aria-pressed={activeSpot === row.id}
                      onClick={() => setActiveSpot(row.id)}
                      className={`shrink-0 px-3 py-2 min-h-[44px] min-w-[44px] text-[11px] font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                        activeSpot === row.id ? 'bg-[#E11D2E] border-[#E11D2E] text-white' : 'bg-[#1E1E1E] border-[#383838] text-[#E11D2E]'
                      }`}
                    >
                      {row.btn}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Active Hotspot Inspector (6 cols) */}
            <div className="lg:col-span-6 space-y-5">
              <div className="bg-[#121212] p-6 sm:p-8 space-y-4 border-l-2 border-[#E11D2E]">
                <div className="flex items-center gap-2 text-xs font-mono text-[#E11D2E] font-bold">
                  <Info className="w-4 h-4" aria-hidden="true" />
                  <span>Item {currentSpot.num} of 08</span>
                </div>
                <h3 className="font-heading text-2xl font-bold text-[#F5F4F2]">
                  {currentSpot.title}
                </h3>
                <p className="text-sm sm:text-base text-[#C8C8C8] font-body leading-relaxed">
                  {currentSpot.detail}
                </p>
              </div>

              <div role="group" aria-label="Label items" className="flex flex-wrap gap-2.5">
                {LABEL_HOTSPOTS.map((spot) => (
                  <button
                    key={spot.id}
                    type="button"
                    aria-pressed={activeSpot === spot.id}
                    onClick={() => setActiveSpot(spot.id)}
                    className={`px-3.5 py-2 min-h-[44px] min-w-[44px] text-xs font-mono border transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                      activeSpot === spot.id
                        ? 'bg-[#E11D2E] border-[#E11D2E] text-white font-bold'
                        : 'bg-[#121212] border-[#242424] text-[#8C8C8C] hover:text-[#F5F4F2]'
                    }`}
                  >
                    {spot.num}
                  </button>
                ))}
              </div>

              <p className="text-[11px] font-mono text-[#7C7C7C]">
                Regulatory context:{' '}
                <a
                  href="https://fssai.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#F5F4F2] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
                >
                  <span>FSSAI — Food Safety and Standards Authority of India</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
