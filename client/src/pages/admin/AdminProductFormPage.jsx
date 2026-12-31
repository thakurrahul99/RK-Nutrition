import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useProducts } from '../../context/ProductContext';
import { useCategories } from '../../context/CategoryContext';
import { useContent } from '../../context/ContentContext';
import { useAuth } from '../../context/AuthContext';
import { uploadFile, apiRequest } from '../../services/api';
import { 
  ArrowLeft, 
  Save, 
  Upload, 
  Trash2, 
  Plus, 
  AlertCircle, 
  Check, 
  Star,
  RotateCcw
} from 'lucide-react';
import { normalizeProductReturnPolicy, DEFAULT_RETURN_POLICY } from '../../utils/returnPolicy';
import { formatVariantLabel } from '../../utils/variantLabel';

const AVAILABILITY_OPTIONS = [
  { id: 'in-stock', label: 'In Stock' },
  { id: 'coming-soon', label: 'Coming Soon (Brand Foundation)' },
  { id: 'out-of-stock', label: 'Out of Stock' }
];

const getCategorySkuPrefix = (category = '') => {
  const norm = String(category).toLowerCase().trim().replace(/_/g, '-');
  if (norm.includes('mass') || norm.includes('gainer')) return 'GAI';
  if (norm.includes('pre')) return 'PRE';
  if (norm.includes('creatine')) return 'CRE';
  if (norm.includes('protein') || norm.includes('whey') || norm.includes('isolate')) return 'PRO';
  const clean = norm.replace(/[^a-z0-9]/g, '').toUpperCase();
  return (clean.slice(0, 3) || 'GEN').padEnd(3, 'X');
};

const EMPTY_THIRD_PARTY_DETAILS = {
  manufacturerName: '',
  manufacturerAddress: '',
  packerOrImporter: '',
  countryOfOrigin: '',
  bestBeforeOrExpiry: '',
  batchNumber: '',
  manufacturerFssai: '',
  consumerCareContact: ''
};

const EMPTY_PRIVATE_PROCUREMENT = {
  supplier: '',
  purchaseInvoiceRef: '',
  purchaseCost: ''
};

