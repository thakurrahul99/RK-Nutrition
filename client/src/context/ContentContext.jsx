/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { apiRequest } from '../services/api';
import { brandConfig } from '../config/brandConfig';
import { broadcastSync, subscribeSync } from '../utils/syncBus';

const ContentContext = createContext(null);

const DEFAULT_FAQ_ITEMS = [
  {
    id: 'faq-1',
    question: 'Are supplements a replacement for real food?',
    answer: 'No. Supplements are meant to support a balanced home diet. They simply make it easier to hit your daily protein or calorie goals when whole food is not convenient.',
    visible: true
  },
  {
    id: 'faq-2',
    question: 'How do I choose between Pure Whey Isolate and Advanced Mass Fuel?',
    answer: 'Pure Whey Isolate gives you lean protein (27g protein with very low carbs and fat) for daily protein intake without extra calories. Advanced Mass Fuel packs 380 kcal, 32g protein, and complex carbs for people trying to gain weight.',
    visible: true
  },
  {
    id: 'faq-3',
    question: "What does 'Amino Spiking' mean?",
    answer: 'Amino spiking is a shortcut where cheap free-form amino acids (like glycine or taurine) are added to inflate protein numbers on paper. At RK Nutrition, our protein counts come strictly from real dairy protein.',
    visible: true
  },
  {
    id: 'faq-4',
    question: 'How and when should I take Ignition Pre-Workout?',
    answer: 'Mix 1 scoop in 200–250ml of cold water about 20–30 minutes before your workout. If you are sensitive to caffeine, start with half a scoop first.',
    visible: true
  },
  {
    id: 'faq-5',
    question: 'Can I combine Whey Protein and Creatine together?',
    answer: 'Yes. You can safely mix Creatine Monohydrate and Whey Protein together in the same shaker with water or milk at any time of day.',
    visible: true
  },
  {
    id: 'faq-6',
    question: 'How long does shipping take and how can I track my order?',
    answer: 'Dispatch and delivery times are not guaranteed and may vary by location and courier. Shipping charges and any available tracking information are displayed in checkout and order details.',
    visible: true
  }
];

