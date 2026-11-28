import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ShieldAlert,
  HelpCircle,
  CheckCircle2,
  XCircle,
  Tag,
  Clock,
  Scale,
  Zap,
  Flame,
  Dumbbell
} from 'lucide-react';
import DocumentMeta from '../components/common/DocumentMeta';

const TOPIC_NAV = [
  { id: 'basics', label: 'Nutrition Basics' },
  { id: 'protein', label: 'Protein' },
  { id: 'gainers', label: 'Weight Gain' },
  { id: 'creatine', label: 'Creatine' },
  { id: 'pre-workout', label: 'Pre-Workouts' },
  { id: 'comparison', label: 'Comparison' },
  { id: 'timing', label: 'Timing' },
  { id: 'labels', label: 'Reading Labels' },
  { id: 'myths', label: 'Myths vs Facts' },
  { id: 'safety', label: 'Safety' },
  { id: 'learn-faq', label: 'FAQs' }
];

const PROTEIN_TYPES = [
  {
    name: 'Whey Concentrate',
    whatItIs: 'A dairy-derived protein powder filtered from liquid whey after cheese production. Usually contains around 70–80% protein by weight, with small amounts of lactose and milk fats.',
    howItDiffers: 'Less processed than isolate, retaining slightly more carbohydrates, fat, and natural milk sugars.',
    advantages: 'Widely available, generally more affordable per serving, and mixes easily in water or milk.',
    considerations: 'Contains lactose, which may cause mild digestive discomfort for people who are lactose sensitive.',
    relevantFor: 'Adults looking for a general dietary protein top-up who tolerate dairy well.'
  },
  {
    name: 'Whey Isolate',
    whatItIs: 'Whey protein that undergoes additional filtration to remove most fat and lactose, typically reaching 85–90%+ protein by weight.',
    howItDiffers: 'Higher protein percentage per gram and noticeably lower lactose and fat compared to whey concentrate.',
    advantages: 'Lower calorie contribution from carbs and fats, and often easier to tolerate for mild lactose sensitivity.',
    considerations: 'Typically more expensive than concentrate, and still unsuitable for anyone with a milk protein allergy or vegan diet.',
    relevantFor: 'People watching total calories closely or preferring lower-lactose dairy protein.'
  },
  {
    name: 'Casein',
    whatItIs: 'The slower-digesting dairy protein fraction that makes up most of the protein in cow’s milk.',
    howItDiffers: 'Forms a thicker gel in the stomach and releases amino acids more gradually than whey.',
    advantages: 'Provides a thicker shake texture and slower digestion over several hours.',
    considerations: 'Contains dairy and lactose; thicker consistency can feel heavy for some people.',
    relevantFor: 'People who prefer a slower-digesting dairy protein or thicker texture between meals.'
  },
  {
    name: 'Soy Protein',
    whatItIs: 'A plant-based protein isolated from defatted soybeans, offering a complete amino acid profile.',
    howItDiffers: 'Completely dairy-free while still providing all nine essential amino acids in meaningful amounts.',
    advantages: 'Suitable for vegans, vegetarians, and anyone avoiding dairy or lactose.',
    considerations: 'Soy is a common allergen; texture and flavour differ from dairy-based powders.',
    relevantFor: 'Vegans, lactose-intolerant individuals, and those avoiding animal-derived proteins.'
  },
  {
    name: 'Pea Protein',
    whatItIs: 'Protein extracted from yellow split peas, commonly used as a base in plant-based powders.',
    howItDiffers: 'Naturally dairy-free and soy-free, though slightly lower in the amino acid methionine.',
    advantages: 'Easy to digest for many people and free from major dairy and soy allergens.',
    considerations: 'Can have a slightly earthy taste and grainier texture on its own.',
    relevantFor: 'People avoiding both dairy and soy who want a plant-based protein option.'
  },
  {
    name: 'Plant Protein Blends',
    whatItIs: 'Combinations of two or more plant proteins—commonly pea and brown rice, or hemp and pumpkin seed.',
    howItDiffers: 'Blending complementary plant sources balances out individual amino acid gaps.',
    advantages: 'Provides a more balanced essential amino acid profile than most single plant proteins.',
    considerations: 'Serving sizes and carbohydrate content can vary more between brands; check for added gums or sweeteners.',
    relevantFor: 'Plant-based eaters seeking a complete amino acid profile without dairy.'
  }
];

