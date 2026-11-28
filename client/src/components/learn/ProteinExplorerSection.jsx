import { useState } from 'react';
import { Check, AlertTriangle } from 'lucide-react';

const PROTEIN_TYPES = [
  {
    id: 'whey-concentrate',
    name: 'Whey Concentrate',
    tag: 'Dairy • 70–80% Protein',
    whatItIs: 'Filtered liquid whey left over from cheese-making, retaining small amounts of milk sugar (lactose) and fat.',
    howMade: 'Liquid whey is separated, micro-filtered, and spray-dried into powder.',
    differs: 'Less processed than isolate, with slightly more carbs and fats per scoop.',
    advantages: 'Usually more affordable, mild creamy taste, mixes easily.',
    limitations: 'Contains lactose; can cause bloating if you are sensitive to milk sugar.',
    allergen: 'Contains milk / dairy.',
    metrics: { density: 75, speed: 80, dairyFree: 0 }
  },
  {
    id: 'whey-isolate',
    name: 'Whey Isolate',
    tag: 'Dairy • 85–90%+ Protein',
    whatItIs: 'Whey protein filtered further to remove almost all fat and lactose.',
    howMade: 'Extra filtration steps separate out lactose and milk fats before drying.',
    differs: 'Higher protein percentage by weight and very low lactose compared to concentrate.',
    advantages: 'Fewer calories from carbs/fats; often easier on mild lactose sensitivity.',
    limitations: 'Typically costs more; still unsuitable for milk allergies or vegan diets.',
    allergen: 'Contains milk (very low lactose).',
    metrics: { density: 92, speed: 90, dairyFree: 0 }
  },
  {
    id: 'casein',
    name: 'Casein',
    tag: 'Dairy • Slow Digesting',
    whatItIs: 'The slower-digesting protein fraction that makes up ~80% of cow’s milk protein.',
    howMade: 'Separated from whole milk via filtration or gentle coagulation.',
    differs: 'Forms a thicker gel in the stomach, releasing amino acids more gradually than whey.',
    advantages: 'Thicker, more filling texture; steady digestion over several hours.',
    limitations: 'Contains lactose; heavier texture does not suit everyone.',
    allergen: 'Contains milk / dairy.',
    metrics: { density: 80, speed: 35, dairyFree: 0 }
  },
  {
    id: 'soy',
    name: 'Soy Protein',
    tag: 'Plant • Complete Amino Profile',
    whatItIs: 'Plant protein isolated from defatted soybeans.',
    howMade: 'Soybeans are dehulled, defatted, washed to remove sugars, and dried.',
    differs: '100% dairy-free while still containing all nine essential amino acids.',
    advantages: 'Vegan-friendly, lactose-free, widely studied plant option.',
    limitations: 'Soy is a major allergen; chalkier texture than dairy whey.',
    allergen: 'Contains soy.',
    metrics: { density: 85, speed: 65, dairyFree: 100 }
  },
  {
    id: 'pea',
    name: 'Pea Protein',
    tag: 'Plant • Dairy & Soy Free',
    whatItIs: 'Protein extracted from yellow split peas.',
    howMade: 'Peas are ground into flour, separated in water, and concentrated.',
    differs: 'Free from both dairy and soy, though slightly lower in methionine.',
    advantages: 'Gentle on digestion for many people; avoids top allergens.',
    limitations: 'Earthy flavour and slightly thicker, grainier mix.',
    allergen: 'Naturally dairy-free & soy-free.',
    metrics: { density: 80, speed: 60, dairyFree: 100 }
  },
  {
    id: 'plant-blend',
    name: 'Plant Blends',
    tag: 'Plant • Multi-Source',
    whatItIs: 'Combinations like pea + brown rice or hemp + pumpkin seed.',
    howMade: 'Individual plant isolates are blended to balance amino acid ratios.',
    differs: 'Pairs complementary plants so no single amino acid is too low.',
    advantages: 'More balanced amino profile than most single-plant powders.',
    limitations: 'Carbs, gums, and sweeteners vary widely—check labels carefully.',
    allergen: 'Check label for seeds, soy, or cross-contact.',
    metrics: { density: 78, speed: 60, dairyFree: 100 }
  }
];

