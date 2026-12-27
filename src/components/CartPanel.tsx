'use client';

import { useState } from 'react';
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Clock,
  ShieldAlert,
  Share2,
  Check,
  Sparkles,
} from 'lucide-react';
import type { CartView } from '@/lib/types';

export function CartPanel({
  cart,
  onUpdateQty,
  onClear,
  onPreviewOrder,
  onCreateGroup,
  busy,
}: {
  cart: CartView | null;
  onUpdateQty: (dishId: string, qty: number) => Promise<void>;
  onClear: () => Promise<void>;
  onPreviewOrder: () => Promise<void>;
  onCreateGroup?: () => Promise<void>;
  busy?: boolean;
}) {
  const [groupLink, setGroupLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGroupShare = async () => {
    const res = await fetch('/api/group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Twiggy Group Order' }),
    });
    const data = await res.json();
    if (res.ok && data.share_path) {
      const full = `${window.location.origin}${data.share_path}`;
      setGroupLink(full);
      await navigator.clipboard?.writeText(full).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
      onCreateGroup?.();
    }
  };

  const items = cart?.items ?? [];

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-[var(--border)] bg-white shadow-xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-700">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900">Live Cart</h3>
            <p className="text-[11px] text-stone-500">
              {cart?.item_count ?? 0} item{(cart?.item_count ?? 0) === 1 ? '' : 's'}
              {cart && cart.eta_minutes > 0 ? ` • ~${cart.eta_minutes} min ETA` : ''}
            </p>
          </div>
        </div>
        {items.length > 0 && (
          <button
            onClick={onClear}
            disabled={busy}
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-red-50 hover:text-red-600"
            title="Clear cart"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
            <p className="mt-1 max-w-[200px] text-xs text-stone-500">
              Ask Genie to pick something safe & tasty, or browse restaurants.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.dish_id}
              className="rounded-xl border border-stone-100 bg-stone-50/70 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                        item.veg_type === 'veg'
                          ? 'border-emerald-600 bg-emerald-500'
                          : item.veg_type === 'egg'
                            ? 'border-amber-600 bg-amber-500'
                            : 'border-red-600 bg-red-500'
                      }`}
                    />
                    <span className="truncate text-sm font-semibold text-stone-900">
                      {item.name}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                    {item.restaurant_name}
                    {item.jain_friendly ? ' • Jain' : ''}
                    {item.spice_level > 0 ? ` • ${'🌶'.repeat(Math.min(item.spice_level, 3))}` : ''}
                  </p>
                </div>
                <span className="text-sm font-bold text-stone-900 shrink-0">
                  ₹{item.unit_price * item.quantity}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-stone-500">₹{item.unit_price} each</span>
                <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white p-0.5">
                  <button
                    onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                    disabled={busy}
                    className="rounded p-1 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                  <button
                    onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                    disabled={busy}
                    className="rounded p-1 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}

        {cart?.requires_high_value_confirm && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              Total exceeds <strong>₹2,000</strong>. Genie & MCP require a <strong>second explicit confirmation</strong> before placing this order.
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)] bg-stone-50/70 p-4 space-y-3">
        {items.length > 0 && cart && (
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Delivery fee {cart.delivery_fee === 0 && '(Free > ₹499)'}</span>
              <span>₹{cart.delivery_fee}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>GST (5%)</span>
              <span>₹{cart.taxes}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-stone-500 pt-0.5">
              <Clock className="h-3 w-3" /> Estimated delivery in ~{cart.eta_minutes} mins
            </div>
          </div>
        )}

        <button
          onClick={onPreviewOrder}
          disabled={items.length === 0 || busy}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" />
          Preview Order with Genie
        </button>

        <button
          type="button"
          onClick={handleGroupShare}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-white py-2 text-xs font-semibold text-stone-700 transition hover:border-orange-300 hover:bg-orange-50/40"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
          {copied ? 'Group Link Copied!' : 'Start Group Order Link'}
        </button>
        {groupLink && (
          <a
            href={groupLink}
            className="block truncate text-center text-[11px] font-medium text-orange-600 hover:underline"
          >
            {groupLink}
          </a>
        )}
      </div>
    </aside>
  );
}
