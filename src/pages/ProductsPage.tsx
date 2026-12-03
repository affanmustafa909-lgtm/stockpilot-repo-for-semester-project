import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Image as ImageIcon, Package, Pencil, Plus, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { SortableHeader } from '../components/ui/SortableHeader.tsx';
import { MovementTypeBadge, StockStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type { Category, PaginatedResponse, Product, ProductDetail } from '../types/index.ts';
import { formatCurrency, formatDate, formatDateTime } from '../utils/formatters.ts';

interface ProductFormState {
  name: string;
  sku: string;
  categoryId: string;
  description: string;
  imageUrl: string;
  purchasePrice: string;
  sellingPrice: string;
  compareAtPrice: string;
  quantity: string;
  minStockLevel: string;
  isActive: boolean;
  showOnOnlineStore: boolean;
  isFeatured: boolean;
}

const emptyForm: ProductFormState = {
  name: '',
  sku: '',
  categoryId: '',
  description: '',
  imageUrl: '',
  purchasePrice: '',
  sellingPrice: '',
  compareAtPrice: '',
  quantity: '0',
  minStockLevel: '5',
  isActive: true,
  showOnOnlineStore: true,
  isFeatured: false,
};

const STUDIO_PRESETS = [
  { label: 'Grocery', url: '/src/assets/images/pk_grocery_staples_1795885100838.jpg' },
  { label: 'Beverages', url: '/src/assets/images/pk_beverages_drinks_1795885101612.jpg' },
  { label: 'Dairy', url: '/src/assets/images/pk_dairy_products_1795885103110.jpg' },
  { label: 'Snacks', url: '/src/assets/images/pk_snacks_biscuits_1795885103264.jpg' },
  { label: 'Personal Care', url: '/src/assets/images/pk_personal_care_1795885102996.jpg' },
  { label: 'Household', url: '/src/assets/images/pk_household_cleaners_1795885102374.jpg' },
  { label: 'Spices', url: '/src/assets/images/pk_spices_condiments_1795967144560.jpg' },
  { label: 'Tea & Stationery', url: '/src/assets/images/pk_stationery_tea_1795967144359.jpg' },
];

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_RAW_IMAGE_BYTES = 2 * 1024 * 1024;

function compressProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const maxDim = 480;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const encoded = canvas.toDataURL(outputMime, 0.85);
        resolve(encoded.length > 1_900_000 ? canvas.toDataURL('image/jpeg', 0.75) : encoded);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function ProductThumb({ src, name, size = 'sm' }: { src?: string | null; name: string; size?: 'sm' | 'lg' }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  const cls =
    size === 'lg'
      ? 'h-20 w-20 rounded-xl border border-slate-200 object-cover bg-slate-50 shrink-0'
      : 'h-10 w-10 rounded-lg border border-slate-200 object-cover bg-slate-50 shrink-0';

  if (!src || broken) {
    return (
      <div
        className={`${
          size === 'lg' ? 'h-20 w-20 rounded-xl' : 'h-10 w-10 rounded-lg'
        } flex shrink-0 items-center justify-center border border-slate-200 bg-slate-100 text-slate-400`}
      >
        <Package className={size === 'lg' ? 'h-7 w-7' : 'h-4 w-4'} />
      </div>
    );
  }

  return <img src={src} alt={name} referrerPolicy="no-referrer" onError={() => setBroken(true)} className={cls} />;
}

export function ProductsPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [products, setProducts] = useState<PaginatedResponse<Product> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<
    'all' | 'online' | 'hidden' | 'inactive' | 'featured'
  >('all');
  const [sortBy, setSortBy] = useState<
    'name' | 'sku' | 'categoryName' | 'purchasePrice' | 'sellingPrice' | 'quantity' | 'createdAt'
  >('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [generatingSku, setGeneratingSku] = useState(false);

  const [detailProduct, setDetailProduct] = useState<ProductDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      const cats = await apiRequest<Category[]>('/api/categories');
      setCategories(cats);
    } catch {
      // Errors surfaced when opening form if needed
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        categoryId: categoryFilter,
        stockStatus: stockFilter,
        visibility: visibilityFilter,
        sortBy,
        sortOrder,
        page,
        limit: 12,
      });
      const data = await apiRequest<PaginatedResponse<Product>>(`/api/products${qs}`);
      setProducts(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load products.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, stockFilter, visibilityFilter, sortBy, sortOrder, page, showToast]);

  const handleSort = (
    field: 'name' | 'sku' | 'categoryName' | 'purchasePrice' | 'sellingPrice' | 'quantity' | 'createdAt'
  ) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'createdAt' ? 'desc' : 'asc');
    }
  };

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadProducts();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const handleGenerateSku = async (catId?: string) => {
    setGeneratingSku(true);
    try {
      const qs = buildQuery({ categoryId: catId || form.categoryId });
      const res = await apiRequest<{ sku: string }>(`/api/products/generate-sku${qs}`);
      setForm((prev) => ({ ...prev, sku: res.sku }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate SKU.', 'error');
    } finally {
      setGeneratingSku(false);
    }
  };

  const openCreateModal = () => {
    const defaultCat = categories[0]?.id || '';
    setEditingProduct(null);
    setForm({
      ...emptyForm,
      categoryId: defaultCat,
      minStockLevel: String(adminProfile?.lowStockThreshold || 5),
    });
    setFormOpen(true);
    handleGenerateSku(defaultCat);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm({
      name: product.name,
      sku: product.sku,
      categoryId: product.categoryId,
      description: product.description || '',
      imageUrl: product.imageUrl || '',
      purchasePrice: String(product.purchasePrice),
      sellingPrice: String(product.sellingPrice),
      compareAtPrice: product.compareAtPrice ? String(product.compareAtPrice) : '',
      quantity: String(product.quantity),
      minStockLevel: String(product.minStockLevel),
      isActive: product.isActive ?? true,
      showOnOnlineStore: product.showOnOnlineStore ?? true,
      isFeatured: product.isFeatured ?? false,
    });
    setFormOpen(true);
  };

  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast('Please select a PNG, JPEG, or WebP image file.', 'error');
      return;
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      showToast('Product image must be 2 MB or smaller.', 'error');
      return;
    }
    try {
      const encoded = await compressProductImage(file);
      setForm((prev) => ({ ...prev, imageUrl: encoded }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process image.', 'error');
    }
  };

  const openDetailModal = async (productId: string) => {
    setDetailLoading(true);
    setDetailProduct(null);
    try {
      const detail = await apiRequest<ProductDetail>(`/api/products/${productId}`);
      setDetailProduct(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load product details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.categoryId) {
      showToast('Please select a category first.', 'error');
      return;
    }
    const purchasePrice = Number(form.purchasePrice);
    const sellingPrice = Number(form.sellingPrice);
    const quantity = Number(form.quantity);
    const minStockLevel = Number(form.minStockLevel);

    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
      showToast('Purchase price must be greater than zero.', 'error');
      return;
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      showToast('Selling price must be greater than zero.', 'error');
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      showToast('Quantity must be a non-negative whole number.', 'error');
      return;
    }
    if (!Number.isInteger(minStockLevel) || minStockLevel < 0) {
      showToast('Minimum stock level must be a non-negative whole number.', 'error');
      return;
    }

    setSaving(true);
    try {
      const trimmedCompare = form.compareAtPrice.trim();
      const compareAtPrice = trimmedCompare ? Number(trimmedCompare) : null;
      if (compareAtPrice !== null && (!Number.isFinite(compareAtPrice) || compareAtPrice <= 0)) {
        showToast('Compare-at price must be greater than zero.', 'error');
        setSaving(false);
        return;
      }

      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim().toUpperCase(),
        categoryId: form.categoryId,
        description: form.description.trim(),
        imageUrl: form.imageUrl.trim() ? form.imageUrl.trim() : null,
        purchasePrice,
        sellingPrice,
        compareAtPrice,
        quantity,
        minStockLevel,
        isActive: form.isActive,
        showOnOnlineStore: form.showOnOnlineStore,
        isFeatured: form.isFeatured,
      };

      if (editingProduct) {
        await apiRequest(`/api/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated "${payload.name}".`, 'success');
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Created product "${payload.name}".`, 'success');
      }
      setFormOpen(false);
      notifyDataChanged();
      await loadProducts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/products/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      notifyDataChanged();
      if (products && products.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadProducts();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete product.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by product name or SKU..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value as typeof stockFilter);
              setPage(1);
            }}
            aria-label="Filter by stock status"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Stock Statuses</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>

          <select
            value={visibilityFilter}
            onChange={(e) => {
              setVisibilityFilter(e.target.value as typeof visibilityFilter);
              setPage(1);
            }}
            aria-label="Filter by online store visibility"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Storefront Visibility</option>
            <option value="online">Published Online</option>
            <option value="featured">Featured Online</option>
            <option value="hidden">Hidden from Store</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      {/* Products Table Card */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : !products || products.items.length === 0 ? (
          <EmptyState
            icon={<Package className="h-6 w-6" />}
            title="No products match your filters"
            description="Add a new SKU to your inventory catalog or clear the active search and category filters."
            actionLabel="Add First Product"
            onAction={openCreateModal}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">
                      <SortableHeader
                        label="Product & SKU"
                        field="name"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Category"
                        field="categoryName"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Purchase Price"
                        field="purchasePrice"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Selling Price"
                        field="sellingPrice"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortableHeader
                        label="Stock"
                        field="quantity"
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={handleSort}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <ProductThumb src={item.imageUrl} name={item.name} />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">{item.name}</p>
                            <p className="font-mono text-xs text-slate-500">
                              {item.sku}
                              {item.isFeatured ? ' · Featured' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.categoryName}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(item.purchasePrice, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(item.sellingPrice, currency)}
                        {item.compareAtPrice && Number(item.compareAtPrice) > Number(item.sellingPrice) && (
                          <span className="block text-[11px] font-normal text-slate-400 line-through">
                            {formatCurrency(item.compareAtPrice, currency)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        <span className="font-semibold text-slate-900">{item.quantity}</span>
                        <span className="text-xs text-slate-400"> / min {item.minStockLevel}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <StockStatusBadge
                            quantity={item.quantity}
                            minStockLevel={item.minStockLevel}
                          />
                          <span
                            className={`text-[11px] font-medium ${
                              !item.isActive
                                ? 'text-red-600'
                                : item.showOnOnlineStore
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {!item.isActive
                              ? 'Inactive'
                              : item.showOnOnlineStore
                                ? 'Online Store'
                                : 'POS Only (Hidden)'}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(item.id)}
                            title="View product details"
                            aria-label={`View ${item.name}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit product"
                            aria-label={`Edit ${item.name}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(item);
                            }}
                            title="Delete product"
                            aria-label={`Delete ${item.name}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={products.page}
              totalPages={products.totalPages}
              total={products.total}
              limit={products.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle="Manage SKU details, cost, selling price, and minimum stock alert threshold."
        maxWidth="xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Sunridge Chakki Atta (10kg)"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">SKU Code *</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                  placeholder="SP-GRO-1001"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleGenerateSku()}
                  disabled={generatingSku}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  {generatingSku ? '...' : 'Generate'}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Category *</label>
            <select
              required
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="" disabled>
                Select category...
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Purchase Price *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Selling Price *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Compare-At MRP</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="Optional"
                value={form.compareAtPrice}
                onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Quantity *</label>
              <input
                type="number"
                step="1"
                min="0"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Min Stock *</label>
              <input
                type="number"
                step="1"
                min="0"
                required
                value={form.minStockLevel}
                onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <p className="text-xs font-semibold text-slate-800">Product Active</p>
                <p className="text-[11px] text-slate-500">Allow selling in POS &amp; Online Store.</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.showOnOnlineStore}
                onChange={(e) => setForm({ ...form, showOnOnlineStore: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <p className="text-xs font-semibold text-slate-800">Show on Online Store</p>
                <p className="text-[11px] text-slate-500">Publish SKU to public shoppers.</p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <p className="text-xs font-semibold text-slate-800">Featured Product</p>
                <p className="text-[11px] text-slate-500">Highlight in storefront home grid.</p>
              </div>
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional pack size, brand details, or store notes..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProductThumb src={form.imageUrl} name={form.name || 'Product'} size="lg" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Product Image (Optional)</p>
                  <p className="text-[11px] text-slate-500">
                    Upload a product photo or choose a Pakistani store category preset.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleProductImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Upload className="h-3.5 w-3.5 text-emerald-600" />
                      Upload Photo
                    </button>
                    {form.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 mr-1">
                <ImageIcon className="h-3 w-3" />
                Presets:
              </span>
              {STUDIO_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, imageUrl: preset.url }))}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    form.imageUrl === preset.url
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal */}
      <Modal
        open={detailLoading || Boolean(detailProduct)}
        onClose={() => {
          setDetailProduct(null);
          setDetailLoading(false);
        }}
        title={detailProduct ? detailProduct.name : 'Loading Product...'}
        subtitle={detailProduct ? `${detailProduct.sku} · ${detailProduct.categoryName}` : undefined}
        maxWidth="2xl"
      >
        {detailLoading || !detailProduct ? (
          <TableSkeleton rows={4} cols={3} />
        ) : (
          <div className="space-y-6">
            <div className="flex items-start gap-4">
              <ProductThumb src={detailProduct.imageUrl} name={detailProduct.name} size="lg" />
              <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs text-slate-500">Purchase Price</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
                    {formatCurrency(detailProduct.purchasePrice, currency)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs text-slate-500">Selling Price</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700">
                    {formatCurrency(detailProduct.sellingPrice, currency)}
                  </p>
                  {detailProduct.compareAtPrice && (
                    <p className="text-[11px] text-slate-400 line-through">
                      MRP {formatCurrency(detailProduct.compareAtPrice, currency)}
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs text-slate-500">Current Stock</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
                    {detailProduct.quantity} units
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs text-slate-500">Storefront Status</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {!detailProduct.isActive
                      ? 'Inactive'
                      : detailProduct.showOnOnlineStore
                        ? 'Published Online'
                        : 'Hidden (POS Only)'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Added {formatDate(detailProduct.createdAt, dateFormat)}
                  </p>
                </div>
              </div>
            </div>

            {detailProduct.description && (
              <div>
                <p className="text-xs font-semibold text-slate-500">Description</p>
                <p className="mt-1 text-sm text-slate-700">{detailProduct.description}</p>
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Stock Movements</h3>
              {detailProduct.recentMovements.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No stock movement history recorded.</p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Qty Change</th>
                        <th className="px-3 py-2">Before → After</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailProduct.recentMovements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2">
                            <MovementTypeBadge type={m.movementType} />
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold tabular-nums text-slate-900">
                            {m.quantity}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            {m.previousQuantity} → {m.newQuantity}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{m.reason}</td>
                          <td className="px-3 py-2 text-slate-500">
                            {formatDateTime(m.createdAt, dateFormat)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        error={deleteError}
        title="Delete Product"
        description={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.sku})? Products linked to historical purchases or sales invoices cannot be deleted.`}
        confirmLabel="Delete Product"
      />
    </div>
  );
}