export default function ProteinExplorerSection() {
  const [selectedId, setSelectedId] = useState('whey-concentrate');
  const active = PROTEIN_TYPES.find((p) => p.id === selectedId) || PROTEIN_TYPES[0];

  return (
    <section id="protein" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Level 1 Header */}
        <div className="max-w-3xl space-y-3">
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
            Chapter 02 • Protein Explained
          </span>
          <h2 className="font-heading text-3xl sm:text-5xl font-black uppercase tracking-tight text-[#F5F4F2]">
            Compare Protein <span className="text-[#E11D2E]">Types.</span>
          </h2>
          <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
            Protein powders are processed food ingredients made from milk or plants. No single type is universally better—the right fit depends on digestion, allergies, diet, and budget.
          </p>
        </div>

        {/* Interactive Split Selector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Selector List (4 cols) */}
          <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-2">
            {PROTEIN_TYPES.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  aria-pressed={isSelected}
                  className={`p-3.5 sm:p-4 text-left border-l-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#161616] border-l-[#E11D2E] border-y border-r border-[#262626]'
                      : 'bg-[#101010] border-l-transparent border-y border-r border-[#1B1B1B] hover:bg-[#141414]'
                  }`}
                >
                  <span className="font-heading text-sm sm:text-lg uppercase font-bold text-[#F5F4F2] block">
                    {item.name}
                  </span>
                  <span className="text-[10px] font-mono text-[#7C7C7C] block mt-0.5">
                    {item.tag}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right: Editorial Spec Sheet (8 cols) */}
          <div className="lg:col-span-8 bg-[#121212] border border-[#222222] p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#202020]">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#E11D2E] font-bold block">
                  {active.tag}
                </span>
                <h3 className="font-heading text-2xl sm:text-3xl uppercase font-black text-[#F5F4F2] mt-0.5">
                  {active.name}
                </h3>
              </div>

              {/* Relative Visual Indicators */}
              <div className="flex items-center gap-4 text-[10px] font-mono text-[#8C8C8C]">
                <div>
                  <span className="block mb-1">Protein %</span>
                  <div className="w-20 h-1.5 bg-[#222222]">
                    <div className="h-full bg-[#E11D2E] transition-all duration-300" style={{ width: `${active.metrics.density}%` }} />
                  </div>
                </div>
                <div>
                  <span className="block mb-1">Digestion Pace</span>
                  <div className="w-20 h-1.5 bg-[#222222]">
                    <div className="h-full bg-[#F5F4F2] transition-all duration-300" style={{ width: `${active.metrics.speed}%` }} />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs sm:text-sm font-body">
              <div className="space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8C8C8C] block">What It Is</span>
                <p className="text-[#D4D4D4] leading-relaxed">{active.whatItIs}</p>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8C8C8C] block">How It Is Made</span>
                <p className="text-[#D4D4D4] leading-relaxed">{active.howMade}</p>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8C8C8C] block">How It Differs</span>
                <p className="text-[#B5B5B5] leading-relaxed">{active.differs}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#202020] text-xs font-body">
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-[#F5F4F2] block mb-0.5">Advantages</span>
                  <p className="text-[#9CA3AF] leading-relaxed">{active.advantages}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-[#F5F4F2] block mb-0.5">Limitations</span>
                  <p className="text-[#9CA3AF] leading-relaxed">{active.limitations}</p>
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-[#0E0E0E] border border-[#1E1E1E] text-[11px] font-mono text-[#9CA3AF]">
              <strong className="text-[#F5F4F2]">Allergen Note:</strong> {active.allergen}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
