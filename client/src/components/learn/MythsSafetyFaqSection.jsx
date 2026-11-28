import { useState } from 'react';
import { ChevronDown, ShieldAlert, CheckCircle2, HelpCircle, RotateCw } from 'lucide-react';

const MYTHS_FACTS = [
  {
    id: 'm1',
    myth: 'Supplements can replace regular home meals.',
    fact: 'Whole foods supply fibre, vitamins, minerals, and natural fullness that powders cannot match.'
  },
  {
    id: 'm2',
    myth: 'More protein automatically builds more muscle.',
    fact: 'Once daily protein needs are met, extra protein simply adds calories. Training and sleep drive adaptation.'
  },
  {
    id: 'm3',
    myth: 'Creatine is only for competitive bodybuilders.',
    fact: 'Creatine is studied across everyday strength and sport training, though nobody is required to take it.'
  },
  {
    id: 'm4',
    myth: 'You need a pre-workout to have a good gym session.',
    fact: 'Good sleep, water, and a normal meal beforehand are enough for most sessions.'
  },
  {
    id: 'm5',
    myth: 'Supplements produce quick, visible changes on their own.',
    fact: 'Changes in strength or weight come from months of consistent eating, exercise, and rest.'
  },
  {
    id: 'm6',
    myth: 'Gaining weight is only about drinking mass gainer shakes.',
    fact: 'Weight gain depends on total daily calories from balanced meals—powders are only an optional convenience.'
  }
];

const SAFETY_POINTS = [
  'Supplements are not mandatory for fitness or health.',
  'Regular home meals remain the foundation of nutrition.',
  'Different products carry different ingredients, stimulants, and allergens.',
  'Marketing claims on a tub are not proof of results.',
  'Teenagers should not independently use bodybuilding supplements, creatine, mass gainers, or stimulant pre-workouts.',
  'Consult a qualified doctor or dietitian when questions involve minors, medical conditions, pregnancy, or medications.'
];

const LEARN_FAQS = [
  {
    q: 'Are supplements necessary if I eat properly?',
    a: 'No. If your regular meals already meet your daily energy, protein, vitamin, and mineral needs, supplements are not necessary.'
  },
  {
    q: 'Is whole food better than supplements?',
    a: 'Whole foods are the base because they provide fibre, micronutrients, and natural satiety alongside protein and energy. Supplements are mainly for convenience.'
  },
  {
    q: 'What is the difference between whey concentrate and whey isolate?',
    a: 'Whey concentrate typically holds around 70–80% protein with some lactose and milk fat. Whey isolate is filtered further to reach roughly 85–90%+ protein with much less lactose.'
  },
  {
    q: 'What is a mass gainer?',
    a: 'A high-calorie powder combining carbohydrates and protein, designed to make it easier to consume extra calories in liquid form.'
  },
  {
    q: 'What is creatine?',
    a: 'A natural compound stored mostly in skeletal muscle, where it helps recycle cellular energy during short, intense bursts of physical effort.'
  },
  {
    q: 'What are stimulant-free pre-workouts?',
    a: 'Pre-workout formulas that leave out caffeine and other stimulants, focusing instead on ingredients like citrulline or electrolytes.'
  },
  {
    q: 'Are all supplement ingredients suitable for everyone?',
    a: 'No. Suitability depends on age, allergies, medical conditions, caffeine sensitivity, and any medications you take.'
  },
  {
    q: 'Do supplements replace sleep and regular meals?',
    a: 'Never. No powder or capsule can make up for poor sleep, irregular meals, or inconsistent training.'
  }
];

export default function MythsSafetyFaqSection() {
  const [revealedIds, setRevealedIds] = useState(['m1']);
  const [openFaq, setOpenFaq] = useState(0);

  const toggleMyth = (id) => {
    setRevealedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <>
      {/* 09 — Interactive Myths vs Facts */}
      <section id="myths" className="scroll-mt-8 bg-[#121212] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
              09 • Myths vs. Facts
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-[#F5F4F2]">
              Tap to <span className="text-[#E11D2E]">reality-check.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#A8A8A8] font-body">
              Select any card to reveal the grounded explanation behind common gym-floor myths.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {MYTHS_FACTS.map((item) => {
              const isRevealed = revealedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-expanded={isRevealed}
                  onClick={() => toggleMyth(item.id)}
                  className={`text-left p-6 border-t-2 transition-colors motion-reduce:transition-none flex flex-col justify-between min-h-[168px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E] ${
                    isRevealed
                      ? 'bg-[#0B0B0B] border-t-[#22C55E]'
                      : 'bg-[#181818] border-t-[#E11D2E] hover:bg-[#1D1D1D]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider">
                      <span className={isRevealed ? 'text-[#22C55E] font-bold' : 'text-[#E11D2E] font-bold'}>
                        {isRevealed ? '✓ Fact revealed' : 'Myth'}
                      </span>
                      <RotateCw className="w-3.5 h-3.5 text-[#777777]" aria-hidden="true" />
                    </div>

                    {!isRevealed ? (
                      <p className="font-heading text-lg sm:text-xl font-bold text-[#F5F4F2] leading-snug">
                        “{item.myth}”
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs text-[#7C7C7C] line-through font-body">{item.myth}</p>
                        <div className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
                          <p className="text-xs sm:text-sm text-[#E5E5E5] font-body leading-relaxed">
                            {item.fact}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <span className="text-[11px] font-mono text-[#7C7C7C] mt-4 block">
                    {isRevealed ? 'Tap to hide' : 'Tap to reveal fact →'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10 — Safety & Awareness */}
      <section id="safety" className="scroll-mt-8 bg-[#0B0B0B] border-b border-[#1E1E1E] py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#151011] border-l-4 border-[#E11D2E] p-6 sm:p-10 space-y-6">
            <div className="flex items-center gap-3">
              <ShieldAlert className="w-6 h-6 text-[#E11D2E] shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold block">
                  10 • Safety &amp; Awareness
                </span>
                <h2 className="font-heading text-2xl sm:text-4xl font-black text-[#F5F4F2]">
                  Before you use any supplement
                </h2>
              </div>
            </div>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs sm:text-sm text-[#D4D4D4] font-body">
              {SAFETY_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E] shrink-0 mt-2" aria-hidden="true" />
                  <span className="leading-relaxed">{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 11 — Educational FAQs */}
      <section id="learn-faq" className="scroll-mt-8 bg-[#0E0E0E] py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#E11D2E] font-bold flex items-center gap-2">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>11 • Common Questions</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl font-black tracking-tight text-[#F5F4F2]">
              Nutrition guide FAQs
            </h2>
          </div>

          <div className="divide-y divide-[#202020] border-y border-[#202020]">
            {LEARN_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              const panelId = `learn-faq-panel-${idx}`;
              const btnId = `learn-faq-btn-${idx}`;
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    id={btnId}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between text-left gap-4 min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D2E]"
                  >
                    <span className="font-heading text-lg sm:text-xl font-bold text-[#F5F4F2]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#E11D2E] shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div id={panelId} role="region" aria-labelledby={btnId}>
                      <p className="mt-3 text-sm text-[#A8A8A8] font-body leading-relaxed pr-6">
                        {item.a}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
