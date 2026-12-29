import { Link } from 'react-router-dom';
import { Truck, RotateCcw, Clock, AlertCircle } from 'lucide-react';
import { useContent } from '../context/ContentContext';

export default function ShippingPolicyPage() {
  const { content } = useContent();
  const shippingPolicy = content?.pages?.shippingPolicy || {};

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F5F4F2] page-enter">
      {/* Hero Section */}
      <section className="relative bg-transparent pt-14 pb-12 px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="relative max-w-7xl mx-auto">
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-[#8C8C8C] mb-6 uppercase">
            <Link to="/" className="hover:text-[#F5F4F2] transition-colors">
              HOME
            </Link>
            <span>/</span>
            <span className="text-[#E11D2E]">SHIPPING & RETURNS</span>
          </nav>

          <div className="inline-flex items-center gap-2 text-xs font-heading uppercase tracking-[0.25em] text-[#E11D2E] font-bold mb-4">
            <span className="w-6 h-[2px] bg-[#E11D2E]" />
            LOGISTICS STANDARDS
          </div>

          <h1 className="font-heading text-4xl sm:text-6xl text-[#F5F4F2] uppercase font-black tracking-tight leading-[0.95] mb-4">
            SHIPPING & <span className="text-[#E11D2E]">RETURNS.</span>
          </h1>

          <p className="max-w-2xl text-base text-[#8C8C8C] leading-relaxed font-body">
            Delivery coverage, shipping charges and dispatch information are shown by the store for the current order.
          </p>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-12">
        {/* 3 Core Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 bg-[#161616] border border-[#242424] space-y-3">
            <div className="w-10 h-10 bg-[#1C1C1C] border border-[#2D2D2D] flex items-center justify-center">
              <Clock className="w-5 h-5 text-[#E11D2E]" />
            </div>
            <h3 className="font-heading text-base font-bold uppercase text-[#F5F4F2]">
              Dispatch
            </h3>
            <p className="text-xs text-[#8C8C8C] leading-relaxed font-body">
              {shippingPolicy.dispatchTimeline || 'Dispatch timing is confirmed by the store when the order is processed.'}
            </p>
          </div>

          <div className="p-6 bg-[#161616] border border-[#242424] space-y-3">
            <div className="w-10 h-10 bg-[#1C1C1C] border border-[#2D2D2D] flex items-center justify-center">
              <Truck className="w-5 h-5 text-[#E11D2E]" />
            </div>
            <h3 className="font-heading text-base font-bold uppercase text-[#F5F4F2]">
              Shipping Charges
            </h3>
            <p className="text-xs text-[#8C8C8C] leading-relaxed font-body">
              {shippingPolicy.shippingCharges || 'Current shipping charges and any free-shipping threshold are calculated and displayed at checkout.'}
            </p>
          </div>

          <div className="p-6 bg-[#161616] border border-[#242424] space-y-3">
            <div className="w-10 h-10 bg-[#1C1C1C] border border-[#2D2D2D] flex items-center justify-center">
              <RotateCcw className="w-5 h-5 text-[#E11D2E]" />
            </div>
            <h3 className="font-heading text-base font-bold uppercase text-[#F5F4F2]">
              Product-Specific Returns
            </h3>
            <p className="text-xs text-[#8C8C8C] leading-relaxed font-body">
              {shippingPolicy.returnWindow || 'Return, refund and replacement options vary by product and are displayed on the product and checkout pages.'}
            </p>
          </div>
        </div>

        {/* Detailed Guidelines */}
        <div className="bg-[#141414] border border-[#242424] p-8 space-y-8 font-body">
          <div className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E11D2E]" />
              1. Delivery Coverage & Transit Times
            </h2>
            <p className="text-sm text-[#8C8C8C] leading-relaxed">
              Delivery is subject to courier serviceability and the address entered at checkout. The store does not guarantee a fixed national delivery time. If tracking is assigned to an order, it is displayed in the order details.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E11D2E]" />
              2. Packaging & Tamper-Evident Security
            </h2>
            <p className="text-sm text-[#8C8C8C] leading-relaxed">
              Check the parcel and product label when it arrives. Report visible damage or an incorrect or missing item promptly, using the order details and available proof.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-heading text-xl uppercase font-bold text-[#F5F4F2] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E11D2E]" />
              3. Returns & Replacement Eligibility
            </h2>
            <p className="text-sm text-[#8C8C8C] leading-relaxed">
              Whether an item can be returned, refunded or replaced depends on its product-specific policy. Change-of-mind returns are not offered unless that product policy says so. Damaged, defective, incorrect or missing items require review before approval.
            </p>
            <div className="p-4 bg-[#111111] border border-[#222222] text-xs font-mono text-[#8C8C8C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" />
              <span>To request a damaged, defective, incorrect or missing-item review, contact <a href="mailto:Kuldeeprajput5262@gmail.com" className="text-[#F5F4F2] hover:text-[#E11D2E] underline font-bold">Kuldeeprajput5262@gmail.com</a> or WhatsApp <a href="https://wa.me/918630663134" target="_blank" rel="noopener noreferrer" className="text-[#25D366] hover:underline font-bold">+91 86306 63134</a>. Include the Order ID and relevant product and delivery details.</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
