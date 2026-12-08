import { useScrollReveal } from '../../hooks/useScrollReveal';

export default function BrandPillarsStrip() {
  const containerRef = useScrollReveal();

  const pillars = [
    {
      number: "01",
      title: "WHEY & GAINERS",
      subtitle: "PROTEIN & CALORIE OPTIONS",
      description: "Options for lean daily protein intake as well as higher-calorie weight gain plans."
    },
    {
      number: "02",
      title: "CREATINE & PRE-WORKOUT",
      subtitle: "TRAINING SUPPORT",
      description: "Single-ingredient creatine monohydrate and clearly dosed pre-workout blends."
    },
    {
      number: "03",
      title: "DIRECT DISPATCH",
      subtitle: "SHIPPED FROM DELHI",
      description: "Packed and shipped from our Delhi hub with clear batch numbers and expiry dates."
    }
  ];

  return (
    <section 
      ref={containerRef}
      aria-label="Supplement Quality Pillars"
      className="bg-transparent py-5 sm:py-7 relative z-20 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex md:grid md:grid-cols-3 overflow-x-auto md:overflow-visible gap-3 md:gap-8 scroll-smooth snap-x snap-mandatory horizontal-scroll-track pb-2 md:pb-0">
          {pillars.map((pillar, idx) => (
            <div 
              key={pillar.number}
              className={`reveal-init stagger-${idx + 1} shrink-0 md:shrink w-[270px] min-[360px]:w-[290px] sm:w-[330px] md:w-auto snap-start relative flex items-start gap-3.5 sm:gap-4 md:gap-5 group blend-tile md:bg-transparent md:hover:bg-transparent md:border-0 md:rounded-none p-4 md:py-2 md:px-2`}
            >
              <span 
                className="font-heading text-3xl sm:text-4xl md:text-5xl font-black tracking-tight shrink-0 text-[#E11D2E] transition-transform duration-300 group-hover:scale-105"
              >
                {pillar.number}
              </span>

              <div className="space-y-1.5">
                <h3 
                  className="font-heading text-base sm:text-lg md:text-xl font-bold tracking-wider uppercase text-[#F5F4F2] group-hover:text-white transition-colors"
                >
                  {pillar.title}
                </h3>

                <span className="text-[10px] sm:text-[11px] font-mono tracking-widest uppercase text-[#9CA3AF] block font-semibold">
                  {pillar.subtitle}
                </span>

                <p className="text-xs text-[#8C8C8C] font-body leading-relaxed max-w-sm line-clamp-2 md:line-clamp-none">
                  {pillar.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
