/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { apiRequest } from '../services/api';
import { useAuth } from './AuthContext';
import { broadcastSync, subscribeSync } from '../utils/syncBus';

const CategoryContext = createContext(null);

const STORAGE_KEY_CATEGORIES = 'rk_public_categories';

// Foundational fallback categories in case of offline or initial render
const FALLBACK_CATEGORIES = [
  {
    id: 'cat-protein',
    name: 'Protein',
    slug: 'protein',
    tagline: 'Daily Muscle Recovery',
    description: 'Clean whey protein to help you hit your daily protein target and recover after training.',
    image: '/images/category-protein.webp',
    isActive: true,
    displayOrder: 1,
    productCount: 1
  },
  {
    id: 'cat-mass-gainer',
    name: 'Mass Gainer',
    slug: 'mass-gainer',
    tagline: 'Clean Calories & Weight Gain',
    description: 'Balanced carbs and protein for lifters who need extra daily calories to put on size.',
    image: '/images/category-mass-gainer.webp',
    isActive: true,
    displayOrder: 2,
    productCount: 1
  },
  {
    id: 'cat-pre-workout',
    name: 'Pre-Workout',
    slug: 'pre-workout',
    tagline: 'Focus & Gym Energy',
    description: 'Clear pre-workout support for sharp focus and steady energy during hard training.',
    image: '/images/category-pre-workout.webp',
    isActive: true,
    displayOrder: 3,
    productCount: 1
  },
  {
    id: 'cat-creatine',
    name: 'Creatine',
    slug: 'creatine',
    tagline: 'Strength & Gym Output',
    description: 'Pure micronized creatine monohydrate to support daily strength, power, and lifting output.',
    image: '/images/category-creatine.webp',
    isActive: true,
    displayOrder: 4,
    productCount: 1
  },
  {
    id: 'cat-peanut-butter',
    name: 'Peanut Butter',
    slug: 'peanut-butter',
    tagline: 'Protein & Healthy Fats',
    description: 'High-protein roasted peanut butter for everyday energy, healthy fats, and easy meal prep.',
    image: '/images/category-peanut-butter.webp',
    isActive: true,
    displayOrder: 5,
    productCount: 0
  }
];

const PRESET_SLUGS = new Set(['protein', 'mass-gainer', 'pre-workout', 'creatine', 'peanut-butter']);

// Helper to normalize category image fallback without overriding admin visibility toggles
const sanitizeCategories = (list) => {
  if (!Array.isArray(list)) return FALLBACK_CATEGORIES;
  const filtered = list.filter((c) => {
    const id = String(c.id || '').toLowerCase();
    const slug = String(c.slug || '').toLowerCase();
    const name = String(c.name || '').toLowerCase();
    return !id.startsWith('cat-test-') && !slug.startsWith('test-cat') && !slug.includes('test-cat') && name !== 'specialty creatine';
  });

  const enriched = filtered.map((c) => {
    let image = c.image;
    const slug = String(c.slug || '').toLowerCase();
    if ((!image || String(image).trim() === '' || String(image).includes('/images/products/')) && PRESET_SLUGS.has(slug)) {
      image = `/images/category-${slug}.webp`;
    }
    return { ...c, image };
  });

  enriched.sort((a, b) => (a.displayOrder || 999) - (b.displayOrder || 999));
  return enriched;
};

