import React, { useState } from 'react';
import {
  ArrowRight,
  Lock,
  MapPin,
  Menu,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingBag,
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
    email: string;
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
  const currency = storeInfo?.currency || 'PKR';

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate({ page: 'shop', search: searchInput.trim() });
    setMobileMenuOpen(false);
  };

  const navLinks: Array<{ label: string; active: boolean; onClick: () => void }> = [
    {
      label: 'Home',
      active: route.page === 'home',
      onClick: () => {
        onNavigate({ page: 'home' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'Shop',
      active: route.page === 'shop',
      onClick: () => {
        onNavigate({ page: 'shop' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'Categories',
      active: route.page === 'categories',
      onClick: () => {
        onNavigate({ page: 'categories' });
        setMobileMenuOpen(false);
      },
    },
    {
      label: 'My Orders',
      active: route.page === 'account',
      onClick: () => {
        onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' });
        setMobileMenuOpen(false);
      },
    },
  ];

  const bannerText =
    shipping?.storefrontBannerText ||
    'Same-Day Delivery in Sahiwal · Nationwide Cash on Delivery Across Pakistan';

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Slim Top Announcement Bar */}
      <div className="bg-slate-900 px-4 py-2 text-center text-xs font-medium text-slate-100">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span className="mx-auto sm:mx-0">{bannerText}</span>
          <div className="hidden sm:flex items-center gap-4 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3 text-emerald-400" />
              {storeInfo?.businessPhone || '+92 300 4567890'}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-emerald-400" />
              {storeInfo?.city || 'Sahiwal'}, Pakistan
            </span>
          </div>
        </div>
      </div>

      {/* Main Sticky Storefront Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              className="focus:outline-none"
            >
              <Logo size="md" />
            </button>

            <nav className="hidden md:flex items-center gap-1" aria-label="Storefront navigation">
              {navLinks.map((link) => (
                <button
                  key={link.label}
                  type="button"
                  onClick={link.onClick}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    link.active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </nav>
          </div>

          <form onSubmit={handleSearchSubmit} className="hidden lg:flex flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search atta, basmati rice, oil, tea, snacks..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' })
              }
              className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <User className="h-4 w-4 text-emerald-600" />
              <span className="max-w-[110px] truncate">
                {customer ? customer.fullName.split(' ')[0] : 'Sign In'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open shopping cart"
              className="relative inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                {itemCount}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAdmin}
              title="Open Admin Portal"
              className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Lock className="h-3.5 w-3.5" />
              Admin
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 space-y-3 md:hidden">
            <form onSubmit={handleSearchSubmit}>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Pakistani groceries..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm"
                />
              </div>
            </form>
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.label}
                  type="button"
                  onClick={link.onClick}
                  className={`rounded-lg px-3 py-2 text-left text-sm font-semibold ${
                    link.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-700'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' });
                  setMobileMenuOpen(false);
                }}
                className="text-xs font-semibold text-emerald-700"
              >
                {customer ? `Account (${customer.fullName})` : 'Customer Sign In / Register'}
              </button>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-xs font-semibold text-slate-600"
              >
                Admin Portal
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Page Content */}
      <main className="flex-1">{children}</main>

      {/* Storefront Footer */}
      <footer className="mt-16 border-t border-slate-200 bg-slate-900 text-slate-300">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <Logo light size="md" />
            <p className="text-xs leading-relaxed text-slate-400">
              {storeInfo?.businessName || 'StockPilot General Store'} — Trusted Pakistani groceries, pantry
              staples, beverages, dairy, and household essentials delivered to your doorstep.
            </p>
            <p className="text-xs text-slate-400">
              {storeInfo?.businessAddress || 'Main Farid Town Road, Block Z'}, {storeInfo?.city || 'Sahiwal'},
              Pakistan
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Shop Store</h4>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate({ page: 'shop' })} className="hover:text-white">
                  All Products
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'shop', filter: 'featured' })}
                  className="hover:text-white"
                >
                  Featured Items
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'shop', filter: 'offers' })}
                  className="hover:text-white"
                >
                  Special Discounts
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'categories' })}
                  className="hover:text-white"
                >
                  Browse Categories
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Customer Service</h4>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(customer ? { page: 'account', tab: 'orders' } : { page: 'auth', mode: 'login' })
                  }
                  className="hover:text-white"
                >
                  Track My Order
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate({ page: 'cart' })} className="hover:text-white">
                  Shopping Cart
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'checkout' })}
                  className="hover:text-white"
                >
                  Cash on Delivery Checkout
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenAdmin} className="text-emerald-400 hover:underline">
                  Store Administrator Login
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Delivery Coverage</h4>
            <p className="text-slate-400">
              <strong className="text-white">Local ({shipping?.localCity || 'Sahiwal'}):</strong>{' '}
              {shipping?.localEstimatedTime || 'Same Day (2-4 Hours)'}
            </p>
            <p className="text-slate-400">
              <strong className="text-white">Nationwide:</strong> Lahore, Islamabad, Rawalpindi, Karachi,
              Multan, Faisalabad &amp; across Pakistan
            </p>
            <p className="pt-1 text-emerald-400 font-semibold">
              Helpline: {storeInfo?.businessPhone || '+92 300 4567890'}
            </p>
          </div>
        </div>
        <div className="border-t border-slate-800 px-4 py-4 text-center text-[11px] text-slate-500">
          © {new Date().getFullYear()} {storeInfo?.businessName || 'StockPilot General Store'}. All prices in
          PKR.
        </div>
      </footer>

      {/* Slide-out Shopping Cart Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Your Shopping Cart</h3>
                <p className="text-xs text-slate-500">{itemCount} item(s) selected</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close cart drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Browse Products
                  </button>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex gap-3 rounded-xl border border-slate-200 p-3"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-16 w-16 shrink-0 rounded-lg object-cover border border-slate-100"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="font-mono text-xs font-semibold text-emerald-700">
                        {formatCurrency(item.unitPrice, currency)}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-lg border border-slate-200">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                            className="p-1 text-slate-600 hover:bg-slate-100"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 font-mono text-xs font-semibold">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                            className="p-1 text-slate-600 hover:bg-slate-100"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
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
              <div className="border-t border-slate-200 bg-slate-50 p-5 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600">Items Subtotal</span>
                  <span className="font-mono text-base font-bold text-slate-900">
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
                    className="rounded-lg border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    View Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({ page: 'checkout' });
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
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
