import { Suspense, useCallback, useEffect, useState } from 'react';
import { publicApiRequest } from '../contexts/CustomerAuthContext.tsx';
import type { Category, DeliveryZone, ShippingSettings, StoreRoute, StorefrontHomeData } from '../types/index.ts';
import { lazyWithRetry } from '../utils/lazyWithRetry.tsx';
import { StorefrontLayout } from './components/StorefrontLayout.tsx';
import { StoreHomePage } from './pages/StoreHomePage.tsx';

const StoreShopPage = lazyWithRetry(() =>
  import('./pages/StoreShopPage.tsx').then((m) => ({ default: m.StoreShopPage }))
);
const StoreCategoriesPage = lazyWithRetry(() =>
  import('./pages/StoreCategoriesPage.tsx').then((m) => ({ default: m.StoreCategoriesPage }))
);
const StoreProductDetailPage = lazyWithRetry(() =>
  import('./pages/StoreProductDetailPage.tsx').then((m) => ({ default: m.StoreProductDetailPage }))
);
const StoreCartPage = lazyWithRetry(() =>
  import('./pages/StoreCartPage.tsx').then((m) => ({ default: m.StoreCartPage }))
);
const StoreCheckoutPage = lazyWithRetry(() =>
  import('./pages/StoreCheckoutPage.tsx').then((m) => ({ default: m.StoreCheckoutPage }))
);
const StoreAuthPage = lazyWithRetry(() =>
  import('./pages/StoreAuthPage.tsx').then((m) => ({ default: m.StoreAuthPage }))
);
const StoreAccountPage = lazyWithRetry(() =>
  import('./pages/StoreAccountPage.tsx').then((m) => ({ default: m.StoreAccountPage }))
);
const StoreInfoPage = lazyWithRetry(() =>
  import('./pages/StoreInfoPage.tsx').then((m) => ({ default: m.StoreInfoPage }))
);
const AiShoppingAssistant = lazyWithRetry(() =>
  import('./components/AiShoppingAssistant.tsx').then((m) => ({ default: m.AiShoppingAssistant }))
);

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
      <Suspense
        fallback={
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
            <div className="h-72 animate-pulse rounded-3xl bg-slate-200/70" />
          </div>
        }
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
        {route.page === 'info' && (
          <StoreInfoPage
            slug={route.slug}
            shipping={shipping}
            storeInfo={homeData?.store || null}
            onNavigate={onNavigate}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        <AiShoppingAssistant currency={currency} onNavigate={onNavigate} />
      </Suspense>
    </StorefrontLayout>
  );
}
