/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useProducts } from './ProductContext';
import { useAuth } from './AuthContext';
import { apiRequest } from '../services/api';

const WishlistContext = createContext(null);

const STORAGE_KEY = 'rk_nutrition_wishlist';

export function WishlistProvider({ children }) {
  const { publicProducts: products } = useProducts();
  const { user, isAuthenticated, isCustomer } = useAuth();

  const [wishlistIds, setWishlistIds] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const syncedUserIdRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore
    }
  }, [wishlistIds]);

  // Synchronize wishlist with MongoDB when authenticated
  useEffect(() => {
    if (!isAuthenticated || !user?.id || !isCustomer) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === user.id) return;
    syncedUserIdRef.current = user.id;

    let cancelled = false;
    (async () => {
      const res = await apiRequest('/wishlist');
      if (cancelled || !res.success) return;

      const serverIds = Array.isArray(res.productIds) ? res.productIds : [];
      let localGuestIds = [];
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) localGuestIds = parsed;
      } catch {
        localGuestIds = [];
      }

      // Merge any guest wishlist items that aren't in MongoDB yet
      const missingOnServer = localGuestIds.filter((id) => !serverIds.includes(id));
      let merged = [...new Set([...serverIds, ...localGuestIds])];
      for (const pid of missingOnServer) {
        const toggleRes = await apiRequest('/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId: pid })
        });
        if (toggleRes.success && Array.isArray(toggleRes.wishlistIds)) {
          merged = toggleRes.wishlistIds;
        }
      }
      if (!cancelled) {
        setWishlistIds(merged);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isCustomer, user?.id]);

  const toggleWishlist = useCallback((productId) => {
    if (!productId) return;
    setWishlistIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
    if (isAuthenticated && isCustomer) {
      apiRequest('/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId })
      }).then((res) => {
        if (res.success && Array.isArray(res.wishlistIds)) {
          setWishlistIds(res.wishlistIds);
        }
      }).catch(() => {});
    }
  }, [isAuthenticated, isCustomer]);

  const addToWishlist = useCallback((productId) => {
    if (!productId) return;
    setWishlistIds((prev) => {
      if (prev.includes(productId)) return prev;
      if (isAuthenticated && isCustomer) {
        apiRequest('/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId })
        }).catch(() => {});
      }
      return [...prev, productId];
    });
  }, [isAuthenticated, isCustomer]);

  const removeFromWishlist = useCallback((productId) => {
    if (!productId) return;
    setWishlistIds((prev) => {
      if (!prev.includes(productId)) return prev;
      if (isAuthenticated && isCustomer) {
        apiRequest('/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId })
        }).catch(() => {});
      }
      return prev.filter((id) => id !== productId);
    });
  }, [isAuthenticated, isCustomer]);

  const isInWishlist = useCallback((productId) => wishlistIds.includes(productId), [wishlistIds]);

  const clearWishlist = useCallback(() => {
    if (isAuthenticated && isCustomer) {
      wishlistIds.forEach((pid) => {
        apiRequest('/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId: pid })
        }).catch(() => {});
      });
    }
    setWishlistIds([]);
  }, [isAuthenticated, isCustomer, wishlistIds]);

  const wishlistProducts = useMemo(() => {
    return products.filter((p) => wishlistIds.includes(p.id));
  }, [products, wishlistIds]);

  const value = {
    wishlistIds,
    wishlistProducts,
    wishlistCount: wishlistIds.length,
    isWishlistOpen,
    openWishlist: () => setIsWishlistOpen(true),
    closeWishlist: () => setIsWishlistOpen(false),
    toggleWishlist,
    addToWishlist,
    removeFromWishlist,
    isInWishlist,
    clearWishlist
  };

  return (
    <WishlistContext.Provider value={value}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error('useWishlist must be used within a WishlistProvider');
  }
  return context;
}
