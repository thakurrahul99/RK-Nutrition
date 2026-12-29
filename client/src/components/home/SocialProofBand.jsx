import { MessageSquare } from 'lucide-react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

/**
 * Shows an honest entry point for product reviews without inventing customer testimonials.
 */
export default function SocialProofBand() {
  const containerRef = useScrollReveal();

  return (
    <section 
      id="athlete-reviews"
      ref={containerRef}
      aria-label="Customer feedback and product reviews"
      className="py-8 sm:py-11 lg:py-14 bg-transparent relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="reveal-init flex flex-col md:flex-row md:items-end justify-between mb-7 sm:mb-10 gap-4">
          <div>
            <div className="inline-flex items-center gap-2 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#9CA3AF] font-bold">
                CUSTOMER FEEDBACK
              </span>
            </div>
            <h2 className="font-heading text-3xl sm:text-4xl md:text-5xl text-[#F5F4F2] uppercase font-bold tracking-tight">
              CUSTOMER <span className="text-[#E11D2E]">FEEDBACK.</span>
            </h2>
          </div>

          <span className="text-xs font-mono text-[#8C8C8C]">
            Submitted through product pages
          </span>
        </div>

        <div className="reveal-init float-card-category p-6 sm:p-8 flex items-start gap-4">
          <div className="w-10 h-10 bg-[#1C1C1C] border border-[#262626] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5 text-[#E11D2E]" />
          </div>
          <div>
            <h3 className="font-heading text-lg text-[#F5F4F2] uppercase font-bold mb-2">
              Product Reviews
            </h3>
            <p className="text-sm text-[#8C8C8C] leading-relaxed max-w-2xl">
              Published customer reviews will appear on the relevant product page. Until then, this section does not display a rating or attribution that cannot be verified.
            </p>
          </div>
        </div>

      </div>
    </section>
  );
}