const DEFAULT_CONTENT = {
  homepage: {
    hero: {
      badge: 'RK NUTRITION • INDIA',
      headingLine1: 'TRAIN HARD',
      headingLine2: 'SCOOP CLEAN',
      headingLine3: 'STAY NATTY.',
      subtext: 'Whey protein, mass gainers, creatine, and pre-workouts with straightforward ingredient lists and serving sizes.',
      primaryCtaText: 'SHOP SUPPLEMENTS',
      primaryCtaHref: '/products',
      secondaryCtaText: 'BROWSE BY GOAL',
      secondaryCtaHref: '/categories',
      supportingLabel: 'BUILT FOR YOUR ROUTINE.'
    },
    sectionOrder: ['hero', 'pillars', 'featured', 'categories', 'education', 'intro', 'values', 'banner'],
    sectionVisibility: {
      hero: true,
      pillars: true,
      featured: true,
      categories: true,
      education: true,
      intro: true,
      values: true,
      banner: false
    },
    banner: {
      enabled: false,
      isActive: false,
      heading: '',
      text: 'OFFICIAL LAUNCH • 10% OFF ORDERS ABOVE ₹1,999 WITH CODE RKLAUNCH10',
      linkText: 'SHOP NOW',
      linkHref: '/products',
      ctaText: 'SHOP NOW',
      ctaHref: '/products'
    }
  },
  pages: {
    about: {
      headline: 'ABOUT RK NUTRITION.',
      subheadline: 'RK Nutrition is an Indian supplement brand built around clear ingredient labels, practical product categories, and direct customer support.',
      story: 'We believe most people do not need complicated stacks or exaggerated claims. Regular meals, consistent training, and sleep do the heavy lifting—supplements are simply an optional convenience.',
      mission: 'Our focus is keeping the catalogue focused on everyday categories—whey protein, mass gainers, creatine, pre-workouts, and peanut butter—with readable nutrition panels and direct support from our Delhi office.',
      vision: 'Making choosing a supplement simple, understandable, and free of fine-print guesswork.'
    },
    contact: {
      email: 'Kuldeeprajput5262@gmail.com',
      inquiriesEmail: 'Kuldeeprajput5262@gmail.com',
      businessHours: 'Monday – Saturday: 9:00 AM – 7:00 PM IST',
      responseTime: '2 to 4 business hours',
      address: 'A12–16, Main Patpad Ganj Industrial Area, Delhi – 110092, India',
      phone: '+91 86306 63134',
      secondaryPhone: '+91 74520 13333',
      whatsapp: 'https://wa.me/918630663134'
    },
    faq: DEFAULT_FAQ_ITEMS,
    shippingPolicy: {
      title: 'Shipping and Delivery Policy',
      lastUpdated: 'November 2026',
      dispatchTime: 'Dispatch timing is confirmed by the store for each order.',
      shippingCharges: 'Current shipping charges and free-shipping eligibility are shown at checkout.',
      carrierPartners: 'Courier serviceability and tracking information vary by order and address.',
      codPolicy: 'Cash on Delivery is available in select serviceable PIN codes, subject to individual product payment rules.'
    },
    returnPolicy: {
      title: 'Returns & Replacement Policy',
      lastUpdated: 'November 2026',
      policyText: 'Due to strict dietary and hygiene standards, supplement items can only be replaced if received damaged, tampered, or expired. Return requests must be initiated within 48 hours of delivery accompanied by photographic proof of outer packaging.'
    },
    privacyPolicy: {
      title: 'Privacy Policy',
      lastUpdated: 'November 2026',
      text: 'At RK Nutrition, we value the privacy of our athletes and visitors. This platform does not sell, trade, or monetize personal tracking profiles.'
    },
    termsOfService: {
      title: 'Terms of Service',
      lastUpdated: 'November 2026',
      text: 'All formulations, visual branding, typography, and trade copy are the proprietary intellectual property of RK Nutrition.'
    }
  },
  branding: {
    name: brandConfig.name,
    shortName: brandConfig.shortName,
    tagline: brandConfig.tagline,
    colors: { ...brandConfig.colors },
    headingFont: 'Barlow Condensed',
    bodyFont: 'Inter'
  },
  navigation: {
    headerLinks: [
      { id: 'nav-1', label: 'Home', path: '/', visible: true },
      { id: 'nav-2', label: 'Products', path: '/products', visible: true },
      { id: 'nav-3', label: 'Categories', path: '/categories', visible: true },
      { id: 'nav-4', label: 'About', path: '/about', visible: true },
      { id: 'nav-5', label: 'Learn', path: '/learn', visible: true },
      { id: 'nav-6', label: 'Contact', path: '/contact', visible: true }
    ],
    footerLinks: [
      { id: 'foot-1', label: 'Home', path: '/', visible: true },
      { id: 'foot-2', label: 'Products', path: '/products', visible: true },
      { id: 'foot-3', label: 'Categories', path: '/categories', visible: true },
      { id: 'foot-4', label: 'About', path: '/about', visible: true },
      { id: 'foot-learn', label: 'Learn', path: '/learn', visible: true },
      { id: 'foot-5', label: 'Contact', path: '/contact', visible: true },
      { id: 'foot-6', label: 'FAQ', path: '/faq', visible: true }
    ],
    socialLinks: {
      instagram: 'https://instagram.com/rknutrition',
      youtube: 'https://youtube.com/@rknutrition',
      twitter: 'https://x.com/rknutrition',
      whatsapp: 'https://wa.me/918630663134',
      linkedin: 'https://linkedin.com/company/rknutrition'
    }
  },
  advanced: {
    seo: {
      siteTitle: 'RK Nutrition — Sports Supplements in India',
      metaDescription: 'Shop whey protein, whey protein isolate, mass gainer, creatine, and pre-workout supplements in India at RK Nutrition, plus our independent nutrition guide.',
      canonicalUrl: 'https://www.rknutritions.com',
      ogTitle: 'RK Nutrition — Sports Nutrition & Supplement Guide',
      ogDescription: 'Whey protein, mass gainers, creatine, and pre-workouts in India with clear ingredient labels and an independent supplement guide.',
      ogImage: 'https://www.rknutritions.com/images/og-rk-nutrition.png'
    },
    analytics: {
      googleAnalyticsId: '',
      metaPixelId: '',
      enabled: false
    },
    smtp: {
      host: '',
      port: 587,
      user: '',
      pass: '',
      fromEmail: 'noreply@rknutrition.com',
      isConfigured: false
    },
    maintenanceMode: false,
    maintenanceMessage: 'RK Nutrition is undergoing scheduled system upgrades. Public ordering will resume shortly.'
  }
};

