import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  Minus,
  Package,
  Plus,
  Send,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCart } from '../../contexts/CartContext.tsx';
import { customerApiRequest, publicApiRequest, useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { StoreRoute, StorefrontProduct } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';

interface AssistantProductItem {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  description: string;
  imageUrl: string | null;
  sellingPrice: number;
  compareAtPrice: number | null;
  quantity: number;
  minStockLevel: number;
  isFeatured: boolean;
  inStock: boolean;
}

interface AssistantGroceryPlanItem extends AssistantProductItem {
  recommendedQty: number;
  lineTotal: number;
  isEstimate: true;
}

interface AssistantGroceryPlan {
  budgetPkr: number;
  totalPkr: number;
  remainingPkr: number;
  withinBudget: boolean;
  overBudgetBy: number;
  isEstimate: true;
  requiresConfirmation: true;
  note: string;
  items: AssistantGroceryPlanItem[];
}

interface AssistantComparisonResult {
  products: AssistantProductItem[];
  cheapestInStockId: string | null;
  cheapestOverallId: string | null;
  priceDifferencePkr: number | null;
}

interface AssistantAlternativesResult {
  requestedQuery: string;
  status: 'out_of_stock' | 'not_carried' | 'available';
  matchedUnavailableProduct: AssistantProductItem | null;
  alternatives: AssistantProductItem[];
  autoReplaced: false;
}

interface AssistantOrderSupportResult {
  authenticated: boolean;
  found: boolean;
  message: string;
  orders: Array<{
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentMethod: string;
    paymentStatus: string;
    shippingStatus: string;
    courierName: string;
    trackingNumber: string;
    city: string;
    totalAmount: number;
    deliveryCharge: number;
    createdAt: string;
    canCancelOnline: boolean;
    canRequestCancellation: boolean;
    items: Array<{
      productName: string;
      sku: string;
      quantity: number;
      lineTotal: number;
    }>;
  }>;
  policies: {
    cancellationRule: string;
    returnRule: string;
    codRule: string;
    storePhone: string;
    storeCity: string;
    storeName: string;
  };
}

interface AssistantChatResponse {
  reply: string;
  language: 'en' | 'ur' | 'roman-ur';
  provider?: 'grok' | 'gemini';
  model: string;
  latencyMs?: number;
  fallbackUsed?: boolean;
  suggestedProducts: AssistantProductItem[];
  comparison: AssistantComparisonResult | null;
  alternatives: AssistantAlternativesResult | null;
  groceryPlan: AssistantGroceryPlan | null;
  orderSupport: AssistantOrderSupportResult | null;
  requiresConfirmation: boolean;
}

interface EditablePlanRow {
  product: AssistantGroceryPlanItem;
  qty: number;
  selected: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  data?: AssistantChatResponse;
  editablePlan?: EditablePlanRow[];
  confirmedAdded?: boolean;
}

interface AiShoppingAssistantProps {
  currency?: string;
  onNavigate: (route: StoreRoute) => void;
}

const QUICK_PROMPTS = [
  {
    label: 'Grocery list under Rs. 3,000',
    text: 'Make a household grocery list under Rs. 3,000.',
  },
  {
    label: 'Roman Urdu: Rs. 3,000 rashan',
    text: 'Mujhe 3000 PKR mein monthly grocery list bana dein.',
  },
  {
    label: 'اردو: سستا راشن لسٹ',
    text: 'مجھے 3000 روپے میں ماہانہ راشن کی لسٹ بنا دیں۔',
  },
  {
    label: 'Track my order',
    text: 'What is the status of my latest order?',
  },
];

const ProductThumb = memo(function ProductThumb({
  imageUrl,
  name,
}: {
  imageUrl: string | null;
  name: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!imageUrl || broken) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <Package className="h-5 w-5" />
      </div>
    );
  }
  return (
    <img
      src={imageUrl}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
    />
  );
});

interface AssistantMessagesViewProps {
  messages: ChatMessage[];
  sending: boolean;
  confirmingMsgId: string | null;
  currency: string;
  onQuickPrompt: (text: string) => void;
  onRetryFailedMessage: (errorMsgId: string, promptText: string) => void;
  onTogglePlanItem: (msgId: string, productId: string) => void;
  onUpdatePlanItemQty: (msgId: string, productId: string, delta: number) => void;
  onRemovePlanItem: (msgId: string, productId: string) => void;
  onConfirmPlanToCart: (msgId: string, rows: EditablePlanRow[]) => void;
  onConfirmSingleAdd: (item: AssistantProductItem) => void;
  onNavigateAndClose: (route: StoreRoute) => void;
}

