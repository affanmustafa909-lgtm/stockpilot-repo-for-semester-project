import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Home,
  LayoutGrid,
  MapPin,
  Menu,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { Logo } from '../../components/ui/Logo.tsx';
import { useCart } from '../../contexts/CartContext.tsx';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import type { ShippingSettings, StoreRoute } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';

interface StorefrontLayoutProps {
  route: StoreRoute;
  onNavigate: (route: StoreRoute) => void;
  onOpenAdmin: () => void;
  shipping?: ShippingSettings | null;
  storeInfo?: {
    businessName: string;
    businessAddress: string;
    city: string;
    country: string;
    businessPhone: string;
    currency: string;
    email?: string;
  } | null;
  children: React.ReactNode;
}

export function StorefrontLayout({
  route,
  onNavigate,
  onOpenAdmin,
  shipping,
  storeInfo,
  children,
}: StorefrontLayoutProps) {
  const { customer } = useCustomerAuth();
  const { items, itemCount, subtotal, drawerOpen, setDrawerOpen, updateQuantity, removeItem } = useCart();

  const [searchInput, setSearchInput] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const menuToggleBtnRef = useRef<HTMLButtonElement>(null);
  const currency = storeInfo?.currency || 'PKR';

  useEffect(() => {
    if (!mobileMenuOpen && !drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) {
          setDrawerOpen(false);
        } else if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          menuToggleBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen, drawerOpen, setDrawerOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate({ page: 'shop', search: searchInput.trim() });
    setMobileMenuOpen(false);
  };

  const navLinks: Array<{
    label: string;
    active: boolean;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      label: 'Home',
      active: route.page === 'home',
      icon: Home,
      onClick: () => {
        onNavigate({ page: 'home' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'Shop',
      active: route.page === 'shop',
      icon: Store,
      onClick: () => {
        onNavigate({ page: 'shop' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'Categories',
      active: route.page === 'categories',
      icon: LayoutGrid,
      onClick: () => {
        onNavigate({ page: 'categories' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'My Orders',
      active: route.page === 'account',
      icon: Package,
      onClick: () => {
        onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' });
        setMobileMenuOpen(false);
      },
    },
  ];

  const bannerText =
    shipping?.storefrontBannerText ||
    'Same-Day Delivery in Sahiwal · Nationwide Cash on Delivery Across Pakistan';
  const mobileBannerText = `Same-day delivery in ${shipping?.localCity || storeInfo?.city || 'Sahiwal'}`;

  const phone = storeInfo?.businessPhone || '03079800829';
  const address = storeInfo?.businessAddress || 'Main Circular Road, Farid Town';
  const city = storeInfo?.city || 'Sahiwal';
  const storeName = storeInfo?.businessName || 'StockPilot General Store';

  const shopLinks = [
    { label: 'All Products', action: () => onNavigate({ page: 'shop' }) },
    { label: 'Categories', action: () => onNavigate({ page: 'categories' }) },
    { label: 'New Arrivals', action: () => onNavigate({ page: 'shop', filter: 'new' }) },
    { label: 'Special Offers', action: () => onNavigate({ page: 'shop', filter: 'offers' }) },
  ];

  const supportLinks = [
    { label: 'Contact Us', action: () => onNavigate({ page: 'info', slug: 'contact' }) },
    {
      label: 'Track My Order',
      action: () =>
        onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' }),
    },
    { label: 'FAQs', action: () => onNavigate({ page: 'info', slug: 'faq' }) },
    { label: 'Return Policy', action: () => onNavigate({ page: 'info', slug: 'returns' }) },
  ];

  const infoLinks = [
    { label: 'About Us', action: () => onNavigate({ page: 'info', slug: 'about' }) },
    { label: 'Privacy Policy', action: () => onNavigate({ page: 'info', slug: 'privacy' }) },
    { label: 'Terms & Conditions', action: () => onNavigate({ page: 'info', slug: 'terms' }) },
  ];

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#f8fafc] text-slate-900">
      {/* Slim Top Utility & Announcement Bar */}
      <div className="bg-slate-900 px-3 py-1.5 sm:px-4 sm:py-2 text-center text-[11px] sm:text-xs font-medium text-slate-200">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <span className="mx-auto truncate max-w-full sm:hidden">{mobileBannerText}</span>
          <span className="hidden sm:inline truncate max-w-full">{bannerText}</span>
          <div className="hidden sm:flex items-center gap-4 text-[11px] text-slate-300 shrink-0">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Phone className="h-3 w-3 text-emerald-400" />
              {phone}
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <MapPin className="h-3 w-3 text-emerald-400" />
              {city}, Pakistan
            </span>
            <span className="hidden md:inline text-slate-600" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hidden md:inline-flex items-center whitespace-nowrap text-[11px] font-medium text-slate-400 transition-colors hover:text-emerald-300 hover:underline underline-offset-4"
            >
              Admin Access
            </button>
          </div>
        </div>
      </div>

      {/* Main Sticky Storefront Header */}
      <header className="sp-glass sticky top-0 z-40 border-b border-slate-200 shadow-xs">
        <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6 lg:gap-8 min-w-0">
            <button
              type="button"
              onClick={() => {
                onNavigate({ page: 'home' });
                setMobileMenuOpen(false);
              }}
              className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg"
            >
              <Logo size="md" />
            </button>

            <nav className="hidden md:flex items-center gap-1" aria-label="Storefront navigation">
              {navLinks.map((link) => (
                <button
                  key={link.label}
                  type="button"
                  onClick={link.onClick}
                  className={`min-h-[40px] rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    link.active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </nav>
          </div>

          <form onSubmit={handleSearchSubmit} className="hidden lg:flex flex-1 max-w-md min-w-0">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search atta, basmati rice, oil, tea, snacks..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </form>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' })
              }
              className="hidden md:inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <User className="h-4 w-4 text-emerald-600" />
              <span className="max-w-[110px] truncate">
                {customer ? customer.fullName.split(' ')[0] : 'Sign In'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setDrawerOpen(true);
              }}
              aria-label={`Open shopping cart (${itemCount} items)`}
              className="inline-flex min-h-[40px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0 sm:gap-2 sm:px-3.5"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Cart</span>
              <span className="rounded-md bg-emerald-800/90 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                {itemCount}
              </span>
            </button>

            <button
              ref={menuToggleBtnRef}
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-storefront-drawer"
              className="inline-flex h-10 w-10 min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Full-Width Responsive Search Bar Below Header (Mobile & Tablet) */}
      <div className="border-b border-slate-200 bg-white px-3 py-2.5 sm:px-6 lg:hidden">
        <form onSubmit={handleSearchSubmit} className="mx-auto max-w-7xl">
          <div className="relative flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search atta, rice, oil, tea, snacks..."
                aria-label="Search storefront products"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <button
              type="submit"
              className="min-h-[38px] shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
            >
              Search
            </button>
          </div>
        </form>
      </div>

      {/* Polished Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile storefront menu"
        >
          {/* Backdrop closes drawer cleanly on outside tap */}
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px] transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div
            id="mobile-storefront-drawer"
            ref={mobileDrawerRef}
            className="fixed inset-y-0 right-0 z-10 flex w-full max-w-[320px] flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <Logo size="sm" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  menuToggleBtnRef.current?.focus();
                }}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Mobile navigation links">
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
                {navLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.label}
                      type="button"
                      onClick={link.onClick}
                      className={`flex w-full min-h-[48px] items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors ${
                        link.active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            link.active ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{link.label}</span>
                      </span>
                      <ChevronRight
                        className={`h-4 w-4 shrink-0 ${
                          link.active ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    onNavigate(
                      customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' }
                    );
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full min-h-[48px] items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors ${
                    route.page === 'auth'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <User
                      className={`h-4 w-4 shrink-0 ${
                        route.page === 'auth' ? 'text-emerald-600' : 'text-emerald-600'
                      }`}
                    />
                    <span className="truncate">
                      {customer ? `Customer Account (${customer.fullName.split(' ')[0]})` : 'Customer Account / Sign In'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                </button>
              </div>

              <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-xs text-slate-600 space-y-2">
                <p className="font-bold text-slate-900">{storeName}</p>
                <p className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="font-mono font-semibold text-slate-800">{phone}</span>
                </p>
                <p className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{city}, Pakistan · Cash on Delivery</span>
                </p>
              </div>
            </nav>

            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setDrawerOpen(true);
                }}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <ShoppingBag className="h-4 w-4" />
                View Shopping Cart ({itemCount})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Page Content */}
      <main className="flex-1 min-w-0">{children}</main>

      {/* Classic Multi-Column Storefront Footer (Collapsible on Mobile) */}
      <footer className="mt-16 border-t border-slate-800 bg-slate-950 text-slate-300">
        {/* Desktop Footer Columns */}
        <div className="hidden md:grid mx-auto max-w-7xl grid-cols-12 gap-8 px-6 py-14 lg:px-8">
          <div className="col-span-4 space-y-3.5 pr-4">
            <Logo light size="md" />
            <p className="text-xs leading-relaxed text-slate-400">
              {storeName} — Trusted Pakistani groceries, pantry staples, beverages, dairy, and
              household essentials delivered fresh to your doorstep.
            </p>
            <p className="text-xs text-slate-400">
              {address}, {city}, Pakistan
            </p>
          </div>

          <div className="col-span-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Shop</h4>
            <ul className="mt-4 space-y-2.5 text-xs">
              {shopLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="text-left text-slate-400 transition-colors hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Customer Support</h4>
            <ul className="mt-4 space-y-2.5 text-xs">
              {supportLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="text-left text-slate-400 transition-colors hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Information</h4>
            <ul className="mt-4 space-y-2.5 text-xs">
              {infoLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="text-left text-slate-400 transition-colors hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-2 space-y-2.5 text-xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Contact Info</h4>
            <p className="font-mono font-semibold text-emerald-400">Helpline: {phone}</p>
            <p className="text-slate-400 leading-relaxed">
              {address}, {city}, Pakistan
            </p>
            <p className="text-slate-400">
              Local: {shipping?.localEstimatedTime || 'Same Day'} · Nationwide COD
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-slate-400 underline-offset-4 transition-colors hover:text-emerald-300 hover:underline"
              >
                Admin Access
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Collapsible Footer */}
        <div className="md:hidden px-4 py-8 space-y-4">
          <div className="space-y-2.5 pb-2 border-b border-slate-800">
            <Logo light size="md" />
            <p className="text-xs leading-relaxed text-slate-400">
              {storeName} — Fresh Pakistani groceries &amp; household essentials delivered across Pakistan.
            </p>
          </div>

          <details className="group border-b border-slate-800 pb-2">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-wider text-white">
              Shop
              <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="space-y-2 pb-2 pt-1 text-xs">
              {shopLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="min-h-[36px] text-slate-300 hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </details>

          <details className="group border-b border-slate-800 pb-2">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-wider text-white">
              Customer Support
              <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="space-y-2 pb-2 pt-1 text-xs">
              {supportLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="min-h-[36px] text-slate-300 hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </details>

          <details className="group border-b border-slate-800 pb-2">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-wider text-white">
              Information
              <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="space-y-2 pb-2 pt-1 text-xs">
              {infoLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="min-h-[36px] text-slate-300 hover:text-emerald-300"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </details>

          <details open className="group pb-1">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-wider text-white">
              Contact Info
              <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-2 pb-2 pt-1 text-xs">
              <p className="font-mono font-semibold text-emerald-400">Helpline: {phone}</p>
              <p className="text-slate-400">
                {address}, {city}, Pakistan
              </p>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[36px] text-slate-400 hover:text-emerald-300 underline-offset-4 hover:underline"
              >
                Admin Access
              </button>
            </div>
          </details>
        </div>

        <div className="border-t border-slate-800 px-4 py-4 text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} {storeName}. All prices in PKR.
        </div>
      </footer>

      {/* Slide-out Shopping Cart Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Your Shopping Cart"
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Your Shopping Cart</h3>
                <p className="text-xs text-slate-500">{itemCount} item(s) selected</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close cart drawer"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-50/50 p-5 space-y-3.5">
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
                    <ShoppingBag className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">Your cart is empty</p>
                  <p className="text-xs text-slate-500">
                    Add Pakistani groceries, drinks, or household essentials to get started.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({ page: 'shop' });
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Browse Products
                  </button>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.productId}
                    className="sp-3d-panel flex gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        {formatCurrency(item.unitPrice, currency)}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                            className="p-2 text-slate-600 hover:bg-slate-200/60 rounded-l-xl"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 font-mono text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                            className="p-2 text-slate-600 hover:bg-slate-200/60 rounded-r-xl"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600">Items Subtotal</span>
                  <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    {formatCurrency(subtotal, currency)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Delivery charges &amp; promo coupons calculated cleanly at checkout.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({ page: 'cart' });
                    }}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    View Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({ page: 'checkout' });
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Checkout
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
