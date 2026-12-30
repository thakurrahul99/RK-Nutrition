import { lazy, Suspense } from 'react';
import HeroSection from '../components/HeroSection';
import InfiniteMarqueeStrip from '../components/home/InfiniteMarqueeStrip';
import BrandPillarsStrip from '../components/home/BrandPillarsStrip';
import TrustStrip from '../components/home/TrustStrip';
import { useContent } from '../context/ContentContext';

// Lazy-load below-the-fold homepage sections to reduce initial JS parse/TBT
const FeaturedProductsSection = lazy(() => import('../components/home/FeaturedProductsSection'));
const CategoryShowcaseSection = lazy(() => import('../components/CategoryShowcaseSection'));
const BrandIntroSection = lazy(() => import('../components/BrandIntroSection'));
const WhyRKComparisonSection = lazy(() => import('../components/home/WhyRKComparisonSection'));
const SupplementEducationSection = lazy(() => import('../components/home/SupplementEducationSection'));
const SocialProofBand = lazy(() => import('../components/home/SocialProofBand'));
const ClosingCtaBand = lazy(() => import('../components/home/ClosingCtaBand'));
const VisualFeatureSection = lazy(() => import('../components/VisualFeatureSection'));
const BrandValuesSection = lazy(() => import('../components/BrandValuesSection'));
const InformationalBanner = lazy(() => import('../components/home/InformationalBanner'));

const SECTION_COMPONENTS = {
  hero: HeroSection,
  marquee: InfiniteMarqueeStrip,
  pillars: BrandPillarsStrip,
  trust: TrustStrip,
  featured: FeaturedProductsSection,
  featuredProducts: FeaturedProductsSection,
  categories: CategoryShowcaseSection,
  intro: BrandIntroSection,
  brandIntro: BrandIntroSection,
  whyRk: WhyRKComparisonSection,
  education: SupplementEducationSection,
  supplementEducation: SupplementEducationSection,
  reviews: SocialProofBand,
  closingCta: ClosingCtaBand,
  feature: VisualFeatureSection,
  values: BrandValuesSection,
  brandValues: BrandValuesSection,
  banner: InformationalBanner
};

const DEFAULT_SECTION_ORDER = [
  'hero',
  'pillars',
  'featured',
  'categories',
  'education',
  'intro',
  'marquee',
  'trust',
  'whyRk',
  'reviews',
  'banner',
  'closingCta'
];

export default function HomePage() {
  const { content } = useContent();

  const baseOrder = Array.isArray(content?.homepage?.sectionOrder) && content.homepage.sectionOrder.length > 0
    ? content.homepage.sectionOrder
    : DEFAULT_SECTION_ORDER;

  // Preserve canonical sections if Super Admin saved a subset order
  const rawOrder = [...baseOrder];
  for (const key of DEFAULT_SECTION_ORDER) {
    if (!rawOrder.includes(key)) {
      if (key === 'closingCta') rawOrder.push(key);
      else rawOrder.splice(Math.max(1, rawOrder.length - 1), 0, key);
    }
  }

  // Enforce removal of feature and values from HomePage per Phase 1
  const sectionOrder = rawOrder.filter(
    (key) => key !== 'values' && key !== 'brandValues' && key !== 'feature'
  );

  const visibility = {
    hero: true,
    marquee: true,
    pillars: true,
    trust: true,
    featured: true,
    categories: true,
    intro: true,
    whyRk: true,
    education: true,
    reviews: true,
    closingCta: true,
    banner: false,
    ...(content?.homepage?.sectionVisibility || content?.visibility || {}),
    feature: false,
    values: false,
    brandValues: false
  };

  const renderedKeys = new Set();

  return (
    <>
      {sectionOrder.map((key) => {
        if (!key || renderedKeys.has(key)) return null;
        renderedKeys.add(key);

        const isVisible = key === 'banner'
          ? Boolean(visibility[key])
          : visibility[key] !== false;

        if (!isVisible) return null;

        const Component = SECTION_COMPONENTS[key];
        if (!Component) return null;

        return (
          <Suspense key={key} fallback={null}>
            <Component />
          </Suspense>
        );
      })}
    </>
  );
}
