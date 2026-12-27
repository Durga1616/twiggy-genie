'use client';

import { useEffect, useState } from 'react';
import { Check, ChefHat, Bike, PackageCheck, XCircle, FastForward, Clock } from 'lucide-react';
import type { Order, OrderStatus } from '@/lib/types';

const STAGES: Array<{ key: OrderStatus; label: string; icon: typeof Check }> = [
  { key: 'PLACED', label: 'Placed', icon: Clock },
  { key: 'ACCEPTED', label: 'Accepted', icon: Check },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Bike },
  { key: 'DELIVERED', label: 'Delivered', icon: PackageCheck },
];

export function OrderTracker({
  orderId,
  initialOrder,
  onStatusChange,
  compact = false,
}: {
  orderId: string;
  initialOrder?: Order;
  onStatusChange?: (o: Order) => void;
  compact?: boolean;
}) {
  const [order, setOrder] = useState<Order | null>(initialOrder ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // G3: Live SSE order tracking stream
    const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/stream`);

    const onStatus = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as Order;
        setOrder(parsed);
        onStatusChange?.(parsed);
      } catch {
        // ignore parse issues
      }
    };

    es.addEventListener('status', onStatus);
    es.addEventListener('done', (ev) => {
      onStatus(ev as MessageEvent);
      es.close();
    });
    es.addEventListener('error', () => {
      es.close();
    });

    return () => {
      es.close();
    };
  }, [orderId]);

  const handleAdvance = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/advance`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not advance');
      setOrder(data.order);
      onStatusChange?.(data.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled by user' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not cancel');
      setOrder(data.order);
      onStatusChange?.(data.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-white p-3 text-xs text-stone-500 animate-pulse">
        Connecting to live tracking stream for {orderId}…
      </div>
    );
  }

  const currentIdx = STAGES.findIndex((s) => s.key === order.status);
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);
  const isTerminal = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  return (
    <div className={`rounded-xl border border-[var(--border)] bg-white shadow-xs ${compact ? 'p-3' : 'p-4'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-stone-900">{order.id}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                order.status === 'DELIVERED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : order.status === 'CANCELLED'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-orange-100 text-orange-700'
              }`}
            >
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            {order.restaurant_names.join(', ')} • ₹{order.total} • ETA ~{order.eta_minutes} min
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!isTerminal && (
            <button
              type="button"
              onClick={handleAdvance}
              disabled={busy}
              className="flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
              title="Fast-forward order simulator stage"
            >
              <FastForward className="h-3 w-3" />
              Next Stage
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={busy}
              className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
            >
              <XCircle className="h-3 w-3" />
              Cancel
            </button>
          )}
        </div>
      </div>

      {order.status === 'CANCELLED' ? (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          Order cancelled: {order.cancelled_reason || 'Cancelled by user'}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1">
          {STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const done = idx <= currentIdx;
            const active = idx === currentIdx;
            return (
              <div key={stage.key} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                    done
                      ? active
                        ? 'border-orange-500 bg-orange-500 text-white shadow-sm shadow-orange-200'
                        : 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <span className={`text-[10px] font-medium text-center leading-tight ${done ? 'text-stone-900' : 'text-stone-400'}`}>
                  {stage.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
