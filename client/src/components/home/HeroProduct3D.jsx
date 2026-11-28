import { useState, useEffect, lazy, Suspense, memo } from 'react';

/**
 * High-fidelity 2D Fallback Component
 * Rendered when WebGL is unsupported, disabled, or initializing.
 */
export function HeroProductFallback({ className = '' }) {
  return (
    <div 
      className={`relative w-full aspect-[4/5] flex items-center justify-center select-none overflow-hidden ${className}`}
      aria-label="RK Nutrition Pure Whey Isolate Supplement Container"
      role="img"
    >
      <div 
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(225,29,46,0.20)_0%,rgba(11,11,11,0)_72%)] pointer-events-none" 
        aria-hidden="true"
      />

      <div 
        className="absolute bottom-1 sm:bottom-6 w-24 sm:w-60 h-4 sm:h-8 bg-black/90 rounded-full blur-lg pointer-events-none"
        aria-hidden="true" 
      />

      <div className="relative z-10 flex flex-col items-center w-full max-w-[160px] sm:max-w-[220px] max-h-full">
        {/* Lid */}
        <div className="w-[74%] h-3.5 min-[360px]:h-4 sm:h-9 bg-gradient-to-r from-[#141414] via-[#2A2A2A] to-[#121212] rounded-t-sm border-t border-x border-[#383838] shadow-md flex items-center justify-around px-1 sm:px-2 overflow-hidden shrink-0">
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} className="w-[1px] sm:w-[1.5px] h-full bg-[#404040]/90" />
          ))}
        </div>

        {/* Red Accent Ring */}
        <div className="w-[78%] h-0.5 min-[360px]:h-1 sm:h-2.5 bg-gradient-to-r from-[#B01726] via-[#E11D2E] to-[#8E101D] shadow-md shadow-[#E11D2E]/50 shrink-0" />

        {/* Jar Shoulder Curve */}
        <div className="w-[90%] h-2 min-[360px]:h-2.5 sm:h-7 bg-gradient-to-r from-[#121212] via-[#222222] to-[#0E0E0E] border-x border-[#2A2A2A] [clip-path:polygon(7%_0%,93%_0%,100%_100%,0%_100%)] shrink-0" />

        {/* Main Body */}
        <div className="w-full h-24 min-[360px]:h-28 min-[375px]:h-32 sm:h-80 bg-gradient-to-r from-[#0D0D0D] via-[#1A1A1A] to-[#0A0A0A] border-x border-b border-[#2A2A2A] rounded-b-md shadow-2xl flex flex-col items-center justify-between p-1.5 sm:p-5 relative overflow-hidden">
          <div className="w-full text-center mt-0.5">
            <div className="inline-flex items-center gap-1 px-1.5 sm:px-3 py-0.5 bg-[#E11D2E] text-[8px] sm:text-[11px] font-heading font-black tracking-wider text-[#FFFFFF] uppercase shadow-md">
              RK NUTRITION
            </div>
            <p className="text-[6px] sm:text-[9px] font-mono tracking-[0.15em] text-[#C0C0C0] uppercase mt-0.5 font-bold truncate">
              CORE PERFORMANCE
            </p>
          </div>

          <div className="text-center my-auto">
            <span className="font-heading font-black text-lg sm:text-4xl text-[#FFFFFF] tracking-wider block leading-none">
              PURE WHEY
            </span>
            <span className="font-heading font-black text-base sm:text-3xl text-[#E11D2E] tracking-wider block leading-none mt-0.5">
              ISOLATE
            </span>
          </div>

          <div className="w-full bg-[#121212] border border-[#333333] py-1 sm:py-2 px-1 sm:px-2 flex items-center justify-around text-center rounded-sm">
            <div>
              <span className="font-heading font-black text-xs sm:text-base text-[#FFFFFF] block leading-none">27G</span>
              <span className="text-[6px] sm:text-[8px] font-mono text-[#C0C0C0] uppercase font-bold">PROTEIN</span>
            </div>
            <div className="w-[1px] sm:w-[1.5px] h-3 sm:h-4 bg-[#333333]" />
            <div>
              <span className="font-heading font-black text-xs sm:text-base text-[#E11D2E] block leading-none">0G</span>
              <span className="text-[6px] sm:text-[8px] font-mono text-[#E11D2E] uppercase font-bold">SUGAR</span>
            </div>
            <div className="w-[1px] sm:w-[1.5px] h-3 sm:h-4 bg-[#333333]" />
            <div>
              <span className="font-heading font-black text-xs sm:text-base text-[#FFFFFF] block leading-none">6.2G</span>
              <span className="text-[6px] sm:text-[8px] font-mono text-[#C0C0C0] uppercase font-bold">BCAA</span>
            </div>
          </div>

          <div className="text-[6px] sm:text-[9px] font-mono tracking-wider text-[#FFFFFF] uppercase text-center w-full font-bold truncate">
            NET WT 2.0 KG (4.4 LBS)
          </div>
        </div>
      </div>
    </div>
  );
}

// Lazy-load Three.js canvas strictly on desktop
const LazyThreeCanvas = lazy(() => import('./HeroThreeCanvas'));

function HeroProduct3DComponent({ className = '' }) {
  const [isDesktop, setIsDesktop] = useState(false);
  const [mountThree, setMountThree] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    const checkIsDesktop = () => {
      // Desktop standard breakpoint is 1024px (lg: in Tailwind)
      setIsDesktop(window.innerWidth >= 1024);
    };

    checkIsDesktop();
    window.addEventListener('resize', checkIsDesktop);
    return () => window.removeEventListener('resize', checkIsDesktop);
  }, []);

  // Defer loading 532kB Three.js bundle until first user interaction or post-TTI window
  useEffect(() => {
    if (!isDesktop) return undefined;
    let cancelled = false;
    const enableThree = () => {
      if (!cancelled) setMountThree(true);
    };

    const events = ['pointerdown', 'pointermove', 'scroll', 'keydown', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, enableThree, { once: true, passive: true }));
    const timer = window.setTimeout(enableThree, 2600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, enableThree));
    };
  }, [isDesktop]);

  // On Mobile / Tablet (< 1024px): Render static high-res WebP image (Zero Three.js JS loaded!)
  if (!isDesktop) {
    if (useFallback) {
      return <HeroProductFallback className={className} />;
    }

    return (
      <div 
        className={`relative w-full aspect-[4/5] flex items-center justify-center select-none overflow-visible ${className}`}
        aria-label="RK Nutrition Pure Whey Isolate Supplement Container"
      >
        <img
          src="/images/hero-tub-mobile.webp"
          srcSet="/images/hero-tub-mobile.webp 320w, /images/hero-tub.webp 690w"
          sizes="(max-width: 639px) 112px, 320px"
          fetchPriority="high"
          decoding="async"
          width="320"
          height="400"
          alt="RK Nutrition Pure Whey Isolate"
          onError={() => setUseFallback(true)}
          className="w-full h-full object-contain filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] drop-shadow-[0_4px_14px_rgba(225,29,46,0.22)] select-none pointer-events-none"
        />
      </div>
    );
  }

  // On Desktop (>= 1024px): Render instant 2D fallback first, then hydrate 3D canvas after idle
  if (!mountThree) {
    return <HeroProductFallback className={className} />;
  }

  return (
    <Suspense fallback={<HeroProductFallback className={className} />}>
      <LazyThreeCanvas className={className} />
    </Suspense>
  );
}

export const HeroProduct3D = memo(HeroProduct3DComponent);
export default HeroProduct3D;