const COMPARISON_ROWS = [
  {
    category: 'Protein Supplements',
    purpose: 'Help meet daily dietary protein needs conveniently when whole food falls short.',
    forms: 'Whey concentrate, whey isolate, casein, soy, pea, plant blends.',
    advantages: 'Portable, quick to prepare, and easy to track protein grams.',
    considerations: 'Not required if meals already provide enough protein; check for dairy/soy allergens.'
  },
  {
    category: 'Mass Gainers',
    purpose: 'Provide concentrated calories from carbohydrates and protein in liquid form.',
    forms: 'High-carb/protein powders using oats, maltodextrin, dextrose, and dairy or plant proteins.',
    advantages: 'Easier to drink calories than eating very large solid meals.',
    considerations: 'Often high in simple sugars or total calories; easy to overshoot daily energy needs.'
  },
  {
    category: 'Creatine',
    purpose: 'Studied for supporting short-burst muscular energy during high-intensity efforts.',
    forms: 'Creatine monohydrate (most studied), buffered creatine, creatine HCl.',
    advantages: 'Extensively researched; single-ingredient formats are easy to evaluate.',
    considerations: 'Can cause mild water retention in muscle; not advised for minors or people with kidney concerns without medical advice.'
  },
  {
    category: 'Pre-Workouts',
    purpose: 'Temporarily support alertness, focus, or training readiness before exercise.',
    forms: 'Stimulant (caffeine-based) and non-stimulant powders or capsules.',
    advantages: 'May reduce perceived fatigue before demanding sessions.',
    considerations: 'High caffeine can disturb sleep, raise heart rate, or cause jitters; unsuitable for teenagers and caffeine-sensitive adults.'
  },
  {
    category: 'Electrolyte Products',
    purpose: 'Replace sodium, potassium, and fluids lost through heavy sweating.',
    forms: 'Effervescent tablets, unflavoured or flavoured powders, ready-to-drink mixes.',
    advantages: 'Useful during long outdoor sessions, heat, or heavy perspiration.',
    considerations: 'Unnecessary for short, light workouts; watch added sugar in sports drinks.'
  }
];

const LABEL_ITEMS = [
  { title: 'Serving Size & Servings Per Container', desc: 'Always check whether nutrition numbers apply to 1 scoop, 2 scoops, or 100g. A large serving size can make protein numbers look higher than they are.' },
  { title: 'Nutrition Facts & Protein Per Serving', desc: 'Compare protein grams against total serving weight. For example, 24g protein in a 30g scoop is 80% protein, while 24g in a 60g scoop is 40%.' },
  { title: 'Total Calories, Carbs, Fats & Added Sugar', desc: 'Look beyond protein to see how many calories come from carbohydrates, fats, and added sugars—especially in flavoured powders and gainers.' },
  { title: 'Ingredient List (Order by Weight)', desc: 'Ingredients are listed from highest weight to lowest. The primary protein or carbohydrate source should appear first.' },
  { title: 'Blend Labels & Proprietary Blends', desc: 'A proprietary blend groups multiple ingredients under one total weight, hiding how much of each individual ingredient is inside.' },
  { title: 'Allergen Information', desc: 'Check bold allergen declarations for milk, soy, wheat, peanuts, or tree nuts, as well as shared-facility warnings.' },
  { title: 'Caffeine & Warnings', desc: 'Look for exact caffeine per serving (in mg) and advisory warnings for pregnancy, nursing, medical conditions, and age restrictions.' },
  { title: 'Batch, Expiry, Manufacturer & FSSAI', desc: 'Verify the batch number, manufacturing/expiry dates, manufacturer or marketer address, and valid FSSAI license number.' }
];

