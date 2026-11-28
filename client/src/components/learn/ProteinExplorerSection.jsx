import { useState, useRef } from 'react';
import { Check, AlertTriangle, ChevronDown } from 'lucide-react';

const PROTEIN_TYPES = [
  {
    id: 'whey-concentrate',
    name: 'Whey Concentrate',
    source: 'Dairy',
    digestion: 'Faster digestion',
    lactose: 'Contains lactose',
    whatItIs: 'Filtered liquid whey left over from cheese-making, keeping small amounts of milk sugar (lactose) and milk fat.',
    advantages: 'Usually more affordable, mild creamy taste, and mixes easily in water or milk.',
    howMade: 'Liquid whey is micro-filtered and spray-dried into powder.',
    differs: 'Less filtered than whey isolate, so each scoop contains slightly more carbs and fats.',
    limitations: 'Contains lactose; can cause digestive discomfort if you are lactose sensitive.',
    allergen: 'Contains milk / dairy.'
  },
  {
    id: 'whey-isolate',
    name: 'Whey Isolate',
    source: 'Dairy',
    digestion: 'Faster digestion',
    lactose: 'Very low lactose',
    whatItIs: 'Whey protein filtered further to remove most milk fat and lactose, leaving a higher share of protein by weight.',
    advantages: 'Fewer calories from carbs and fats; often easier to tolerate for mild lactose sensitivity.',
    howMade: 'Additional filtration removes most lactose and fat before spray-drying.',
    differs: 'Higher protein concentration per gram and noticeably lower lactose than concentrate.',
    limitations: 'Typically costs more; unsuitable for milk protein allergies or vegan diets.',
    allergen: 'Contains milk (very low lactose).'
  },
  {
    id: 'casein',
    name: 'Casein',
    source: 'Dairy',
    digestion: 'Gradual digestion',
    lactose: 'Contains lactose',
    whatItIs: 'The slower-digesting protein fraction that makes up most of the protein in cow’s milk.',
    advantages: 'Thicker shake texture and steadier amino acid release over several hours.',
    howMade: 'Separated from whole milk via filtration or gentle coagulation.',
    differs: 'Forms a thicker gel in the stomach, digesting more slowly than whey.',
    limitations: 'Contains lactose; thicker consistency can feel heavy for some people.',
    allergen: 'Contains milk / dairy.'
  },
  {
    id: 'soy',
    name: 'Soy Protein',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy-free',
    whatItIs: 'Plant-based protein isolated from defatted soybeans, supplying all nine essential amino acids.',
    advantages: 'Vegan-friendly, lactose-free, and widely studied among plant proteins.',
    howMade: 'Soybeans are dehulled, defatted, washed to remove sugars, and dried.',
    differs: 'Completely dairy-free while maintaining a complete essential amino acid profile.',
    limitations: 'Soy is a common food allergen; texture differs from dairy whey.',
    allergen: 'Contains soy.'
  },
  {
    id: 'pea',
    name: 'Pea Protein',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy & soy free',
    whatItIs: 'Plant protein extracted from yellow split peas, naturally free from dairy and soy.',
    advantages: 'Gentle on digestion for many people and avoids common dairy and soy allergens.',
    howMade: 'Peas are milled into flour, separated in water, and concentrated.',
    differs: 'Free from dairy and soy, though naturally lower in the amino acid methionine.',
    limitations: 'Earthy taste and slightly grainier texture on its own.',
    allergen: 'Naturally dairy-free and soy-free.'
  },
  {
    id: 'plant-blend',
    name: 'Plant Blends',
    source: 'Plant',
    digestion: 'Moderate digestion',
    lactose: 'Dairy-free',
    whatItIs: 'Combinations of plant sources—such as pea and brown rice—paired to balance amino acid profiles.',
    advantages: 'Provides a more balanced amino acid profile than most single-plant powders.',
    howMade: 'Individual plant protein concentrates or isolates are blended together.',
    differs: 'Complementary plant sources cover each other’s lower amino acids.',
    limitations: 'Carbohydrates, gums, and sweeteners vary widely—check labels carefully.',
    allergen: 'Check label for seeds, soy, or cross-contact.'
  }
];

