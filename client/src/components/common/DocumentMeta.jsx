import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useContent } from '../../context/ContentContext';
import { useProducts } from '../../context/ProductContext';
import { resolveProductPricing } from '../../utils/pricing';

export default function DocumentMeta() {
  const { content } = useContent();
  const { products } = useProducts();
  const location = useLocation();

  useEffect(() => {
    const seo = content?.advanced?.seo || {};
    const defaultTitle = 'RK Nutrition — Sports Supplements in India';
    const baseTitle = seo.siteTitle || defaultTitle;
    const metaDesc = seo.metaDescription || 'Shop whey protein, whey protein isolate, mass gainer, creatine, and pre-workout supplements in India at RK Nutrition.';
    const canonical = seo.canonicalUrl || 'https://www.rknutritions.com';
    const ogTitle = seo.ogTitle || baseTitle;
    const ogDesc = seo.ogDescription || metaDesc;
    const ogImg = seo.ogImage || '/images/og-rk-nutrition.png';

    const path = location.pathname;
    let pageTitle = baseTitle;
    let currentOgTitle = ogTitle;
    let currentOgDesc = ogDesc;
    let currentOgImg = ogImg;
    let currentProduct = null;

    // Route-specific title and metadata formatting
    if (path === '/products') {
      pageTitle = `All Supplements | ${baseTitle}`;
      currentOgTitle = `All Supplements — ${baseTitle}`;
    } else if (path.startsWith('/product/')) {
      const slugOrId = path.replace('/product/', '');
      currentProduct = products?.find((p) => p.id === slugOrId || p.slug === slugOrId);
      if (currentProduct) {
        const productBrand = currentProduct.productSource === 'third_party'
          ? String(currentProduct.brand || '').trim()
          : (String(currentProduct.brand || '').trim() || 'RK Nutrition');
        const seoSuffix = productBrand && currentProduct.productSource === 'third_party'
          ? `${productBrand} | RK Nutrition`
          : baseTitle;
        pageTitle = `${currentProduct.name} | ${seoSuffix}`;
        currentOgTitle = productBrand
          ? `${currentProduct.name} — ${productBrand}`
          : currentProduct.name;
        currentOgDesc = currentProduct.shortDescription || currentProduct.description || metaDesc;
        if (currentProduct.images && currentProduct.images.length > 0) {
          currentOgImg = currentProduct.images[0];
        }
      } else {
        pageTitle = `Product Details | ${baseTitle}`;
      }
    } else if (path === '/categories') {
      pageTitle = `Supplement Categories | ${baseTitle}`;
      currentOgTitle = `Browse Supplements by Category — RK Nutrition`;
    } else if (path.startsWith('/categories/')) {
      const catSlug = path.replace('/categories/', '');
      const catFormatted = catSlug.replace(/-/g, ' ').toUpperCase();
      pageTitle = `${catFormatted} Supplements | ${baseTitle}`;
      currentOgTitle = `${catFormatted} Supplements — RK Nutrition`;
    } else if (path === '/about') {
      pageTitle = `About RK Nutrition | ${baseTitle}`;
      currentOgTitle = `About RK Nutrition — Our Story & Standards`;
    } else if (path === '/contact') {
      pageTitle = `Contact Us | ${baseTitle}`;
      currentOgTitle = `Contact RK Nutrition`;
    } else if (path === '/learn') {
      pageTitle = `The Nutrition Guide — Supplement Guide | ${baseTitle}`;
      currentOgTitle = `The Nutrition Guide — Independent Supplement & Nutrition Library | RK Nutrition`;
      currentOgDesc = 'Independent nutrition guide covering protein supplements, mass gainers, creatine, pre-workouts, label reading, and safety.';
    } else if (path === '/faq') {
      pageTitle = `Frequently Asked Questions | ${baseTitle}`;
      currentOgTitle = `Store & Order FAQs — RK Nutrition`;
    } else if (path === '/shipping-policy') {
      pageTitle = `Shipping & Verification Policy | ${baseTitle}`;
    } else if (path === '/privacy-policy') {
      pageTitle = `Privacy Policy | ${baseTitle}`;
    } else if (path === '/terms-of-service') {
      pageTitle = `Terms of Service | ${baseTitle}`;
    } else if (path === '/checkout') {
      pageTitle = `Secure Checkout | ${baseTitle}`;
    } else if (path.startsWith('/order-confirmation')) {
      pageTitle = `Order Confirmed | ${baseTitle}`;
    } else if (path.startsWith('/admin') || path.startsWith('/super-admin')) {
      pageTitle = `Portal Management | RK Nutrition`;
    }

    document.title = pageTitle;

    // Helper to update or create meta tags
    const setMetaTag = (attrName, attrValue, contentValue) => {
      let el = document.querySelector(`meta[${attrName}="${attrValue}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', contentValue);
    };

    setMetaTag('name', 'description', currentOgDesc);
    setMetaTag('property', 'og:title', currentOgTitle);
    setMetaTag('property', 'og:description', currentOgDesc);
    setMetaTag('property', 'og:image', currentOgImg);
    setMetaTag('property', 'og:url', `${canonical}${path === '/' ? '' : path}`);
    setMetaTag('property', 'og:type', currentProduct ? 'product' : 'website');

    setMetaTag('name', 'twitter:title', currentOgTitle);
    setMetaTag('name', 'twitter:description', currentOgDesc);
    setMetaTag('name', 'twitter:image', currentOgImg);

    // Robots directive: noindex on admin, account, auth, checkout, order confirmation
    const isPrivate = path.startsWith('/admin') || 
                      path.startsWith('/super-admin') || 
                      path === '/account' ||
                      path === '/login' ||
                      path === '/register' ||
                      path === '/forgot-password' ||
                      path === '/reset-password' ||
                      path === '/checkout' || 
                      path.startsWith('/order-confirmation');
    setMetaTag('name', 'robots', isPrivate ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');

    // Canonical link
    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', `${canonical}${path === '/' ? '' : path}`);

    // Structured Data (JSON-LD)
    const jsonLdData = [
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        'name': 'RK Nutrition',
        'url': canonical,
        'logo': `${canonical}/images/RK%20Nutrition%20Logo.png`,
        'sameAs': [
          'https://instagram.com/rknutrition',
          'https://facebook.com/rknutrition',
          'https://twitter.com/rknutrition'
        ],
        'contactPoint': {
          '@type': 'ContactPoint',
          'telephone': ['+91-8630663134', '+91-8266821388', '+91-7452013333'],
          'email': 'Kuldeeprajput5262@gmail.com',
          'contactType': 'customer service',
          'areaServed': 'IN',
          'availableLanguage': ['English', 'Hindi']
        },
        'address': {
          '@type': 'PostalAddress',
          'streetAddress': 'A12–16, Main Patpad Ganj Industrial Area',
          'addressLocality': 'Delhi',
          'postalCode': '110092',
          'addressCountry': 'IN'
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        'name': 'RK Nutrition',
        'url': canonical,
        'potentialAction': {
          '@type': 'SearchAction',
          'target': `${canonical}/products?search={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      }
    ];

    if (currentProduct) {
      jsonLdData.push({
        '@context': 'https://schema.org',
        '@type': 'Product',
        'name': currentProduct.name,
        'image': currentProduct.images?.[0] || currentOgImg,
        'description': currentProduct.shortDescription || currentProduct.description || metaDesc,
        'sku': currentProduct.sku || currentProduct.id,
        'brand': {
          '@type': 'Brand',
          'name': currentProduct.productSource === 'third_party'
            ? String(currentProduct.brand || '').trim()
            : (String(currentProduct.brand || '').trim() || 'RK Nutrition')
        },
        'category': currentProduct.category,
        'offers': {
          '@type': 'Offer',
          'url': `${canonical}${path}`,
          'priceCurrency': 'INR',
          'price': resolveProductPricing(currentProduct).effectivePrice,
          'itemCondition': 'https://schema.org/NewCondition',
          'availability': currentProduct.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          'seller': {
            '@type': 'Organization',
            'name': 'RK Nutrition'
          }
        }
      });
    }

    let scriptTag = document.getElementById('rk-structured-data');
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = 'rk-structured-data';
      scriptTag.type = 'application/ld+json';
      document.head.appendChild(scriptTag);
    }
    scriptTag.textContent = JSON.stringify(jsonLdData);

  }, [content, location.pathname, products]);

  return null;
}
