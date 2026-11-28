import { useState, useRef } from 'react';
import { ChevronDown, Flame, Droplets, Shield, ExternalLink } from 'lucide-react';

const MACROS = [
  {
    id: 'protein',
    name: 'Protein',
    role: 'Supplies amino acids used to maintain muscle, skin, enzymes, and body tissues.',
    icon: Shield,
    accent: '#E11D2E',
    foods: 'Dal, paneer, curd, milk, eggs, chicken, fish, soy, and lentils.',
    note: 'Protein powders are concentrated food protein—useful for convenience, never mandatory.'
  },
  {
    id: 'carbs',
    name: 'Carbohydrates',
    role: 'Your body’s primary fuel for daily movement, brain focus, and physical exercise.',
    icon: Flame,
    accent: '#F59E0B',
    foods: 'Rice, roti, oats, potatoes, fruits, millets, and vegetables.',
    note: 'Whole-food carbs also bring fibre and vitamins alongside steady energy.'
  },
  {
    id: 'fats',
    name: 'Fats',
    role: 'Supports hormone production, cell structure, and absorbing vitamins A, D, E, and K.',
    icon: Droplets,
    accent: '#38BDF8',
    foods: 'Nuts, seeds, ghee, mustard or olive oil, and fatty fish.',
    note: 'Fats carry more calories per gram than protein or carbs, so small portions add up quickly.'
  }
];

export default function NutritionFundamentalsSection() {
  const [activeMacro, setActiveMacro] = useState('protein');
  const [showFoodVsSupp, setShowFoodVsSupp] = useState(false);
  const tabRefs = useRef([]);

  const selected = MACROS.find((m) => m.id === activeMacro) || MACROS[0];

  const handleTabKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % MACROS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + MACROS.length) % MACROS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = MACROS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      setActiveMacro(MACROS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <section id="basics" className="scroll-mt-20 bg-[#121212] border-b border-[#1E1E1E] py-14 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left: Editorial Overview (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              01 • Nutrition Fundamentals
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2] leading-[1.02]">
              Food comes <span className="text-[#E11D2E]">first.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
              Nutrition is how your body gets energy (calories) and building blocks from daily meals. Needs vary by age, body size, activity, and health.
            </p>

            <div className="pl-4 border-l-2 border-[#E11D2E] py-1">
              <p className="text-xs sm:text-sm text-[#D0D0D0] font-body leading-relaxed">
                <strong className="text-[#F5F4F2]">Key takeaway:</strong> Supplements can fill a specific gap on a busy day, but they cannot replace fibre or balanced meals.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="button"
                aria-expanded={showFoodVsSupp}
                aria-controls="food-vs-supp-panel"
                onClick={() => setShowFoodVsSupp((prev) => !prev)}
                className="inline-flex items-center gap-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
              >
                <span>{showFoodVsSupp ? 'Hide comparison' : 'Whole food vs. supplements'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${showFoodVsSupp ? 'rotate-180 text-[#E11D2E]' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {showFoodVsSupp && (
                <div
                  id="food-vs-supp-panel"
                  className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#222222] text-xs font-body"
                >
                  <div>
                    <span className="font-heading text-sm text-[#F5F4F2] font-bold block mb-1">Whole Food</span>
                    <p className="text-[#9CA3AF] leading-relaxed">
                      Provides protein, carbs, fats, fibre, vitamins, and natural fullness together.
                    </p>
                  </div>
                  <div>
                    <span className="font-heading text-sm text-[#E11D2E] font-bold block mb-1">Supplements</span>
                    <p className="text-[#9CA3AF] leading-relaxed">
                      Concentrated single nutrients for convenience—optional, never mandatory.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Open Tabbed Macro Explorer (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            <div role="tablist" aria-label="Macronutrients" className="grid grid-cols-3 border-b border-[#242424]">
              {MACROS.map((macro, idx) => {
                const Icon = macro.icon;
                const isActive = macro.id === activeMacro;
                return (
                  <button
                    key={macro.id}
                    ref={(el) => { tabRefs.current[idx] = el; }}
                    type="button"
                    role="tab"
                    id={`macro-tab-${macro.id}`}
                    aria-selected={isActive}
                    aria-controls={`macro-panel-${macro.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setActiveMacro(macro.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`pb-3.5 pt-2 px-2 sm:px-4 text-left border-b-2 transition-colors motion-reduce:transition-none min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                      isActive ? 'border-[#E11D2E] text-[#F5F4F2]' : 'border-transparent text-[#8C8C8C] hover:text-[#CCCCCC]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" style={{ color: macro.accent }} aria-hidden="true" />
                      <span className="font-heading text-sm sm:text-xl font-bold truncate">
                        {macro.name}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`macro-panel-${selected.id}`}
              aria-labelledby={`macro-tab-${selected.id}`}
              className="space-y-5"
            >
              <p className="text-base sm:text-lg text-[#E5E5E5] font-body leading-relaxed">
                {selected.role}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#1F1F1F] text-xs sm:text-sm font-body">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#E11D2E] font-bold block mb-1.5">
                    Everyday Food Sources
                  </span>
                  <p className="text-[#B0B0B0] leading-relaxed">{selected.foods}</p>
                </div>
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] font-bold block mb-1.5">
                    Practical Context
                  </span>
                  <p className="text-[#B0B0B0] leading-relaxed">{selected.note}</p>
                </div>
              </div>

              <p className="text-[11px] font-mono text-[#7C7C7C] pt-2">
                Source:{' '}
                <a
                  href="https://nutritionsource.hsph.harvard.edu/what-should-you-eat/protein/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#F5F4F2] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
                >
                  <span>Harvard T.H. Chan School of Public Health — Nutrition Source</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
