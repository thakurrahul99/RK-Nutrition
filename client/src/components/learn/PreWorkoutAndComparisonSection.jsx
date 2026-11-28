import { useState, useRef } from 'react';
import { ShieldAlert, Zap, Droplets, Flame, Activity, ExternalLink } from 'lucide-react';

const INGREDIENT_GROUPS = [
  {
    id: 'caffeine',
    name: 'Caffeine',
    group: 'Stimulant',
    icon: Flame,
    role: 'Central nervous system stimulant used to reduce perceived tiredness and raise alertness.',
    notice: 'Can raise heart rate, cause jitters, and disturb sleep if taken late in the day.',
    limits: 'Tolerance varies widely; unsuitable for children, teenagers, or caffeine-sensitive adults.'
  },
  {
    id: 'citrulline',
    name: 'Citrulline',
    group: 'Non-stimulant • Blood flow',
    icon: Activity,
    role: 'An amino acid commonly marketed around nitric oxide production and blood flow.',
    notice: 'Does not stimulate the nervous system or cause jitters.',
    limits: 'Included in many blends at varying levels; not essential for a productive session.'
  },
  {
    id: 'beta-alanine',
    name: 'Beta-Alanine',
    group: 'Non-stimulant • Buffering',
    icon: Zap,
    role: 'Studied for its role in muscle carnosine levels during repeated high-effort sets.',
    notice: 'Often causes a temporary, harmless tingling sensation on the skin.',
    limits: 'Works through regular accumulation rather than an instant one-off boost.'
  },
  {
    id: 'electrolytes',
    name: 'Electrolytes',
    group: 'Non-stimulant • Hydration',
    icon: Droplets,
    role: 'Minerals such as sodium, potassium, and magnesium that support fluid balance during sweat loss.',
    notice: 'Helps replace salts lost during heavy heat or long sessions.',
    limits: 'Plain water and normal meals are usually enough for short indoor workouts.'
  }
];

const CATEGORIES_COMPARE = [
  {
    id: 'protein',
    name: 'Protein',
    purpose: 'Conveniently top up daily dietary protein when meals fall short.',
    forms: 'Whey concentrate, whey isolate, casein, soy, pea, plant blends.',
    advantages: 'Quick to mix, easy to track protein grams.',
    considerations: 'Optional if whole food already meets needs; check dairy/soy allergens.'
  },
  {
    id: 'gainers',
    name: 'Mass Gainers',
    purpose: 'Deliver concentrated calories from carbs and protein in a shake.',
    forms: 'High-carb powders (maltodextrin/oats) blended with dairy or plant protein.',
    advantages: 'Easier to drink calories than eating very large meals.',
    considerations: 'Often high in simple carbs/sugars; easy to overshoot calorie needs.'
  },
  {
    id: 'creatine',
    name: 'Creatine',
    purpose: 'Supports quick-burst cellular energy during short, intense effort.',
    forms: 'Creatine monohydrate (most studied), creatine HCl, buffered forms.',
    advantages: 'Extensively researched single-ingredient category.',
    considerations: 'Can hold extra water in muscle; consult a doctor if under 18 or kidney issues.'
  },
  {
    id: 'pre-workout',
    name: 'Pre-Workouts',
    purpose: 'Multi-ingredient formulas aimed at alertness, focus, or blood flow.',
    forms: 'Stimulant (caffeine-based) and stimulant-free powders.',
    advantages: 'May reduce perceived fatigue before demanding training.',
    considerations: 'High caffeine can affect sleep and heart rate; not for minors.'
  },
  {
    id: 'electrolytes',
    name: 'Electrolytes',
    purpose: 'Replace fluids and minerals lost through heavy sweating.',
    forms: 'Effervescent tablets, powders, and sports drinks.',
    advantages: 'Helpful in hot weather or long endurance sessions.',
    considerations: 'Unnecessary for short, light sessions; watch added sugar.'
  }
];

