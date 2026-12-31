import { useState } from 'react';

export default function ProductGallery({ images = [], name = 'Product', productSource = 'own', brand = '' }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });
  const [imageFailed, setImageFailed] = useState(false);
  const isThirdParty = productSource === 'third_party';
  const placeholderMonogram = isThirdParty
    ? ((brand || name).split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'PR')
    : 'RK';
  const placeholderTitle = isThirdParty ? (brand || name) : 'RK NUTRITION FORMULATION';
  const badgeLabel = isThirdParty
    ? `${brand ? `${brand.toUpperCase()} • ` : ''}PRODUCT LABEL`
    : 'RK NUTRITION • INGREDIENT LABEL';

  const displayImages = images && images.length > 0 ? images : [];
  const baseActive = displayImages.length > 0 ? displayImages[selectedIndex] || displayImages[0] : null;
  const activeImage = !imageFailed && baseActive ? baseActive : null;

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  return (
    <div className="space-y-4">
      
      {/* Primary Display Frame */}
      <div 
        className="relative aspect-square sm:aspect-[4/5] float-surface overflow-hidden flex items-center justify-center group cursor-crosshair select-none"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onMouseMove={handleMouseMove}
      >
        {/* Ambient atmospheric red glow behind product tub */}
        <div 
          className="absolute inset-0 pointer-events-none transition-opacity duration-700 opacity-45 group-hover:opacity-80"
          style={{
            background: 'radial-gradient(circle at 50% 48%, rgba(225, 29, 46, 0.16) 0%, rgba(255, 255, 255, 0.03) 42%, transparent 72%)'
          }}
          aria-hidden="true"
        />
        
        {activeImage ? (
          <div className="relative w-full h-full flex items-center justify-center p-8 sm:p-12 overflow-hidden">
            <img
              key={activeImage}
              src={activeImage}
              alt={`${name} - preview ${selectedIndex + 1}`}
              onError={() => setImageFailed(true)}
              className="relative max-w-full max-h-full object-contain filter drop-shadow-[0_24px_40px_rgba(0,0,0,0.85)] transition-transform duration-300 ease-out will-change-transform"
              style={{
                transform: isHovered 
                  ? `scale(1.3) translate(${(50 - mousePos.x) * 0.25}%, ${(50 - mousePos.y) * 0.25}%)` 
                  : 'scale(1) translate(0%, 0%)',
                transformOrigin: `${mousePos.x}% ${mousePos.y}%`
              }}
            />
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-center text-center p-8 space-y-4 z-10">
            <div className="w-24 h-24 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center relative overflow-hidden shadow-2xl">
              <span className="font-heading font-black text-4xl text-[#F5F4F2]">{placeholderMonogram}</span>
            </div>
            <div className="space-y-1">
              <span className="font-heading text-sm tracking-widest text-[#F5F4F2] uppercase font-bold block">
                {placeholderTitle}
              </span>
              <span className="text-[11px] font-mono tracking-wider text-[#8C8C8C] uppercase block">
                PRODUCT SPECIFICATION
              </span>
            </div>
          </div>
        )}

        {/* Interactive Zoom Hint Pill */}
        <div className="absolute top-4 left-4 rounded-lg text-[10px] font-mono uppercase tracking-widest text-[#A1A1AA] bg-black/55 backdrop-blur-md px-2.5 py-1 border border-white/[0.08] opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E] animate-pulse" />
          <span>Interactive Zoom</span>
        </div>

        {/* Brand / Label Status Badge */}
        <div className="absolute bottom-4 right-4 rounded-lg text-[10px] font-mono uppercase tracking-widest text-[#A1A1AA] bg-black/55 backdrop-blur-md px-2.5 py-1 border border-white/[0.08] flex items-center gap-1.5 pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full bg-[#E11D2E]" />
          <span>{badgeLabel}</span>
        </div>
      </div>

      {/* Thumbnails (Only rendered when additional images exist) */}
      {displayImages.length > 1 && (
        <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
          {displayImages.map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedIndex(idx)}
              aria-label={`View image ${idx + 1}`}
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#141414]/90 border p-1.5 shrink-0 transition-all duration-300 cursor-pointer ${
                selectedIndex === idx
                  ? 'border-[#E11D2E] ring-2 ring-[#E11D2E]/35 scale-105 shadow-lg shadow-[#E11D2E]/20'
                  : 'border-white/[0.07] opacity-70 hover:opacity-100 hover:border-white/[0.25]'
              }`}
            >
              <img
                src={img}
                alt=""
                className="w-full h-full object-contain filter drop-shadow-md"
              />
            </button>
          ))}
        </div>
      )}

    </div>
  );
}