export function ContentProvider({ children }) {
  const [content, setContent] = useState(() => {
    try {
      const saved = localStorage.getItem('rk_website_content');
      if (saved) {
        return { ...DEFAULT_CONTENT, ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_CONTENT;
  });

  const [storeSettings, setStoreSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('rk_store_settings');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return null;
  });

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const lastSyncRef = useRef(0);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    if (!message) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message: String(message), type, id: Date.now() });
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, type === 'warning' || type === 'error' ? 5000 : 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshContent = useCallback(async () => {
    const [contentRes, settingsRes] = await Promise.all([
      apiRequest('/content'),
      apiRequest('/store/settings')
    ]);
    if (contentRes.success && contentRes.content) {
      setContent(contentRes.content);
      try {
        localStorage.setItem('rk_website_content', JSON.stringify(contentRes.content));
      } catch {
        // ignore
      }
    }
    if (settingsRes.success && settingsRes.settings) {
      setStoreSettings(settingsRes.settings);
      try {
        localStorage.setItem('rk_store_settings', JSON.stringify(settingsRes.settings));
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    refreshContent();
  }, [refreshContent]);

  useEffect(() => {
    const revalidate = () => {
      const now = Date.now();
      if (now - lastSyncRef.current < 2500) return;
      lastSyncRef.current = now;
      refreshContent();
    };

    const unsub = subscribeSync(['content', 'settings'], () => {
      lastSyncRef.current = 0;
      revalidate();
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible') revalidate();
    };

    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      unsub();
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshContent]);

  // Apply Brand Design Tokens to document root CSS variables
  useEffect(() => {
    if (content?.branding?.colors) {
      const c = content.branding.colors;
      const root = document.documentElement;
      if (c.primaryBlack) root.style.setProperty('--brand-black', c.primaryBlack);
      if (c.offWhite) root.style.setProperty('--brand-offwhite', c.offWhite);
      if (c.accentRed) root.style.setProperty('--brand-red', c.accentRed);
      if (c.darkGrey) root.style.setProperty('--brand-darkgrey', c.darkGrey);
      if (c.mutedGrey) root.style.setProperty('--brand-muted', c.mutedGrey);
    }
  }, [content?.branding?.colors]);

  // Super Admin updates
  const updateHomepage = async (homepageData) => {
    const res = await apiRequest('/content/homepage', {
      method: 'PUT',
      body: JSON.stringify(homepageData)
    });
    if (res.success) {
      setContent((prev) => {
        const next = { ...prev, homepage: res.homepage };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'homepage' });
      if (homepageData?.banner) broadcastSync('settings', { section: 'announcement' });
      showToast('Homepage configuration updated on server.', 'success');
      return { success: true };
    }
    showToast(res.error || 'Failed to update homepage.', 'error');
    return { success: false, error: res.error };
  };

  const updatePages = async (pagesData) => {
    const res = await apiRequest('/content/pages', {
      method: 'PUT',
      body: JSON.stringify(pagesData)
    });
    if (res.success) {
      setContent((prev) => {
        const next = { ...prev, pages: res.pages };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'pages' });
      if (pagesData?.contact) broadcastSync('settings', { section: 'contact' });
      showToast('Informational pages updated on server.', 'success');
      return { success: true };
    }
    showToast(res.error || 'Failed to update pages.', 'error');
    return { success: false, error: res.error };
  };

  const updateBranding = async (brandingData) => {
    const res = await apiRequest('/content/branding', {
      method: 'PUT',
      body: JSON.stringify(brandingData)
    });
    if (res.success) {
      setContent((prev) => {
        const next = { ...prev, branding: res.branding };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'branding' });
      showToast('Visual branding palette updated on server.', 'success');
      return { success: true };
    }
    showToast(res.error || 'Failed to update branding.', 'error');
    return { success: false, error: res.error };
  };

  const updateNavigation = async (navData) => {
    const res = await apiRequest('/content/navigation', {
      method: 'PUT',
      body: JSON.stringify(navData)
    });
    if (res.success) {
      setContent((prev) => {
        const next = { ...prev, navigation: res.navigation };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'navigation' });
      showToast('Navigation links updated on server.', 'success');
      return { success: true };
    }
    showToast(res.error || 'Failed to update navigation.', 'error');
    return { success: false, error: res.error };
  };

  const updateAdvanced = async (advancedData) => {
    const res = await apiRequest('/content/advanced', {
      method: 'PUT',
      body: JSON.stringify(advancedData)
    });
    if (res.success) {
      setContent((prev) => {
        const next = { ...prev, advanced: res.advanced };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'advanced' });
      showToast('Advanced configuration updated on server.', 'success');
      return { success: true };
    }
    showToast(res.error || 'Failed to update configuration.', 'error');
    return { success: false, error: res.error };
  };

  const updateAnnouncement = async (announcementData) => {
    const res = await apiRequest('/content/announcement', {
      method: 'PUT',
      body: JSON.stringify(announcementData)
    });
    if (res.success && res.banner) {
      setContent((prev) => {
        const next = {
          ...prev,
          announcement: res.banner,
          homepage: { ...prev.homepage, banner: res.banner }
        };
        try { localStorage.setItem('rk_website_content', JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
      broadcastSync('content', { section: 'announcement' });
      broadcastSync('settings', { section: 'announcement' });
      showToast('Announcement banner updated successfully.', 'success');
      return { success: true, banner: res.banner };
    }
    const currentHp = content?.homepage || DEFAULT_CONTENT.homepage;
    const fallbackBanner = {
      ...currentHp.banner,
      ...announcementData,
      enabled: Boolean(announcementData.enabled ?? announcementData.isActive),
      isActive: Boolean(announcementData.isActive ?? announcementData.enabled)
    };
    return await updateHomepage({
      ...currentHp,
      banner: fallbackBanner
    });
  };

  const rawBanner = storeSettings?.announcement || content?.homepage?.banner || content?.announcement || DEFAULT_CONTENT.homepage.banner;
  const normalizedAnnouncement = {
    ...DEFAULT_CONTENT.homepage.banner,
    ...rawBanner,
    enabled: rawBanner.enabled !== undefined ? Boolean(rawBanner.enabled) : (rawBanner.isActive !== undefined ? Boolean(rawBanner.isActive) : false),
    isActive: rawBanner.isActive !== undefined ? Boolean(rawBanner.isActive) : (rawBanner.enabled !== undefined ? Boolean(rawBanner.enabled) : false),
    text: rawBanner.text || rawBanner.heading || DEFAULT_CONTENT.homepage.banner.text,
    linkText: rawBanner.linkText || rawBanner.ctaText || 'SHOP NOW',
    linkHref: rawBanner.linkHref || rawBanner.link || rawBanner.ctaHref || '/products'
  };

  return (
    <ContentContext.Provider
      value={{
        content,
        storeSettings,
        // Backward-compatible properties for public pages
        hero: content.homepage?.hero || DEFAULT_CONTENT.homepage.hero,
        announcement: normalizedAnnouncement,
        visibility: content.homepage?.sectionVisibility || DEFAULT_CONTENT.homepage.sectionVisibility,
        branding: content.branding || DEFAULT_CONTENT.branding,
        pages: content.pages || DEFAULT_CONTENT.pages,
        navigation: content.navigation || DEFAULT_CONTENT.navigation,
        advanced: content.advanced || DEFAULT_CONTENT.advanced,
        toast,
        showToast,
        refreshContent,
        updateAnnouncement,
        updateHomepage,
        updatePages,
        updateBranding,
        updateNavigation,
        updateAdvanced
      }}
    >
      {children}
      {toast && (
        <aside
          data-testid="global-toast"
          data-toast-type={toast.type}
          role={toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status'}
          aria-live={toast.type === 'error' || toast.type === 'warning' ? 'assertive' : 'polite'}
          className={`fixed bottom-24 left-4 right-4 sm:bottom-28 sm:left-auto sm:right-8 sm:max-w-sm z-[120] flex items-start gap-3 px-4 py-3 border shadow-2xl text-xs font-mono leading-relaxed ${
            toast.type === 'warning'
              ? 'bg-[#1A1508] border-[#EAB308]/60 text-[#FEF3C7]'
              : toast.type === 'error'
              ? 'bg-[#1A0D0E] border-[#E11D2E]/60 text-[#FFE4E6]'
              : toast.type === 'info'
              ? 'bg-[#0F172A] border-[#38BDF8]/50 text-[#E0F2FE]'
              : 'bg-[#141414] border-[#2E2E2E] text-[#F5F4F2]'
          }`}
        >
          {toast.type === 'warning' && <AlertTriangle className="w-4 h-4 text-[#EAB308] shrink-0 mt-0.5" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-[#E11D2E] shrink-0 mt-0.5" />}
          {toast.type === 'info' && <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />}
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />}
          <span className="flex-1 break-words">{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="text-current opacity-60 hover:opacity-100 shrink-0 mt-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </aside>
      )}
    </ContentContext.Provider>
  );
}

export function useContent() {
  const context = useContext(ContentContext);
  if (!context) {
    return {
      content: DEFAULT_CONTENT,
      storeSettings: null,
      hero: DEFAULT_CONTENT.homepage.hero,
      announcement: DEFAULT_CONTENT.homepage.banner,
      visibility: DEFAULT_CONTENT.homepage.sectionVisibility,
      branding: DEFAULT_CONTENT.branding,
      pages: DEFAULT_CONTENT.pages,
      navigation: DEFAULT_CONTENT.navigation,
      advanced: DEFAULT_CONTENT.advanced,
      toast: null,
      showToast: () => {},
      refreshContent: () => {},
      updateAnnouncement: async () => ({ success: false }),
      updateHomepage: async () => ({ success: false }),
      updatePages: async () => ({ success: false }),
      updateBranding: async () => ({ success: false }),
      updateNavigation: async () => ({ success: false }),
      updateAdvanced: async () => ({ success: false })
    };
  }
  return context;
}