const AssistantMessagesView = memo(function AssistantMessagesView({
  messages,
  sending,
  confirmingMsgId,
  currency,
  onQuickPrompt,
  onRetryFailedMessage,
  onTogglePlanItem,
  onUpdatePlanItemQty,
  onRemovePlanItem,
  onConfirmPlanToCart,
  onConfirmSingleAdd,
  onNavigateAndClose,
}: AssistantMessagesViewProps) {
  if (messages.length === 0) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
            <MessageSquare className="h-4 w-4" />
            Smart Grocery &amp; Order Assistant
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Ask in English, Urdu, or Roman Urdu for PKR budget grocery plans, product
            comparisons, in-stock alternatives, or tracking on your signed-in orders.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Try Asking
          </p>
          <div className="grid grid-cols-1 gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => onQuickPrompt(q.text)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
              >
                <span className="block font-semibold text-slate-900">{q.label}</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">{q.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-2`}
        >
          <div
            dir="auto"
            className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
              msg.role === 'user'
                ? 'bg-emerald-600 text-white'
                : msg.error
                  ? 'border border-red-200 bg-red-50 text-red-800'
                  : 'border border-slate-200 bg-white text-slate-800'
            }`}
          >
            {msg.error && (
              <div className="mb-1 flex items-center gap-1.5 font-bold text-red-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                Assistant Unavailable
              </div>
            )}
            <p>{msg.text}</p>
            {msg.error && (
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  const errIdx = messages.indexOf(msg);
                  const previousUserMsg = [...messages]
                    .slice(0, errIdx)
                    .reverse()
                    .find((m) => m.role === 'user');
                  if (previousUserMsg) {
                    onRetryFailedMessage(msg.id, previousUserMsg.text);
                  }
                }}
                className="mt-2 inline-flex min-h-[32px] items-center rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100/60 disabled:opacity-50"
              >
                Retry Request
              </button>
            )}
          </div>

          {/* Editable Smart Grocery List Card */}
          {msg.editablePlan && msg.editablePlan.length > 0 && msg.data?.groceryPlan && (
            <div className="w-full rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div>
                  <p className="text-xs font-bold text-slate-900">Editable Grocery Checklist</p>
                  <p className="text-[11px] text-slate-500">
                    Estimated quantities · Target max{' '}
                    {formatCurrency(msg.data.groceryPlan.budgetPkr, currency)}
                  </p>
                </div>
                {(() => {
                  const liveTotal = msg.editablePlan
                    .filter((r) => r.selected)
                    .reduce((s, r) => s + r.product.sellingPrice * r.qty, 0);
                  const over = liveTotal > msg.data.groceryPlan.budgetPkr;
                  return (
                    <div className="text-right">
                      <p
                        className={`font-mono text-xs font-bold tabular-nums ${
                          over ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(liveTotal, currency)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {over
                          ? `Over by ${formatCurrency(liveTotal - msg.data.groceryPlan.budgetPkr, currency)}`
                          : 'Within budget'}
                      </p>
                    </div>
                  );
                })()}
              </div>

              <div className="divide-y divide-slate-100">
                {msg.editablePlan.map((row) => (
                  <div key={row.product.id} className="flex items-center gap-2 py-2">
                    <button
                      type="button"
                      onClick={() => onTogglePlanItem(msg.id, row.product.id)}
                      aria-label={`Select ${row.product.name}`}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        row.selected
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {row.selected && <Check className="h-3 w-3" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {row.product.name}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatCurrency(row.product.sellingPrice, currency)} × {row.qty} · Stock{' '}
                        {row.product.quantity}
                      </p>
                    </div>

                    <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => onUpdatePlanItemQty(msg.id, row.product.id, -1)}
                        className="p-1.5 text-slate-600 hover:bg-slate-200"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono text-[11px] font-bold">
                        {row.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdatePlanItemQty(msg.id, row.product.id, 1)}
                        className="p-1.5 text-slate-600 hover:bg-slate-200"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemovePlanItem(msg.id, row.product.id)}
                      aria-label={`Remove ${row.product.name}`}
                      className="shrink-0 p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={confirmingMsgId === msg.id}
                onClick={() => onConfirmPlanToCart(msg.id, msg.editablePlan!)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {msg.confirmedAdded ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Added — Confirm Again to Add More
                  </>
                ) : (
                  <>
                    <ShoppingCart className="h-3.5 w-3.5" />
                    {confirmingMsgId === msg.id
                      ? 'Confirming Live Stock...'
                      : 'Confirm & Add Selected to Cart'}
                  </>
                )}
              </button>
            </div>
          )}

          {/* Unavailable Item Alternatives Banner */}
          {msg.data?.alternatives &&
            msg.data.alternatives.status !== 'available' &&
            msg.data.alternatives.alternatives.length > 0 && (
              <div className="w-full rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs space-y-1">
                <p className="font-bold text-amber-900">
                  {msg.data.alternatives.matchedUnavailableProduct
                    ? `"${msg.data.alternatives.matchedUnavailableProduct.name}" is out of stock`
                    : `"${msg.data.alternatives.requestedQuery}" is currently unavailable`}
                </p>
                <p className="text-[11px] text-amber-800">
                  Showing real in-stock alternatives below. Nothing is replaced automatically.
                </p>
              </div>
            )}

          {/* Product Comparison Summary */}
          {msg.data?.comparison && msg.data.comparison.products.length >= 2 && (
            <div className="w-full rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                <span className="font-bold text-slate-900">Side-by-Side Comparison</span>
                {msg.data.comparison.priceDifferencePkr !== null && (
                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                    Diff: {formatCurrency(msg.data.comparison.priceDifferencePkr, currency)}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {msg.data.comparison.products.map((cp) => (
                  <div
                    key={cp.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{cp.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {cp.categoryName} · {cp.inStock ? `${cp.quantity} in stock` : 'Out of stock'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-slate-900">
                      {formatCurrency(cp.sellingPrice, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Suggested Product Cards */}
          {msg.data &&
            !msg.editablePlan?.length &&
            msg.data.suggestedProducts.length > 0 && (
              <div className="w-full space-y-2">
                {msg.data.suggestedProducts.slice(0, 5).map((prod) => (
                  <div
                    key={prod.id}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5"
                  >
                    <ProductThumb imageUrl={prod.imageUrl} name={prod.name} />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onNavigateAndClose({ page: 'product', productId: prod.id })}
                        className="flex items-center gap-1 text-left text-xs font-bold text-slate-900 hover:text-emerald-700"
                      >
                        <span className="truncate">{prod.name}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                      </button>
                      <p className="text-[11px] text-slate-500">
                        {prod.categoryName} ·{' '}
                        {prod.inStock ? `${prod.quantity} in stock` : 'Out of stock'}
                      </p>
                      <p className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                        {formatCurrency(prod.sellingPrice, currency)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!prod.inStock}
                      onClick={() => onConfirmSingleAdd(prod)}
                      className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      {prod.inStock ? 'Add' : 'Sold Out'}
                    </button>
                  </div>
                ))}
              </div>
            )}

          {/* Customer Order Support Card */}
          {msg.data?.orderSupport && (
            <div className="w-full rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
              {!msg.data.orderSupport.authenticated ? (
                <div className="space-y-2">
                  <p className="font-semibold text-slate-900">Sign in to check personal orders</p>
                  <p className="text-[11px] text-slate-600">
                    Order details are strictly private to your signed-in StockPilot customer account.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateAndClose({ page: 'auth', mode: 'login' })}
                    className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Customer Sign In
                  </button>
                </div>
              ) : msg.data.orderSupport.orders.length > 0 ? (
                <div className="space-y-2">
                  {msg.data.orderSupport.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">{ord.orderNumber}</span>
                        <span className="font-semibold text-emerald-700">{ord.orderStatus}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {ord.paymentMethod} ({ord.paymentStatus.toUpperCase()}) ·{' '}
                        {formatCurrency(ord.totalAmount, currency)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {ord.courierName}
                        {ord.trackingNumber ? ` · Tracking: ${ord.trackingNumber}` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateAndClose({ page: 'account', tab: 'orders', orderId: ord.id })
                        }
                        className="pt-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        View Full Order Details →
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-600">
                  Store Helpline: {msg.data.orderSupport.policies.storePhone}
                </p>
              )}
            </div>
          )}
        </div>
      ))}

      {sending && (
        <div className="flex items-start">
          <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600 shadow-xs">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            <span>Checking live store inventory...</span>
          </div>
        </div>
      )}
    </>
  );
});

export function AiShoppingAssistant({ currency = 'PKR', onNavigate }: AiShoppingAssistantProps) {
  const { customer } = useCustomerAuth();
  const { addToCart, drawerOpen } = useCart();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages, sending]);

  // Close AI Assistant cleanly when clicking outside or pressing Escape
  useEffect(() => {
    if (!open) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.target instanceof Node && !panel.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const buildCleanHistory = useCallback((sourceMessages: ChatMessage[]) => {
    // Keep completed turns and skip orphaned user messages that ended in an error bubble
    const completed: ChatMessage[] = [];
    for (let i = 0; i < sourceMessages.length; i++) {
      const curr = sourceMessages[i];
      if (curr.error) continue;
      if (curr.role === 'user' && sourceMessages[i + 1]?.error) continue;
      completed.push(curr);
    }
    return completed.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.length > 400 ? `${m.text.slice(0, 400)}...` : m.text,
    }));
  }, []);

  const executeChatRequest = useCallback(
    async (trimmed: string, historySource: ChatMessage[], appendUserMessage: boolean, removeErrorId?: string) => {
      if (!trimmed || inFlightRef.current) return;
      inFlightRef.current = true;

      const historyPayload = buildCleanHistory(historySource);
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
      };

      setMessages((prev) => {
        const filtered = removeErrorId ? prev.filter((m) => m.id !== removeErrorId) : prev;
        return appendUserMessage ? [...filtered, userMsg] : filtered;
      });
      if (appendUserMessage) {
        setInput('');
      }
      setSending(true);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      let timedOut = false;
      const timeoutHandle = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 35000);

      try {
        const fetcher = customer ? customerApiRequest : publicApiRequest;
        const response = await fetcher<AssistantChatResponse>('/api/store/assistant/chat', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            history: historyPayload,
          }),
        });

        if (
          !response ||
          typeof response !== 'object' ||
          typeof response.reply !== 'string' ||
          !response.reply.trim()
        ) {
          throw new Error('AI Shopping Assistant returned an invalid or empty response. Please tap Retry Request.');
        }

        const planItems = Array.isArray(response.groceryPlan?.items)
          ? response.groceryPlan.items
          : [];

        const editablePlan: EditablePlanRow[] | undefined =
          planItems.length > 0
            ? planItems.map((item) => ({
                product: item,
                qty: Math.max(1, item.recommendedQty || 1),
                selected: true,
              }))
            : undefined;

        const safeReply = response.reply.trim();
        const normalizedData: AssistantChatResponse = {
          ...response,
          reply: safeReply,
          suggestedProducts: Array.isArray(response.suggestedProducts) ? response.suggestedProducts : [],
          comparison: response.comparison ?? null,
          alternatives: response.alternatives ?? null,
          groceryPlan: response.groceryPlan ?? null,
          orderSupport: response.orderSupport ?? null,
        };

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: safeReply,
            data: normalizedData,
            editablePlan,
          },
        ]);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && !timedOut) {
          return;
        }
        const errorText = timedOut
          ? 'The assistant took too long to respond. Please tap Retry Request.'
          : err instanceof Error && err.message.trim()
            ? err.message
            : 'Unable to reach AI Shopping Assistant right now. Please try again.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: errorText,
            error: true,
          },
        ]);
      } finally {
        window.clearTimeout(timeoutHandle);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        setSending(false);
      }
    },
    [buildCleanHistory, customer]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      await executeChatRequest(trimmed, messagesRef.current, true);
    },
    [executeChatRequest]
  );

  const retryFailedMessage = useCallback(
    async (errorMsgId: string, promptText: string) => {
      const currentMessages = messagesRef.current;
      const errIdx = currentMessages.findIndex((m) => m.id === errorMsgId);
      const preErrorSlice = errIdx > 0 ? currentMessages.slice(0, errIdx) : currentMessages;
      await executeChatRequest(promptText.trim(), preErrorSlice, false, errorMsgId);
    },
    [executeChatRequest]
  );

  const updatePlanItemQty = useCallback((msgId: string, productId: string, delta: number) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.editablePlan) return m;
        return {
          ...m,
          editablePlan: m.editablePlan.map((row) =>
            row.product.id === productId
              ? {
                  ...row,
                  qty: Math.min(row.product.quantity, Math.max(1, row.qty + delta)),
                }
              : row
          ),
        };
      })
    );
  }, []);

  const togglePlanItem = useCallback((msgId: string, productId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.editablePlan) return m;
        return {
          ...m,
          editablePlan: m.editablePlan.map((row) =>
            row.product.id === productId ? { ...row, selected: !row.selected } : row
          ),
        };
      })
    );
  }, []);

  const removePlanItem = useCallback((msgId: string, productId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.editablePlan) return m;
        return {
          ...m,
          editablePlan: m.editablePlan.filter((row) => row.product.id !== productId),
        };
      })
    );
  }, []);

  const handleConfirmSingleAdd = useCallback(
    async (item: AssistantProductItem) => {
      if (!item.inStock) {
        showToast(`"${item.name}" is currently out of stock.`, 'error');
        return;
      }
      try {
        const fetcher = customer ? customerApiRequest : publicApiRequest;
        const verified = await fetcher<{
          approvedItems: Array<{ product: StorefrontProduct; approvedQuantity: number }>;
          rejectedItems: Array<{ productId: string; name: string; reason: string }>;
        }>('/api/store/assistant/cart-confirm', {
          method: 'POST',
          body: JSON.stringify({
            confirmed: true,
            items: [{ productId: item.id, quantity: 1 }],
          }),
        });
        for (const approved of verified.approvedItems) {
          addToCart(approved.product, approved.approvedQuantity, false);
        }
        if (verified.rejectedItems.length > 0) {
          showToast(verified.rejectedItems[0].reason, 'error');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not add item to cart.', 'error');
      }
    },
    [addToCart, customer, showToast]
  );

  const handleConfirmPlanToCart = useCallback(
    async (msgId: string, rows: EditablePlanRow[]) => {
      const selectedRows = rows.filter((r) => r.selected && r.qty > 0);
      if (selectedRows.length === 0) {
        showToast('Select at least one grocery item first.', 'error');
        return;
      }

      setConfirmingMsgId(msgId);
      try {
        const fetcher = customer ? customerApiRequest : publicApiRequest;
        const verified = await fetcher<{
          approvedItems: Array<{ product: StorefrontProduct; approvedQuantity: number }>;
          rejectedItems: Array<{ productId: string; name: string; reason: string }>;
        }>('/api/store/assistant/cart-confirm', {
          method: 'POST',
          body: JSON.stringify({
            confirmed: true,
            items: selectedRows.map((r) => ({
              productId: r.product.id,
              quantity: r.qty,
            })),
          }),
        });

        for (const approved of verified.approvedItems) {
          addToCart(approved.product, approved.approvedQuantity, false);
        }

        if (verified.rejectedItems.length > 0) {
          showToast(verified.rejectedItems[0].reason, 'info');
        } else {
          showToast(
            `Confirmed and added ${verified.approvedItems.length} item(s) to your cart.`,
            'success'
          );
        }

        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, confirmedAdded: true } : m))
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Cart confirmation failed.', 'error');
      } finally {
        setConfirmingMsgId(null);
      }
    },
    [addToCart, customer, showToast]
  );

  const handleNavigateAndClose = useCallback(
    (route: StoreRoute) => {
      setOpen(false);
      onNavigate(route);
    },
    [onNavigate]
  );

  // Hide floating launcher while slide-out cart drawer is open so controls never collide
  if (drawerOpen && !open) {
    return null;
  }

  return (
    <>
      {/* Elevated 3D Floating Launcher */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open StockPilot AI Shopping Assistant"
          className="fixed right-4 bottom-4 z-40 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-900 px-4 py-3 text-xs font-semibold text-white shadow-[0_14px_30px_-8px_rgba(5,150,105,0.45)] ring-1 ring-white/20 transition-all duration-200 hover:-translate-y-0.5 hover:from-emerald-700 hover:to-emerald-600 sm:right-6 sm:bottom-6"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <span className="whitespace-nowrap">Shopping Assistant</span>
        </button>
      )}

      {/* Slide-up / Corner Chat Panel */}
      {open && (
        <section
          ref={panelRef}
          aria-label="StockPilot AI Shopping Assistant"
          className="fixed inset-x-3 bottom-3 z-50 flex h-[min(82vh,640px)] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-16px_rgba(15,23,42,0.35)] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[420px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950 px-4 py-3.5 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-inner">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-white">StockPilot Assistant</h2>
                <p className="truncate text-[11px] text-emerald-200/90">
                  English · اردو · Roman Urdu · Live PKR Stock
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI Shopping Assistant"
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages Scroll Viewport */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-slate-50 p-4 space-y-4">
            <AssistantMessagesView
              messages={messages}
              sending={sending}
              confirmingMsgId={confirmingMsgId}
              currency={currency}
              onQuickPrompt={sendMessage}
              onRetryFailedMessage={retryFailedMessage}
              onTogglePlanItem={togglePlanItem}
              onUpdatePlanItemQty={updatePlanItemQty}
              onRemovePlanItem={removePlanItem}
              onConfirmPlanToCart={handleConfirmPlanToCart}
              onConfirmSingleAdd={handleConfirmSingleAdd}
              onNavigateAndClose={handleNavigateAndClose}
            />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="border-t border-slate-200 bg-white p-3"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="auto"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask in English, اردو, or Roman Urdu..."
                disabled={sending}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
