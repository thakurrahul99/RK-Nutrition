import { ShieldCheck, Award, FileText, Truck } from 'lucide-react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

export default function TrustStrip() {
  const containerRef = useScrollReveal();

  const trustBadges = [
    {
      icon: Award,
      title: "PRODUCT INFORMATION",
      description: "Ingredients and nutrition information are shown on available product pages."
    },
    {
      icon: ShieldCheck,
      title: "PACKAGE DETAILS",
      description: "Check the batch, expiry and package information shown on the product received."
    },
    {
      icon: FileText,
      title: "CLEAR LABELS",
      description: "Exact ingredient amounts listed without hidden proprietary blends."
    },
    {
      icon: Truck,
      title: "ORDER STATUS",
      description: "Order and payment status are shown from the store account and confirmation page."
    }
  ];

  return (
    <section 
      ref={containerRef}
      aria-label="Athletic Trust and Quality Certifications"
      className="bg-transparent pt-3 pb-7 sm:pt-4 sm:pb-10 relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {trustBadges.map((badge, idx) => {
            const Icon = badge.icon;
            return (
              <div 
                key={idx}
                className={`reveal-init stagger-${idx + 1} blend-tile flex items-start gap-3.5 p-4 group`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#E11D2E]/10 border border-[#E11D2E]/20 flex items-center justify-center shrink-0 group-hover:bg-[#E11D2E]/15 group-hover:border-[#E11D2E]/45 transition-colors">
                  <Icon className="w-5 h-5 text-[#E11D2E]" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-heading font-bold text-xs sm:text-sm uppercase tracking-wider text-[#F5F4F2] group-hover:text-white transition-colors">
                    {badge.title}
                  </h4>
                  <p className="text-[11px] font-body text-[#8C8C8C] leading-relaxed">
                    {badge.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
