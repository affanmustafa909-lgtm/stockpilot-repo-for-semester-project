import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { StorefrontProduct } from '../types/index.ts';
import { customerApiRequest, publicApiRequest, useCustomerAuth } from './CustomerAuthContext.tsx';
import { useToast } from './ToastContext.tsx';

export interface CartItem {
  productId: string;
  name: string;
  sku: string;
  categoryName: string;
  imageUrl?: string | null;
  unitPrice: number;
  compareAtPrice?: number | null;
  quantity: number;
  availableStock: number;
}

export interface AppliedCoupon {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount: number | null;
  discountAmount: number;
}

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  appliedCoupon: AppliedCoupon | null;
  couponLoading: boolean;
  addToCart: (product: StorefrontProduct, qty?: number, openDrawer?: boolean) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  applyCoupon: (code: string) => Promise<boolean>;
  removeCoupon: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { customer } = useCustomerAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<CartItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const prevCustomerIdRef = useRef<string | null>(null);

  // Sync guest cart items with DB upon customer login
  useEffect(() => {
    const currentId = customer?.id || null;
    if (currentId && currentId !== prevCustomerIdRef.current) {
      prevCustomerIdRef.current = currentId;
      (async () => {
        try {
          const serverCart = await customerApiRequest<{
            items: Array<{
              productId: string;
              quantity: number;
              name: string;
              sku: string;
              categoryName: string;
              imageUrl?: string | null;
              sellingPrice: string;
              compareAtPrice?: string | null;
              availableStock: number;
            }>;
          }>('/api/customer/cart');

          // Merge any guest items added prior to login
          setItems((guestItems) => {
            const mergedMap = new Map<string, CartItem>();
            for (const s of serverCart.items) {
              mergedMap.set(s.productId, {
                productId: s.productId,
                name: s.name,
                sku: s.sku,
                categoryName: s.categoryName,
                imageUrl: s.imageUrl,
                unitPrice: Number(s.sellingPrice),
                compareAtPrice: s.compareAtPrice ? Number(s.compareAtPrice) : null,
                quantity: s.quantity,
                availableStock: s.availableStock,
              });
            }
            for (const g of guestItems) {
              const existing = mergedMap.get(g.productId);
              if (existing) {
                existing.quantity = Math.min(existing.availableStock, existing.quantity + g.quantity);
              } else {
                mergedMap.set(g.productId, g);
              }
            }
            const next = Array.from(mergedMap.values());
            if (guestItems.length > 0) {
              customerApiRequest('/api/customer/cart', {
                method: 'PUT',
                body: JSON.stringify({
                  items: next.map((i) => ({ productId: i.productId, quantity: i.quantity })),
                }),
              }).catch(() => {});
            }
            return next;
          });
        } catch {
          // Ignore cart sync error
        }
      })();
    } else if (!currentId && prevCustomerIdRef.current) {
      prevCustomerIdRef.current = null;
      setItems([]);
      setAppliedCoupon(null);
    }
  }, [customer?.id]);

  const persistIfLoggedIn = useCallback(
    (nextItems: CartItem[]) => {
      if (!customer) return;
      customerApiRequest('/api/customer/cart', {
        method: 'PUT',
        body: JSON.stringify({
          items: nextItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      }).catch(() => {});
    },
    [customer]
  );

  const addToCart = useCallback(
    (product: StorefrontProduct, qty = 1, openDrawer = false) => {
      if (product.quantity <= 0) {
        showToast(`"${product.name}" is currently out of stock.`, 'error');
        return;
      }

      setItems((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        let next: CartItem[];
        if (existing) {
          const capped = Math.min(product.quantity, existing.quantity + qty);
          if (capped === existing.quantity) {
            showToast(`Maximum available stock (${product.quantity}) already in cart.`, 'info');
            return prev;
          }
          next = prev.map((i) =>
            i.productId === product.id
              ? {
                  ...i,
                  quantity: capped,
                  unitPrice: Number(product.sellingPrice),
                  availableStock: product.quantity,
                }
              : i
          );
        } else {
          const capped = Math.min(product.quantity, Math.max(1, qty));
          next = [
            ...prev,
            {
              productId: product.id,
              name: product.name,
              sku: product.sku,
              categoryName: product.categoryName,
              imageUrl: product.imageUrl,
              unitPrice: Number(product.sellingPrice),
              compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : null,
              quantity: capped,
              availableStock: product.quantity,
            },
          ];
        }
        persistIfLoggedIn(next);
        return next;
      });

      showToast(`Added "${product.name}" to cart.`, 'success');
      if (openDrawer) {
        setDrawerOpen(true);
      }
    },
    [persistIfLoggedIn, showToast]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      setItems((prev) => {
        let next: CartItem[];
        if (quantity <= 0) {
          next = prev.filter((i) => i.productId !== productId);
        } else {
          next = prev.map((i) =>
            i.productId === productId
              ? { ...i, quantity: Math.min(Math.max(1, quantity), i.availableStock) }
              : i
          );
        }
        persistIfLoggedIn(next);
        return next;
      });
    },
    [persistIfLoggedIn]
  );

  const removeItem = useCallback(
    (productId: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.productId !== productId);
        persistIfLoggedIn(next);
        return next;
      });
    },
    [persistIfLoggedIn]
  );

  const clearCart = useCallback(() => {
    setItems([]);
    setAppliedCoupon(null);
    if (customer) {
      customerApiRequest('/api/customer/cart', { method: 'DELETE' }).catch(() => {});
    }
  }, [customer]);

  const subtotal = useMemo(
    () => Number(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0).toFixed(2)),
    [items]
  );

  const itemCount = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  // Re-validate coupon if subtotal drops below minOrderAmount
  useEffect(() => {
    if (!appliedCoupon) return;
    if (subtotal <= 0 || subtotal < appliedCoupon.minOrderAmount) {
      setAppliedCoupon(null);
      return;
    }
    let nextDiscount = 0;
    if (appliedCoupon.discountType === 'percentage') {
      nextDiscount = (subtotal * appliedCoupon.discountValue) / 100;
      if (appliedCoupon.maxDiscountAmount !== null && nextDiscount > appliedCoupon.maxDiscountAmount) {
        nextDiscount = appliedCoupon.maxDiscountAmount;
      }
    } else {
      nextDiscount = appliedCoupon.discountValue;
    }
    const rounded = Number(Math.min(subtotal, Math.max(0, nextDiscount)).toFixed(2));
    if (rounded !== appliedCoupon.discountAmount) {
      setAppliedCoupon((prev) => (prev ? { ...prev, discountAmount: rounded } : null));
    }
  }, [subtotal, appliedCoupon]);

  const applyCoupon = useCallback(
    async (code: string) => {
      const trimmed = code.trim().toUpperCase();
      if (!trimmed) {
        showToast('Please enter a coupon code.', 'error');
        return false;
      }
      setCouponLoading(true);
      try {
        const res = await publicApiRequest<{
          valid: boolean;
          coupon: Omit<AppliedCoupon, 'discountAmount'>;
          discountAmount: number;
        }>('/api/store/coupons/validate', {
          method: 'POST',
          body: JSON.stringify({ code: trimmed, subtotal }),
        });
        setAppliedCoupon({
          ...res.coupon,
          discountAmount: res.discountAmount,
        });
        showToast(`Coupon "${res.coupon.code}" applied!`, 'success');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid coupon code.', 'error');
        return false;
      } finally {
        setCouponLoading(false);
      }
    },
    [subtotal, showToast]
  );

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
  }, []);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        drawerOpen,
        setDrawerOpen,
        appliedCoupon,
        couponLoading,
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        applyCoupon,
        removeCoupon,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
