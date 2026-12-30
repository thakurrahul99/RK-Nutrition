/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { apiRequest } from '../services/api';
import { resolveProductPricing } from '../utils/pricing';
import { useProducts } from './ProductContext';
import { useContent } from './ContentContext';
import { useAuth } from './AuthContext';
import { subscribeSync } from '../utils/syncBus';

const CartContext = createContext(null);

const GUEST_CART_KEY = 'rk_guest_cart';
const GUEST_SYNC_KEY = 'rk_guest_cart_sync_key';
const GUEST_COUPON_KEY = 'rk_guest_coupon';
const USER_CART_PREFIX = 'rk_user_cart_';
const USER_COUPON_PREFIX = 'rk_user_coupon_';
const LEGACY_CART_KEY = 'rk_customer_cart';
const LEGACY_COUPON_KEY = 'rk_applied_coupon';
const DEFAULT_FREE_SHIPPING_THRESHOLD = 999;
const DEFAULT_STANDARD_SHIPPING_FEE = 99;

const safeReadJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const safeWriteJson = (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
};

const createGuestSyncKey = () =>
  `sync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const readInitialSessionKeys = () => {
  try {
    const hasAuth = Boolean(localStorage.getItem('rk_auth_token') || sessionStorage.getItem('rk_auth_token'));
    const authUser = safeReadJson('rk_auth_user', null);
    const legacyItems = safeReadJson(LEGACY_CART_KEY, null);
    const guestItems = safeReadJson(GUEST_CART_KEY, null);

    // One-time migration from legacy shared rk_customer_cart without re-merging logged-in carts
    if (Array.isArray(legacyItems)) {
      if (!hasAuth || !authUser?.id) {
        if (!Array.isArray(guestItems) || guestItems.length === 0) {
          safeWriteJson(GUEST_CART_KEY, legacyItems);
          if (legacyItems.length > 0 && !localStorage.getItem(GUEST_SYNC_KEY)) {
            localStorage.setItem(GUEST_SYNC_KEY, createGuestSyncKey());
          }
        }
      } else if (authUser.role === 'CUSTOMER') {
        const userKey = `${USER_CART_PREFIX}${authUser.id}`;
        if (!localStorage.getItem(userKey)) {
          safeWriteJson(userKey, legacyItems);
        }
      }
      localStorage.removeItem(LEGACY_CART_KEY);
    }

    if (hasAuth && authUser?.role === 'CUSTOMER' && authUser?.id) {
      const userItems = safeReadJson(`${USER_CART_PREFIX}${authUser.id}`, null);
      if (Array.isArray(userItems)) return userItems;
      return Array.isArray(guestItems) ? guestItems : [];
    }

    return Array.isArray(guestItems) ? guestItems : [];
  } catch {
    return [];
  }
};

const readInitialCoupon = () => {
  try {
    const hasAuth = Boolean(localStorage.getItem('rk_auth_token') || sessionStorage.getItem('rk_auth_token'));
    const authUser = safeReadJson('rk_auth_user', null);
    const legacyCoupon = safeReadJson(LEGACY_COUPON_KEY, null);

    if (legacyCoupon) {
      if (hasAuth && authUser?.role === 'CUSTOMER' && authUser?.id) {
        safeWriteJson(`${USER_COUPON_PREFIX}${authUser.id}`, legacyCoupon);
      } else {
        safeWriteJson(GUEST_COUPON_KEY, legacyCoupon);
      }
      localStorage.removeItem(LEGACY_COUPON_KEY);
    }

    if (hasAuth && authUser?.role === 'CUSTOMER' && authUser?.id) {
      return safeReadJson(`${USER_COUPON_PREFIX}${authUser.id}`, null);
    }
    return safeReadJson(GUEST_COUPON_KEY, null);
  } catch {
    return null;
  }
};

export function CartProvider({ children }) {
  const { products, hasLoadedFromServer } = useProducts();
  const { storeSettings } = useContent();
  const { user, isAuthenticated, isCustomer, isLoading: authLoading } = useAuth();
  const userId = user?.id || null;
  const syncedUserRef = useRef(null);
  const prevSessionUserIdRef = useRef(user?.role === 'CUSTOMER' ? userId : null);
  const productsRef = useRef(products);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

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

  // Isolated cart state initialized safely per auth scope
  const [items, setItems] = useState(readInitialSessionKeys);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const [cartError, setCartError] = useState(null);

  // Slide-over cart drawer open state
  const [isOpen, setIsOpen] = useState(false);

  // Applied coupon state
  const [appliedCoupon, setAppliedCoupon] = useState(readInitialCoupon);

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
                  flavour: freshVariant.flavour || '',
                  size: freshVariant.size || '',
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

  const mapServerCartItems = useCallback((serverItems) => {
    const catalog = Array.isArray(productsRef.current) ? productsRef.current : [];
    return (serverItems || []).map((it) => {
      const catalogProd = catalog.find((p) => p.id === it.productId || p.slug === it.productId);
      const catalogVar = it.variant?.id
        ? catalogProd?.variants?.find((v) => v.id === it.variant.id)
        : null;
      const pricing = catalogProd
        ? resolveProductPricing(catalogProd, catalogVar || it.variant)
        : {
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
              flavour: catalogVar?.flavour ?? it.variant.flavour ?? '',
              size: catalogVar?.size ?? it.variant.size ?? '',
              sku: it.variant.sku || '',
              price: catalogVar?.price ?? it.variant.price,
              salePrice: catalogVar?.salePrice ?? null,
              stock: catalogVar?.stock ?? it.stock
            }
          : null
      };
    });
  }, []);

  const refreshServerCart = useCallback(async () => {
    try {
      const res = await apiRequest('/cart');
      if (res.success && Array.isArray(res.cart?.items)) {
        const mapped = mapServerCartItems(res.cart.items);
        setItems(mapped);
        setAppliedCoupon(res.cart.appliedCoupon || null);
        return { success: true, items: mapped, appliedCoupon: res.cart.appliedCoupon || null };
      }
      return { success: false };
    } catch {
      return { success: false };
    }
  }, [mapServerCartItems]);

  const appliedCouponRef = useRef(appliedCoupon);
  useEffect(() => {
    appliedCouponRef.current = appliedCoupon;
  }, [appliedCoupon]);

  const rotateGuestSyncKey = useCallback(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(GUEST_SYNC_KEY, createGuestSyncKey());
    } catch {
      // ignore
    }
  }, [isAuthenticated]);

  const applyServerCartPayload = useCallback((cartPayload) => {
    if (!cartPayload || !Array.isArray(cartPayload.items)) return;
    setItems(mapServerCartItems(cartPayload.items));
    setAppliedCoupon(cartPayload.appliedCoupon || null);
    setCartError(null);
  }, [mapServerCartItems]);

  const rollbackOrRefreshOnFailure = useCallback(async (rollbackItems, rollbackCoupon, errorMsg) => {
    setCartError(errorMsg || 'Unable to save cart change on server.');
    const fresh = await refreshServerCart();
    if (!fresh.success) {
      setItems(rollbackItems);
      setAppliedCoupon(rollbackCoupon);
    }
  }, [refreshServerCart]);

  // Isolate guest cart & coupons from authenticated customer cart across login, reload, and logout
  useEffect(() => {
    if (authLoading) return;

    const prevCustomerId = prevSessionUserIdRef.current;
    const currentCustomerId = isAuthenticated && isCustomer && user?.id ? user.id : null;

    // 1. Handle Logout or Customer Account Switch: remove previous customer's browser cache cleanly
    if (prevCustomerId && prevCustomerId !== currentCustomerId) {
      try {
        localStorage.removeItem(`${USER_CART_PREFIX}${prevCustomerId}`);
        localStorage.removeItem(`${USER_COUPON_PREFIX}${prevCustomerId}`);
        localStorage.removeItem(LEGACY_CART_KEY);
        localStorage.removeItem(LEGACY_COUPON_KEY);
      } catch {
        // ignore storage errors
      }
      syncedUserRef.current = null;
      setCartError(null);

      if (!currentCustomerId) {
        prevSessionUserIdRef.current = null;
        const guestItems = safeReadJson(GUEST_CART_KEY, []);
        setItems(Array.isArray(guestItems) ? guestItems : []);
        setAppliedCoupon(safeReadJson(GUEST_COUPON_KEY, null));
        return;
      }

      // Direct switch to another customer account: reset view before hydrating new account
      setItems([]);
      setAppliedCoupon(null);
    }

    prevSessionUserIdRef.current = currentCustomerId;

    if (!currentCustomerId) {
      syncedUserRef.current = null;
      return;
    }

    if (syncedUserRef.current === currentCustomerId) return;
    syncedUserRef.current = currentCustomerId;

    let cancelled = false;
    (async () => {
      const guestItems = safeReadJson(GUEST_CART_KEY, []);
      const guestCoupon = safeReadJson(GUEST_COUPON_KEY, null);
      const hasGuestItems = Array.isArray(guestItems) && guestItems.length > 0;

      if (hasGuestItems) {
        let syncKey;
        try {
          syncKey = localStorage.getItem(GUEST_SYNC_KEY) || createGuestSyncKey();
          localStorage.setItem(GUEST_SYNC_KEY, syncKey);
        } catch {
          syncKey = createGuestSyncKey();
        }

        const res = await apiRequest('/cart/sync', {
          method: 'POST',
          body: JSON.stringify({
            syncKey,
            couponCode: guestCoupon?.code || null,
            items: guestItems.map((it) => ({
              productId: it.productId,
              variantId: it.variant?.id || null,
              quantity: it.quantity || 1
            }))
          })
        });

        if (cancelled) return;
        if (res.success && Array.isArray(res.cart?.items)) {
          try {
            localStorage.removeItem(GUEST_CART_KEY);
            localStorage.removeItem(GUEST_SYNC_KEY);
            localStorage.removeItem(GUEST_COUPON_KEY);
          } catch {
            // ignore
          }
          const mapped = mapServerCartItems(res.cart.items);
          const nextCoupon = res.cart.appliedCoupon || null;
          safeWriteJson(`${USER_CART_PREFIX}${currentCustomerId}`, mapped);
          if (nextCoupon) safeWriteJson(`${USER_COUPON_PREFIX}${currentCustomerId}`, nextCoupon);
          else localStorage.removeItem(`${USER_COUPON_PREFIX}${currentCustomerId}`);
          setItems(mapped);
          setAppliedCoupon(nextCoupon);
          setCartError(null);
        } else {
          // Keep guest cart, syncKey & guest coupon intact for idempotent retry
          syncedUserRef.current = null;
          setCartError(res.error || 'Unable to sync your cart right now. Changes are saved locally.');
        }
        return;
      }

      // Discard stale guest-only coupon when no guest cart items exist
      try {
        localStorage.removeItem(GUEST_COUPON_KEY);
      } catch {
        // ignore
      }

      const res = await apiRequest('/cart');
      if (cancelled) return;

      if (res.success && Array.isArray(res.cart?.items)) {
        const mapped = mapServerCartItems(res.cart.items);
        const nextCoupon = res.cart.appliedCoupon || null;
        safeWriteJson(`${USER_CART_PREFIX}${currentCustomerId}`, mapped);
        if (nextCoupon) safeWriteJson(`${USER_COUPON_PREFIX}${currentCustomerId}`, nextCoupon);
        else localStorage.removeItem(`${USER_COUPON_PREFIX}${currentCustomerId}`);
        setItems(mapped);
        setAppliedCoupon(nextCoupon);
        setCartError(null);
      } else {
        syncedUserRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, isCustomer, user?.id, mapServerCartItems]);

  // Persist items exclusively to the active owner scope (guest vs authenticated user)
  useEffect(() => {
    try {
      if (isAuthenticated && isCustomer && user?.id) {
        if (prevSessionUserIdRef.current === user.id) {
          localStorage.setItem(`${USER_CART_PREFIX}${user.id}`, JSON.stringify(items));
        }
      } else if (!isAuthenticated) {
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
        if (items.length === 0) {
          localStorage.removeItem(GUEST_SYNC_KEY);
        } else if (!localStorage.getItem(GUEST_SYNC_KEY)) {
          localStorage.setItem(GUEST_SYNC_KEY, createGuestSyncKey());
        }
      }
    } catch (err) {
      console.error('Failed to persist cart items to localStorage:', err);
    }
  }, [items, isAuthenticated, isCustomer, user?.id]);

  // Persist applied coupon strictly to active owner scope
  useEffect(() => {
    try {
      if (isAuthenticated && isCustomer && user?.id) {
        if (prevSessionUserIdRef.current === user.id) {
          const userCouponKey = `${USER_COUPON_PREFIX}${user.id}`;
          if (appliedCoupon) localStorage.setItem(userCouponKey, JSON.stringify(appliedCoupon));
          else localStorage.removeItem(userCouponKey);
        }
      } else if (!isAuthenticated) {
        if (appliedCoupon) localStorage.setItem(GUEST_COUPON_KEY, JSON.stringify(appliedCoupon));
        else localStorage.removeItem(GUEST_COUPON_KEY);
      }
    } catch (err) {
      console.error('Failed to persist coupon to localStorage:', err);
    }
  }, [appliedCoupon, isAuthenticated, isCustomer, user?.id]);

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

    const rollbackItems = itemsRef.current;
    const rollbackCoupon = appliedCouponRef.current;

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

    // Auto open drawer on success and keep DB cart authoritative for logged-in customer
    if (success) {
      setIsOpen(true);
      setCartError(null);
      if (isAuthenticated && isCustomer) {
        apiRequest('/cart/add', {
          method: 'POST',
          body: JSON.stringify({
            productId: product.id,
            variantId: variant?.id || null,
            quantity: requestedQuantity
          })
        }).then((res) => {
          if (res.success && Array.isArray(res.cart?.items)) {
            applyServerCartPayload(res.cart);
          } else {
            rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Could not save cart change to server.');
          }
        }).catch(() => {
          rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error syncing cart with server.');
        });
      } else {
        rotateGuestSyncKey();
      }
    }

    return { success, message };
  }, [isAuthenticated, isCustomer, applyServerCartPayload, rollbackOrRefreshOnFailure, rotateGuestSyncKey]);

  // Update item quantity
  const updateQuantity = useCallback((cartItemId, newQuantity) => {
    const qty = Number(newQuantity);
    const rollbackItems = itemsRef.current;
    const rollbackCoupon = appliedCouponRef.current;
    const targetItem = rollbackItems.find((i) => i.id === cartItemId);
    const [fallbackPid, rawFallbackVid] = String(cartItemId).split('__');
    const productId = targetItem?.productId || fallbackPid;
    const variantId = targetItem ? (targetItem.variant?.id || null) : (rawFallbackVid && rawFallbackVid !== 'standard' ? rawFallbackVid : null);

    if (isNaN(qty) || qty <= 0) {
      setItems((prev) => prev.filter((i) => i.id !== cartItemId));
      if (isAuthenticated && isCustomer && productId) {
        apiRequest('/cart/remove', {
          method: 'DELETE',
          body: JSON.stringify({ productId, variantId })
        }).then((res) => {
          if (res.success && Array.isArray(res.cart?.items)) {
            applyServerCartPayload(res.cart);
          } else {
            rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Failed to update cart on server.');
          }
        }).catch(() => {
          rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error updating cart on server.');
        });
      } else {
        rotateGuestSyncKey();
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
            }).then((res) => {
              if (res.success && Array.isArray(res.cart?.items)) {
                applyServerCartPayload(res.cart);
              } else {
                rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Failed to update quantity on server.');
              }
            }).catch(() => {
              rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error updating quantity on server.');
            });
          } else {
            rotateGuestSyncKey();
          }
          return { ...item, quantity: clampedQty };
        }
        return item;
      })
    );
  }, [isAuthenticated, isCustomer, applyServerCartPayload, rollbackOrRefreshOnFailure, rotateGuestSyncKey]);

  // Remove individual item
  const removeFromCart = useCallback((cartItemId) => {
    const rollbackItems = itemsRef.current;
    const rollbackCoupon = appliedCouponRef.current;
    const targetItem = rollbackItems.find((i) => i.id === cartItemId);
    const [fallbackPid, rawFallbackVid] = String(cartItemId).split('__');
    const productId = targetItem?.productId || fallbackPid;
    const variantId = targetItem ? (targetItem.variant?.id || null) : (rawFallbackVid && rawFallbackVid !== 'standard' ? rawFallbackVid : null);
    setItems((prev) => prev.filter((item) => item.id !== cartItemId));
    if (isAuthenticated && isCustomer && productId) {
      apiRequest('/cart/remove', {
        method: 'DELETE',
        body: JSON.stringify({ productId, variantId })
      }).then((res) => {
        if (res.success && Array.isArray(res.cart?.items)) {
          applyServerCartPayload(res.cart);
        } else {
          rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Failed to remove item on server.');
        }
      }).catch(() => {
        rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error removing item on server.');
      });
    } else {
      rotateGuestSyncKey();
    }
  }, [isAuthenticated, isCustomer, applyServerCartPayload, rollbackOrRefreshOnFailure, rotateGuestSyncKey]);

  // Clear entire cart
  const clearCart = useCallback(() => {
    const rollbackItems = itemsRef.current;
    const rollbackCoupon = appliedCouponRef.current;
    setItems([]);
    setAppliedCoupon(null);
    setCouponError(null);
    setCartError(null);
    try {
      if (isAuthenticated && isCustomer && userId) {
        localStorage.removeItem(`${USER_CART_PREFIX}${userId}`);
        localStorage.removeItem(`${USER_COUPON_PREFIX}${userId}`);
      } else {
        localStorage.removeItem(GUEST_CART_KEY);
        localStorage.removeItem(GUEST_SYNC_KEY);
        localStorage.removeItem(GUEST_COUPON_KEY);
      }
      localStorage.removeItem(LEGACY_CART_KEY);
      localStorage.removeItem(LEGACY_COUPON_KEY);
    } catch {
      // ignore
    }
    if (isAuthenticated && isCustomer) {
      apiRequest('/cart/clear', { method: 'DELETE' }).then((res) => {
        if (res.success && Array.isArray(res.cart?.items)) {
          applyServerCartPayload(res.cart);
        } else if (!res.success) {
          rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Failed to clear cart on server.');
        }
      }).catch(() => {
        rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error clearing cart on server.');
      });
    }
  }, [isAuthenticated, isCustomer, userId, applyServerCartPayload, rollbackOrRefreshOnFailure]);

  // Apply coupon code via backend validation & customer Cart persistence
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
      const nextCoupon = {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountAmount: coupon.discountAmount,
        description: coupon.description,
        minCartValue: coupon.minCartValue || 0
      };

      if (isAuthenticated && isCustomer) {
        const persistRes = await apiRequest('/cart/coupon', {
          method: 'PUT',
          body: JSON.stringify({ code: nextCoupon.code })
        });
        if (!persistRes.success) {
          const errMsg = persistRes.error || 'Failed to save coupon on server.';
          setCouponError(errMsg);
          setCouponLoading(false);
          return { success: false, error: errMsg };
        }
        if (persistRes.cart) {
          applyServerCartPayload(persistRes.cart);
        } else {
          setAppliedCoupon(nextCoupon);
        }
      } else {
        setAppliedCoupon(nextCoupon);
        rotateGuestSyncKey();
      }

      setCouponLoading(false);
      return { success: true, coupon: nextCoupon };
    } catch {
      const errMsg = 'Network error verifying coupon code.';
      setCouponError(errMsg);
      setCouponLoading(false);
      return { success: false, error: errMsg };
    }
  }, [subtotal, isAuthenticated, isCustomer, applyServerCartPayload, rotateGuestSyncKey]);

  // Remove applied coupon
  const removeCoupon = useCallback(() => {
    const rollbackItems = itemsRef.current;
    const rollbackCoupon = appliedCouponRef.current;
    setAppliedCoupon(null);
    setCouponError(null);

    if (isAuthenticated && isCustomer) {
      apiRequest('/cart/coupon', {
        method: 'PUT',
        body: JSON.stringify({ code: null })
      }).then((res) => {
        if (res.success && res.cart) {
          applyServerCartPayload(res.cart);
        } else {
          rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, res.error || 'Failed to remove coupon on server.');
        }
      }).catch(() => {
        rollbackOrRefreshOnFailure(rollbackItems, rollbackCoupon, 'Network error removing coupon on server.');
      });
    } else {
      rotateGuestSyncKey();
    }
  }, [isAuthenticated, isCustomer, applyServerCartPayload, rollbackOrRefreshOnFailure, rotateGuestSyncKey]);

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
          items: items.map((i) => ({
            productId: i.productId,
            variantId: i.variant?.id || null,
            quantity: i.quantity
          }))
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
    cartError,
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
