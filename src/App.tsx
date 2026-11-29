import { useCallback, useEffect, useState } from 'react';
import { Logo } from './components/ui/Logo.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { CartProvider } from './contexts/CartContext.tsx';
import { CustomerAuthProvider } from './contexts/CustomerAuthContext.tsx';
import { ToastProvider } from './contexts/ToastContext.tsx';
import { DashboardLayout } from './layouts/DashboardLayout.tsx';
import { CategoriesPage } from './pages/CategoriesPage.tsx';
import { CouponsPage } from './pages/CouponsPage.tsx';
import { CustomersPage } from './pages/CustomersPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DeliveryZonesPage } from './pages/DeliveryZonesPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { InvoicesPage } from './pages/InvoicesPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { OnlineOrdersPage } from './pages/OnlineOrdersPage.tsx';
import { OnlineStorePage } from './pages/OnlineStorePage.tsx';
import { ProductsPage } from './pages/ProductsPage.tsx';
import { PurchasesPage } from './pages/PurchasesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SalesPage } from './pages/SalesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { ShippingSettingsPage } from './pages/ShippingSettingsPage.tsx';
import { SuppliersPage } from './pages/SuppliersPage.tsx';
import { StorefrontShell } from './storefront/StorefrontShell.tsx';
import type { NavPage, StoreRoute } from './types/index.ts';

const VALID_ADMIN_PAGES = new Set<NavPage>([
  'dashboard',
  'products',
  'categories',
  'suppliers',
  'purchases',
  'sales',
  'invoices',
  'inventory',
  'reports',
  'online-store',
  'online-orders',
  'customers',
  'delivery',
  'shipping-settings',
  'coupons',
  'settings',
]);

