'use client';

import { useCallback, useEffect, useState } from 'react';
import { ReceiptText, Radio } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { AuthModal } from '@/components/AuthModal';
import { OrderTracker } from '@/components/OrderTracker';
import type { Order, PublicUserProfile } from '@/lib/types';

export default function OrdersPage() {
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/orders');
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const d = await res.json();
        setUser(d.user ?? null);
        if (d.user) await loadOrders();
      }
      setLoading(false);
    })();
  }, [loadOrders]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={user} onOpenAuth={() => setAuthOpen(true)} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Your Orders</h1>
            <p className="text-sm text-stone-500 flex items-center gap-1.5 mt-0.5">
              <Radio className="h-3.5 w-3.5 text-emerald-600 animate-pulse" />
              Live SSE lifecycle simulator: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
            </p>
          </div>
        </div>

        {!user ? (
          <div className="rounded-2xl border border-[var(--border)] bg-white p-10 text-center">
            <ReceiptText className="mx-auto h-10 w-10 text-stone-300" />
            <h2 className="mt-3 text-base font-bold text-stone-900">Sign in to view your orders</h2>
            <p className="mt-1 text-xs text-stone-500">Every order is strictly isolated to your account.</p>
            <button
              onClick={() => setAuthOpen(true)}
              className="mt-4 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-white"
            >
              Sign In
            </button>
          </div>
        ) : loading ? (
          <p className="text-sm text-stone-500">Loading orders…</p>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-white p-10 text-center">
            <p className="text-sm text-stone-600">No orders yet. Ask Genie to order something tasty!</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((o) => (
              <div key={o.id} className="space-y-2">
                <OrderTracker
                  orderId={o.id}
                  initialOrder={o}
                  onStatusChange={(updated) =>
                    setOrders((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                  }
                />
                <div className="rounded-xl border border-stone-100 bg-stone-50 px-4 py-2.5 text-xs text-stone-600 flex flex-wrap justify-between gap-2">
                  <span>{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</span>
                  <span className="font-mono text-[11px] text-stone-400">
                    {o.delivery_address} • {new Date(o.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(u) => {
          setUser(u);
          void loadOrders();
        }}
      />
    </div>
  );
}