export default function PreWorkoutAndComparisonSection() {
  const [formulaMode, setFormulaMode] = useState('stim');
  const [activeIng, setActiveIng] = useState('caffeine');
  const [compareIds, setCompareIds] = useState(['protein', 'creatine']);
  const ingTabRefs = useRef([]);

  const selectedIng = INGREDIENT_GROUPS.find((i) => i.id === activeIng) || INGREDIENT_GROUPS[0];

  const handleIngKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIndex = (index + 1) % INGREDIENT_GROUPS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIndex = (index - 1 + INGREDIENT_GROUPS.length) % INGREDIENT_GROUPS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = INGREDIENT_GROUPS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      setActiveIng(INGREDIENT_GROUPS[nextIndex].id);
      ingTabRefs.current[nextIndex]?.focus();
    }
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return prev.length >= 3 ? [...prev.slice(1), id] : [...prev, id];
    });
  };

  const comparedItems = CATEGORIES_COMPARE.filter((c) => compareIds.includes(c.id));

  return (
    <>
      {/* 05 — Pre-Workout Ingredients */}
      <section id="pre-workout" className="scroll-mt-20 bg-[#121212] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
                05 • Pre-Workout Ingredients
              </span>
              <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
                Inside the <span className="text-[#E11D2E]">formula.</span>
              </h2>
              <p className="text-sm sm:text-base text-[#A8A8A8] font-body leading-relaxed">
                Pre-workouts group different ingredient types together. More ingredients or bigger scoops do not automatically make a better product.
              </p>
            </div>

            {/* Mode Toggle */}
            <div role="group" aria-label="Formula type" className="inline-flex bg-[#0B0B0B] p-1 gap-1 self-start">
              <button
                type="button"
                aria-pressed={formulaMode === 'stim'}
                onClick={() => {
                  setFormulaMode('stim');
                  setActiveIng('caffeine');
                }}
                className={`px-3.5 py-2.5 min-h-[44px] text-xs font-mono uppercase tracking-wider transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                  formulaMode === 'stim' ? 'bg-[#E11D2E] text-[#F5F4F2] font-bold' : 'text-[#8C8C8C] hover:text-[#F5F4F2]'
                }`}
              >
                {formulaMode === 'stim' ? '✓ ' : ''}Stimulant-based
              </button>
              <button
                type="button"
                aria-pressed={formulaMode === 'non-stim'}
                onClick={() => {
                  setFormulaMode('non-stim');
                  setActiveIng('citrulline');
                }}
                className={`px-3.5 py-2.5 min-h-[44px] text-xs font-mono uppercase tracking-wider transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                  formulaMode === 'non-stim' ? 'bg-[#E11D2E] text-[#F5F4F2] font-bold' : 'text-[#8C8C8C] hover:text-[#F5F4F2]'
                }`}
              >
                {formulaMode === 'non-stim' ? '✓ ' : ''}Stimulant-free
              </button>
            </div>
          </div>

          <p className="pl-4 border-l-2 border-[#E11D2E] text-xs sm:text-sm font-body text-[#CCCCCC]">
            {formulaMode === 'stim' ? (
              <span>
                <strong className="text-[#F5F4F2]">Stimulant-based formulas</strong> rely on caffeine (and sometimes other stimulants) for alertness, often paired with blood-flow or endurance ingredients.
              </span>
            ) : (
              <span>
                <strong className="text-[#F5F4F2]">Stimulant-free formulas</strong> leave out caffeine completely, focusing on non-stimulant ingredients like citrulline, beta-alanine, or electrolytes.
              </span>
            )}
          </p>

          {/* Interactive Ingredient Map */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div role="tablist" aria-label="Pre-workout ingredient groups" className="lg:col-span-5 grid grid-cols-2 gap-3">
              {INGREDIENT_GROUPS.map((ing, idx) => {
                const Icon = ing.icon;
                const isSelected = ing.id === activeIng;
                return (
                  <button
                    key={ing.id}
                    ref={(el) => { ingTabRefs.current[idx] = el; }}
                    type="button"
                    role="tab"
                    id={`ing-tab-${ing.id}`}
                    aria-selected={isSelected}
                    aria-controls={`ing-panel-${ing.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveIng(ing.id)}
                    onKeyDown={(e) => handleIngKeyDown(e, idx)}
                    className={`p-4 text-left border-t-2 transition-colors motion-reduce:transition-none min-h-[48px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                      isSelected
                        ? 'bg-[#191919] border-t-[#E11D2E] text-[#F5F4F2]'
                        : 'bg-[#0D0D0D] border-t-transparent text-[#8C8C8C] hover:bg-[#151515]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Icon className={`w-4 h-4 ${isSelected ? 'text-[#E11D2E]' : 'text-[#7C7C7C]'}`} aria-hidden="true" />
                      <span className="text-[10px] font-mono text-[#E11D2E]" aria-hidden="true">
                        {isSelected ? 'ACTIVE' : ''}
                      </span>
                    </div>
                    <span className="font-heading text-base sm:text-lg font-bold text-[#F5F4F2] block">
                      {ing.name}
                    </span>
                    <span className="text-[11px] font-mono text-[#7C7C7C] block mt-0.5">
                      {ing.group}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`ing-panel-${selectedIng.id}`}
              aria-labelledby={`ing-tab-${selectedIng.id}`}
              className="lg:col-span-7 bg-[#0B0B0B] p-6 sm:p-7 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1D1D1D]">
                <h3 className="font-heading text-2xl font-bold text-[#F5F4F2]">
                  {selectedIng.name}
                </h3>
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#E11D2E] font-bold">
                  {selectedIng.group}
                </span>
              </div>
              <div className="space-y-3 text-xs sm:text-sm font-body text-[#CCCCCC]">
                <p><strong className="text-[#F5F4F2]">Intended role:</strong> {selectedIng.role}</p>
                <p><strong className="text-[#F5F4F2]">What people notice:</strong> {selectedIng.notice}</p>
                <p><strong className="text-[#F5F4F2]">Limitations:</strong> {selectedIng.limits}</p>
              </div>
              <p className="text-[11px] font-mono text-[#7C7C7C] pt-2">
                Source:{' '}
                <a
                  href="https://medlineplus.gov/caffeine.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#F5F4F2] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
                >
                  <span>MedlinePlus (U.S. National Library of Medicine) — Caffeine</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-[#181213] border-l-4 border-[#E11D2E] flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-[#D4D4D4] font-body leading-relaxed">
              <strong className="text-[#F5F4F2]">Age &amp; stimulant caution:</strong> High-caffeine pre-workouts can cause jitters, rapid heartbeat, anxiety, and poor sleep. They are <strong className="text-white">not appropriate for children or teenagers</strong>, or for adults with heart conditions, high blood pressure, or caffeine sensitivity.
            </p>
          </div>
        </div>
      </section>

      {/* 06 — Mobile-First Supplement Comparison */}
      <section id="comparison" className="scroll-mt-20 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              06 • Category Comparison
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
              Side-by-side <span className="text-[#E11D2E]">overview.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body">
              Select up to 3 categories to compare their purpose, common forms, and trade-offs.
            </p>
          </div>

          <div role="group" aria-label="Select categories to compare" className="flex flex-wrap gap-2.5">
            {CATEGORIES_COMPARE.map((cat) => {
              const active = compareIds.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCompare(cat.id)}
                  aria-pressed={active}
                  className={`px-3.5 py-2.5 min-h-[44px] text-xs font-mono uppercase tracking-wider border transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                    active
                      ? 'bg-[#E11D2E] border-[#E11D2E] text-[#F5F4F2] font-bold'
                      : 'bg-[#121212] border-[#262626] text-[#9CA3AF] hover:text-[#F5F4F2]'
                  }`}
                >
                  {active ? '✓ ' : '+ '}
                  {cat.name}
                </button>
              );
            })}
          </div>

          <div className={`grid grid-cols-1 ${comparedItems.length === 2 ? 'md:grid-cols-2' : comparedItems.length >= 3 ? 'md:grid-cols-3' : ''} gap-5`}>
            {comparedItems.map((cat) => (
              <div key={cat.id} className="bg-[#121212] p-6 space-y-4">
                <h3 className="font-heading text-xl font-black text-[#F5F4F2] pb-3 border-b border-[#202020]">
                  {cat.name}
                </h3>
                <div className="space-y-3 text-xs sm:text-sm font-body">
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#E11D2E] font-bold block">Main purpose</span>
                    <p className="text-[#D4D4D4] mt-0.5 leading-relaxed">{cat.purpose}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#8C8C8C] font-bold block">Common forms</span>
                    <p className="text-[#9CA3AF] mt-0.5 leading-relaxed">{cat.forms}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#22C55E] font-bold block">Advantages</span>
                    <p className="text-[#9CA3AF] mt-0.5 leading-relaxed">{cat.advantages}</p>
                  </div>
                  <div>
                    <span className="text-[11px] font-mono uppercase text-[#F59E0B] font-bold block">Considerations</span>
                    <p className="text-[#9CA3AF] mt-0.5 leading-relaxed">{cat.considerations}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
