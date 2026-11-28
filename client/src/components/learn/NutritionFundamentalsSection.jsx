import { useState } from 'react';
import { ChevronDown, Flame, Droplets, Shield } from 'lucide-react';

const MACROS = [
  {
    id: 'protein',
    name: 'Protein',
    role: 'Builds and repairs muscle, skin, enzymes, and body tissues.',
    icon: Shield,
    accent: '#E11D2E',
    foods: 'Dal, paneer, curd, milk, eggs, chicken, fish, soy, and lentils.',
    note: 'Protein powders are just concentrated food protein—useful for convenience, not magic.'
  },
  {
    id: 'carbs',
    name: 'Carbohydrates',
    role: 'Your body’s primary fuel for daily movement, brain focus, and workouts.',
    icon: Flame,
    accent: '#F59E0B',
    foods: 'Rice, roti, oats, potatoes, fruits, millets, and vegetables.',
    note: 'Cutting carbs completely often drops energy; whole-food carbs also bring fibre and vitamins.'
  },
  {
    id: 'fats',
    name: 'Fats',
    role: 'Supports hormone production, cell structure, and vitamin absorption.',
    icon: Droplets,
    accent: '#38BDF8',
    foods: 'Nuts, seeds, ghee, mustard or olive oil, avocado, and fatty fish.',
    note: 'Fats carry more calories per gram than protein or carbs, so small portions add up fast.'
  }
];

export default function NutritionFundamentalsSection() {
  const [activeMacro, setActiveMacro] = useState('protein');
  const [showFoodVsSupp, setShowFoodVsSupp] = useState(false);

  const selected = MACROS.find((m) => m.id === activeMacro) || MACROS[0];

  return (
    <section id="basics" className="scroll-mt-8 bg-[#121212] border-b border-[#1E1E1E] py-14 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left: Concise Overview + Key Takeaway (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              Chapter 01 • Nutrition Fundamentals
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black uppercase tracking-tight text-[#F5F4F2] leading-[0.98]">
              Food Comes <span className="text-[#E11D2E]">First.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#B5B5B5] font-body leading-relaxed">
              Nutrition is how your body gets energy (measured in calories) and building blocks from daily meals. Everyone’s needs differ by age, body size, activity, and health.
            </p>

            {/* Key Takeaway Callout */}
            <div className="pl-4 border-l-2 border-[#E11D2E] py-1 space-y-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#F5F4F2] font-bold block">
                Key Takeaway
              </span>
              <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                Supplements can fill a specific gap on a busy day, but they cannot replace fibre, micronutrients, or balanced home meals.
              </p>
            </div>

            {/* Level 3 Expandable: Food vs Supplements */}
            <div className="pt-2">
              <button
                type="button"
                aria-expanded={showFoodVsSupp}
                onClick={() => setShowFoodVsSupp((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer"
              >
                <span>{showFoodVsSupp ? 'Hide' : 'Compare:'} Whole Food vs. Supplements</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFoodVsSupp ? 'rotate-180 text-[#E11D2E]' : ''}`} />
              </button>

              {showFoodVsSupp && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-body bg-[#0E0E0E] border border-[#242424] p-4">
                  <div>
                    <span className="font-heading uppercase text-sm text-[#F5F4F2] font-bold block mb-1">Whole Food</span>
                    <p className="text-[#9CA3AF] leading-relaxed">
                      Delivers protein, carbs, fats, fibre, vitamins, and natural fullness together.
                    </p>
                  </div>
                  <div>
                    <span className="font-heading uppercase text-sm text-[#E11D2E] font-bold block mb-1">Supplements</span>
                    <p className="text-[#9CA3AF] leading-relaxed">
                      Concentrated single nutrients for convenience—optional, never mandatory.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: 3 Interconnected Macro Nodes (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#7C7C7C]">
              Select a macronutrient to inspect
            </div>

            {/* 3 Connected Pill Nodes */}
            <div className="relative grid grid-cols-3 gap-2.5 sm:gap-4">
              {MACROS.map((macro) => {
                const Icon = macro.icon;
                const isActive = macro.id === activeMacro;
                return (
                  <button
                    key={macro.id}
                    type="button"
                    onClick={() => setActiveMacro(macro.id)}
                    aria-pressed={isActive}
                    className={`p-3.5 sm:p-5 text-left border transition-all duration-200 cursor-pointer ${
                      isActive
                        ? 'bg-[#191919] border-[#E11D2E] shadow-lg shadow-[#E11D2E]/10'
                        : 'bg-[#0E0E0E] border-[#242424] hover:border-[#3A3A3A]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5" style={{ color: macro.accent }} />
                      <span
                        className={`w-2 h-2 rounded-full ${isActive ? 'bg-[#E11D2E]' : 'bg-[#2C2C2C]'}`}
                      />
                    </div>
                    <span className="font-heading text-base sm:text-xl uppercase font-bold text-[#F5F4F2] block">
                      {macro.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Macro Editorial Detail Panel */}
            <div className="bg-[#0B0B0B] border border-[#232323] p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1D1D1D]">
                <h3 className="font-heading text-2xl uppercase font-bold text-[#F5F4F2]">
                  {selected.name}
                </h3>
                <span className="text-[10px] font-mono uppercase tracking-widest px-2.5 py-1 bg-[#161616] text-[#9CA3AF]">
                  Macronutrient
                </span>
              </div>
              <p className="text-sm sm:text-base text-[#D4D4D4] font-body leading-relaxed">
                {selected.role}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs font-body">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#E11D2E] font-bold block mb-1">
                    Common Food Sources
                  </span>
                  <p className="text-[#9CA3AF] leading-relaxed">{selected.foods}</p>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#8C8C8C] font-bold block mb-1">
                    Practical Context
                  </span>
                  <p className="text-[#9CA3AF] leading-relaxed">{selected.note}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
