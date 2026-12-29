import { Link } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { FileText, ArrowLeft } from 'lucide-react';

export default function TermsPage() {
  const { content } = useContent();
  const terms = content?.pages?.termsOfService || {};

  const title = terms.title || 'Terms of Service';
  const lastUpdated = terms.lastUpdated || 'November 2026';
  const bodyText = terms.text || 'By using RK Nutrition or placing an order, you agree to these website, account, order and policy terms.';

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F5F4F2] page-enter py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-8 uppercase">
          <Link to="/" className="hover:text-[#F5F4F2] transition-colors inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>HOME</span>
          </Link>
          <span>/</span>
          <span className="text-[#E11D2E]">LEGAL</span>
          <span>/</span>
          <span className="text-[#F5F4F2]">TERMS OF SERVICE</span>
        </nav>

        {/* Header */}
        <div className="pb-8 border-b border-[#222222] mb-10">
          <div className="inline-flex items-center gap-2 text-xs font-heading uppercase tracking-[0.25em] text-[#E11D2E] font-bold mb-3">
            <FileText className="w-4 h-4" />
            TERMS &amp; CONDITIONS
          </div>
          <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95] mb-4">
            {title}
          </h1>
          <p className="text-xs font-mono text-[#8C8C8C] uppercase tracking-wider">
            LAST UPDATED: {lastUpdated}
          </p>
        </div>

        {/* Content Body */}
        <div className="space-y-8 font-body text-sm sm:text-base text-[#CCCCCC] leading-relaxed">
          <div className="p-6 bg-[#161616] border-l-2 border-[#E11D2E] text-[#F5F4F2]">
            <p className="font-medium leading-relaxed">
              {bodyText}
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              1. Brand Intellectual Property
            </h2>
            <p className="text-[#8C8C8C]">
              RK Nutrition branding and website content belong to the relevant owner. Do not copy or reuse them without permission. Product information must be taken from the current product page and packaging.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              2. Product Descriptions & Informational Use
            </h2>
            <p className="text-[#8C8C8C]">
              Product details are provided for general information. Supplement use should follow the packaging and personal healthcare advice. Results vary, and supplements do not replace food or medical treatment.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              3. Pricing & Ordering Operations
            </h2>
            <p className="text-[#8C8C8C]">
              Prices are shown in Indian Rupees. Checkout recalculates totals using current product prices, coupons and configured shipping charges. An order is placed only after the applicable backend validation succeeds.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              4. Payments, Cancellation & Delivery
            </h2>
            <p className="text-[#8C8C8C]">
              Available payment methods and product restrictions are displayed at checkout. Placing an order does not itself confirm that an online payment has succeeded. Delivery coverage and timing vary by address and courier. Cancellation and shipment status follow the current order state and store rules.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              5. Returns & Refunds
            </h2>
            <p className="text-[#8C8C8C]">
              Return, refund and replacement options vary by product and are shown on the product and order information. Approval is subject to the stated product policy and applicable consumer law.
            </p>
          </section>
        </div>

        {/* Bottom Navigation */}
        <div className="mt-12 pt-8 border-t border-[#222222] flex items-center justify-between text-xs font-mono text-[#8C8C8C]">
          <Link to="/" className="text-[#E11D2E] hover:text-[#F5F4F2] transition-colors uppercase">
            ← Return to Homepage
          </Link>
          <Link to="/privacy-policy" className="text-[#8C8C8C] hover:text-[#F5F4F2] transition-colors uppercase">
            View Privacy Policy →
          </Link>
        </div>
      </div>
    </div>
  );
}
