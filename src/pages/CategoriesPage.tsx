import React, { useCallback, useEffect, useState } from 'react';
import { Eye, FolderTree, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { SortableHeader } from '../components/ui/SortableHeader.tsx';
import { StockStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type { Category, Product } from '../types/index.ts';
import { formatCurrency, formatDate } from '../utils/formatters.ts';

interface CategoryDetail extends Category {
  products: Product[];
}

export function CategoriesPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'productCount' | 'totalStockUnits' | 'createdAt'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailCat, setDetailCat] = useState<CategoryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({ search, sortBy, sortOrder });
      const rows = await apiRequest<Category[]>(`/api/categories${qs}`);
      setCategories(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load categories.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, sortBy, sortOrder, showToast]);

  const handleSort = (field: 'name' | 'productCount' | 'totalStockUnits' | 'createdAt') => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'name' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadCategories();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCategories]);

  const openCreateModal = () => {
    setEditingCat(null);
    setName('');
    setDescription('');
    setFormOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCat(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setFormOpen(true);
  };

  const openDetailModal = async (catId: string) => {
    setDetailLoading(true);
    setDetailCat(null);
    try {
      const detail = await apiRequest<CategoryDetail>(`/api/categories/${catId}`);
      setDetailCat(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load category products.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: name.trim(), description: description.trim() };
      if (editingCat) {
        await apiRequest(`/api/categories/${editingCat.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated category "${payload.name}".`, 'success');
      } else {
        await apiRequest('/api/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Created category "${payload.name}".`, 'success');
      }
      setFormOpen(false);
      notifyDataChanged();
      await loadCategories();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/categories/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted category "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      notifyDataChanged();
      await loadCategories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cannot delete category.';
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
        <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search categories..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Category
        </button>
      </div>

      {/* Categories Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : categories.length === 0 ? (
          <EmptyState
            icon={<FolderTree className="h-6 w-6" />}
            title="No categories found"
            description="Organize your catalog by adding categories like Grocery, Beverages, Dairy, or Personal Care."
            actionLabel="Create Category"
            onAction={openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">
                    <SortableHeader
                      label="Category Name"
                      field="name"
                      currentSortBy={sortBy}
                      currentSortOrder={sortOrder}
                      onSort={handleSort}
                    />
                  </th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Products"
                      field="productCount"
                      currentSortBy={sortBy}
                      currentSortOrder={sortOrder}
                      onSort={handleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Total Units"
                      field="totalStockUnits"
                      currentSortBy={sortBy}
                      currentSortOrder={sortOrder}
                      onSort={handleSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3">
                    <SortableHeader
                      label="Created"
                      field="createdAt"
                      currentSortBy={sortBy}
                      currentSortOrder={sortOrder}
                      onSort={handleSort}
                    />
                  </th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{cat.name}</td>
                    <td className="px-4 py-3.5 text-slate-600 max-w-md truncate">
                      {cat.description || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-900 font-semibold">
                      {cat.productCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600">
                      {cat.totalStockUnits}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDate(cat.createdAt, dateFormat)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetailModal(cat.id)}
                          title="View products in category"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(cat)}
                          title="Edit category"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(cat);
                          }}
                          title="Delete category"
                          aria-label={`Delete ${cat.name}`}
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
        )}
      </div>

      {/* Create / Edit Category Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingCat ? 'Edit Category' : 'Add Category'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Category Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Grocery"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the products grouped in this category..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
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
              {saving ? 'Saving...' : editingCat ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Products Detail Modal */}
      <Modal
        open={detailLoading || Boolean(detailCat)}
        onClose={() => {
          setDetailCat(null);
          setDetailLoading(false);
        }}
        title={detailCat ? `${detailCat.name} Products` : 'Loading Category...'}
        subtitle={detailCat?.description || undefined}
        maxWidth="2xl"
      >
        {detailLoading || !detailCat ? (
          <TableSkeleton rows={4} cols={4} />
        ) : detailCat.products.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No products are currently assigned to this category.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5 text-right">Selling Price</th>
                  <th className="px-4 py-2.5 text-right">Stock</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailCat.products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{p.name}</p>
                      <p className="font-mono text-xs text-slate-500">{p.sku}</p>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {formatCurrency(p.sellingPrice, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {p.quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <StockStatusBadge quantity={p.quantity} minStockLevel={p.minStockLevel} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleDelete}
        loading={deleting}
        error={deleteError}
        title="Delete Category"
        description={
          deleteTarget && deleteTarget.productCount > 0
            ? `"${deleteTarget.name}" currently has ${deleteTarget.productCount} assigned product(s). Deletion is blocked until those products are reassigned or removed.`
            : `Are you sure you want to delete category "${deleteTarget?.name}"?`
        }
        confirmLabel="Delete Category"
      />
    </div>
  );
}
