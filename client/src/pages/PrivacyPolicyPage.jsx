import { Link } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { resolveContactInfo } from '../utils/contactInfo';
import { Shield, ArrowLeft } from 'lucide-react';

export default function PrivacyPolicyPage() {
  const { content, storeSettings } = useContent();
  const contactInfo = resolveContactInfo(content, storeSettings);
  const privacy = content?.pages?.privacyPolicy || {};

  const title = privacy.title || 'Privacy Policy';
  const lastUpdated = privacy.lastUpdated || 'November 2026';
  const bodyText = privacy.text || 'RK Nutrition collects only the account, order, delivery, contact and payment-related information needed to operate the website and fulfil customer requests.';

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
          <span className="text-[#F5F4F2]">PRIVACY POLICY</span>
        </nav>

        {/* Header */}
        <div className="pb-8 border-b border-[#222222] mb-10">
          <div className="inline-flex items-center gap-2 text-xs font-heading uppercase tracking-[0.25em] text-[#E11D2E] font-bold mb-3">
            <Shield className="w-4 h-4" />
            PRIVACY &amp; DATA PROTECTION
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
              1. Information Collection & Use
            </h2>
            <p className="text-[#8C8C8C]">
              We collect name, email address, phone number, delivery address, account details and order information. This information is used for account access, order processing, delivery, payment verification, customer support and required records.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              2. Commercial Transaction Security
            </h2>
            <p className="text-[#8C8C8C]">
              Payments are processed by the payment provider or service selected by the store. RK Nutrition does not request or store full card numbers or banking passwords. COD orders collect no online payment-card details.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              3. Data Retention & Contact
            </h2>
            <p className="text-[#8C8C8C]">
              Inquiry submissions and fulfillment records are retained only as long as necessary to satisfy operational and statutory requirements under Indian law. For privacy-related inquiries, reach our official compliance desk at <a href={`mailto:${contactInfo.email}`} className="text-[#E11D2E] underline">{contactInfo.email}</a> or write to RK Nutrition, {contactInfo.address} (Phone: {contactInfo.phones.map((p, idx) => (
                <span key={p.number}>
                  <a href={p.href} className="text-[#F5F4F2] hover:underline">{p.number}</a>
                  {idx < contactInfo.phones.length - 1 ? ' / ' : ''}
                </span>
              ))}).
            </p>
          </section>
        </div>

        {/* Bottom Navigation */}
        <div className="mt-12 pt-8 border-t border-[#222222] flex items-center justify-between text-xs font-mono text-[#8C8C8C]">
          <Link to="/" className="text-[#E11D2E] hover:text-[#F5F4F2] transition-colors uppercase">
            ← Return to Homepage
          </Link>
          <Link to="/terms-of-service" className="text-[#8C8C8C] hover:text-[#F5F4F2] transition-colors uppercase">
            View Terms of Service →
          </Link>
        </div>
      </div>
    </div>
  );
}