export default function AdminProductFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getProductById, addProduct, updateProduct, isSlugUnique } = useProducts();
  const { adminCategories, categories } = useCategories();
  const { showToast } = useContent();
  const { logActivity } = useAuth();

  const isEditMode = Boolean(id);
  const existingProduct = isEditMode ? getProductById(id) : null;

  const [nextSequence, setNextSequence] = useState(null);
  const [isLoadingSku, setIsLoadingSku] = useState(false);
  const [availableBrands, setAvailableBrands] = useState([]);
  const [brandSearch, setBrandSearch] = useState('');
  const [isBrandDropdownOpen, setIsBrandDropdownOpen] = useState(false);
  const [showAddBrandInline, setShowAddBrandInline] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [isCreatingBrand, setIsCreatingBrand] = useState(false);

  // Form State initialized lazily
  const [formData, setFormData] = useState(() => {
    if (existingProduct) {
      const existingSource = existingProduct.productSource === 'third_party' ? 'third_party' : 'own';
      return {
        productSource: existingSource,
        name: existingProduct.name || '',
        brand: existingSource === 'third_party' ? (existingProduct.brand || '') : (existingProduct.brand || 'RK Nutrition'),
        brandId: existingProduct.brandId || '',
        slug: existingProduct.slug || existingProduct.id || '',
        category: existingProduct.category || 'protein',
        sku: existingProduct.sku || '',
        price: existingProduct.price ?? '',
        salePrice: existingProduct.salePrice ?? '',
        mrp: existingProduct.mrp ?? '',
        netQuantity: existingProduct.netQuantity || '',
        thirdPartyDetails: {
          ...EMPTY_THIRD_PARTY_DETAILS,
          ...(existingProduct.thirdPartyDetails || {})
        },
        privateProcurement: {
          ...EMPTY_PRIVATE_PROCUREMENT,
          supplier: existingProduct.privateProcurement?.supplier || '',
          purchaseInvoiceRef: existingProduct.privateProcurement?.purchaseInvoiceRef || '',
          purchaseCost: existingProduct.privateProcurement?.purchaseCost ?? ''
        },
        shortDescription: existingProduct.shortDescription || existingProduct.description || '',
        fullDescription: existingProduct.fullDescription || existingProduct.additionalInfo?.productInfo || existingProduct.description || '',
        images: Array.isArray(existingProduct.images) ? [...existingProduct.images] : [],
        variants: Array.isArray(existingProduct.variants) ? JSON.parse(JSON.stringify(existingProduct.variants)) : [],
        servingInfo: existingProduct.servingInfo || existingProduct.additionalInfo?.nutrition?.split('|')[0]?.trim() || '',
        ingredients: existingProduct.ingredients || existingProduct.additionalInfo?.ingredients || '',
        nutritionFacts: existingProduct.nutritionFacts || existingProduct.additionalInfo?.nutrition || '',
        allergenInfo: existingProduct.allergenInfo || '',
        usageInstructions: existingProduct.usageInstructions || existingProduct.additionalInfo?.usage || '',
        storageInstructions: existingProduct.storageInstructions || existingProduct.additionalInfo?.storage || '',
        stock: existingProduct.stock ?? (existingSource === 'third_party' ? '' : 40),
        lowStockThreshold: existingProduct.lowStockThreshold ?? 10,
        shippingWeightKg: existingProduct.shippingWeightKg ?? 1.0,
        paymentRule: existingProduct.paymentRule || 'ALL',
        badge: existingProduct.badge || '',
        status: existingProduct.status || 'published',
        featured: Boolean(existingProduct.featured),
        visibility: existingProduct.visibility !== false,
        availability: existingProduct.availability || 'coming-soon',
        seoTitle: existingProduct.seoTitle || (existingSource === 'third_party' ? existingProduct.name || '' : `${existingProduct.name} — RK Nutrition`),
        seoDescription: existingProduct.seoDescription || existingProduct.description || '',
        returnPolicy: normalizeProductReturnPolicy(existingProduct.returnPolicy)
      };
    }
    return {
      productSource: 'own',
      name: '',
      brand: 'RK Nutrition',
      brandId: '',
      slug: '',
      category: 'protein',
      sku: 'RK-PRO-0001',
      price: '',
      salePrice: '',
      mrp: '',
      netQuantity: '',
      thirdPartyDetails: { ...EMPTY_THIRD_PARTY_DETAILS },
      privateProcurement: { ...EMPTY_PRIVATE_PROCUREMENT },
      shortDescription: '',
      fullDescription: '',
      images: [],
      variants: [],
      servingInfo: '',
      ingredients: '',
      nutritionFacts: '',
      allergenInfo: '',
      usageInstructions: '',
      storageInstructions: '',
      stock: 40,
      lowStockThreshold: 10,
      shippingWeightKg: 1.0,
      paymentRule: 'ALL',
      badge: '',
      status: 'published',
      featured: false,
      visibility: true,
      availability: 'coming-soon',
      seoTitle: '',
      seoDescription: '',
      returnPolicy: { ...DEFAULT_RETURN_POLICY }
    };
  });

  const isThirdParty = formData.productSource === 'third_party';

  useEffect(() => {
    let mounted = true;
    apiRequest('/brands').then((res) => {
      if (mounted && res.success && Array.isArray(res.brands)) {
        setAvailableBrands(res.brands);
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const filteredBrandOptions = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return availableBrands.filter((b) => {
      if (isThirdParty && b.isActive === false && b.id !== formData.brandId) return false;
      if (isThirdParty && String(b.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'rknutrition') return false;
      if (!q) return true;
      return b.name?.toLowerCase().includes(q);
    });
  }, [availableBrands, brandSearch, isThirdParty, formData.brandId]);

  const handleSourceChange = (nextSource) => {
    if (nextSource === formData.productSource) return;
    setFormData((prev) => {
      const prefix = getCategorySkuPrefix(prev.category);
      const seqStr = String(nextSequence || 1).padStart(4, '0');
      const nextSku = isEditMode
        ? prev.sku
        : `${nextSource === 'third_party' ? 'TP' : 'RK'}-${prefix}-${seqStr}`;
      if (nextSource === 'third_party') {
        const prevIsRk = String(prev.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'rknutrition';
        return {
          ...prev,
          productSource: 'third_party',
          brand: prevIsRk ? '' : prev.brand,
          brandId: prevIsRk ? '' : prev.brandId,
          stock: isEditMode ? prev.stock : '',
          status: isEditMode ? prev.status : 'draft',
          availability: isEditMode ? prev.availability : 'in-stock',
          sku: nextSku
        };
      }
      return {
        ...prev,
        productSource: 'own',
        brand: prev.brand || 'RK Nutrition',
        stock: prev.stock === '' ? 40 : prev.stock,
        sku: nextSku
      };
    });
  };

  const handleCreateInlineBrand = async () => {
    const clean = newBrandName.trim();
    if (!clean) {
      showToast('Enter a brand name first.', 'error');
      return;
    }
    setIsCreatingBrand(true);
    try {
      const res = await apiRequest('/brands', {
        method: 'POST',
        body: JSON.stringify({ name: clean, isActive: true })
      });
      if (!res.success || !res.brand) {
        showToast(res.error || 'Could not create brand.', 'error');
        return;
      }
      setAvailableBrands((prev) => [...prev, res.brand].sort((a, b) => a.name.localeCompare(b.name)));
      setFormData((prev) => ({ ...prev, brand: res.brand.name, brandId: res.brand.id }));
      setBrandSearch(res.brand.name);
      setNewBrandName('');
      setShowAddBrandInline(false);
      setIsBrandDropdownOpen(false);
      showToast(`Brand "${res.brand.name}" created and selected.`, 'success');
    } finally {
      setIsCreatingBrand(false);
    }
  };

  // Dynamic Category Options from backend
  const categoryOptions = useMemo(() => {
    const list = adminCategories.length > 0 ? adminCategories : categories;
    const active = list.filter((c) => c.isActive !== false);

    // Ensure the product's current category is preserved if it's inactive or legacy
    const currentCat = formData.category;
    if (currentCat) {
      const isAlreadyInActive = active.some(
        (c) => c.slug?.toLowerCase() === currentCat.toLowerCase() || c.id === currentCat
      );
      if (!isAlreadyInActive) {
        const foundInAll = list.find(
          (c) => c.slug?.toLowerCase() === currentCat.toLowerCase() || c.id === currentCat
        );
        if (foundInAll) {
          return [...active, { ...foundInAll, isInactiveOrLegacy: true }];
        }
        return [
          ...active,
          {
            id: currentCat,
            slug: currentCat,
            name: currentCat.charAt(0).toUpperCase() + currentCat.slice(1),
            isInactiveOrLegacy: true
          }
        ];
      }
    }

    return active;
  }, [adminCategories, categories, formData.category]);

  const [validationErrors, setValidationErrors] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [manualSlugEdited, setManualSlugEdited] = useState(isEditMode);

  const mainImageInputRef = useRef(null);
  const galleryImageInputRef = useRef(null);
  const hydratedPolicyRevisionRef = useRef(existingProduct?.updatedAt || null);

  // Sync returnPolicy when backend products finish refreshing on page reload (unless user already edited)
  useEffect(() => {
    if (!isEditMode || !existingProduct) return;
    const rev = existingProduct.updatedAt || existingProduct.id;
    if (hydratedPolicyRevisionRef.current !== rev) {
      hydratedPolicyRevisionRef.current = rev;
      setFormData((prev) => ({
        ...prev,
        returnPolicy: normalizeProductReturnPolicy(existingProduct.returnPolicy)
      }));
    }
  }, [isEditMode, existingProduct]);

  const updateReturnPolicyField = (field, value) => {
    hydratedPolicyRevisionRef.current = 'user-dirty';
    setFormData((prev) => ({
      ...prev,
      returnPolicy: {
        ...DEFAULT_RETURN_POLICY,
        ...(prev.returnPolicy || {}),
        [field]: value
      }
    }));
  };

  // Auto-generate slug from name in create mode if user hasn't manually edited it
  const handleNameChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => {
      const updated = { ...prev, name: val };
      if (!isEditMode && !manualSlugEdited) {
        updated.slug = val
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
      }
      return updated;
    });
  };

  const handleSlugChange = (e) => {
    setManualSlugEdited(true);
    const sanitized = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setFormData((prev) => ({ ...prev, slug: sanitized }));
  };

  // Fetch initial automatic SKU preview on mount for new products
  useEffect(() => {
    if (!isEditMode) {
      let isMounted = true;
      const fetchPreviewSku = async () => {
        setIsLoadingSku(true);
        try {
          const res = await apiRequest(`/products/next-sku?category=${formData.category || 'protein'}`);
          if (isMounted && res.success && res.sku) {
            setNextSequence(res.sequence);
            setFormData((prev) => ({
              ...prev,
              sku: res.sku
            }));
          }
        } catch (e) {
          console.warn('Could not fetch next SKU preview:', e);
        } finally {
          if (isMounted) setIsLoadingSku(false);
        }
      };
      fetchPreviewSku();
      return () => {
        isMounted = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode]);

  // Handle category change: update category and dynamically adjust auto-generated SKU
  const handleCategoryChange = (newCat) => {
    if (isEditMode) {
      setFormData((prev) => ({ ...prev, category: newCat }));
      return;
    }
    const prefix = getCategorySkuPrefix(newCat);
    const seqStr = String(nextSequence || 1).padStart(4, '0');
    const skuRoot = formData.productSource === 'third_party' ? 'TP' : 'RK';
    const updatedSku = `${skuRoot}-${prefix}-${seqStr}`;

    setFormData((prev) => ({
      ...prev,
      category: newCat,
      sku: updatedSku,
      variants: (prev.variants || []).map((v, i) => ({
        ...v,
        sku: `${updatedSku}-V${i + 1}`
      }))
    }));
  };

  // --- Unified Image Upload Handlers (Cloudinary-backed server upload) ---
  const handleMainImageSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setValidationErrors(['Main image must be a valid image format (.jpg, .png, .webp).']);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setValidationErrors(['Main image must not exceed 5MB.']);
      return;
    }

    setIsUploadingImage(true);
    const uploadRes = await uploadFile(file);
    setIsUploadingImage(false);

    if (uploadRes.success && uploadRes.url) {
      setFormData((prev) => {
        const remaining = prev.images.slice(1);
        return { ...prev, images: [uploadRes.url, ...remaining] };
      });
      setValidationErrors([]);
      showToast('Main product image uploaded to Cloudinary.', 'success');
    } else {
      const errMsg = uploadRes.error || 'Failed to upload main image to Cloudinary.';
      setValidationErrors([errMsg]);
      showToast(errMsg, 'error');
    }

    if (mainImageInputRef.current) mainImageInputRef.current.value = '';
  };

  const handleGalleryImageSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setValidationErrors(['Gallery image must be a valid image format (.jpg, .png, .webp).']);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setValidationErrors(['Gallery image must not exceed 5MB.']);
      return;
    }

    setIsUploadingImage(true);
    const uploadRes = await uploadFile(file);
    setIsUploadingImage(false);

    if (uploadRes.success && uploadRes.url) {
      setFormData((prev) => ({
        ...prev,
        images: [...prev.images, uploadRes.url]
      }));
      setValidationErrors([]);
      showToast('Gallery image uploaded to Cloudinary.', 'success');
    } else {
      const errMsg = uploadRes.error || 'Failed to upload gallery image to Cloudinary.';
      setValidationErrors([errMsg]);
      showToast(errMsg, 'error');
    }

    if (galleryImageInputRef.current) galleryImageInputRef.current.value = '';
  };

  const removeImageAt = (index) => {
    setFormData((prev) => {
      const updated = prev.images.filter((_, i) => i !== index);
      return { ...prev, images: updated };
    });
  };

  // --- Variant Handlers ---
  const addVariant = () => {
    const nextIdx = formData.variants.length + 1;
    const baseSku = formData.sku.trim() ? formData.sku.trim().toUpperCase() : 'RK';
    const newVar = {
      id: `var-${Date.now()}`,
      name: `Option ${nextIdx}`,
      flavour: '',
      size: '',
      sku: `${baseSku}-V${nextIdx}`,
      price: formData.price ? Number(formData.price) : 0,
      salePrice: formData.salePrice ? Number(formData.salePrice) : null,
      mrp: '',
      netQuantity: '',
      stock: isThirdParty ? '' : 20
    };
    setFormData((prev) => ({
      ...prev,
      variants: [...prev.variants, newVar]
    }));
  };

  const handleMasterPriceChange = (rawVal) => {
    setFormData((prev) => {
      const next = { ...prev, price: rawVal };
      if (Array.isArray(prev.variants) && prev.variants.length > 0) {
        const numericNext = rawVal === '' ? '' : Number(rawVal);
        if (rawVal === '' || (Number.isFinite(numericNext) && numericNext >= 0)) {
          const updatedVariants = [...prev.variants];
          updatedVariants[0] = {
            ...updatedVariants[0],
            price: rawVal === '' ? 0 : numericNext
          };
          next.variants = updatedVariants;
        }
      }
      return next;
    });
  };

  const handleMasterSalePriceChange = (rawVal) => {
    setFormData((prev) => {
      const next = { ...prev, salePrice: rawVal };
      if (Array.isArray(prev.variants) && prev.variants.length > 0) {
        const parsedSale = rawVal === '' ? null : Number(rawVal);
        if (rawVal === '' || (Number.isFinite(parsedSale) && parsedSale >= 0)) {
          const updatedVariants = [...prev.variants];
          updatedVariants[0] = {
            ...updatedVariants[0],
            salePrice: parsedSale
          };
          next.variants = updatedVariants;
        }
      }
      return next;
    });
  };

  const updateVariant = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...prev.variants];
      updated[index] = { ...updated[index], [field]: value };
      const nextState = { ...prev, variants: updated };
      if (index === 0 && field === 'price') {
        nextState.price = value === '' ? '' : String(value);
      }
      if (index === 0 && field === 'salePrice') {
        nextState.salePrice = value === null || value === '' ? '' : String(value);
      }
      return nextState;
    });
  };

  const removeVariant = (index) => {
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== index)
    }));
  };

  // --- Form Validation & Submission ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationErrors([]);
    const errors = [];

    // 1. Name
    const cleanName = formData.name.trim();
    if (!cleanName) {
      errors.push('Product name is required.');
    } else if (cleanName.length < 3) {
      errors.push('Product name must be at least 3 characters.');
    }

    // 2. Slug
    let cleanSlug = formData.slug.trim().toLowerCase();
    if (!cleanSlug && cleanName) {
      cleanSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
    if (!cleanSlug) {
      errors.push('Product slug is required.');
    } else if (!isSlugUnique(cleanSlug, isEditMode ? existingProduct?.id : null)) {
      errors.push(`The slug "${cleanSlug}" is already in use by another product.`);
    }

    // 3. Category
    if (!formData.category) {
      errors.push('Please select a product category.');
    }

    // 4. SKU (Auto-generated on backend for new products; preserved on edit)
    let cleanSku = isEditMode
      ? (existingProduct?.sku || formData.sku.trim().toUpperCase())
      : (formData.sku.trim().toUpperCase() || `RK-${getCategorySkuPrefix(formData.category)}-${String(nextSequence || 1).padStart(4, '0')}`);

    // 5. Price
    const numericPrice = Number(formData.price);
    if (formData.price === '' || isNaN(numericPrice) || numericPrice < 0) {
      errors.push('Valid regular price is required.');
    }

    if (formData.salePrice !== '') {
      const numericSale = Number(formData.salePrice);
      if (isNaN(numericSale) || numericSale < 0) {
        errors.push('Promotional sale price must be a valid number.');
      } else if (numericSale >= numericPrice) {
        errors.push('Sale price must be lower than the regular price.');
      }
    }

    (formData.variants || []).forEach((v, idx) => {
      if (!v) return;
      const vPrice = v.price !== '' && v.price !== undefined && v.price !== null ? Number(v.price) : numericPrice;
      if (Number.isNaN(vPrice) || vPrice < 0) {
        errors.push(`Variant #${idx + 1} price must be a valid non-negative number.`);
      }
      if (v.salePrice !== '' && v.salePrice !== null && v.salePrice !== undefined) {
        const vSale = Number(v.salePrice);
        if (Number.isNaN(vSale) || vSale < 0) {
          errors.push(`Variant #${idx + 1} sale price must be a valid number.`);
        } else if (vSale >= vPrice) {
          errors.push(`Variant #${idx + 1} sale price must be lower than its regular variant price.`);
        }
      }
    });

    // 6. Third-party validation
    if (isThirdParty) {
      const cleanBrand = (formData.brand || '').trim();
      const brandKey = cleanBrand.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!cleanBrand) {
        errors.push('Brand is required for third-party products.');
      } else if (brandKey === 'rknutrition') {
        errors.push('Third-party products cannot use "RK Nutrition" as the brand.');
      }
      const hasVars = Array.isArray(formData.variants) && formData.variants.length > 0;
      if (hasVars) {
        formData.variants.forEach((v, idx) => {
          if (v && (v.stock === '' || v.stock === null || v.stock === undefined || Number.isNaN(Number(v.stock)) || Number(v.stock) < 0)) {
            errors.push(`Explicit non-negative stock is required for variant #${idx + 1}.`);
          }
        });
      } else if (formData.stock === '' || formData.stock === null || formData.stock === undefined || Number.isNaN(Number(formData.stock)) || Number(formData.stock) < 0) {
        errors.push('Explicit non-negative stock is required for third-party products.');
      }
    }

    const hasAnyVariants = Array.isArray(formData.variants) && formData.variants.length > 0;
    if (hasAnyVariants) {
      formData.variants.forEach((v, idx) => {
        if (!v || v.mrp === '' || v.mrp === null || v.mrp === undefined) return;
        const vMrp = Number(v.mrp);
        const vPrice = v.price !== '' && v.price !== undefined && v.price !== null ? Number(v.price) : numericPrice;
        if (Number.isNaN(vMrp) || vMrp <= 0) {
          errors.push(`Variant #${idx + 1} MRP must be a valid positive number.`);
        } else if (vPrice > vMrp) {
          errors.push(`Variant #${idx + 1} selling price (₹${vPrice}) cannot exceed its MRP (₹${vMrp}).`);
        } else if (v.salePrice !== '' && v.salePrice !== null && v.salePrice !== undefined && Number(v.salePrice) > vMrp) {
          errors.push(`Variant #${idx + 1} sale price (₹${v.salePrice}) cannot exceed its MRP (₹${vMrp}).`);
        }
      });
    } else if (formData.mrp !== '' && formData.mrp !== null && formData.mrp !== undefined) {
      const numericMrp = Number(formData.mrp);
      if (Number.isNaN(numericMrp) || numericMrp <= 0) {
        errors.push('MRP must be a valid positive number.');
      } else if (numericPrice > numericMrp) {
        errors.push(`Selling price (₹${numericPrice}) cannot exceed MRP (₹${numericMrp}).`);
      }
    }

    // 7. Return policy length safeguard
    const cleanPolicyDetails = String(formData.returnPolicy?.additionalDetails || '').trim();
    if (cleanPolicyDetails.length > 1000) {
      errors.push('Additional Policy Details must not exceed 1000 characters.');
    }

    if (errors.length > 0) {
      setValidationErrors(errors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setIsSubmitting(true);

    // Sanitize variants before sending to server
    const cleanVariants = (formData.variants || [])
      .filter((v) => v && (v.name || v.flavour || v.size || v.sku || v.price))
      .map((v, i) => {
        const flavour = v.flavour?.trim() || '';
        const size = v.size?.trim() || '';
        const name = (flavour || size)
          ? formatVariantLabel({ flavour, size, name: v.name }, `Option ${i + 1}`)
          : (v.name?.trim() || `Option ${i + 1}`);
        const autoSku = `${cleanSku}-V${i + 1}`;
        return {
          ...v,
          id: v.id || `var-${Date.now()}-${i + 1}`,
          name,
          flavour,
          size,
          sku: v.sku?.trim() ? v.sku.trim().toUpperCase() : autoSku,
          price: v.price !== '' && !isNaN(Number(v.price)) ? Number(v.price) : numericPrice,
          salePrice: v.salePrice !== '' && v.salePrice !== null && !isNaN(Number(v.salePrice)) ? Number(v.salePrice) : null,
          mrp: v.mrp !== '' && v.mrp !== null && v.mrp !== undefined && !isNaN(Number(v.mrp)) ? Number(v.mrp) : null,
          netQuantity: (v.netQuantity || '').trim(),
          stock: v.stock !== '' && v.stock !== null && v.stock !== undefined && !isNaN(Number(v.stock)) ? Math.max(0, Math.floor(Number(v.stock))) : (isThirdParty ? 0 : 20)
        };
      });

    // Prepare payload
    const payload = {
      ...formData,
      productSource: isThirdParty ? 'third_party' : 'own',
      name: cleanName,
      brand: isThirdParty ? (formData.brand || '').trim() : ((formData.brand || '').trim() || 'RK Nutrition'),
      brandId: formData.brandId || '',
      mrp: formData.mrp !== '' && formData.mrp !== null && formData.mrp !== undefined ? Number(formData.mrp) : null,
      netQuantity: (formData.netQuantity || '').trim(),
      stock: formData.stock === '' || formData.stock === null || formData.stock === undefined ? 0 : Math.max(0, Math.floor(Number(formData.stock))),
      thirdPartyDetails: {
        ...EMPTY_THIRD_PARTY_DETAILS,
        ...(formData.thirdPartyDetails || {})
      },
      privateProcurement: {
        supplier: (formData.privateProcurement?.supplier || '').trim(),
        purchaseInvoiceRef: (formData.privateProcurement?.purchaseInvoiceRef || '').trim(),
        purchaseCost: formData.privateProcurement?.purchaseCost === '' || formData.privateProcurement?.purchaseCost === null || formData.privateProcurement?.purchaseCost === undefined
          ? null
          : Number(formData.privateProcurement.purchaseCost)
      },
      slug: cleanSlug,
      sku: cleanSku,
      price: numericPrice,
      salePrice: formData.salePrice !== '' ? Number(formData.salePrice) : null,
      shortDescription: formData.shortDescription.trim(),
      fullDescription: formData.fullDescription.trim(),
      description: formData.shortDescription.trim() || formData.fullDescription.trim(),
      variants: cleanVariants,
      returnPolicy: {
        returnAvailable: Boolean(formData.returnPolicy?.returnAvailable),
        refundAvailable: Boolean(formData.returnPolicy?.refundAvailable),
        replacementAvailable: Boolean(formData.returnPolicy?.replacementAvailable),
        additionalDetails: cleanPolicyDetails
      },
      // Additional Info block for backwards-compatibility with shop detail views
      additionalInfo: {
        productInfo: formData.fullDescription.trim() || formData.shortDescription.trim(),
        ingredients: formData.ingredients.trim(),
        nutrition: formData.nutritionFacts.trim(),
        usage: formData.usageInstructions.trim(),
        storage: formData.storageInstructions.trim(),
        faq: existingProduct?.additionalInfo?.faq || []
      }
    };

    let result;
    if (isEditMode) {
      result = await updateProduct(existingProduct.id, payload);
      if (result.success) {
        showToast(`Updated "${payload.name}" successfully.`, 'success');
        logActivity(`Updated product specifications for ${payload.name} (${payload.sku})`, 'products');
        navigate('/admin/products');
      } else {
        setValidationErrors([result.error || 'Failed to update product.']);
        setIsSubmitting(false);
      }
    } else {
      result = await addProduct(payload);
      if (result.success) {
        showToast(`Added "${payload.name}" to catalog.`, 'success');
        logActivity(`Created new product: ${payload.name} (${payload.sku})`, 'products');
        navigate('/admin/products');
      } else {
        setValidationErrors([result.error || 'Failed to create product.']);
        setIsSubmitting(false);
      }
    }
  };

  if (isEditMode && !existingProduct) {
    return (
      <div className="py-16 text-center space-y-4">
        <h2 className="font-heading text-2xl uppercase font-bold text-[#F5F4F2]">
          Product Not Found
        </h2>
        <p className="text-xs text-[#8C8C8C]">
          The product record ID "{id}" could not be retrieved from local storage.
        </p>
        <Link
          to="/admin/products"
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#E11D2E] text-xs font-heading font-bold uppercase tracking-wider text-[#F5F4F2]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#242424] gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/products"
            className="p-2 bg-[#181818] hover:bg-[#202020] border border-[#2A2A2A] text-[#8C8C8C] hover:text-[#F5F4F2] transition-colors"
            title="Back to Products"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[#E11D2E]">
              <span>{isEditMode ? 'Edit Mode' : 'New Creation'}</span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl uppercase font-black text-[#F5F4F2] tracking-tight mt-0.5">
              {isEditMode ? `Edit: ${existingProduct?.name}` : 'Add New Product'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/admin/products"
            className="px-4 py-2 bg-[#1C1C1C] hover:bg-[#242424] border border-[#2E2E2E] text-xs font-heading font-semibold uppercase tracking-wider text-[#A0A0A0] transition-colors"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2 bg-[#E11D2E] hover:bg-[#AC1721] text-xs font-heading font-bold uppercase tracking-wider text-[#F5F4F2] transition-colors shadow-lg shadow-[#E11D2E]/20 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saving...' : isEditMode ? 'Update Product' : formData.status === 'draft' ? 'Save Draft' : 'Publish Product'}</span>
          </button>
        </div>
      </div>

      {/* Validation Error Banner */}
      {validationErrors.length > 0 && (
        <div className="p-4 bg-[#E11D2E]/10 border border-[#E11D2E]/50 text-xs text-[#F5F4F2] space-y-1">
          <div className="flex items-center gap-2 font-mono font-bold text-[#E11D2E] uppercase">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Please resolve the following before saving:</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 font-mono text-[11px] text-[#F5F4F2]/90">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Main 2-Column Form Layout */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column (8 cols): Primary Details & Formulation Data */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* Section 1: Basic Information */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-5">
            <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider pb-3 border-b border-[#242424]">
              1. Basic Information
            </h2>

            {/* Product Source Selector */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Product Source <span className="text-[#E11D2E]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSourceChange('own')}
                  className={`py-2.5 px-3 text-xs font-heading font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                    !isThirdParty
                      ? 'bg-[#E11D2E]/15 border-[#E11D2E] text-[#F5F4F2]'
                      : 'bg-[#181818] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                  }`}
                >
                  Own Product (RK Nutrition)
                </button>
                <button
                  type="button"
                  onClick={() => handleSourceChange('third_party')}
                  className={`py-2.5 px-3 text-xs font-heading font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                    isThirdParty
                      ? 'bg-[#E11D2E]/15 border-[#E11D2E] text-[#F5F4F2]'
                      : 'bg-[#181818] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                  }`}
                >
                  Third-Party Brand
                </button>
              </div>
              {isThirdParty && (
                <p className="text-[11px] font-mono text-[#EAB308] mt-1.5">
                  Third-party products start as Draft, require explicit stock, and cannot be published until all required compliance fields are filled.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Product Name <span className="text-[#E11D2E]">*</span>
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={handleNameChange}
                placeholder={isThirdParty ? 'e.g. Optimum Nutrition Gold Standard Whey' : 'e.g. RK Pure Whey Isolate'}
                required
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F4F2]"
              />
            </div>

            {/* Searchable Brand Dropdown with inline "Add new brand" */}
            <div className="relative">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0]">
                  Brand {isThirdParty && <span className="text-[#E11D2E]">*</span>}
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddBrandInline((v) => !v)}
                  className="text-[11px] font-mono uppercase text-[#E11D2E] hover:underline cursor-pointer"
                >
                  {showAddBrandInline ? 'Close' : '+ Add new brand'}
                </button>
              </div>

              <input
                type="text"
                value={isBrandDropdownOpen ? brandSearch : formData.brand}
                onFocus={() => {
                  setBrandSearch(formData.brand || '');
                  setIsBrandDropdownOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setBrandSearch(val);
                  setIsBrandDropdownOpen(true);
                  setFormData((prev) => ({ ...prev, brand: val, brandId: '' }));
                }}
                onBlur={() => setTimeout(() => setIsBrandDropdownOpen(false), 160)}
                placeholder={isThirdParty ? 'Search or select a brand...' : 'RK Nutrition'}
                maxLength={80}
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2.5 text-sm text-[#F5F4F2]"
              />

              {isBrandDropdownOpen && (
                <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-[#141414] border border-[#2E2E2E] shadow-2xl">
                  {filteredBrandOptions.length === 0 ? (
                    <div className="px-3 py-2 text-xs font-mono text-[#737373]">
                      No matching brand found. Use &quot;+ Add new brand&quot; above.
                    </div>
                  ) : (
                    filteredBrandOptions.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setFormData((prev) => ({ ...prev, brand: b.name, brandId: b.id }));
                          setBrandSearch(b.name);
                          setIsBrandDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-[#F5F4F2] hover:bg-[#222222] flex items-center justify-between cursor-pointer"
                      >
                        <span>{b.name}</span>
                        {b.isActive === false && (
                          <span className="text-[10px] font-mono text-[#8C8C8C] uppercase">Inactive</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}

              {showAddBrandInline && (
                <div className="mt-2 p-3 bg-[#101010] border border-[#2E2E2E] flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    placeholder="New brand name..."
                    className="flex-1 bg-[#181818] border border-[#2E2E2E] px-3 py-1.5 text-xs text-[#F5F4F2] focus:outline-none focus:border-[#E11D2E]"
                  />
                  <button
                    type="button"
                    disabled={isCreatingBrand}
                    onClick={handleCreateInlineBrand}
                    className="px-4 py-1.5 bg-[#E11D2E] hover:bg-[#c81827] text-white text-xs font-mono uppercase font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {isCreatingBrand ? 'Adding...' : 'Create'}
                  </button>
                </div>
              )}

              <span className="text-[10px] font-mono text-[#666666] mt-1 block">
                {isThirdParty
                  ? 'Mandatory. Cannot be RK Nutrition.'
                  : 'Defaults to RK Nutrition if left blank.'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Product Slug / URL Key <span className="text-[#E11D2E]">*</span>
                </label>
                <input
                  type="text"
                  value={formData.slug}
                  onChange={handleSlugChange}
                  placeholder="e.g. rk-pure-whey-isolate"
                  required
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                />
                <span className="text-[10px] font-mono text-[#666666] mt-1 block">
                  Route destination: /product/{formData.slug || 'slug'}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0]">
                    SKU / Master Code <span className="text-[#E11D2E]">*</span>
                  </label>
                  <span className={`text-[10px] font-mono px-2 py-0.5 uppercase tracking-wider font-bold border ${
                    isEditMode 
                      ? 'text-[#8C8C8C] bg-[#1C1C1C] border-[#333333]' 
                      : 'text-[#4CAF50] bg-[#4CAF50]/10 border-[#4CAF50]/30'
                  }`}>
                    {isEditMode ? 'Preserved (Locked)' : (isLoadingSku ? 'Generating...' : 'Auto-Generated')}
                  </span>
                </div>
                <input
                  type="text"
                  value={formData.sku}
                  readOnly
                  placeholder="Auto-generating SKU..."
                  className="w-full bg-[#141414] border border-[#262626] cursor-not-allowed px-3.5 py-2 text-xs font-mono text-[#F5F4F2] select-none focus:outline-none"
                />
                <span className="text-[10px] font-mono text-[#666666] mt-1 block">
                  {isEditMode 
                    ? 'Existing product SKU is preserved and locked on edit.' 
                    : `Automatically generated: ${isThirdParty ? 'TP' : 'RK'}-[CATEGORY]-[SEQ]. Updates when category changes.`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Category Assignment <span className="text-[#E11D2E]">*</span>
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-sm text-[#F5F4F2]"
                >
                  {categoryOptions.map((c) => (
                    <option key={c.id || c.slug} value={c.slug || c.id}>
                      {c.name} {c.isInactiveOrLegacy ? (c.isActive === false ? '(Inactive)' : '(Legacy)') : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                    Original Price (₹) <span className="text-[#E11D2E]">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.price}
                    onChange={(e) => handleMasterPriceChange(e.target.value)}
                    placeholder="3499"
                    required
                    className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-sm font-mono text-[#F5F4F2]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0]">
                      Sale Price (₹)
                    </label>
                    {formData.price && formData.salePrice && Number(formData.price) > Number(formData.salePrice) && (
                      <span className="text-[10px] font-mono text-[#4CAF50] font-bold">
                        {Math.round(((Number(formData.price) - Number(formData.salePrice)) / Number(formData.price)) * 100)}% OFF
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.salePrice}
                    onChange={(e) => handleMasterSalePriceChange(e.target.value)}
                    placeholder="3199"
                    className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-sm font-mono text-[#F5F4F2]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Short Overview Description
              </label>
              <textarea
                rows={2}
                value={formData.shortDescription}
                onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })}
                placeholder="Brief summary displayed on catalog cards and previews..."
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-sm text-[#F5F4F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Full Formulation Description
              </label>
              <textarea
                rows={4}
                value={formData.fullDescription}
                onChange={(e) => setFormData({ ...formData, fullDescription: e.target.value })}
                placeholder="Comprehensive technical breakdown of formulation, athletic targets, and recovery characteristics..."
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-sm text-[#F5F4F2]"
              />
            </div>
          </div>

          {/* Section 2: Product Media */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#242424]">
              <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider">
                2. Product Media & Assets
              </h2>
              <span className="text-[10px] font-mono text-[#8C8C8C]">
                {formData.images.length} Image{formData.images.length === 1 ? '' : 's'} Configured
              </span>
            </div>

            {/* Main Primary Image */}
            <div className="p-4 bg-[#181818] border border-[#282828] space-y-3">
              <span className="text-xs font-heading uppercase font-bold text-[#F5F4F2] block">
                Primary Product Packaging / Visual
              </span>

              {formData.images.length > 0 ? (
                <div className="flex items-center gap-4">
                  <div className="w-24 h-24 bg-[#0E0E0E] border border-[#333333] flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src={formData.images[0]}
                      alt="Primary Product"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-mono text-[#4CAF50] flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>Primary image attached</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => mainImageInputRef.current?.click()}
                        className="px-3 py-1.5 bg-[#222222] hover:bg-[#2A2A2A] text-xs font-heading uppercase text-[#F5F4F2]"
                      >
                        Replace Image
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImageAt(0)}
                        className="px-3 py-1.5 bg-[#222222] hover:bg-[#E11D2E]/20 text-xs font-heading uppercase text-[#E11D2E]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div 
                  onClick={() => !isUploadingImage && mainImageInputRef.current?.click()}
                  className={`p-6 border-2 border-dashed transition-colors flex flex-col items-center justify-center cursor-pointer text-center bg-[#141414] ${
                    isUploadingImage ? 'border-[#E11D2E] opacity-75' : 'border-[#333333] hover:border-[#E11D2E]'
                  }`}
                >
                  <Upload className={`w-6 h-6 mb-2 ${isUploadingImage ? 'animate-bounce text-[#E11D2E]' : 'text-[#777777]'}`} />
                  <span className="text-xs font-heading uppercase font-semibold text-[#F5F4F2]">
                    {isUploadingImage ? 'Uploading image to storage...' : 'Upload Primary Product Image'}
                  </span>
                  <span className="text-[10px] font-mono text-[#666666] mt-0.5">
                    JPG, PNG, or WEBP • Max 5MB
                  </span>
                </div>
              )}

              <input
                ref={mainImageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleMainImageSelect}
                className="hidden"
              />
            </div>

            {/* Additional Image Gallery */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading uppercase font-bold text-[#A0A0A0]">
                  Additional Gallery Images
                </span>
                <button
                  type="button"
                  onClick={() => galleryImageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C1C1C] hover:bg-[#252525] border border-[#2D2D2D] text-xs font-mono text-[#F5F4F2]"
                >
                  <Plus className="w-3 h-3 text-[#E11D2E]" />
                  <span>Add Gallery Image</span>
                </button>
                <input
                  ref={galleryImageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleGalleryImageSelect}
                  className="hidden"
                />
              </div>

              {formData.images.length > 1 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {formData.images.slice(1).map((imgUrl, idx) => (
                    <div 
                      key={idx}
                      className="relative h-24 bg-[#0E0E0E] border border-[#2B2B2B] flex items-center justify-center p-2 group"
                    >
                      <img
                        src={imgUrl}
                        alt={`Gallery ${idx + 1}`}
                        className="max-h-full max-w-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => removeImageAt(idx + 1)}
                        className="absolute top-1 right-1 p-1 bg-black/80 text-[#E11D2E] hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 bg-[#181818] border border-[#242424] text-[11px] font-mono text-[#666666]">
                  No additional gallery images attached. Primary visual will be used across all catalogue views.
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Product Variants */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#242424]">
              <div>
                <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider">
                  3. Product Variants & Sizes
                </h2>
                <p className="text-xs text-[#8C8C8C] font-body mt-0.5">
                  Configure specific flavours, tub sizes, or package weights.
                </p>
              </div>

              <button
                type="button"
                onClick={addVariant}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1C1C] hover:bg-[#252525] border border-[#2D2D2D] hover:border-[#E11D2E]/60 text-xs font-heading font-semibold uppercase tracking-wider text-[#F5F4F2] transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#E11D2E]" />
                <span>Add Variant</span>
              </button>
            </div>

            {formData.variants.length === 0 ? (
              <div className="p-4 bg-[#181818] border border-[#242424] text-xs font-mono text-[#777777] text-center">
                No variants configured. Product will be listed under the master price and SKU.
              </div>
            ) : (
              <div className="space-y-3">
                {formData.variants.map((v, vIdx) => (
                  <div key={v.id || vIdx} className="p-4 bg-[#181818] border border-[#2A2A2A] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-[#E11D2E]">
                        VARIANT #{vIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeVariant(vIdx)}
                        className="text-xs font-mono text-[#8C8C8C] hover:text-[#E11D2E] flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Size / Weight / Servings
                        </label>
                        <input
                          type="text"
                          value={v.size !== undefined && v.size !== '' ? v.size : (v.flavour ? '' : (v.name || ''))}
                          onChange={(e) => {
                            const nextSize = e.target.value;
                            updateVariant(vIdx, 'size', nextSize);
                            updateVariant(vIdx, 'name', formatVariantLabel({ flavour: v.flavour, size: nextSize }, nextSize));
                          }}
                          placeholder="e.g. 1 kg or 30 Servings"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs text-[#F5F4F2]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Flavour (Optional)
                        </label>
                        <input
                          type="text"
                          value={v.flavour || ''}
                          onChange={(e) => {
                            const nextFlavour = e.target.value;
                            updateVariant(vIdx, 'flavour', nextFlavour);
                            updateVariant(vIdx, 'name', formatVariantLabel({ flavour: nextFlavour, size: v.size || (!v.flavour ? v.name : '') }, nextFlavour));
                          }}
                          placeholder="e.g. Double Rich Chocolate"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs text-[#F5F4F2]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Variant SKU
                        </label>
                        <input
                          type="text"
                          value={v.sku || ''}
                          onChange={(e) => updateVariant(vIdx, 'sku', e.target.value.toUpperCase())}
                          placeholder="e.g. RK-PRO-1KG"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Variant Price (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={v.price ?? ''}
                          onChange={(e) => updateVariant(vIdx, 'price', e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Variant Sale Price (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={v.salePrice ?? ''}
                          onChange={(e) => updateVariant(vIdx, 'salePrice', e.target.value === '' ? null : Number(e.target.value))}
                          placeholder="Optional"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Variant MRP (₹) {isThirdParty && <span className="text-[#E11D2E]">*</span>}
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={v.mrp ?? ''}
                          onChange={(e) => updateVariant(vIdx, 'mrp', e.target.value === '' ? '' : Number(e.target.value))}
                          placeholder="MRP"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Net Quantity {isThirdParty && <span className="text-[#E11D2E]">*</span>}
                        </label>
                        <input
                          type="text"
                          value={v.netQuantity || ''}
                          onChange={(e) => updateVariant(vIdx, 'netQuantity', e.target.value)}
                          placeholder="e.g. 907 g"
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#8C8C8C] mb-1">
                          Stock {isThirdParty && <span className="text-[#E11D2E]">*</span>}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={v.stock ?? ''}
                          onChange={(e) => updateVariant(vIdx, 'stock', e.target.value === '' ? '' : Number(e.target.value))}
                          placeholder={isThirdParty ? 'Enter qty' : '20'}
                          className="w-full bg-[#141414] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 4: Verified Formulation & Nutrition Details */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
            <div className="pb-3 border-b border-[#242424]">
              <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider">
                4. Verified Formulation & Nutritional Data
              </h2>
              <p className="text-xs text-[#8C8C8C] font-body mt-0.5">
                Accurate, transparent details for athlete nutrition facts. (Do not invent unverified claims).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Serving Information
                </label>
                <input
                  type="text"
                  value={formData.servingInfo}
                  onChange={(e) => setFormData({ ...formData, servingInfo: e.target.value })}
                  placeholder="e.g. Serving Size: 30g | Servings: 33"
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Allergen Information
                </label>
                <input
                  type="text"
                  value={formData.allergenInfo}
                  onChange={(e) => setFormData({ ...formData, allergenInfo: e.target.value })}
                  placeholder="e.g. Contains Milk (Whey). Soy-free."
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Ingredients List
              </label>
              <textarea
                rows={2}
                value={formData.ingredients}
                onChange={(e) => setFormData({ ...formData, ingredients: e.target.value })}
                placeholder="Full verified ingredient disclosure..."
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Macro & Nutrition Facts Breakdown
              </label>
              <textarea
                rows={2}
                value={formData.nutritionFacts}
                onChange={(e) => setFormData({ ...formData, nutritionFacts: e.target.value })}
                placeholder="e.g. Protein: 27g | Carbohydrates: 0.8g | Fat: 0.3g | BCAA: 6.2g"
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Usage Instructions
                </label>
                <textarea
                  rows={2}
                  value={formData.usageInstructions}
                  onChange={(e) => setFormData({ ...formData, usageInstructions: e.target.value })}
                  placeholder="Directions for preparation and timing..."
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                  Storage & Handling
                </label>
                <textarea
                  rows={2}
                  value={formData.storageInstructions}
                  onChange={(e) => setFormData({ ...formData, storageInstructions: e.target.value })}
                  placeholder="Temperature and moisture instructions..."
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
                />
              </div>
            </div>
          </div>

          {/* Section 5: Return & Replacement Policy */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#242424]">
              <div>
                <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#E11D2E]" />
                  <span>5. Return &amp; Replacement Policy</span>
                </h2>
                <p className="text-xs text-[#8C8C8C] font-body mt-0.5">
                  Configure independent return, refund, and replacement eligibility for this product.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  key: 'returnAvailable',
                  label: 'Return Available',
                  desc: 'Customer can request a product return'
                },
                {
                  key: 'refundAvailable',
                  label: 'Refund Available',
                  desc: 'Monetary refund eligible for valid claims'
                },
                {
                  key: 'replacementAvailable',
                  label: 'Replacement Available',
                  desc: 'Unit swap/replacement eligible'
                }
              ].map((ctrl) => {
                const isYes = Boolean(formData.returnPolicy?.[ctrl.key]);
                return (
                  <div key={ctrl.key} className="p-3.5 bg-[#181818] border border-[#282828] space-y-2.5">
                    <div>
                      <span className="block text-xs font-mono uppercase tracking-wider text-[#F5F4F2] font-semibold">
                        {ctrl.label}
                      </span>
                      <span className="text-[10px] font-body text-[#777777] block mt-0.5">
                        {ctrl.desc}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={isYes}
                        onClick={() => updateReturnPolicyField(ctrl.key, true)}
                        className={`py-1.5 px-3 text-xs font-heading font-bold uppercase tracking-wider transition-colors border cursor-pointer ${
                          isYes
                            ? 'bg-[#4CAF50]/15 border-[#4CAF50] text-[#4CAF50]'
                            : 'bg-[#141414] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        aria-pressed={!isYes}
                        onClick={() => updateReturnPolicyField(ctrl.key, false)}
                        className={`py-1.5 px-3 text-xs font-heading font-bold uppercase tracking-wider transition-colors border cursor-pointer ${
                          !isYes
                            ? 'bg-[#E11D2E]/15 border-[#E11D2E] text-[#E11D2E]'
                            : 'bg-[#141414] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                        }`}
                      >
                        No
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="additional-policy-details"
                  className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0]"
                >
                  Additional Policy Details (Optional)
                </label>
                <span className="text-[10px] font-mono text-[#666666]">
                  {(formData.returnPolicy?.additionalDetails || '').length} / 1000
                </span>
              </div>
              <textarea
                id="additional-policy-details"
                rows={3}
                maxLength={1000}
                value={formData.returnPolicy?.additionalDetails || ''}
                onChange={(e) => updateReturnPolicyField('additionalDetails', e.target.value)}
                placeholder="Optional: specify reporting windows (e.g., within 48 hours of delivery), unboxing video requirement, intact seal condition, or special instructions..."
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
              />
              <p className="text-[10px] font-mono text-[#777777] mt-1.5 leading-relaxed">
                Note: Setting “No” disables the voluntary facility only and does not override statutory remedies for damaged, defective, or incorrect items under applicable consumer protection laws.
              </p>
            </div>
          </div>

          {/* Section 6: Third-Party Compliance & Private Procurement */}
          {isThirdParty && (
            <>
              <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
                <div className="pb-3 border-b border-[#242424]">
                  <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider">
                    6. Third-Party Label &amp; Compliance Details (Public)
                  </h2>
                  <p className="text-xs text-[#8C8C8C] font-body mt-0.5">
                    Displayed on the product page. Drafts can be saved with missing values, but all fields are required before publishing.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      MRP (₹) <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={formData.mrp}
                      onChange={(e) => setFormData((prev) => ({ ...prev, mrp: e.target.value }))}
                      placeholder="Maximum Retail Price"
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Net Quantity (Product Level)
                    </label>
                    <input
                      type="text"
                      value={formData.netQuantity}
                      onChange={(e) => setFormData((prev) => ({ ...prev, netQuantity: e.target.value }))}
                      placeholder="e.g. 1 kg (if no variants)"
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Manufacturer Name <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.thirdPartyDetails.manufacturerName}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, manufacturerName: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Country of Origin <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.thirdPartyDetails.countryOfOrigin}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, countryOfOrigin: e.target.value } }))}
                      placeholder="e.g. India"
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                    Manufacturer Address <span className="text-[#E11D2E]">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={formData.thirdPartyDetails.manufacturerAddress}
                    onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, manufacturerAddress: e.target.value } }))}
                    className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none p-3 text-xs text-[#F5F4F2]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Packer / Importer <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.thirdPartyDetails.packerOrImporter}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, packerOrImporter: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Manufacturer FSSAI Licence No. <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.thirdPartyDetails.manufacturerFssai}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, manufacturerFssai: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Batch Number <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.thirdPartyDetails.batchNumber}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, batchNumber: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Best Before / Expiry Date <span className="text-[#E11D2E]">*</span>
                    </label>
                    <input
                      type="date"
                      value={formData.thirdPartyDetails.bestBeforeOrExpiry}
                      onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, bestBeforeOrExpiry: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                    Consumer Care Contact <span className="text-[#E11D2E]">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.thirdPartyDetails.consumerCareContact}
                    onChange={(e) => setFormData((prev) => ({ ...prev, thirdPartyDetails: { ...prev.thirdPartyDetails, consumerCareContact: e.target.value } }))}
                    placeholder="Phone / email / address from product label"
                    className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                  />
                </div>
              </div>

              <div className="bg-[#121212] border border-[#2E2E2E] p-6 space-y-4">
                <div className="pb-3 border-b border-[#242424]">
                  <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider">
                    7. Private Procurement Details (Admin Only)
                  </h2>
                  <p className="text-xs text-[#8C8C8C] font-body mt-0.5">
                    Strictly confidential. Never exposed in any public API response or storefront page.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Supplier
                    </label>
                    <input
                      type="text"
                      value={formData.privateProcurement.supplier}
                      onChange={(e) => setFormData((prev) => ({ ...prev, privateProcurement: { ...prev.privateProcurement, supplier: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Purchase Invoice Ref
                    </label>
                    <input
                      type="text"
                      value={formData.privateProcurement.purchaseInvoiceRef}
                      onChange={(e) => setFormData((prev) => ({ ...prev, privateProcurement: { ...prev.privateProcurement, purchaseInvoiceRef: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1.5">
                      Purchase Cost (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.privateProcurement.purchaseCost}
                      onChange={(e) => setFormData((prev) => ({ ...prev, privateProcurement: { ...prev.privateProcurement, purchaseCost: e.target.value } }))}
                      className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#F5F4F2]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Column (4 cols): Settings, Status, Visibility & Actions */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Status & Featured Settings */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-5">
            <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider pb-3 border-b border-[#242424]">
              Publishing & Visibility
            </h2>

            {/* Publication Status (Draft vs Published) */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Publication Status
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, status: 'published' })}
                  className={`py-2 px-3 text-xs font-heading font-bold uppercase tracking-wider transition-colors border ${
                    formData.status === 'published'
                      ? 'bg-[#4CAF50]/15 border-[#4CAF50] text-[#4CAF50]'
                      : 'bg-[#181818] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                  }`}
                >
                  Published
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, status: 'draft' })}
                  className={`py-2 px-3 text-xs font-heading font-bold uppercase tracking-wider transition-colors border ${
                    formData.status === 'draft'
                      ? 'bg-[#EAB308]/15 border-[#EAB308] text-[#EAB308]'
                      : 'bg-[#181818] border-[#2E2E2E] text-[#8C8C8C] hover:text-[#F5F4F2]'
                  }`}
                >
                  Draft
                </button>
              </div>
              <p className="text-[10px] font-mono text-[#666666] mt-1.5">
                {formData.status === 'published'
                  ? 'Active in catalog and category listings.'
                  : 'Hidden from public store. Only admins can see it.'}
              </p>
            </div>

            {/* Featured Product Toggle */}
            <div 
              onClick={() => setFormData({ ...formData, featured: !formData.featured })}
              className="flex items-center justify-between p-3.5 bg-[#181818] border border-[#262626] hover:border-[#383838] transition-colors cursor-pointer select-none"
            >
              <div>
                <div className="font-heading text-xs uppercase font-bold text-[#F5F4F2] flex items-center gap-1.5">
                  <Star className={`w-3.5 h-3.5 ${formData.featured ? 'fill-[#E11D2E] text-[#E11D2E]' : 'text-[#666666]'}`} />
                  <span>Featured Product</span>
                </div>
                <div className="text-[10px] text-[#777777] font-mono mt-0.5">
                  Showcase on homepage
                </div>
              </div>

              <div className={`w-9 h-5 rounded-full flex items-center p-0.5 transition-colors ${
                formData.featured ? 'bg-[#E11D2E]' : 'bg-[#2E2E2E]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  formData.featured ? 'translate-x-4' : 'translate-x-0'
                }`} />
              </div>
            </div>

            {/* Inventory / Availability */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Inventory / Production Phase
              </label>
              <select
                value={formData.availability}
                onChange={(e) => setFormData({ ...formData, availability: e.target.value })}
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-2 text-xs text-[#F5F4F2]"
              >
                {AVAILABILITY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Promotional Badge / Tag */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-2">
                Promotional Badge
              </label>
              <input
                type="text"
                value={formData.badge}
                onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                placeholder="e.g. Best Seller, New Launch, 100% Pure"
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-2 text-xs text-[#F5F4F2]"
              />
            </div>
          </div>

          {/* Stock, Shipping & Payment Rules */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
            <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider pb-3 border-b border-[#242424]">
              Inventory & Payment Rules
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                  Stock Units {isThirdParty && <span className="text-[#E11D2E]">*</span>}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={formData.stock}
                  placeholder={isThirdParty ? 'Enter stock' : '40'}
                  onChange={(e) => setFormData({
                    ...formData,
                    stock: e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0)
                  })}
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                  Low Stock Alert
                </label>
                <input
                  type="number"
                  min="1"
                  value={formData.lowStockThreshold}
                  onChange={(e) => setFormData({ ...formData, lowStockThreshold: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                Shipping Weight (Kg)
              </label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={formData.shippingWeightKg}
                onChange={(e) => setFormData({ ...formData, shippingWeightKg: parseFloat(e.target.value) || 1.0 })}
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs font-mono text-[#F5F4F2]"
              />
              <span className="text-[10px] font-mono text-[#666666] mt-0.5 block">Used for package weight and logistics calculations</span>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                Checkout Payment Rule
              </label>
              <select
                value={formData.paymentRule}
                onChange={(e) => setFormData({ ...formData, paymentRule: e.target.value })}
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-2 text-xs text-[#F5F4F2]"
              >
                <option value="ALL">ALL — Prepaid & Cash On Delivery Allowed</option>
                <option value="PREPAID_ONLY">PREPAID ONLY — Disables COD for this & mixed cart</option>
                <option value="COD_DISABLED">COD DISABLED — Prepaid Only</option>
                <option value="COD_ONLY">COD ONLY — Cash On Delivery Only</option>
              </select>
              <span className="text-[10px] font-mono text-[#8C8C8C] mt-1 block">
                {formData.paymentRule === 'PREPAID_ONLY' || formData.paymentRule === 'COD_DISABLED'
                  ? '⚠️ When added to any customer cart, Cash on Delivery will be blocked at checkout.'
                  : 'Eligible for all enabled payment methods.'}
              </span>
            </div>
          </div>

          {/* SEO & Search Engine Preview */}
          <div className="bg-[#141414] border border-[#242424] p-6 space-y-4">
            <h2 className="font-heading text-sm uppercase font-bold text-[#F5F4F2] tracking-wider pb-3 border-b border-[#242424]">
              Search Engine (SEO) Preview
            </h2>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                SEO Title
              </label>
              <input
                type="text"
                value={formData.seoTitle}
                onChange={(e) => setFormData({ ...formData, seoTitle: e.target.value })}
                placeholder="defaults to product name"
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] px-3 py-1.5 text-xs text-[#F5F4F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#A0A0A0] mb-1">
                SEO Meta Description
              </label>
              <textarea
                rows={2}
                value={formData.seoDescription}
                onChange={(e) => setFormData({ ...formData, seoDescription: e.target.value })}
                placeholder="defaults to short description"
                className="w-full bg-[#181818] border border-[#2E2E2E] focus:border-[#E11D2E] p-2 text-xs text-[#F5F4F2]"
              />
            </div>

            {/* Snippet Preview */}
            <div className="p-3 bg-[#0E0E0E] border border-[#262626] text-[11px] font-mono space-y-1">
              <span className="text-[#4CAF50] block truncate">
                https://www.rknutritions.com/product/{formData.slug || 'slug'}
              </span>
              <span className="text-[#3B82F6] font-semibold block truncate">
                {formData.seoTitle || formData.name || 'Product Title'}
              </span>
              <p className="text-[#8C8C8C] text-[10px] line-clamp-2">
                {formData.seoDescription || formData.shortDescription || 'Verified athletic supplement from RK Nutrition.'}
              </p>
            </div>
          </div>

          {/* Save Action Box */}
          <div className="p-4 bg-[#141414] border border-[#242424] space-y-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-[#E11D2E] hover:bg-[#AC1721] text-[#F5F4F2] font-heading uppercase text-xs font-bold tracking-widest transition-colors flex items-center justify-center gap-2 shadow-lg shadow-[#E11D2E]/20 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving...' : isEditMode ? 'Update Product' : formData.status === 'draft' ? 'Save Draft' : 'Publish Product'}</span>
            </button>

            <Link
              to="/admin/products"
              className="w-full py-2 bg-[#1C1C1C] hover:bg-[#252525] border border-[#2E2E2E] text-xs font-heading font-semibold uppercase tracking-wider text-[#A0A0A0] text-center block transition-colors"
            >
              Discard & Return
            </Link>
          </div>
        </div>
      </form>
    </div>
  );
}