const MYTHS_FACTS = [
  {
    myth: 'Supplements can replace regular home meals.',
    fact: 'Whole foods supply fibre, vitamins, minerals, and satiety that powders cannot match. Supplements only fill specific gaps.'
  },
  {
    myth: 'More protein automatically builds more muscle.',
    fact: 'Once daily protein needs are met, extra protein simply adds calories. Muscle adaptation still depends on consistent resistance training and rest.'
  },
  {
    myth: 'Creatine is only for competitive bodybuilders.',
    fact: 'Creatine is researched across everyday strength training, team sports, and general fitness—though no one is required to take it.'
  },
  {
    myth: 'You need a pre-workout to have a good gym session.',
    fact: 'Sleep, hydration, and a normal meal beforehand are enough for most workouts. Pre-workouts are optional, not essential.'
  },
  {
    myth: 'Supplements produce quick, visible changes on their own.',
    fact: 'Changes in strength, weight, or body composition come from weeks and months of consistent diet, exercise, and sleep.'
  },
  {
    myth: 'Taking multiple supplements together guarantees faster progress.',
    fact: 'Stacking overlapping products often duplicates ingredients (like caffeine) and increases side-effect risk without adding real benefit.'
  },
  {
    myth: 'Gaining weight is only about drinking mass gainer shakes.',
    fact: 'Sustainable weight gain depends on overall daily calorie intake from balanced meals; powders are only one optional source of calories.'
  }
];

const LEARN_FAQS = [
  {
    q: 'Are supplements necessary if I eat properly?',
    a: 'No. If your regular meals already meet your daily energy, protein, vitamin, and mineral needs, you do not need supplements.'
  },
  {
    q: 'Is whole food better than supplements?',
    a: 'Whole foods are the foundation because they provide complete nutrition—fibre, micronutrients, and natural satiety—alongside protein and energy. Supplements are mainly for convenience.'
  },
  {
    q: 'What is the difference between whey concentrate and whey isolate?',
    a: 'Whey concentrate typically contains around 70–80% protein with some lactose and milk fat. Whey isolate is filtered further to reach roughly 85–90%+ protein with much less lactose and fat.'
  },
  {
    q: 'What is a mass gainer?',
    a: 'A mass gainer is a high-calorie powder combining carbohydrates and protein, designed to make it easier to consume extra calories in liquid form.'
  },
  {
    q: 'What is creatine?',
    a: 'Creatine is a natural compound stored mostly in skeletal muscle, where it helps recycle cellular energy during brief, intense bursts of physical effort.'
  },
  {
    q: 'What is a pre-workout?',
    a: 'A pre-workout is a category of supplements taken before exercise, typically containing caffeine or non-stimulant ingredients aimed at alertness, blood flow, or stamina.'
  },
  {
    q: 'What are stimulant-free supplements?',
    a: 'Stimulant-free (non-stim) pre-workouts leave out caffeine and other nervous-system stimulants, focusing instead on ingredients like citrulline or electrolytes.'
  },
  {
    q: 'Are all supplement ingredients suitable for everyone?',
    a: 'No. Suitability depends on age, allergies, medical conditions, caffeine sensitivity, and any medications you take. Teenagers in particular should avoid self-prescribing sports supplements.'
  },
  {
    q: 'How should a supplement label be read?',
    a: 'Check the serving size first, compare protein and sugar per serving, read the ingredient list in weight order, look for hidden proprietary blends, and verify allergen, caffeine, batch, and FSSAI details.'
  },
  {
    q: 'Do supplements replace sleep and regular meals?',
    a: 'Never. No powder or capsule can compensate for poor sleep, irregular meals, or inconsistent training.'
  }
];