function isAdminModeFromLocation(): boolean {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/admin')) return true;
  const hashPage = window.location.hash.replace(/^#\/?/, '').trim() as NavPage;
  return VALID_ADMIN_PAGES.has(hashPage);
}

function readAdminPageFromHash(): NavPage {
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as NavPage;
  return VALID_ADMIN_PAGES.has(hash) ? hash : 'dashboard';
}

function readStoreRouteFromLocation(): StoreRoute {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (path === '/shop') {
    const filter = params.get('filter');
    return {
      page: 'shop',
      categoryId: params.get('categoryId') || undefined,
      search: params.get('search') || undefined,
      filter: filter === 'featured' || filter === 'offers' ? filter : 'all',
    };
  }
  if (path === '/categories') return { page: 'categories' };
  if (path.startsWith('/product/')) {
    const id = path.slice('/product/'.length).trim();
    if (id) return { page: 'product', productId: id };
  }
  if (path === '/cart') return { page: 'cart' };
  if (path === '/checkout') return { page: 'checkout' };
  if (path === '/login' || path === '/store-login') {
    const mode = params.get('mode');
    return {
      page: 'auth',
      mode: mode === 'register' || mode === 'forgot' ? mode : 'login',
    };
  }
  if (path === '/account') {
    const tab = params.get('tab');
    return {
      page: 'account',
      tab: tab === 'profile' || tab === 'addresses' ? tab : 'orders',
      orderId: params.get('orderId') || undefined,
    };
  }
  return { page: 'home' };
}

function buildUrlForStoreRoute(route: StoreRoute): string {
  switch (route.page) {
    case 'home':
      return '/';
    case 'shop': {
      const sp = new URLSearchParams();
      if (route.categoryId && route.categoryId !== 'all') sp.set('categoryId', route.categoryId);
      if (route.search) sp.set('search', route.search);
      if (route.filter && route.filter !== 'all') sp.set('filter', route.filter);
      const q = sp.toString();
      return q ? `/shop?${q}` : '/shop';
    }
    case 'categories':
      return '/categories';
    case 'product':
      return `/product/${route.productId}`;
    case 'cart':
      return '/cart';
    case 'checkout':
      return '/checkout';
    case 'auth':
      return route.mode && route.mode !== 'login' ? `/login?mode=${route.mode}` : '/login';
    case 'account': {
      const sp = new URLSearchParams();
      if (route.tab && route.tab !== 'orders') sp.set('tab', route.tab);
      if (route.orderId) sp.set('orderId', route.orderId);
      const q = sp.toString();
      return q ? `/account?${q}` : '/account';
    }
  }
}

function StockPilotAdminShell({ onOpenStorefront }: { onOpenStorefront: () => void }) {
  const { adminProfile, loading } = useAuth();
  const [activePage, setActivePage] = useState<NavPage>(() => readAdminPageFromHash());

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(readAdminPageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((page: NavPage) => {
    setActivePage(page);
    if (window.location.hash !== `#/${page}`) {
      window.location.hash = `#/${page}`;
    }
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6">
        <Logo size="lg" />
        <div className="mt-5 h-1.5 w-40 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-emerald-600" />
        </div>
        <p className="mt-3 text-xs font-medium text-slate-500">Verifying administrator session...</p>
      </div>
    );
  }

  if (!adminProfile) {
    return <LoginPage onOpenStorefront={onOpenStorefront} />;
  }

  return (
    <DashboardLayout activePage={activePage} onNavigate={navigate} onOpenStorefront={onOpenStorefront}>
      {activePage === 'dashboard' && <DashboardPage onNavigate={navigate} />}
      {activePage === 'products' && <ProductsPage />}
      {activePage === 'categories' && <CategoriesPage />}
      {activePage === 'suppliers' && <SuppliersPage />}
      {activePage === 'purchases' && <PurchasesPage />}
      {activePage === 'sales' && <SalesPage />}
      {activePage === 'invoices' && <InvoicesPage />}
      {activePage === 'inventory' && <InventoryPage />}
      {activePage === 'reports' && <ReportsPage />}
      {activePage === 'online-store' && (
        <OnlineStorePage onNavigate={navigate} onOpenStorefront={onOpenStorefront} />
      )}
      {activePage === 'online-orders' && <OnlineOrdersPage />}
      {activePage === 'customers' && <CustomersPage />}
      {activePage === 'delivery' && <DeliveryZonesPage />}
      {activePage === 'shipping-settings' && <ShippingSettingsPage />}
      {activePage === 'coupons' && <CouponsPage />}
      {activePage === 'settings' && <SettingsPage />}
    </DashboardLayout>
  );
}

function DualAppRouter() {
  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminModeFromLocation());
  const [storeRoute, setStoreRoute] = useState<StoreRoute>(() => readStoreRouteFromLocation());

  useEffect(() => {
    const syncFromWindow = () => {
      const nextAdmin = isAdminModeFromLocation();
      setAdminMode(nextAdmin);
      if (!nextAdmin) {
        setStoreRoute(readStoreRouteFromLocation());
      }
    };
    window.addEventListener('popstate', syncFromWindow);
    window.addEventListener('hashchange', syncFromWindow);
    return () => {
      window.removeEventListener('popstate', syncFromWindow);
      window.removeEventListener('hashchange', syncFromWindow);
    };
  }, []);

  const navigateStore = useCallback((route: StoreRoute) => {
    const targetUrl = buildUrlForStoreRoute(route);
    window.history.pushState({}, '', targetUrl);
    setAdminMode(false);
    setStoreRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openAdminPortal = useCallback(() => {
    window.history.pushState({}, '', '/admin#/dashboard');
    setAdminMode(true);
  }, []);

  const openStorefront = useCallback(() => {
    window.history.pushState({}, '', '/');
    setAdminMode(false);
    setStoreRoute({ page: 'home' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (adminMode) {
    return (
      <AuthProvider>
        <StockPilotAdminShell onOpenStorefront={openStorefront} />
      </AuthProvider>
    );
  }

  return (
    <StorefrontShell
      route={storeRoute}
      onNavigate={navigateStore}
      onOpenAdmin={openAdminPortal}
    />
  );
}

export default function App() {
  return (
    <ToastProvider>
      <CustomerAuthProvider>
        <CartProvider>
          <DualAppRouter />
        </CartProvider>
      </CustomerAuthProvider>
    </ToastProvider>
  );
}
