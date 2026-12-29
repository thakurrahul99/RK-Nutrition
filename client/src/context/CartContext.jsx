/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { apiRequest } from '../services/api';
import { resolveProductPricing } from '../utils/pricing';
import { useProducts } from './ProductContext';
import { useContent } from './ContentContext';
import { useAuth } from './AuthContext';
import { subscribeSync } from '../utils/syncBus';

const CartContext = createContext(null);

const CART_STORAGE_KEY = 'rk_customer_cart';
const COUPON_STORAGE_KEY = 'rk_applied_coupon';
const DEFAULT_FREE_SHIPPING_THRESHOLD = 999;
const DEFAULT_STANDARD_SHIPPING_FEE = 99;

export function CartProvider({ children }) {
  const { products, hasLoadedFromServer } = useProducts();
  const { storeSettings } = useContent();
  const { user, isAuthenticated, isCustomer } = useAuth();
  const syncedUserRef = useRef(null);

  // Store shipping settings synced from backend
  const [shippingConfig, setShippingConfig] = useState({
    freeShippingThreshold: DEFAULT_FREE_SHIPPING_THRESHOLD,
    shippingFee: DEFAULT_STANDARD_SHIPPING_FEE
  });

  const applyStoreSettings = useCallback((settingsObj) => {
    if (!settingsObj) return;
    const parsedThreshold = Number(settingsObj.freeShippingThreshold);
    const parsedFee = Number(settingsObj.shippingFee);
    setShippingConfig({
      freeShippingThreshold: Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : DEFAULT_FREE_SHIPPING_THRESHOLD,
      shippingFee: Number.isFinite(parsedFee) && parsedFee >= 0 ? parsedFee : DEFAULT_STANDARD_SHIPPING_FEE
    });
  }, []);

  useEffect(() => {
    applyStoreSettings(storeSettings);
  }, [storeSettings, applyStoreSettings]);

  useEffect(() => {
    let isMounted = true;
    const fetchShippingSettings = () => {
      apiRequest('/store/settings').then((res) => {
        if (isMounted && res.success && res.settings) {
          applyStoreSettings(res.settings);
        }
      }).catch(() => {});
    };

    fetchShippingSettings();
    const unsub = subscribeSync('settings', fetchShippingSettings);
    return () => {
      isMounted = false;
      unsub();
    };
  }, [applyStoreSettings]);
  // Initialize cart from localStorage
  const [items, setItems] = useState(() => {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Slide-over cart drawer open state
  const [isOpen, setIsOpen] = useState(false);

  // Applied coupon state
  const [appliedCoupon, setAppliedCoupon] = useState(() => {
    try {
      const stored = localStorage.getItem(COUPON_STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [couponError, setCouponError] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Live reconciliation against authoritative backend Product catalog (price, sale, stock, policies)
  useEffect(() => {
    if (!hasLoadedFromServer || !Array.isArray(products) || products.length === 0) return;

    setItems((prevItems) => {
      if (prevItems.length === 0) return prevItems;
      let changed = false;

      const reconciled = prevItems.map((item) => {
        const freshProd = products.find((p) => p.id === item.productId || p.slug === item.productId);
        if (!freshProd) return item;

        const variantId = item.variant?.id;
        const freshVariant = variantId
          ? (freshProd.variants || []).find((v) => v.id === variantId) || item.variant
          : null;

        const {
          effectivePrice,
          regularPrice,
          hasSale
        } = resolveProductPricing(freshProd, freshVariant);

        const latestStock = freshVariant?.stock !== undefined
          ? Number(freshVariant.stock)
          : Number(freshProd.stock ?? 0);

        const nextQty = latestStock > 0 ? Math.min(item.quantity, latestStock) : item.quantity;
        const nextImage = freshProd.image || (freshProd.images && freshProd.images[0]) || item.image;
        const nextRule = freshProd.paymentRule || 'ALL';
        const nextPolicyStr = JSON.stringify(freshProd.returnPolicy || {});
        const prevPolicyStr = JSON.stringify(item.returnPolicy || {});

        const variantChanged = freshVariant && item.variant && (
          item.variant.price !== freshVariant.price ||
          item.variant.salePrice !== freshVariant.salePrice ||
          item.variant.stock !== freshVariant.stock ||
          item.variant.name !== freshVariant.name
        );

        if (
          item.price !== effectivePrice ||
          item.originalPrice !== regularPrice ||
          item.hasSale !== hasSale ||
          item.stock !== latestStock ||
          item.quantity !== nextQty ||
          item.name !== freshProd.name ||
          item.paymentRule !== nextRule ||
          item.image !== nextImage ||
          nextPolicyStr !== prevPolicyStr ||
          variantChanged
        ) {
          changed = true;
          return {
            ...item,
            name: freshProd.name,
            slug: freshProd.slug || freshProd.id,
            image: nextImage,
            price: effectivePrice,
            originalPrice: regularPrice,
            hasSale,
            stock: latestStock,
            quantity: nextQty,
            paymentRule: nextRule,
            returnPolicy: freshProd.returnPolicy || item.returnPolicy,
            variant: freshVariant
              ? {
                  ...(item.variant || {}),
                  id: freshVariant.id,
                  name: freshVariant.name,
                  sku: freshVariant.sku || item.variant?.sku || '',
                  price: freshVariant.price,
                  salePrice: freshVariant.salePrice,
                  stock: freshVariant.stock
                }
              : item.variant
          };
        }
        return item;
      });

      return changed ? reconciled : prevItems;
    });
  }, [products, hasLoadedFromServer]);

  // Sync guest cart with MongoDB /api/cart when customer authenticates
  useEffect(() => {
    if (!isAuthenticated || !user?.id || !isCustomer) {
      syncedUserRef.current = null;
      return;
    }
    if (syncedUserRef.current === user.id) return;
    syncedUserRef.current = user.id;

    let cancelled = false;
    (async () => {
      let localItems = [];
      try {
        const stored = localStorage.getItem(CART_STORAGE_KEY);
        if (stored) localItems = JSON.parse(stored) || [];
      } catch {
        localItems = [];
      }

      const res = localItems.length > 0
        ? await apiRequest('/cart/sync', {
            method: 'POST',
            body: JSON.stringify({
              items: localItems.map((it) => ({
                productId: it.productId,
                variantId: it.variant?.id || null,
                quantity: it.quantity || 1
              }))
            })
          })
        : await apiRequest('/cart');

      const serverItems = res.cart?.items;
      if (!cancelled && res.success && Array.isArray(serverItems) && serverItems.length > 0) {
        setItems(serverItems.map((it) => {
          const catalogProd = products.find((p) => p.id === it.productId || p.slug === it.productId);
          const catalogVar = it.variant?.id
            ? catalogProd?.variants?.find((v) => v.id === it.variant.id)
            : null;
          const pricing = catalogProd ? resolveProductPricing(catalogProd, catalogVar || it.variant) : {
            effectivePrice: it.price,
            regularPrice: it.variant?.price || it.price,
            hasSale: false
          };
          return {
            id: `${it.productId}__${it.variant?.id || 'standard'}`,
            productId: it.productId,
            slug: it.slug || it.productId,
            name: it.name,
            image: it.image || '',
            category: catalogProd?.category || 'Supplements',
            sku: it.sku || '',
            price: pricing.effectivePrice,
            originalPrice: pricing.regularPrice,
            hasSale: pricing.hasSale,
            quantity: it.quantity,
            stock: it.stock ?? catalogVar?.stock ?? catalogProd?.stock ?? 999,
            paymentRule: it.paymentRule || catalogProd?.paymentRule || 'ALL',
            returnPolicy: it.returnPolicy || catalogProd?.returnPolicy,
            variant: it.variant
              ? {
                  id: it.variant.id,
                  name: it.variant.name,
                  sku: it.variant.sku || '',
                  price: catalogVar?.price ?? it.variant.price,
                  salePrice: catalogVar?.salePrice ?? null,
                  stock: catalogVar?.stock ?? it.stock
                }
              : null
          };
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isCustomer, user?.id, products]);

  // Persist items
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch (err) {
      console.error('Failed to persist cart items to localStorage:', err);
    }
  }, [items]);

  // Persist applied coupon
  useEffect(() => {
    try {
      if (appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(appliedCoupon));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch (err) {
      console.error('Failed to persist coupon to localStorage:', err);
    }
  }, [appliedCoupon]);

  // Total quantity count
  const itemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, [items]);

  // Subtotal before discounts & shipping
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0), 0);
  }, [items]);

  // Coupon discount calculation
  const discountAmount = useMemo(() => {
    if (!appliedCoupon || subtotal === 0) return 0;

    // Check minimum cart value if defined
    if (appliedCoupon.minCartValue && subtotal < appliedCoupon.minCartValue) {
      return 0;
    }

    if (appliedCoupon.discountType === 'percentage') {
      return Math.round((subtotal * appliedCoupon.discountValue) / 100);
    }
    return Math.min(appliedCoupon.discountValue, subtotal);
  }, [appliedCoupon, subtotal]);

  // Shipping calculation
  const shippingFee = useMemo(() => {
    if (subtotal === 0 || subtotal >= shippingConfig.freeShippingThreshold) {
      return 0;
    }
    return shippingConfig.shippingFee;
  }, [subtotal, shippingConfig]);

  // Final total
  const total = useMemo(() => {
    return Math.max(0, subtotal - discountAmount + shippingFee);
  }, [subtotal, discountAmount, shippingFee]);

  // Amount needed for free shipping
  const amountToFreeShipping = useMemo(() => {
    if (subtotal >= shippingConfig.freeShippingThreshold) return 0;
    return shippingConfig.freeShippingThreshold - subtotal;
  }, [subtotal, shippingConfig]);

  // Add product to cart with variant support
  const addToCart = useCallback((product, variant = null, requestedQuantity = 1) => {
    if (!product) return { success: false, error: 'Product is required' };

    const variantId = variant?.id || 'standard';
    const cartItemId = `${product.id}__${variantId}`;

    const {
      effectivePrice,
      regularPrice: originalPrice,
      hasSale
    } = resolveProductPricing(product, variant);

    const availableStock = variant?.stock !== undefined ? variant.stock : (product.stock ?? 999);
    const productImage = product.image || (product.images && product.images[0]) || '';

    let success = true;
    let message = 'Added to cart';

    setItems((prevItems) => {
      const existingIndex = prevItems.findIndex((i) => i.id === cartItemId);

      if (existingIndex > -1) {
        const existingItem = prevItems[existingIndex];
        const newQty = existingItem.quantity + requestedQuantity;

        if (newQty > availableStock) {
          success = false;
          message = `Cannot add more. Maximum available stock is ${availableStock}.`;
          return prevItems;
        }

        const updated = [...prevItems];
        updated[existingIndex] = {
          ...existingItem,
          quantity: newQty
        };
        return updated;
      }

      if (requestedQuantity > availableStock) {
        success = false;
        message = `Requested quantity exceeds available stock (${availableStock}).`;
        return prevItems;
      }

      const newItem = {
        id: cartItemId,
        productId: product.id,
        slug: product.slug || product.id,
        name: product.name,
        image: productImage,
        category: product.category || 'Supplements',
        sku: variant?.sku || product.sku || '',
        price: effectivePrice,
        originalPrice,
        hasSale,
        quantity: requestedQuantity,
        stock: availableStock,
        paymentRule: product.paymentRule || 'ALL',
        returnPolicy: product.returnPolicy || {
          returnAvailable: false,
          refundAvailable: false,
          replacementAvailable: false,
          additionalDetails: ''
        },
        variant: variant
          ? {
              id: variant.id,
              name: variant.name,
              sku: variant.sku || '',
              price: variant.price,
              salePrice: variant.salePrice,
              stock: variant.stock
            }
          : null
      };

      return [...prevItems, newItem];
    });

    // Auto open drawer on success and sync DB cart for logged-in customer
    if (success) {
      setIsOpen(true);
      if (isAuthenticated && isCustomer) {
        apiRequest('/cart/add', {
          method: 'POST',
          body: JSON.stringify({
            productId: product.id,
            variantId: variant?.id || null,
            quantity: requestedQuantity
          })
        }).catch(() => {});
      }
    }

    return { success, message };
  }, [isAuthenticated, isCustomer]);

  // Update item quantity
  const updateQuantity = useCallback((cartItemId, newQuantity) => {
    const qty = Number(newQuantity);
    const [productId, rawVariantId] = String(cartItemId).split('__');
    const variantId = rawVariantId && rawVariantId !== 'standard' ? rawVariantId : null;

    if (isNaN(qty) || qty <= 0) {
      setItems((prev) => prev.filter((i) => i.id !== cartItemId));
      if (isAuthenticated && isCustomer && productId) {
        apiRequest('/cart/remove', {
          method: 'DELETE',
          body: JSON.stringify({ productId, variantId })
        }).catch(() => {});
      }
      return;
    }

    setItems((prev) =>
      prev.map((item) => {
        if (item.id === cartItemId) {
          const clampedQty = item.stock ? Math.min(qty, item.stock) : qty;
          if (isAuthenticated && isCustomer && productId) {
            apiRequest('/cart/update', {
              method: 'PUT',
              body: JSON.stringify({ productId, variantId, quantity: clampedQty })
            }).catch(() => {});
          }
          return { ...item, quantity: clampedQty };
        }
        return item;
      })
    );
  }, [isAuthenticated, isCustomer]);

  // Remove individual item
  const removeFromCart = useCallback((cartItemId) => {
    const [productId, rawVariantId] = String(cartItemId).split('__');
    const variantId = rawVariantId && rawVariantId !== 'standard' ? rawVariantId : null;
    setItems((prev) => prev.filter((item) => item.id !== cartItemId));
    if (isAuthenticated && isCustomer && productId) {
      apiRequest('/cart/remove', {
        method: 'DELETE',
        body: JSON.stringify({ productId, variantId })
      }).catch(() => {});
    }
  }, [isAuthenticated, isCustomer]);

  // Clear entire cart
  const clearCart = useCallback(() => {
    setItems([]);
    setAppliedCoupon(null);
    setCouponError(null);
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(COUPON_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (isAuthenticated && isCustomer) {
      apiRequest('/cart/clear', { method: 'DELETE' }).catch(() => {});
    }
  }, [isAuthenticated, isCustomer]);

  // Apply coupon code via backend validation
  const applyCoupon = useCallback(async (code) => {
    if (!code || !code.trim()) {
      setCouponError('Please enter a coupon code.');
      return { success: false, error: 'Please enter a coupon code.' };
    }

    setCouponLoading(true);
    setCouponError(null);

    try {
      const data = await apiRequest('/discounts/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim(),
          cartSubtotal: subtotal
        })
      });

      if (!data.success) {
        const errMsg = data.error || 'Invalid or expired coupon code.';
        setCouponError(errMsg);
        setCouponLoading(false);
        return { success: false, error: errMsg };
      }

      const coupon = data.coupon || data;
      setAppliedCoupon({
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountAmount: coupon.discountAmount,
        description: coupon.description,
        minCartValue: coupon.minCartValue || 0
      });

      setCouponLoading(false);
      return { success: true, coupon };
    } catch {
      const errMsg = 'Network error verifying coupon code.';
      setCouponError(errMsg);
      setCouponLoading(false);
      return { success: false, error: errMsg };
    }
  }, [subtotal]);

  // Remove applied coupon
  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
    setCouponError(null);
  }, []);

  // Drawer controls
  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const toggleCart = useCallback(() => setIsOpen((prev) => !prev), []);

  // Check mixed-cart payment rules
  const validateCartPayments = useCallback(async () => {
    if (items.length === 0) {
      return {
        success: true,
        codAllowed: true,
        codBlockedReason: null,
        allowedMethods: ['COD', 'UPI', 'CARD'],
        isGatewayReady: false
      };
    }

    try {
      return await apiRequest('/payments/validate-cart', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
        })
      });
    } catch {
      return {
        success: false,
        codAllowed: true,
        codBlockedReason: null,
        allowedMethods: ['COD'],
        isGatewayReady: false
      };
    }
  }, [items]);

  const value = {
    items,
    isOpen,
    itemCount,
    subtotal,
    discountAmount,
    shippingFee,
    total,
    amountToFreeShipping,
    freeShippingThreshold: shippingConfig.freeShippingThreshold,
    appliedCoupon,
    couponError,
    couponLoading,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    applyCoupon,
    removeCoupon,
    openCart,
    closeCart,
    toggleCart,
    validateCartPayments
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