export default function ProteinExplorerSection() {
  const [selectedId, setSelectedId] = useState('whey-concentrate');
  const [showDetails, setShowDetails] = useState(false);
  const tabRefs = useRef([]);

  const active = PROTEIN_TYPES.find((p) => p.id === selectedId) || PROTEIN_TYPES[0];

  const handleTabKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIndex = (index + 1) % PROTEIN_TYPES.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIndex = (index - 1 + PROTEIN_TYPES.length) % PROTEIN_TYPES.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = PROTEIN_TYPES.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      setSelectedId(PROTEIN_TYPES[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <section id="protein" className="scroll-mt-20 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-3xl space-y-3">
          <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
            02 • Protein Explained
          </span>
          <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
            Compare protein <span className="text-[#E11D2E]">types.</span>
          </h2>
          <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
            Protein powders are processed food ingredients made from milk or plants. No single type is universally best—suitability depends on digestion, allergies, diet, and budget.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean Hairline Selector List (4 cols) */}
          <div
            role="tablist"
            aria-label="Protein supplement types"
            className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-1.5 lg:gap-0 lg:divide-y lg:divide-[#1B1B1B]"
          >
            {PROTEIN_TYPES.map((item, idx) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  ref={(el) => { tabRefs.current[idx] = el; }}
                  type="button"
                  role="tab"
                  id={`protein-tab-${item.id}`}
                  aria-selected={isSelected}
                  aria-controls={`protein-panel-${item.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setSelectedId(item.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`p-3 sm:py-3.5 sm:px-4 text-left transition-colors motion-reduce:transition-none min-h-[48px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                    isSelected
                      ? 'bg-[#151515] border-l-2 border-l-[#E11D2E] text-[#F5F4F2]'
                      : 'bg-[#101010] lg:bg-transparent border-l-2 border-l-transparent text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-[#121212]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-sm sm:text-lg font-bold">
                      {item.name}
                    </span>
                    <span className="text-xs font-mono text-[#E11D2E]" aria-hidden="true">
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

          {/* Right: Concise Editorial Spec Sheet + Progressive Disclosure (8 cols) */}
          <div
            role="tabpanel"
            id={`protein-panel-${active.id}`}
            aria-labelledby={`protein-tab-${active.id}`}
            className="lg:col-span-8 bg-[#121212] p-6 sm:p-8 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#222222]">
              <h3 className="font-heading text-2xl sm:text-3xl font-black text-[#F5F4F2]">
                {active.name}
              </h3>

              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#E11D2E] font-bold">{active.source}</span>
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#CCCCCC]">{active.digestion}</span>
                <span className="px-2.5 py-1 bg-[#1A1A1A] text-[#9CA3AF]">{active.lactose}</span>
              </div>
            </div>

            {/* Level 1: Concise Primary Explanation */}
            <p className="text-sm sm:text-base text-[#E5E5E5] font-body leading-relaxed">
              {active.whatItIs}
            </p>

            <div className="flex items-start gap-2.5 text-xs sm:text-sm font-body pt-1">
              <Check className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[#B5B5B5] leading-relaxed">
                <strong className="text-[#F5F4F2]">Key advantages:</strong> {active.advantages}
              </p>
            </div>

            {/* Level 3: Expandable Secondary Details */}
            <div className="pt-3 border-t border-[#1F1F1F]">
              <button
                type="button"
                aria-expanded={showDetails}
                aria-controls={`protein-extra-${active.id}`}
                onClick={() => setShowDetails((prev) => !prev)}
                className="inline-flex items-center gap-2 min-h-[44px] text-xs font-mono uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
              >
                <span>{showDetails ? 'Hide details' : 'Processing, limitations & allergens'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${showDetails ? 'rotate-180 text-[#E11D2E]' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {showDetails && (
                <div
                  id={`protein-extra-${active.id}`}
                  className="mt-3 pt-4 border-t border-[#1C1C1C] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm font-body"
                >
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#8C8C8C] block mb-1">How it is made</span>
                    <p className="text-[#CCCCCC] leading-relaxed">{active.howMade}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#8C8C8C] block mb-1">How it differs</span>
                    <p className="text-[#CCCCCC] leading-relaxed">{active.differs}</p>
                  </div>
                  <div className="flex items-start gap-2 sm:col-span-2">
                    <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-[#9CA3AF] leading-relaxed">
                      <strong className="text-[#F5F4F2]">Limitations:</strong> {active.limitations}
                    </p>
                  </div>
                  <p className="text-xs font-mono text-[#9CA3AF] sm:col-span-2">
                    <strong className="text-[#F5F4F2]">Allergen note:</strong> {active.allergen}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
