import {
  ArrowLeft,
  Clock,
  FileText,
  HelpCircle,
  MapPin,
  Phone,
  RotateCcw,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type { ShippingSettings, StoreRoute } from '../../types/index.ts';

interface StoreInfoPageProps {
  slug: 'about' | 'contact' | 'faq' | 'returns' | 'privacy' | 'terms';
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
  onNavigate: (route: StoreRoute) => void;
}

export function StoreInfoPage({ slug, shipping, storeInfo, onNavigate }: StoreInfoPageProps) {
  const storeName = storeInfo?.businessName || 'StockPilot General Store';
  const address = storeInfo?.businessAddress || 'Main Circular Road, Farid Town';
  const city = storeInfo?.city || 'Sahiwal';
  const phone = storeInfo?.businessPhone || '03079800829';
  const email = storeInfo?.email || 'support@stockpilot.pk';

  const pages: Record<
    StoreInfoPageProps['slug'],
    {
      eyebrow: string;
      title: string;
      subtitle: string;
      icon: typeof Store;
    }
  > = {
    about: {
      eyebrow: 'About Our Store',
      title: `About ${storeName}`,
      subtitle: `Serving ${city} and nationwide households with genuine Pakistani groceries, pantry staples, and daily essentials.`,
      icon: Store,
    },
    contact: {
      eyebrow: 'Customer Support',
      title: 'Contact Us',
      subtitle: 'Reach our Sahiwal store desk for order assistance, bulk grocery inquiries, or payment verification support.',
      icon: Phone,
    },
    faq: {
      eyebrow: 'Help Center',
      title: 'Frequently Asked Questions',
      subtitle: 'Quick answers on Cash on Delivery, Bank / Raast transfers, delivery timelines, and live inventory.',
      icon: HelpCircle,
    },
    returns: {
      eyebrow: 'Store Policy',
      title: 'Return & Replacement Policy',
      subtitle: 'Transparent guidelines for damaged, expired, or incorrect items delivered to your doorstep.',
      icon: RotateCcw,
    },
    privacy: {
      eyebrow: 'Legal & Security',
      title: 'Privacy Policy',
      subtitle: 'How StockPilot protects your customer account, delivery addresses, and uploaded payment receipts.',
      icon: ShieldCheck,
    },
    terms: {
      eyebrow: 'Legal',
      title: 'Terms & Conditions',
      subtitle: 'Standard terms governing online grocery orders, pricing in PKR, and nationwide dispatch.',
      icon: FileText,
    },
  };

  const meta = pages[slug];
  const Icon = meta.icon;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'home' })}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Home
        </button>
      </div>

      <div className="sp-3d-panel rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4 border-b border-slate-100 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{meta.eyebrow}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {meta.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">{meta.subtitle}</p>
          </div>
        </div>

        {slug === 'about' && (
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <p>
              <strong>{storeName}</strong> operates from {address}, {city}, Pakistan, offering direct
              access to fresh atta, basmati rice, cooking oils, dairy, beverages, personal care, and
              household cleaners—all synchronized directly with our live store inventory system.
            </p>
            <p>
              Every product listed online reflects real-time stock quantities and transparent PKR pricing.
              Orders placed in {shipping?.localCity || city} are eligible for same-day local rider
              dispatch, while nationwide orders across Lahore, Islamabad, Rawalpindi, Karachi, Multan,
              and Faisalabad ship via verified courier partners.
            </p>
            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-bold text-slate-900">100% Genuine Brands</p>
                <p className="mt-1 text-slate-600">Sourced directly from authorized Pakistani distributors.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-bold text-slate-900">Live Stock Accuracy</p>
                <p className="mt-1 text-slate-600">Inventory updates automatically with every store order.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-bold text-slate-900">Flexible Payments</p>
                <p className="mt-1 text-slate-600">Cash on Delivery &amp; verified Bank / Raast transfers.</p>
              </div>
            </div>
          </div>
        )}

        {slug === 'contact' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Phone className="h-4 w-4" />
                Customer Helpline
              </p>
              <p className="font-mono text-lg font-bold text-slate-900">{phone}</p>
              <p className="text-xs text-slate-600">Available daily 9:00 AM – 10:00 PM PKT</p>
              <p className="text-xs text-slate-600">Email: {email}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <MapPin className="h-4 w-4" />
                Store Location
              </p>
              <p className="font-semibold text-slate-900">{storeName}</p>
              <p className="text-xs text-slate-600">
                {address}, {city}, Pakistan
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-600 pt-1">
                <Clock className="h-3.5 w-3.5 text-emerald-600" />
                Local Delivery: {shipping?.localEstimatedTime || 'Same Day (2-4 Hours)'}
              </p>
            </div>
          </div>
        )}

        {slug === 'faq' && (
          <div className="divide-y divide-slate-200 text-sm">
            {[
              {
                q: 'How does Bank / Raast Transfer verification work?',
                a: 'Select Bank Transfer at checkout to view our Meezan Bank and Raast account details, transfer your exact order total, and upload a screenshot or PDF of your transfer receipt on the next step. Our team verifies the receipt and updates your order status from Pending Verification to Paid.',
              },
              {
                q: 'Do you offer Cash on Delivery (COD)?',
                a: 'Yes! Cash on Delivery is available both locally in Sahiwal and nationwide across major Pakistani cities.',
              },
              {
                q: 'How long does delivery take?',
                a: `Orders inside ${shipping?.localCity || 'Sahiwal'} typically arrive in ${shipping?.localEstimatedTime || '2–4 hours (same day)'}. Nationwide courier orders take ${shipping?.nationwideEstimatedTime || '2–4 working days'}.`,
              },
              {
                q: 'What happens if my uploaded bank receipt is rejected?',
                a: 'You will see the exact rejection reason inside My Orders under your Customer Account and can upload a corrected screenshot or PDF receipt directly on that order.',
              },
            ].map((item) => (
              <div key={item.q} className="py-4 first:pt-0 last:pb-0 space-y-1">
                <h2 className="font-bold text-slate-900">{item.q}</h2>
                <p className="text-slate-600 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        )}

        {slug === 'returns' && (
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <p>
              We stand behind the freshness and authenticity of every item dispatched by {storeName}.
              If you receive a damaged, leaked, expired, or incorrect product, please contact our
              helpline at <strong className="font-mono">{phone}</strong> within <strong>24 hours</strong>{' '}
              of delivery with your order number.
            </p>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>
                Unopened dry groceries, household supplies, and sealed packages may be returned or
                exchanged within 48 hours of delivery.
              </li>
              <li>
                Perishable chilled dairy and fresh items must be reported upon parcel inspection or
                within 6 hours of delivery.
              </li>
              <li>
                Approved refunds for Bank Transfer orders are settled back to the sender&apos;s bank
                or Raast account within 2–3 business days after parcel inspection.
              </li>
            </ul>
          </div>
        )}

        {slug === 'privacy' && (
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <p>
              {storeName} collects only the information necessary to process orders, arrange courier
              deliveries, and verify bank transfer payments.
            </p>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>
                Customer passwords are salted and hashed securely; we never store plaintext passwords or
                card CVV numbers.
              </li>
              <li>
                Uploaded Bank Transfer receipts are stored in private server storage and are accessible
                strictly to the authenticated customer who placed the order and authorized store
                administrators.
              </li>
              <li>
                For account updates or deletion inquiries, contact our helpline at{' '}
                <strong className="font-mono">{phone}</strong>.
              </li>
            </ul>
          </div>
        )}

        {slug === 'terms' && (
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <p>
              By placing an order on {storeName}, you agree to provide accurate Pakistani mobile
              contact details and a complete delivery address so our riders or courier partners can
              complete dispatch without delay.
            </p>
            <ul className="list-disc pl-5 space-y-2 text-slate-600">
              <li>All prices are displayed in Pakistani Rupees (PKR) and verified server-side at checkout.</li>
              <li>
                Bank Transfer orders require a valid transfer receipt upload before submission and
                dispatch confirmation upon receipt verification.
              </li>
              <li>
                Orders can be requested for cancellation directly from your customer account prior to
                courier dispatch.
              </li>
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Browse Products
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'account', tab: 'orders' })}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Track My Order
          </button>
        </div>
      </div>
    </div>
  );
}
