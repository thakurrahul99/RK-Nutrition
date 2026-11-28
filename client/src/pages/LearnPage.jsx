import { useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Dumbbell, 
  Flame, 
  Sparkles, 
  Zap, 
  CheckCircle2, 
  ArrowRight, 
  ShieldCheck, 
  AlertCircle,
  Clock,
  Layers
} from 'lucide-react';
import DocumentMeta from '../components/common/DocumentMeta';

const SUPPLEMENT_TOPICS = [
  {
    id: 'protein',
    title: 'Whey Protein Isolate',
    category: 'Muscle Recovery & Daily Protein',
    badge: 'DAILY PROTEIN',
    icon: Dumbbell,
    tagline: 'Clean, micro-filtered protein for post-workout recovery and daily protein goals.',
    whatItIs: 'Whey protein isolate goes through a micro-filtered process that removes most of the fat, carbs, and lactose, leaving a high-protein powder (90%+ protein).',
    howItWorks: 'It gives your body fast-digesting amino acids after a workout, making it easier to repair muscle and hit your daily protein target.',
    keyBenefits: [
      'Helps muscle recovery after strength training or sports',
      'Easy, low-calorie way to hit your daily protein target (around 1.6g–2.2g per kg body weight)',
      'Low lactose, so it is light on the stomach for most lifters',
      'Helps maintain muscle when you are eating in a calorie deficit'
    ],
    timing: 'Take 1 scoop within 30–60 minutes after training, or anytime during the day to complete your daily protein.',
    metrics: [
      { label: 'PROTEIN PER SCOOP', value: '27g / Scoop' },
      { label: 'ADDED SUGAR', value: '0g' },
      { label: 'NATURAL BCAAs', value: '6.2g' },
      { label: 'PROTEIN PURITY', value: '90%+' }
    ],
    ctaText: 'Explore Whey Protein',
    ctaLink: '/categories/protein'
  },
  {
    id: 'mass-gainer',
    title: 'Advanced Mass Fuel',
    category: 'Calories & Weight Gain',
    badge: 'WEIGHT GAIN SUPPORT',
    icon: Sparkles,
    tagline: 'Balanced complex carbs and protein for lifters who need extra daily calories.',
    whatItIs: 'A calorie-dense shake combining slower-digesting carbs (milled oats, sweet potato) with fast and steady dairy proteins.',
    howItWorks: 'Helps you stay in a daily calorie surplus when it is hard to eat enough food through regular meals alone.',
    keyBenefits: [
      'Delivers 380+ clean calories per serving without relying on cheap table sugar',
      'Helps refill energy stores after heavy workouts',
      'Steady protein release to support weight gain and recovery',
      'Helpful for hardgainers and busy lifters who struggle to eat enough meals'
    ],
    timing: 'Have a shake after your workout or between meals when you need extra calories.',
    metrics: [
      { label: 'CALORIES', value: '380 kcal' },
      { label: 'COMPLEX CARBS', value: '56g' },
      { label: 'PROTEIN', value: '32g' },
      { label: 'ADDED SUGARS', value: '0g Added' }
    ],
    ctaText: 'Explore Mass Gainers',
    ctaLink: '/categories/mass-gainer'
  },
  {
    id: 'creatine',
    title: 'Micronized Creatine',
    category: 'Strength & Gym Output',
    badge: 'DAILY STAPLE',
    icon: Zap,
    tagline: 'One of the most studied supplements for gym strength and heavy lifting.',
    whatItIs: 'Creatine is a natural compound stored in your muscles that helps produce quick energy during short, heavy bursts of effort.',
    howItWorks: 'Taking creatine daily keeps your muscle energy stores topped up, helping you push through extra reps during heavy sets.',
    keyBenefits: [
      'Supports strength and power output during heavy compound lifts',
      'Helps pull water into muscle cells for fuller muscle hydration',
      'Supports repeat effort across high-intensity sets and sprints',
      'Simple, unflavored, and backed by decades of sports research'
    ],
    timing: 'Take 3g–5g daily at any time of day with water, juice, or your protein shake.',
    metrics: [
      { label: 'PURITY', value: '100% Micronized' },
      { label: 'DAILY DOSE', value: '3g–5g' },
      { label: 'FLAVOR', value: 'Unflavored' },
      { label: 'MESH GRADE', value: '200 Mesh' }
    ],
    ctaText: 'Explore Creatine',
    ctaLink: '/categories/creatine'
  },
  {
    id: 'pre-workout',
    title: 'Ignition Pre-Workout',
    category: 'Focus, Pump & Stamina',
    badge: 'WORKOUT ENERGY',
    icon: Flame,
    tagline: 'Clear ingredient amounts for focus, blood flow, and training stamina.',
    whatItIs: 'A pre-workout blend of L-Citrulline Malate, Beta-Alanine, and natural caffeine with every milligram printed clearly on the label.',
    howItWorks: 'Citrulline supports blood flow and muscle pump, Beta-Alanine helps delay muscle burn on high-rep sets, and caffeine sharpens focus.',
    keyBenefits: [
      'Supports better blood flow and muscle pump during training',
      'Helps reduce fatigue on high-rep sets',
      'Clean mental focus before early morning or evening gym sessions',
      'No added sugar, artificial dyes, or hidden proprietary blends'
    ],
    timing: 'Mix 1 scoop in 200–250ml cold water 20–30 minutes before your workout. Start with half a scoop if you are new to caffeine.',
    metrics: [
      { label: 'L-CITRULLINE', value: '6,000mg' },
      { label: 'BETA-ALANINE', value: '3,200mg' },
      { label: 'CAFFEINE', value: '250mg Natural' },
      { label: 'SECRET BLENDS', value: '0mg' }
    ],
    ctaText: 'Explore Pre-Workout',
    ctaLink: '/categories/pre-workout'
  }
];

