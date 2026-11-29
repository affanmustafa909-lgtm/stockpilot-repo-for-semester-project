import { useCallback, useEffect, useState } from 'react';
import { publicApiRequest } from '../contexts/CustomerAuthContext.tsx';
import type { Category, DeliveryZone, ShippingSettings, StoreRoute, StorefrontHomeData } from '../types/index.ts';
import { StorefrontLayout } from './components/StorefrontLayout.tsx';
import { StoreAccountPage } from './pages/StoreAccountPage.tsx';
import { StoreAuthPage } from './pages/StoreAuthPage.tsx';
import { StoreCartPage } from './pages/StoreCartPage.tsx';
import { StoreCategoriesPage } from './pages/StoreCategoriesPage.tsx';
import { StoreCheckoutPage } from './pages/StoreCheckoutPage.tsx';
import { StoreHomePage } from './pages/StoreHomePage.tsx';
import { StoreProductDetailPage } from './pages/StoreProductDetailPage.tsx';
import { StoreShopPage } from './pages/StoreShopPage.tsx';

interface StorefrontShellProps {
  route: StoreRoute;
  onNavigate: (route: StoreRoute) => void;
  onOpenAdmin: () => void;
}

export function StorefrontShell({ route, onNavigate, onOpenAdmin }: StorefrontShellProps) {
  const [homeData, setHomeData] = useState<StorefrontHomeData | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [shipping, setShipping] = useState<ShippingSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStoreBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const [home, cats, delivery] = await Promise.all([
        publicApiRequest<StorefrontHomeData>('/api/store/home'),
        publicApiRequest<Category[]>('/api/store/categories'),
        publicApiRequest<{ settings: ShippingSettings; zones: DeliveryZone[] }>('/api/store/delivery-info'),
      ]);
      setHomeData(home);
      setCategories(cats);
      setDeliveryZones(delivery.zones);
      setShipping(delivery.settings);
    } catch {
      // Pages surface specific inline states if network fails
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStoreBootstrap();
  }, [loadStoreBootstrap]);

  const currency = homeData?.store.currency || 'PKR';

  return (
    <StorefrontLayout
      route={route}
      onNavigate={onNavigate}
      onOpenAdmin={onOpenAdmin}
      shipping={shipping}
      storeInfo={homeData?.store || null}
    >
      {route.page === 'home' && (
        <StoreHomePage homeData={homeData} loading={loading} onNavigate={onNavigate} />
      )}
      {route.page === 'shop' && (
        <StoreShopPage
          initialCategoryId={route.categoryId}
          initialSearch={route.search}
          initialFilter={route.filter}
          categories={categories}
          currency={currency}
          onNavigate={onNavigate}
        />
      )}
      {route.page === 'categories' && (
        <StoreCategoriesPage categories={categories} loading={loading} onNavigate={onNavigate} />
      )}
      {route.page === 'product' && (
        <StoreProductDetailPage
          productId={route.productId}
          currency={currency}
          onNavigate={onNavigate}
        />
      )}
      {route.page === 'cart' && (
        <StoreCartPage
          deliveryZones={deliveryZones}
          shipping={shipping}
          currency={currency}
          onNavigate={onNavigate}
        />
      )}
      {route.page === 'checkout' && (
        <StoreCheckoutPage
          deliveryZones={deliveryZones}
          shipping={shipping}
          currency={currency}
          onNavigate={onNavigate}
        />
      )}
      {route.page === 'auth' && (
        <StoreAuthPage initialMode={route.mode} onNavigate={onNavigate} />
      )}
      {route.page === 'account' && (
        <StoreAccountPage
          initialTab={route.tab}
          initialOrderId={route.orderId}
          currency={currency}
          onNavigate={onNavigate}
        />
      )}
    </StorefrontLayout>
  );
}
