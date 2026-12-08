import { Link } from 'react-router-dom';
import { brandConfig } from '../config/brandConfig';
import { useContent } from '../context/ContentContext';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { FlaskConical, ShieldCheck, CheckCircle2, ArrowRight } from 'lucide-react';

export default function BrandIntroSection() {
  const { content } = useContent();
  const containerRef = useScrollReveal();
  const rawIntro = content?.intro || brandConfig.intro;
  const intro = {
    ...brandConfig.intro,
    ...rawIntro
  };

  return (
    <section 
      id="brand-intro-section" 
      ref={containerRef}
      aria-label="Brand Philosophy and Nutrition Science"
      className="relative py-8 sm:py-11 lg:py-14 bg-transparent overflow-hidden"
    >
      {/* Subtle Ambient Accent */}
      <div 
        className="absolute left-0 top-1/2 -translate-y-1/2 w-[420px] h-[420px] bg-[radial-gradient(circle,rgba(225,29,46,0.08)_0%,transparent_70%)] pointer-events-none" 
        aria-hidden="true" 
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Split Editorial Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-center">
          
          {/* Typography Column (7 cols) */}
          <div className="reveal-init lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9CA3AF] font-bold">
                {intro.label || 'OUR PHILOSOPHY'}
              </span>
            </div>

            <h2 className="font-heading text-3xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-bold leading-[1.02] tracking-tight">
              <span>{intro.headingLine1 || 'WHO WE ARE.'}</span>{' '}
              <span className="text-[#E11D2E]">{intro.headingLine2 || 'RK NUTRITION.'}</span>
            </h2>

            <div className="space-y-3 text-sm sm:text-base text-[#9CA3AF] leading-relaxed font-body">
              <p>
                RK Nutrition is an Indian sports nutrition store focused on four core categories: whey protein, mass gainers, creatine, and pre-workouts.
              </p>
              <p>
                We keep our labels straightforward so you know what goes into every scoop without sorting through confusing blends.
              </p>
            </div>

            {/* Core Pillars Mini-Row */}
            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 blend-tile space-y-1.5">
                <div className="flex items-center gap-2 text-[#E11D2E]">
                  <FlaskConical className="w-4 h-4" />
                  <span className="font-heading text-sm uppercase text-[#F5F4F2] font-bold tracking-wider">Full Labels</span>
                </div>
                <p className="text-xs text-[#8C8C8C] leading-normal font-body">
                  Exact serving weights and ingredient amounts printed on every tub.
                </p>
              </div>

              <div className="p-4 blend-tile space-y-1.5">
                <div className="flex items-center gap-2 text-[#E11D2E]">
                  <ShieldCheck className="w-4 h-4" />
                  <span className="font-heading text-sm uppercase text-[#F5F4F2] font-bold tracking-wider">Easy Mixing</span>
                </div>
                <p className="text-xs text-[#8C8C8C] leading-normal font-body">
                  Made to dissolve smoothly in cold water or milk.
                </p>
              </div>

              <div className="p-4 blend-tile space-y-1.5">
                <div className="flex items-center gap-2 text-[#E11D2E]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="font-heading text-sm uppercase text-[#F5F4F2] font-bold tracking-wider">Direct Support</span>
                </div>
                <p className="text-xs text-[#8C8C8C] leading-normal font-body">
                  Reach our Delhi team directly by phone, email, or WhatsApp.
                </p>
              </div>
            </div>

            {/* Navigation CTA to Dedicated About Page */}
            <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <Link
                to="/about"
                className="group inline-flex items-center gap-2 text-xs font-heading uppercase tracking-wider text-[#F5F4F2] hover:text-[#E11D2E] transition-colors font-bold py-1"
              >
                <span>Read Our Story</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#E11D2E] transition-transform duration-200 group-hover:translate-x-1.5" />
              </Link>
            </div>
          </div>

          {/* Clean Graphic Composition Column (5 cols) */}
          <div className="reveal-init stagger-2 lg:col-span-5">
            <div className="relative mx-auto max-w-md lg:max-w-none float-surface hover:border-[#E11D2E]/40 p-7 sm:p-9 transition-all duration-300 overflow-hidden">
              
              {/* Subtle Corner Crimson Accent */}
              <div className="absolute top-0 right-0 w-10 h-10 bg-[radial-gradient(circle_at_top_right,rgba(225,29,46,0.35),transparent_70%)] pointer-events-none" />

              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                  <span className="font-mono text-[11px] text-[#E11D2E] uppercase tracking-wider font-bold">
                    PURITY STANDARD
                  </span>
                  <span className="font-mono text-[11px] text-[#8C8C8C]">
                    RK NUTRITION
                  </span>
                </div>

                <div className="py-8 flex flex-col items-center justify-center text-center">
                  <span className="font-heading text-4xl sm:text-5xl font-black text-[#F5F4F2] tracking-wider block">
                    RK-NUTRITION
                  </span>
                  <span className="text-[11px] font-mono tracking-widest text-[#E11D2E] uppercase font-bold mt-2 block">
                    FORMULATION INTEGRITY
                  </span>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-[#8C8C8C]">
                  <span>PURITY OVER SHORTCUTS</span>
                  <span className="text-[#F5F4F2] font-semibold">FULL DISCLOSURE</span>
                </div>
              </div>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