export default function LearnPage() {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="min-h-screen bg-[#0E0E0E] text-[#F5F4F2] page-enter">
      <DocumentMeta
        title="The Nutrition Guide — Independent Supplement & Nutrition Library | RK Nutrition"
        description="Independent educational guide covering nutrition basics, protein types, weight gain concepts, creatine, pre-workouts, supplement label reading, myths, and safety."
      />

      {/* Section 1 — Learn Hero */}
      <section className="relative bg-[#111111] border-b border-[#222222] pt-12 pb-14 sm:pt-16 sm:pb-20 px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none select-none">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#E11D2E]/10 rounded-full blur-3xl -translate-y-1/2" />
        </div>

        <div className="relative max-w-7xl mx-auto">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-6 uppercase">
            <Link to="/" className="hover:text-[#F5F4F2] transition-colors">
              HOME
            </Link>
            <span>/</span>
            <span className="text-[#E11D2E]">THE NUTRITION GUIDE</span>
          </nav>

          <div className="inline-flex items-center gap-2 text-xs font-heading uppercase tracking-[0.25em] text-[#E11D2E] font-bold mb-4">
            <BookOpen className="w-4 h-4" />
            <span>INDEPENDENT NUTRITION LIBRARY</span>
          </div>

          <h1 className="font-heading text-4xl sm:text-6xl md:text-7xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95] mb-6">
            UNDERSTAND <span className="text-[#E11D2E]">WHAT YOU TAKE.</span>
          </h1>

          <p className="max-w-3xl text-base sm:text-lg text-[#B0B0B0] leading-relaxed font-body">
            A neutral guide to nutrition basics, common supplement categories, how they differ, what their limitations are, and how to read a label before deciding anything.
          </p>
        </div>
      </section>

      {/* Topic Quick-Jump Bar */}
      <div className="sticky top-16 z-30 bg-[#0E0E0E]/95 backdrop-blur-md border-b border-[#222222]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center gap-2 overflow-x-auto horizontal-scroll-track">
          {TOPIC_NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="shrink-0 px-3 py-1.5 bg-[#151515] hover:bg-[#1E1E1E] border border-[#262626] hover:border-[#E11D2E]/60 text-[11px] font-mono uppercase tracking-wider text-[#CCCCCC] hover:text-[#F5F4F2] transition-colors"
            >
              {item.label}
            </a>
          ))}
        </div>
      </div>

      {/* Main Educational Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16 sm:space-y-20">

        {/* Section 2 — Nutrition Basics */}
        <section id="basics" className="scroll-mt-32 space-y-6">
          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold">01 • FOUNDATION</span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Nutrition Basics
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-[#141414] border border-[#222222] p-6 sm:p-8 space-y-4 text-sm sm:text-base text-[#C8C8C8] font-body leading-relaxed">
              <p>
                <strong className="text-[#F5F4F2]">Nutrition</strong> is simply how your body gets the energy and building blocks it needs from the food and drinks you consume every day. Regular home meals—grains, lentils, vegetables, dairy, eggs, meat, nuts, and fruit—form the base of good health.
              </p>
              <p>
                A balanced diet combines three main macronutrients alongside vitamins, minerals, and water. Every person’s requirements vary based on age, body size, daily activity, work schedule, and health status.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">Food vs. Supplements:</strong> Supplements are concentrated forms of specific nutrients or compounds. They can make it easier to fill a gap on a busy day, but they cannot replace the fibre, variety, and overall nourishment of real meals.
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-1 gap-4">
              <div className="bg-[#141414] border border-[#222222] p-5 space-y-1.5">
                <h3 className="font-heading text-lg uppercase text-[#F5F4F2] font-bold">Protein</h3>
                <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                  Supplies amino acids used to maintain muscle, skin, enzymes, and everyday tissue repair.
                </p>
              </div>
              <div className="bg-[#141414] border border-[#222222] p-5 space-y-1.5">
                <h3 className="font-heading text-lg uppercase text-[#F5F4F2] font-bold">Carbohydrates</h3>
                <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                  Your body’s primary fuel source for daily movement, brain function, and physical exercise.
                </p>
              </div>
              <div className="bg-[#141414] border border-[#222222] p-5 space-y-1.5">
                <h3 className="font-heading text-lg uppercase text-[#F5F4F2] font-bold">Fats</h3>
                <p className="text-xs sm:text-sm text-[#9CA3AF] font-body leading-relaxed">
                  Essential for hormone production, cell structure, and absorbing fat-soluble vitamins (A, D, E, K).
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3 — Protein Explained */}
        <section id="protein" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2 max-w-3xl">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <Dumbbell className="w-3.5 h-3.5" />
              <span>02 • MACRONUTRIENTS</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Protein Explained
            </h2>
            <p className="text-sm sm:text-base text-[#9CA3AF] font-body leading-relaxed">
              Protein is made of amino acids that support muscle, bone, skin, enzymes, and immune function. Most people get protein from whole foods—animal sources (milk, paneer, curd, eggs, fish, chicken) and plant sources (dal, rajma, chana, soy, nuts, seeds). Protein powders are simply one optional, processed food format. No single type is universally best for everyone.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {PROTEIN_TYPES.map((item) => (
              <article key={item.name} className="bg-[#141414] border border-[#222222] p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] border-b border-[#222222] pb-2">
                    {item.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#CCCCCC] font-body leading-relaxed">
                    {item.whatItIs}
                  </p>
                  <div className="space-y-2 text-xs text-[#9CA3AF] font-body">
                    <p><strong className="text-[#F5F4F2]">How it differs:</strong> {item.howItDiffers}</p>
                    <p><strong className="text-[#22C55E]">Advantages:</strong> {item.advantages}</p>
                    <p><strong className="text-[#F59E0B]">Considerations:</strong> {item.considerations}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#1F1F1F] text-[11px] font-mono text-[#8C8C8C]">
                  Relevant for: {item.relevantFor}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Section 4 — Weight Gain & Gainer Concepts */}
        <section id="gainers" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2 max-w-3xl">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <Scale className="w-3.5 h-3.5" />
              <span>03 • ENERGY BALANCE</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Weight Gain & Gainer Concepts
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#141414] border border-[#222222] p-6 sm:p-8 space-y-4 text-sm text-[#C8C8C8] font-body leading-relaxed">
              <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2]">
                Calories & Energy Balance
              </h3>
              <p>
                A <strong className="text-[#F5F4F2]">calorie</strong> is a unit of energy from food and drinks. Over time, weight tends to rise when energy eaten consistently exceeds energy used, and fall when energy eaten is lower than energy used.
              </p>
              <p>
                For most people trying to gain weight, food-first steps—adding an extra meal, cooking with healthy oils or ghee, or eating calorie-dense foods like nuts, bananas, curd, rice, and peanut butter—are practical ways to increase energy intake without needing powders.
              </p>
            </div>

            <div className="bg-[#141414] border border-[#222222] p-6 sm:p-8 space-y-4 text-sm text-[#C8C8C8] font-body leading-relaxed">
              <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2]">
                What Mass Gainers Generally Are
              </h3>
              <p>
                Mass gainers are high-calorie powders that blend carbohydrates (such as maltodextrin, oats, or dextrose) with protein (usually whey, casein, or plant blends). Some contain higher carb-to-protein ratios, while others sit closer to balanced meal-style shakes.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">Advantages & Limitations:</strong> Drinking calories can be convenient when appetite is low, but gainers are not necessary for weight gain. Many contain large amounts of fast-digesting carbs or sugars, and gaining weight still depends on overall diet, sleep, and training—not powder alone.
              </p>
            </div>
          </div>
        </section>

        {/* Section 5 — Creatine Explained */}
        <section id="creatine" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2 max-w-3xl">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <Zap className="w-3.5 h-3.5" />
              <span>04 • COMPOUND OVERVIEW</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Creatine Explained
            </h2>
          </div>

          <div className="bg-[#141414] border border-[#222222] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-2 gap-8 text-sm text-[#C8C8C8] font-body leading-relaxed">
            <div className="space-y-4">
              <p>
                <strong className="text-[#F5F4F2]">What it is:</strong> Creatine is a naturally occurring compound made in small amounts by the body and found in foods like meat and fish. Most of it is stored in skeletal muscle, where it helps recycle quick energy during brief, intense physical effort.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">What research investigates:</strong> Sports science studies commonly examine creatine in relation to repeated short bursts of strength work, sprinting, and resistance training output.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">Common forms:</strong> Creatine monohydrate is the most widely studied form. Other marketed versions (such as creatine HCl or buffered creatine) claim better solubility or lower stomach upset, though evidence showing clear advantages over monohydrate remains limited.
              </p>
            </div>
            <div className="space-y-4">
              <p>
                <strong className="text-[#F5F4F2]">Knowns & Uncertainties:</strong> Responses vary between individuals—for instance, people who eat little meat or fish often notice different baseline muscle levels than heavy meat-eaters, and some individuals see little noticeable difference.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">Misconceptions & Side Effects:</strong> Creatine is not a steroid or hormone. Mild weight changes from extra water held inside muscle cells and occasional stomach discomfort are among the most discussed effects.
              </p>
              <p>
                <strong className="text-[#F5F4F2]">Suitability:</strong> Suitability depends on age and health history. Anyone with kidney conditions, chronic illness, or under 18 should consult a qualified doctor before considering creatine.
              </p>
            </div>
          </div>
        </section>

        {/* Section 6 — Pre-Workout Supplements */}
        <section id="pre-workout" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2 max-w-3xl">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <Flame className="w-3.5 h-3.5" />
              <span>05 • PRE-EXERCISE CATEGORY</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Pre-Workout Supplements
            </h2>
            <p className="text-sm sm:text-base text-[#9CA3AF] font-body leading-relaxed">
              Pre-workouts are multi-ingredient products discussed around alertness and exercise readiness. They generally fall into two groups: stimulant formulas (usually containing caffeine) and non-stimulant formulas.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs sm:text-sm font-body text-[#C8C8C8]">
            <div className="bg-[#141414] border border-[#222222] p-6 space-y-2.5">
              <h3 className="font-heading text-lg uppercase font-bold text-[#F5F4F2]">Common Ingredients</h3>
              <p className="text-[#9CA3AF] leading-relaxed">
                <strong className="text-[#F5F4F2]">Caffeine</strong> is used for alertness. <strong className="text-[#F5F4F2]">Citrulline</strong> is marketed for blood flow ("pump"). <strong className="text-[#F5F4F2]">Beta-alanine</strong> is researched around muscle buffering and often causes harmless skin tingling. <strong className="text-[#F5F4F2]">Electrolytes</strong> support hydration.
              </p>
            </div>
            <div className="bg-[#141414] border border-[#222222] p-6 space-y-2.5">
              <h3 className="font-heading text-lg uppercase font-bold text-[#F5F4F2]">Limitations & Blends</h3>
              <p className="text-[#9CA3AF] leading-relaxed">
                Long ingredient lists or higher quantities do not automatically make a product better. Overlapping blends can mask actual ingredient amounts, and caffeine taken late in the day often disrupts sleep.
              </p>
            </div>
            <div className="bg-[#181213] border border-[#E11D2E]/40 p-6 space-y-2.5">
              <h3 className="font-heading text-lg uppercase font-bold text-[#E11D2E]">Stimulant & Youth Warning</h3>
              <p className="text-[#D0D0D0] leading-relaxed">
                High-stimulant pre-workouts can cause jitters, rapid heart rate, anxiety, and poor sleep. They are <strong className="text-white">not appropriate for children or teenagers</strong>, or for adults with heart conditions, high blood pressure, or caffeine sensitivity.
              </p>
            </div>
          </div>
        </section>

        {/* Section 7 — Supplement Types / Comparison Guide */}
        <section id="comparison" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold">06 • OVERVIEW TABLE</span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Supplement Categories Compared
            </h2>
          </div>

          <div className="overflow-x-auto bg-[#141414] border border-[#222222]">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#262626] bg-[#181818] text-[11px] font-mono uppercase tracking-wider text-[#E11D2E]">
                  <th className="p-4">Category</th>
                  <th className="p-4">Main Purpose</th>
                  <th className="p-4">Common Forms</th>
                  <th className="p-4">Advantages</th>
                  <th className="p-4">Considerations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020] text-xs sm:text-sm font-body text-[#CCCCCC]">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.category} className="hover:bg-[#181818]/60 transition-colors">
                    <td className="p-4 font-heading text-base uppercase font-bold text-[#F5F4F2] whitespace-nowrap">{row.category}</td>
                    <td className="p-4 text-[#B0B0B0]">{row.purpose}</td>
                    <td className="p-4 text-[#9CA3AF]">{row.forms}</td>
                    <td className="p-4 text-[#9CA3AF]">{row.advantages}</td>
                    <td className="p-4 text-[#9CA3AF]">{row.considerations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 8 — When Is Timing Important? */}
        <section id="timing" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="bg-[#141414] border border-[#222222] p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold">
              <Clock className="w-4 h-4" />
              <span>07 • CONTEXT & ROUTINE</span>
            </div>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              When Is Timing Important?
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-[#C8C8C8] font-body leading-relaxed">
              <p>
                Supplement timing is widely debated online, often with overly strict rules about narrow "windows." For most everyday gym-goers, total daily nutrition, regular meals, hydration, and sleep matter far more than exact minute-by-minute timing.
              </p>
              <p>
                Whether timing matters at all depends on the supplement category, your daily schedule, age, and health context—for example, stimulants affect sleep if taken late, while total daily protein matters more than exact shake timing. There is no single universal schedule that fits every person.
              </p>
            </div>
          </div>
        </section>

        {/* Section 9 — How to Read a Supplement Label */}
        <section id="labels" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2 max-w-3xl">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <Tag className="w-3.5 h-3.5" />
              <span>08 • PRACTICAL SKILL</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              How to Read a Supplement Label
            </h2>
            <p className="text-sm sm:text-base text-[#9CA3AF] font-body">
              Before trusting front-of-pack claims, turn the tub around and check these eight details on the back panel.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LABEL_ITEMS.map((item, idx) => (
              <div key={item.title} className="bg-[#141414] border border-[#222222] p-5 space-y-2">
                <span className="text-[11px] font-mono text-[#E11D2E] font-bold">0{idx + 1}</span>
                <h3 className="font-heading text-base uppercase font-bold text-[#F5F4F2]">{item.title}</h3>
                <p className="text-xs text-[#9CA3AF] font-body leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 10 — Myths & Misconceptions */}
        <section id="myths" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold">09 • REALITY CHECK</span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Myths & Misconceptions
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MYTHS_FACTS.map((item) => (
              <div key={item.myth} className="bg-[#141414] border border-[#222222] p-5 space-y-3">
                <div className="flex items-start gap-2.5 text-sm font-body">
                  <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                  <p className="text-[#F5F4F2] font-semibold">Myth: {item.myth}</p>
                </div>
                <div className="flex items-start gap-2.5 text-xs sm:text-sm font-body pt-2 border-t border-[#1E1E1E]">
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                  <p className="text-[#9CA3AF] leading-relaxed"><strong className="text-[#F5F4F2]">Fact:</strong> {item.fact}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 11 — Safety & Responsible Nutrition */}
        <section id="safety" className="scroll-mt-32 pt-8 border-t border-[#1E1E1E]">
          <div className="bg-[#161213] border border-[#E11D2E]/40 p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#E11D2E]/15 border border-[#E11D2E]/40 text-[#E11D2E]">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-mono uppercase tracking-widest text-[#E11D2E] font-bold block">10 • SAFETY FIRST</span>
                <h2 className="font-heading text-2xl sm:text-3xl text-[#F5F4F2] uppercase font-black">
                  Safety & Responsible Nutrition
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs sm:text-sm text-[#D0D0D0] font-body leading-relaxed">
              <div className="p-4 bg-[#111111] border border-[#262626]">
                Supplements are not necessary for everyone and never replace regular, balanced meals.
              </div>
              <div className="p-4 bg-[#111111] border border-[#262626]">
                More is not automatically better. Always read the full label, warnings, and allergen list.
              </div>
              <div className="p-4 bg-[#111111] border border-[#262626]">
                Allergies, existing medical conditions, and prescription medications can interact with supplement ingredients.
              </div>
              <div className="p-4 bg-[#111111] border border-[#262626]">
                Age matters: teenagers should not independently use bodybuilding supplements, creatine, stimulant pre-workouts, or mass gainers.
              </div>
              <div className="p-4 bg-[#111111] border border-[#262626] sm:col-span-2">
                Consult a qualified doctor or registered dietitian whenever supplement questions involve minors, pregnancy, medical conditions, medications, or any uncertainty.
              </div>
            </div>
          </div>
        </section>

        {/* Section 12 — Educational FAQs */}
        <section id="learn-faq" className="scroll-mt-32 space-y-6 pt-8 border-t border-[#1E1E1E]">
          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E] font-bold flex items-center gap-2">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>11 • COMMON QUESTIONS</span>
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl text-[#F5F4F2] uppercase font-black tracking-tight">
              Nutrition Guide FAQs
            </h2>
          </div>

          <div className="divide-y divide-[#222222] border-y border-[#222222]">
            {LEARN_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between text-left gap-4 cursor-pointer"
                  >
                    <span className="font-heading text-lg sm:text-xl uppercase font-bold text-[#F5F4F2]">
                      {item.q}
                    </span>
                    <ChevronDown className={`w-4 h-4 text-[#E11D2E] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-[#9CA3AF] font-body leading-relaxed pr-6">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

      </main>
    </div>
  );
}
