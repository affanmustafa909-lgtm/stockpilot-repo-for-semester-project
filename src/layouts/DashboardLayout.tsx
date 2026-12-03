import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ExternalLink,
  FileText,
  FolderTree,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { Logo } from '../components/ui/Logo.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest, DATA_CHANGED_EVENT } from '../services/apiClient.ts';
import type { DashboardData, NavPage } from '../types/index.ts';

interface DashboardLayoutProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onOpenStorefront?: () => void;
  children: React.ReactNode;
}

const navItems: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'purchases', label: 'Purchases', icon: ShoppingCart },
  { id: 'sales', label: 'Sales', icon: Receipt },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'online-store', label: 'Online Store', icon: Store },
  { id: 'online-orders', label: 'Online Orders', icon: ShoppingBag },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'delivery', label: 'Delivery Zones', icon: MapPin },
  { id: 'shipping-settings', label: 'Shipping Rules', icon: Truck },
  { id: 'coupons', label: 'Coupons', icon: Tag },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const pageMeta: Record<NavPage, { title: string; breadcrumb: string }> = {
  dashboard: { title: 'Dashboard', breadcrumb: 'Overview' },
  products: { title: 'Products', breadcrumb: 'Catalog' },
  categories: { title: 'Categories', breadcrumb: 'Catalog' },
  suppliers: { title: 'Suppliers', breadcrumb: 'Procurement' },
  purchases: { title: 'Purchases', breadcrumb: 'Procurement' },
  sales: { title: 'Sales & POS', breadcrumb: 'Transactions' },
  invoices: { title: 'Invoices', breadcrumb: 'Transactions' },
  inventory: { title: 'Inventory', breadcrumb: 'Stock Control' },
  reports: { title: 'Reports & Analytics', breadcrumb: 'Insights' },
  'online-store': { title: 'Online Store', breadcrumb: 'E-Commerce' },
  'online-orders': { title: 'Online Orders', breadcrumb: 'E-Commerce' },
  customers: { title: 'Customers', breadcrumb: 'E-Commerce' },
  delivery: { title: 'Delivery Management', breadcrumb: 'Logistics' },
  'shipping-settings': { title: 'Shipping Settings', breadcrumb: 'Logistics' },
  coupons: { title: 'Coupons & Promotions', breadcrumb: 'Marketing' },
  settings: { title: 'Settings', breadcrumb: 'Administration' },
};

export function DashboardLayout({ activePage, onNavigate, onOpenStorefront, children }: DashboardLayoutProps) {
  const { adminProfile, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alerts, setAlerts] = useState<DashboardData['lowStockAlerts']>([]);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarBroken(false);
  }, [adminProfile?.profilePicture]);

  useEffect(() => {
    let active = true;
    const loadAlerts = () => {
      apiRequest<DashboardData>('/api/dashboard')
        .then((data) => {
          if (active) {
            setAlerts(data.lowStockAlerts || []);
          }
        })
        .catch(() => {
          // Handled silently in header badge; page views show explicit errors
        });
    };

    loadAlerts();
    window.addEventListener(DATA_CHANGED_EVENT, loadAlerts);
    return () => {
      active = false;
      window.removeEventListener(DATA_CHANGED_EVENT, loadAlerts);
    };
  }, [activePage]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [sidebarOpen]);

  const currentMeta = pageMeta[activePage];
  const initials = (adminProfile?.fullName || 'Admin')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSelectNav = (page: NavPage) => {
    onNavigate(page);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <Logo light size="md" />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
                {item.id === 'inventory' && alerts.length > 0 && (
                  <span
                    className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      isActive ? 'bg-emerald-700 text-white' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {alerts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3 space-y-1.5">
          <div className="mb-1 px-3 py-1.5">
            <p className="truncate text-xs font-semibold text-white">
              {adminProfile?.businessName || 'StockPilot General Store'}
            </p>
            <p className="truncate text-[11px] text-slate-400">{adminProfile?.email}</p>
          </div>
          {onOpenStorefront && (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onOpenStorefront();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-emerald-300 transition-colors hover:bg-emerald-500/15 lg:hidden"
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              <span>View Storefront</span>
            </button>
          )}
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-red-500/15 hover:text-red-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
                <span>StockPilot</span>
                <span aria-hidden="true">/</span>
                <span>{currentMeta.breadcrumb}</span>
                <span aria-hidden="true">/</span>
                <span className="font-medium text-slate-700">{currentMeta.title}</span>
              </div>
              <h1 className="truncate text-base sm:text-lg font-bold tracking-tight text-slate-900">
                {currentMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {onOpenStorefront && (
              <button
                type="button"
                onClick={onOpenStorefront}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View Storefront
              </button>
            )}
            {/* Real Low-Stock Alerts Notification Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Stock alerts"
                className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-md bg-amber-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 rounded-xl border border-slate-200 bg-white shadow-lg">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <span className="text-sm font-semibold text-slate-900">Stock Alerts</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {alerts.length} attention needed
                    </span>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {alerts.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        All inventory SKUs are above minimum stock levels.
                      </div>
                    ) : (
                      alerts.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onNavigate('inventory');
                          }}
                          className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              item.quantity === 0 ? 'text-red-600' : 'text-amber-600'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {item.sku} · Qty {item.quantity} (Min {item.minStockLevel})
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-100 p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigate('inventory');
                      }}
                      className="w-full rounded-lg py-1.5 text-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      Open Inventory Control
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-slate-50"
              >
                {adminProfile?.profilePicture && !avatarBroken ? (
                  <img
                    src={adminProfile.profilePicture}
                    alt={adminProfile?.fullName || 'Administrator'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                    className="h-7 w-7 rounded-md object-cover border border-slate-200"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-semibold text-white">
                    {initials}
                  </div>
                )}
                <div className="hidden sm:block">
                  <p className="max-w-[130px] truncate text-xs font-semibold text-slate-900">
                    {adminProfile?.fullName || 'Administrator'}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {adminProfile?.role?.replace('_', ' ') || 'Admin'}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
                  <div className="border-b border-slate-100 px-3.5 py-2">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {adminProfile?.fullName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{adminProfile?.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('settings');
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-400" />
                    Settings & Access Control
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
