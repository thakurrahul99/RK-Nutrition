import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Tag,
  Plus,
  Search,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  EyeOff,
  Eye,
  AlertTriangle,
  Package
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useContent } from '../../context/ContentContext';

export default function AdminBrandsPage() {
  const { showToast } = useContent();

  const [brands, setBrands] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [brandToDelete, setBrandToDelete] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    logo: '',
    isActive: true
  });

  const fetchBrands = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiRequest('/brands');
      if (res.success && Array.isArray(res.brands)) {
        setBrands(res.brands);
      } else {
        showToast(res.error || 'Failed to load brands.', 'error');
      }
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchBrands();
  }, [fetchBrands]);

  const filteredBrands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter(
      (b) =>
        b.name?.toLowerCase().includes(q) ||
        b.slug?.toLowerCase().includes(q)
    );
  }, [brands, searchQuery]);

  const openCreateModal = () => {
    setEditingBrand(null);
    setFormData({ name: '', logo: '', isActive: true });
    setIsModalOpen(true);
  };

  const openEditModal = (brand) => {
    setEditingBrand(brand);
    setFormData({
      name: brand.name || '',
      logo: brand.logo || '',
      isActive: brand.isActive !== false
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const cleanName = formData.name.trim();
    if (!cleanName) {
      showToast('Brand name is required.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (editingBrand) {
        const res = await apiRequest(`/brands/${editingBrand.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: cleanName,
            logo: formData.logo.trim(),
            isActive: Boolean(formData.isActive)
          })
        });
        if (!res.success) {
          showToast(res.error || 'Failed to update brand.', 'error');
          return;
        }
        const extra = res.updatedProductsCount > 0
          ? ` Updated ${res.updatedProductsCount} linked product(s).`
          : '';
        showToast(`Brand "${res.brand.name}" updated.${extra}`, 'success');
      } else {
        const res = await apiRequest('/brands', {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            logo: formData.logo.trim(),
            isActive: Boolean(formData.isActive)
          })
        });
        if (!res.success) {
          showToast(res.error || 'Failed to create brand.', 'error');
          return;
        }
        showToast(`Brand "${res.brand.name}" created.`, 'success');
      }
      setIsModalOpen(false);
      await fetchBrands();
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (brand) => {
    const nextActive = brand.isActive === false;
    const res = await apiRequest(`/brands/${brand.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: nextActive })
    });
    if (!res.success) {
      showToast(res.error || 'Failed to update brand status.', 'error');
      return;
    }
    showToast(
      nextActive
        ? `"${brand.name}" activated and visible on storefront.`
        : `"${brand.name}" deactivated. Its third-party products are now hidden from the public storefront.`,
      'success'
    );
    await fetchBrands();
  };

  const handleConfirmDelete = async () => {
    if (!brandToDelete) return;
    const res = await apiRequest(`/brands/${brandToDelete.id}`, { method: 'DELETE' });
    if (!res.success) {
      showToast(res.error || 'Cannot delete brand.', 'error');
      setBrandToDelete(null);
      return;
    }
    showToast(`Deleted brand "${brandToDelete.name}".`, 'success');
    setBrandToDelete(null);
    await fetchBrands();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#242424] pb-5">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#E11D2E] font-bold">
            Store Management
          </span>
          <h1 className="font-heading text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#F5F4F2]">
            Brands
          </h1>
          <p className="text-xs font-body text-[#8C8C8C] mt-1">
            Manage store and third-party brands. Renaming a brand updates its linked products.
            Deactivating a brand hides its third-party products publicly and blocks assigning it to new third-party products.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#E11D2E] hover:bg-[#c81827] text-white font-heading text-xs uppercase tracking-widest font-bold transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Brand</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search brands by name or slug..."
          className="w-full pl-9 pr-3 py-2.5 bg-[#111111] border border-[#242424] text-sm text-[#F5F4F2] placeholder-[#666666] focus:outline-none focus:border-[#E11D2E]"
        />
      </div>

      {/* Table / Cards */}
      {isLoading ? (
        <div className="p-10 text-center bg-[#111111] border border-[#242424] text-xs font-mono uppercase tracking-widest text-[#8C8C8C]">
          Loading brands...
        </div>
      ) : filteredBrands.length === 0 ? (
        <div className="p-10 text-center bg-[#111111] border border-[#242424] space-y-2">
          <Tag className="w-6 h-6 text-[#666666] mx-auto" />
          <p className="text-sm font-body text-[#8C8C8C]">
            {searchQuery ? 'No brands match your search.' : 'No brands added yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredBrands.map((brand) => {
            const isActive = brand.isActive !== false;
            const hasProducts = Number(brand.productCount) > 0;
            return (
              <div
                key={brand.id}
                className="bg-[#111111] border border-[#242424] p-4 flex flex-col justify-between gap-4 hover:border-[#333333] transition-colors"
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 bg-[#1A1A1A] border border-[#2A2A2A] flex items-center justify-center shrink-0 overflow-hidden">
                    {brand.logo ? (
                      <img src={brand.logo} alt={brand.name} className="w-full h-full object-contain p-1" />
                    ) : (
                      <Tag className="w-5 h-5 text-[#666666]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-heading text-base uppercase font-bold text-[#F5F4F2] truncate">
                        {brand.name}
                      </h3>
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                          isActive
                            ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-400'
                            : 'bg-[#181818] border-[#333333] text-[#8C8C8C]'
                        }`}
                      >
                        {isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#737373] truncate mt-0.5">
                      slug: {brand.slug}
                    </p>
                    <p className="text-[11px] font-mono text-[#A3A3A3] mt-1 inline-flex items-center gap-1">
                      <Package className="w-3 h-3 text-[#8C8C8C]" />
                      <span>{brand.productCount || 0} product(s)</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#1E1E1E]">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(brand)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono uppercase bg-[#1A1A1A] hover:bg-[#242424] border border-[#2A2A2A] text-[#D4D4D4] transition-colors cursor-pointer"
                    title={isActive ? 'Deactivate brand' : 'Activate brand'}
                  >
                    {isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{isActive ? 'Deactivate' : 'Activate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(brand)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono uppercase bg-[#1A1A1A] hover:bg-[#242424] border border-[#2A2A2A] text-[#F5F4F2] transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrandToDelete(brand)}
                    disabled={hasProducts}
                    title={hasProducts ? 'Cannot delete a brand with linked products. Deactivate it instead.' : 'Delete brand'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono uppercase border transition-colors ${
                      hasProducts
                        ? 'bg-[#141414] border-[#222222] text-[#525252] cursor-not-allowed'
                        : 'bg-[#1A1111] hover:bg-[#2A1515] border-[#3F1D1D] text-red-400 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#111111] border border-[#242424] shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#242424]">
              <h2 className="font-heading text-lg uppercase font-bold text-[#F5F4F2]">
                {editingBrand ? 'Edit Brand' : 'Add New Brand'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-[#8C8C8C] hover:text-[#F5F4F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A3A3A3] mb-1.5">
                  Brand Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Optimum Nutrition"
                  className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[#2A2A2A] text-sm text-[#F5F4F2] focus:outline-none focus:border-[#E11D2E]"
                />
                {editingBrand && (
                  <p className="text-[11px] font-body text-[#737373] mt-1">
                    Renaming will automatically update all linked products.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#A3A3A3] mb-1.5">
                  Logo URL (Optional)
                </label>
                <input
                  type="url"
                  value={formData.logo}
                  onChange={(e) => setFormData((prev) => ({ ...prev, logo: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[#2A2A2A] text-sm text-[#F5F4F2] focus:outline-none focus:border-[#E11D2E]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-body text-[#D4D4D4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(e) => setFormData((prev) => ({ ...prev, isActive: e.target.checked }))}
                  className="accent-[#E11D2E]"
                />
                <span>Active (visible publicly and selectable for new third-party products)</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#222222]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-[#1A1A1A] hover:bg-[#242424] text-[#D4D4D4] text-xs font-mono uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#E11D2E] hover:bg-[#c81827] text-white text-xs font-heading font-bold uppercase tracking-widest disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : (editingBrand ? 'Save Changes' : 'Create Brand')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {brandToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#111111] border border-[#242424] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="font-heading text-lg uppercase font-bold">Delete Brand?</h3>
            </div>
            <p className="text-xs font-body text-[#A3A3A3] leading-relaxed">
              Delete <strong className="text-[#F5F4F2]">{brandToDelete.name}</strong> permanently? This is only allowed when no products use this brand.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBrandToDelete(null)}
                className="px-4 py-2 bg-[#1A1A1A] hover:bg-[#242424] text-[#D4D4D4] text-xs font-mono uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
