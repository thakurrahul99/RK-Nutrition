import { useState } from 'react';
import { Check, AlertTriangle } from 'lucide-react';

const PROTEIN_TYPES = [
  {
    id: 'whey-concentrate',
    name: 'Whey Concentrate',
    source: 'Dairy',
    digestion: 'Faster digestion',
    lactose: 'Contains lactose',
    whatItIs: 'Filtered liquid whey left over from cheese-making, keeping small amounts of milk sugar and fat.',
    howMade: 'Liquid whey is micro-filtered and spray-dried into powder.',
    differs: 'Less processed than isolate, with slightly more carbohydrates and fats per serving.',
    advantages: 'Usually more affordable, mild creamy taste, mixes easily.',
    limitations: 'Contains lactose; can cause discomfort if you are lactose sensitive.',
    allergen: 'Contains milk / dairy.'
  },
  {
    id: 'whey-isolate',
    name: 'Whey Isolate',
    source: 'Dairy',
    digestion: 'Faster digestion',
    lactose: 'Very low lactose',
    whatItIs: 'Whey protein filtered further to remove almost all milk fat and lactose.',
    howMade: 'Additional filtration removes most lactose and fat before drying.',
    differs: 'Higher protein share per gram and noticeably lower lactose than concentrate.',
    advantages: 'Fewer calories from carbs/fats; often easier for mild lactose sensitivity.',
    limitations: 'Typically costs more; unsuitable for milk allergies or vegan diets.',
    allergen: 'Contains milk (very low lactose).'
  },
  {
    id: 'casein',
    name: 'Casein',
    source: 'Dairy',
    digestion: 'Gradual digestion',
    lactose: 'Contains lactose',
    whatItIs: 'The slower-digesting protein fraction that makes up most of cow’s milk protein.',
    howMade: 'Separated from milk via filtration or gentle coagulation.',
    differs: 'Forms a thicker gel in the stomach, releasing amino acids more gradually than whey.',
    advantages: 'Thicker shake texture; steadier digestion over several hours.',
    limitations: 'Contains lactose; thicker consistency can feel heavy for some people.',
    allergen: 'Contains milk / dairy.'
  },
  {
    id: 'soy',
    name: 'Soy Protein',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy-free',
    whatItIs: 'Plant protein isolated from defatted soybeans.',
    howMade: 'Soybeans are dehulled, defatted, washed to remove sugars, and dried.',
    differs: 'Dairy-free while still supplying all nine essential amino acids.',
    advantages: 'Vegan-friendly, lactose-free, and widely studied.',
    limitations: 'Soy is a common allergen; texture differs from dairy whey.',
    allergen: 'Contains soy.'
  },
  {
    id: 'pea',
    name: 'Pea Protein',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy & soy free',
    whatItIs: 'Protein extracted from yellow split peas.',
    howMade: 'Peas are milled into flour, separated in water, and concentrated.',
    differs: 'Free from both dairy and soy, though slightly lower in the amino acid methionine.',
    advantages: 'Easy to digest for many people; avoids dairy and soy allergens.',
    limitations: 'Earthy taste and slightly grainier texture on its own.',
    allergen: 'Naturally dairy-free and soy-free.'
  },
  {
    id: 'plant-blend',
    name: 'Plant Blends',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy-free',
    whatItIs: 'Combinations like pea + brown rice, or hemp + pumpkin seed.',
    howMade: 'Complementary plant proteins are blended to balance amino acid ratios.',
    differs: 'Pairs multiple plants so no single essential amino acid is too low.',
    advantages: 'More balanced amino profile than most single-plant powders.',
    limitations: 'Carbohydrates, gums, and sweeteners vary—check labels carefully.',
    allergen: 'Check label for seeds, soy, or cross-contact.'
  }
];

export default function ProteinExplorerSection() {
  const [selectedId, setSelectedId] = useState('whey-concentrate');
  const active = PROTEIN_TYPES.find((p) => p.id === selectedId) || PROTEIN_TYPES[0];

  return (
    <section id="protein" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-3xl space-y-3">
          <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
            02 • Protein Explained
          </span>
          <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
            Compare protein <span className="text-[#E11D2E]">types.</span>
          </h2>
          <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
            Protein powders are processed food ingredients made from milk or plants. No single type is universally best—suitability depends on digestion, allergies, diet, and cost.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean Hairline Selector List (4 cols) */}
          <div role="tablist" aria-label="Protein supplement types" className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-1.5 lg:gap-0 lg:divide-y lg:divide-[#1B1B1B]">
            {PROTEIN_TYPES.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`protein-tab-${item.id}`}
                  aria-selected={isSelected}
                  aria-controls={`protein-panel-${item.id}`}
                  onClick={() => setSelectedId(item.id)}
                  className={`p-3 sm:py-3.5 sm:px-4 text-left transition-colors motion-reduce:transition-none min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                    isSelected
                      ? 'bg-[#151515] border-l-2 border-l-[#E11D2E] text-[#F5F4F2]'
                      : 'bg-[#101010] lg:bg-transparent border-l-2 border-l-transparent text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-[#121212]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-sm sm:text-lg font-bold">
                      {item.name}
                    </span>
                    <span className="text-[11px] font-mono text-[#E11D2E]" aria-hidden="true">
                      {isSelected ? '→' : ''}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#7C7C7C] block">
                    {item.source} • {item.lactose}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right: Editorial Spec Sheet (8 cols) */}
          <div
            role="tabpanel"
            id={`protein-panel-${active.id}`}
            aria-labelledby={`protein-tab-${active.id}`}
            className="lg:col-span-8 bg-[#121212] p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#222222]">
              <h3 className="font-heading text-2xl sm:text-3xl font-black text-[#F5F4F2]">
                {active.name}
              </h3>

              {/* Factual Categorical Badges (no arbitrary scores) */}
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#E11D2E] font-bold">{active.source}</span>
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#CCCCCC]">{active.digestion}</span>
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#9CA3AF]">{active.lactose}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs sm:text-sm font-body">
              <div className="space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] block">What it is</span>
                <p className="text-[#D4D4D4] leading-relaxed">{active.whatItIs}</p>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] block">How it is made</span>
                <p className="text-[#D4D4D4] leading-relaxed">{active.howMade}</p>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C8C] block">How it differs</span>
                <p className="text-[#B5B5B5] leading-relaxed">{active.differs}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#202020] text-xs sm:text-sm font-body">
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-bold text-[#F5F4F2] block mb-0.5">Advantages</span>
                  <p className="text-[#9CA3AF] leading-relaxed">{active.advantages}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-bold text-[#F5F4F2] block mb-0.5">Limitations</span>
                  <p className="text-[#9CA3AF] leading-relaxed">{active.limitations}</p>
                </div>
              </div>
            </div>

            <p className="text-xs font-mono text-[#9CA3AF] pt-2 border-t border-[#1D1D1D]">
              <strong className="text-[#F5F4F2]">Allergen note:</strong> {active.allergen}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