export function CategoryProvider({ children }) {
  // Public active categories for storefront
  const [categories, setCategories] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CATEGORIES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitized = sanitizeCategories(parsed);
          try {
            localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(sanitized));
          } catch {
            // ignore
          }
          return sanitized;
        }
      }
    } catch {
      // fallback
    }
    return FALLBACK_CATEGORIES;
  });

  // Client Admin categories (both active and inactive with full metrics)
  const [adminCategories, setAdminCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Fetch active public categories
  const fetchPublicCategories = useCallback(async () => {
    try {
      const res = await apiRequest('/categories');
      if (res.success && Array.isArray(res.categories)) {
        const sanitized = sanitizeCategories(res.categories);
        setCategories(sanitized);
        try {
          localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(sanitized));
        } catch {
          // ignore
        }
      }
    } catch (err) {
      console.warn('Failed to fetch public categories, using local cache:', err);
    }
  }, []);

  // Fetch all categories for Client Admin
  const fetchAdminCategories = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiRequest('/categories/admin');
      if (res.success && Array.isArray(res.categories)) {
        setAdminCategories(res.categories);
      } else {
        // Fallback to public if admin endpoint not accessible
        const publicRes = await apiRequest('/categories');
        if (publicRes.success && Array.isArray(publicRes.categories)) {
          setAdminCategories(publicRes.categories);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to load categories');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const { isClientAdmin } = useAuth();
  const lastSyncRef = useRef(0);

  // Initial load + role/cross-tab/focus sync
  useEffect(() => {
    fetchPublicCategories();
    if (isClientAdmin) {
      fetchAdminCategories();
    }
  }, [fetchPublicCategories, fetchAdminCategories, isClientAdmin]);

  useEffect(() => {
    const revalidate = () => {
      const now = Date.now();
      if (now - lastSyncRef.current < 2500) return;
      lastSyncRef.current = now;
      fetchPublicCategories();
      if (isClientAdmin) fetchAdminCategories();
    };

    const unsub = subscribeSync(['categories', 'products'], () => {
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
  }, [fetchPublicCategories, fetchAdminCategories, isClientAdmin]);

  // Add new category
  const addCategory = useCallback(async (categoryData) => {
    try {
      const res = await apiRequest('/categories', {
        method: 'POST',
        body: JSON.stringify(categoryData)
      });

      if (!res.success) {
        return { success: false, error: res.error || 'Failed to create category' };
      }

      await Promise.all([fetchPublicCategories(), fetchAdminCategories()]);
      broadcastSync('categories', { action: 'create', id: res.category?.id });
      return { success: true, category: res.category };
    } catch (err) {
      return { success: false, error: err.message || 'Network error creating category' };
    }
  }, [fetchPublicCategories, fetchAdminCategories]);

  // Update existing category
  const updateCategory = useCallback(async (id, categoryData) => {
    try {
      const res = await apiRequest(`/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(categoryData)
      });

      if (!res.success) {
        return { success: false, error: res.error || 'Failed to update category' };
      }

      await Promise.all([fetchPublicCategories(), fetchAdminCategories()]);
      broadcastSync('categories', { action: 'update', id });
      return { success: true, category: res.category };
    } catch (err) {
      return { success: false, error: err.message || 'Network error updating category' };
    }
  }, [fetchPublicCategories, fetchAdminCategories]);

  // Reorder categories
  const reorderCategories = useCallback(async (orderedIds) => {
    try {
      const res = await apiRequest('/categories/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds })
      });

      if (!res.success) {
        return { success: false, error: res.error || 'Failed to reorder categories' };
      }

      await Promise.all([fetchPublicCategories(), fetchAdminCategories()]);
      broadcastSync('categories', { action: 'reorder' });
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message || 'Network error reordering categories' };
    }
  }, [fetchPublicCategories, fetchAdminCategories]);

  // Toggle active status
  const toggleCategoryStatus = useCallback(async (id, currentStatus) => {
    return updateCategory(id, { isActive: !currentStatus });
  }, [updateCategory]);

  // Delete category with validation check
  const deleteCategory = useCallback(async (id) => {
    try {
      const res = await apiRequest(`/categories/${id}`, {
        method: 'DELETE'
      });

      if (!res.success) {
        return { 
          success: false, 
          error: res.error || 'Failed to delete category',
          assignedCount: res.assignedCount || 0
        };
      }

      await Promise.all([fetchPublicCategories(), fetchAdminCategories()]);
      broadcastSync('categories', { action: 'delete', id });
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Network error deleting category' };
    }
  }, [fetchPublicCategories, fetchAdminCategories]);

  // Helper lookups
  const getCategoryBySlug = useCallback((slug) => {
    if (!slug) return null;
    const clean = slug.trim().toLowerCase();
    return (
      categories.find((c) => c.slug?.toLowerCase() === clean || c.id?.toLowerCase() === clean) ||
      adminCategories.find((c) => c.slug?.toLowerCase() === clean || c.id?.toLowerCase() === clean) ||
      FALLBACK_CATEGORIES.find((c) => c.slug?.toLowerCase() === clean || c.id?.toLowerCase() === clean) ||
      null
    );
  }, [categories, adminCategories]);

  const getCategoryById = useCallback((id) => {
    if (!id) return null;
    return (
      categories.find((c) => c.id === id) ||
      adminCategories.find((c) => c.id === id) ||
      FALLBACK_CATEGORIES.find((c) => c.id === id) ||
      null
    );
  }, [categories, adminCategories]);

  const value = useMemo(() => ({
    categories,
    adminCategories,
    isLoading,
    error,
    fetchPublicCategories,
    fetchAdminCategories,
    addCategory,
    updateCategory,
    reorderCategories,
    toggleCategoryStatus,
    deleteCategory,
    getCategoryBySlug,
    getCategoryById
  }), [
    categories,
    adminCategories,
    isLoading,
    error,
    fetchPublicCategories,
    fetchAdminCategories,
    addCategory,
    updateCategory,
    reorderCategories,
    toggleCategoryStatus,
    deleteCategory,
    getCategoryBySlug,
    getCategoryById
  ]);

  return <CategoryContext.Provider value={value}>{children}</CategoryContext.Provider>;
}

export function useCategories() {
  const context = useContext(CategoryContext);
  if (!context) {
    throw new Error('useCategories must be used within a CategoryProvider');
  }
  return context;
}
