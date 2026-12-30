import mongoose from 'mongoose';

const contentSchema = new mongoose.Schema({
  homepage: {
    hero: {
      badge: { type: String, default: 'RK NUTRITION • INDIA' },
      headingLine1: { type: String, default: 'EVERYDAY' },
      headlineWhite: { type: String, default: 'EVERYDAY' },
      headingLine2: { type: String, default: 'TRAINING' },
      headlineRed: { type: String, default: 'TRAINING' },
      headingLine3: { type: String, default: 'NUTRITION.' },
      subtext: { type: String, default: 'Whey protein, mass gainers, creatine, and pre-workouts with straightforward ingredient lists and serving sizes.' },
      primaryCtaText: { type: String, default: 'SHOP SUPPLEMENTS' },
      primaryCtaHref: { type: String, default: '/products' },
      primaryCtaLink: { type: String, default: '/products' },
      secondaryCtaText: { type: String, default: 'EXPLORE THE RANGE' },
      secondaryCtaHref: { type: String, default: '/categories' },
      secondaryCtaLink: { type: String, default: '/categories' },
      supportingLabel: { type: String, default: 'BUILT FOR YOUR ROUTINE.' }
    },
    sectionOrder: [{ type: String }],
    sectionVisibility: { type: mongoose.Schema.Types.Mixed, default: {} },
    banner: {
      enabled: { type: Boolean, default: true },
      isActive: { type: Boolean, default: true },
      heading: { type: String, default: 'SPECIAL LAUNCH OFFER' },
      text: { type: String, default: 'OFFICIAL LAUNCH • 10% OFF ORDERS ABOVE ₹1,999 WITH CODE RKLAUNCH10' },
      ctaText: { type: String, default: 'SHOP NOW' },
      linkText: { type: String, default: 'SHOP NOW' },
      ctaHref: { type: String, default: '/products' },
      linkHref: { type: String, default: '/products' },
      link: { type: String, default: '/products' }
    }
  },
  pages: {
    about: { type: mongoose.Schema.Types.Mixed, default: {} },
    contact: { type: mongoose.Schema.Types.Mixed, default: {} },
    faq: [{ type: mongoose.Schema.Types.Mixed }],
    shippingPolicy: { type: mongoose.Schema.Types.Mixed, default: {} },
    returnPolicy: { type: mongoose.Schema.Types.Mixed, default: {} },
    privacyPolicy: { type: mongoose.Schema.Types.Mixed, default: {} },
    termsOfService: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  branding: {
    brandName: { type: String, default: 'RK Nutrition' },
    tagline: { type: String, default: 'READABLE LABELS • SEALED PACKS • DIRECT SUPPORT' },
    colors: {
      black: { type: String, default: '#0B0B0B' },
      primaryBlack: { type: String, default: '#111111' },
      darkGrey: { type: String, default: '#121212' },
      boldRed: { type: String, default: '#E11D2E' },
      accentRed: { type: String, default: '#E11D2E' },
      accentRedHover: { type: String, default: '#AC1721' },
      offWhite: { type: String, default: '#F5F4F2' },
      mutedGrey: { type: String, default: '#8C8C8C' }
    },
    headingFont: { type: String, default: 'Bebas Neue' },
    bodyFont: { type: String, default: 'Plus Jakarta Sans' },
    monoFont: { type: String, default: 'JetBrains Mono' },
    typography: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  navigation: {
    headerLinks: [{ type: mongoose.Schema.Types.Mixed }],
    footerLinks: [{ type: mongoose.Schema.Types.Mixed }],
    socialLinks: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  advanced: {
    analytics: {
      googleAnalyticsId: { type: String, default: '' },
      metaPixelId: { type: String, default: '' },
      enabled: { type: Boolean, default: false }
    },
    smtp: {
      host: { type: String, default: '' },
      port: { type: Number, default: 587 },
      user: { type: String, default: '' },
      senderEmail: { type: String, default: 'noreply@rknutrition.com' }
    },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: { type: String, default: 'RK Nutrition is undergoing scheduled system upgrades.' },
    seo: {
      siteTitle: { type: String, default: 'RK Nutrition — Premium Sports Nutrition & Supplements' },
      metaDescription: { type: String, default: 'High-yield Whey Protein Isolate, Mass Gainers, and Pre-Workout formulations with transparent labels.' },
      canonicalUrl: { type: String, default: 'https://www.rknutritions.com' },
      ogTitle: { type: String, default: 'RK Nutrition — Premium Sports Nutrition' },
      ogDescription: { type: String, default: 'Clean sports nutrition designed for athletes.' },
      ogImage: { type: String, default: 'https://images.unsplash.com/photo-1579722821273-0f6c7d44362f?auto=format&fit=crop&w=1200&q=80' }
    }
  }
}, { timestamps: true });

export const Content = mongoose.models.Content || mongoose.model('Content', contentSchema);
export default Content;