export default function LearnPage() {
  const [activeTab, setActiveTab] = useState('protein');
  const currentTopic = SUPPLEMENT_TOPICS.find((t) => t.id === activeTab) || SUPPLEMENT_TOPICS[0];

  return (
    <div className="min-h-screen bg-[#0E0E0E] text-[#F5F4F2] page-enter">
      <DocumentMeta 
        title="Supplement Guide | RK Nutrition"
        description="Simple guide to Whey Protein Isolate, Mass Gainers, Creatine, and Pre-Workout. Learn what each supplement does, when to take it, and how it fits your diet."
      />

      {/* Hero Header */}
      <section className="relative bg-[#111111] border-b border-[#222222] pt-12 pb-16 sm:pt-16 sm:pb-24 px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none select-none">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#E11D2E]/10 rounded-full blur-3xl -translate-y-1/2" />
        </div>

        <div className="relative max-w-7xl mx-auto">
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-6 uppercase">
            <Link to="/" className="hover:text-[#F5F4F2] transition-colors">
              HOME
            </Link>
            <span>/</span>
            <span className="text-[#E11D2E]">SUPPLEMENT GUIDE</span>
          </nav>

          <div className="inline-flex items-center gap-2 text-xs font-heading uppercase tracking-[0.25em] text-[#E11D2E] font-bold mb-4">
            <span className="w-6 h-[2px] bg-[#E11D2E]" />
            PRACTICAL SUPPLEMENT BASICS
          </div>

          <h1 className="font-heading text-4xl sm:text-6xl md:text-7xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95] mb-6">
            UNDERSTAND YOUR <span className="text-[#E11D2E]">SUPPLEMENTS.</span>
          </h1>

          <p className="max-w-3xl text-base sm:text-lg text-[#8C8C8C] leading-relaxed font-body">
            Supplements are meant to support a balanced diet—not replace real food. Here is a plain-English guide to what each product does, when to take it, and how much you need.
          </p>
        </div>
      </section>

      {/* Main Educational Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
        
        {/* Category Selector Tabs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-10">
          {SUPPLEMENT_TOPICS.map((topic, index) => {
            const Icon = topic.icon;
            const isActive = topic.id === activeTab;

            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setActiveTab(topic.id)}
                className={`p-4 sm:p-5 text-left border transition-all duration-200 relative group cursor-pointer ${
                  isActive
                    ? 'bg-[#181818] border-[#E11D2E] shadow-lg shadow-[#E11D2E]/10'
                    : 'bg-[#141414] border-[#222222] hover:border-[#383838] hover:bg-[#1A1A1A]'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className={`p-2 transition-colors ${isActive ? 'bg-[#E11D2E] text-[#F5F4F2]' : 'bg-[#1F1F1F] text-[#8C8C8C] group-hover:text-[#F5F4F2]'}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[10px] font-mono uppercase tracking-widest ${isActive ? 'text-[#E11D2E]' : 'text-[#555555]'}`}>
                    0{index + 1}
                  </span>
                </div>
                <h2 className={`font-heading text-lg sm:text-xl uppercase font-bold tracking-tight block ${isActive ? 'text-[#F5F4F2]' : 'text-[#AAAAAA]'}`}>
                  {topic.title}
                </h2>
                <span className="text-[11px] font-mono text-[#8C8C8C] block mt-0.5 truncate">
                  {topic.category}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Topic Detailed Deep-Dive Card */}
        <div className="bg-[#141414] border border-[#222222] p-5 sm:p-12 shadow-2xl relative overflow-hidden mb-12 sm:mb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            
            {/* Left Column: Educational Explanation (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#1F1F1F] border border-[#2E2E2E] text-[11px] font-mono uppercase tracking-widest text-[#E11D2E] font-semibold">
                  <Layers className="w-3.5 h-3.5 text-[#E11D2E]" />
                  <span>{currentTopic.badge}</span>
                </div>
                <h3 className="font-heading text-3xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-black tracking-tight">
                  {currentTopic.title}
                </h3>
                <p className="font-heading text-base sm:text-lg text-[#E11D2E] uppercase tracking-wider font-semibold">
                  {currentTopic.tagline}
                </p>
              </div>

              {/* What It Is & How It Works */}
              <div className="space-y-4 pt-4 border-t border-[#222222] text-sm sm:text-base text-[#D0D0D0] font-body leading-relaxed">
                <div>
                  <span className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C] block mb-1">
                    WHAT IT IS
                  </span>
                  <p>{currentTopic.whatItIs}</p>
                </div>

                <div>
                  <span className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C] block mb-1">
                    HOW IT WORKS IN THE BODY
                  </span>
                  <p>{currentTopic.howItWorks}</p>
                </div>
              </div>

              {/* Key Benefits List */}
              <div className="space-y-2.5 pt-4 border-t border-[#222222]">
                <span className="text-xs font-mono uppercase tracking-widest text-[#8C8C8C] block mb-2">
                  KEY BENEFITS
                </span>
                {currentTopic.keyBenefits.map((benefit) => (
                  <div key={benefit} className="flex items-start gap-2.5 text-xs sm:text-sm text-[#F5F4F2]">
                    <CheckCircle2 className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" />
                    <span>{benefit}</span>
                  </div>
                ))}
              </div>

              {/* Usage & Timing */}
              <div className="p-4 bg-[#1A1A1A] border-l-2 border-[#E11D2E] flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" />
                <div className="text-xs text-[#8C8C8C]">
                  <span className="font-bold uppercase text-[#F5F4F2] block mb-0.5 font-heading text-sm">
                    Optimal Timing Guideline
                  </span>
                  {currentTopic.timing}
                </div>
              </div>

              {/* Action Link */}
              <div className="pt-4 flex flex-wrap items-center gap-4">
                <Link
                  to={currentTopic.ctaLink}
                  className="inline-flex items-center gap-2 px-8 py-3.5 bg-[#E11D2E] hover:bg-[#C81A27] text-[#F5F4F2] font-heading uppercase tracking-wider text-sm font-bold transition-all shadow-lg shadow-[#E11D2E]/25 btn-shimmer relative overflow-hidden group/btn active:scale-95 cursor-pointer"
                >
                  <span>{currentTopic.ctaText}</span>
                  <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1.5 transition-transform" />
                </Link>
                <Link
                  to="/products"
                  className="text-xs font-mono uppercase tracking-wider text-[#8C8C8C] hover:text-[#F5F4F2] transition-colors"
                >
                  View Full Catalogue →
                </Link>
              </div>

            </div>

            {/* Right Column: Key Metric Matrix (5 cols) */}
            <div className="lg:col-span-5 bg-[#101010] border border-[#222222] p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[#222222] pb-3">
                <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E]">
                  FORMULA METRICS
                </span>
                <span className="text-xs font-mono text-[#555555]">
                  PER SERVING
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {currentTopic.metrics.map((metric) => (
                  <div key={metric.label} className="p-4 bg-[#161616] border border-[#222222] text-center">
                    <span className="font-heading font-black text-2xl sm:text-3xl text-[#F5F4F2] block tracking-tight">
                      {metric.value}
                    </span>
                    <span className="text-[10px] font-mono text-[#8C8C8C] uppercase tracking-wider mt-1 block">
                      {metric.label}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-3 pt-4 border-t border-[#222222] text-xs font-mono text-[#8C8C8C]">
                <div className="flex items-center justify-between">
                  <span>LABEL CLARITY</span>
                  <span className="text-[#F5F4F2]">FULL DISCLOSURE</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>PROTEIN SOURCE</span>
                  <span className="text-[#E11D2E] font-bold">REAL DAIRY PROTEIN</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>PROPRIETARY BLENDS</span>
                  <span className="text-[#F5F4F2]">NONE</span>
                </div>
              </div>

              <div className="p-4 bg-[#181818] border border-[#262626] space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-heading uppercase text-[#E11D2E] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>The RK Standard</span>
                </div>
                <p className="text-[11px] text-[#7C7C7C] leading-relaxed font-body">
                  Every batch is packed to match the exact nutrition numbers printed on the tub.
                </p>
              </div>

            </div>

          </div>
        </div>

        {/* Responsible Supplementation Principles Box */}
        <div className="p-6 sm:p-8 bg-[#141414] border border-[#222222] rounded-sm">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-6 border-b border-[#222222]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#E11D2E]/10 border border-[#E11D2E]/30 text-[#E11D2E]">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
                  Responsible Supplementation Principles
                </h3>
                <p className="text-xs text-[#8C8C8C] font-body">
                  We believe in truthful education over marketing hype. Here is our ethical code:
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-[#555555] uppercase shrink-0">
              ETHICS IN NUTRITION
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-6 text-xs text-[#8C8C8C] font-body">
            <div className="space-y-1.5">
              <span className="font-heading font-bold uppercase text-[#F5F4F2] text-sm block">
                1. Whole Food Foundation
              </span>
              <p>
                Supplements are meant to fill daily gaps and make recovery easier. They should always sit on top of a good home diet.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="font-heading font-bold uppercase text-[#F5F4F2] text-sm block">
                2. No Magic Promises
              </span>
              <p>
                We never promise overnight results or instant muscle gain. Real progress comes from steady workouts, food, and sleep.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="font-heading font-bold uppercase text-[#F5F4F2] text-sm block">
                3. Hydration Matters
              </span>
              <p>
                When taking creatine and daily protein, drink plenty of water (around 3–4 liters a day) to stay well hydrated.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="font-heading font-bold uppercase text-[#F5F4F2] text-sm block">
                4. Label Integrity
              </span>
              <p>
                We never hide ingredients behind proprietary blend labels. Everything inside the tub is printed clearly on the pack.
              </p>
            </div>
          </div>
        </div>

      </main>
    </div>
  );
}
