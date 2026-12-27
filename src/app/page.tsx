'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Terminal, Sparkles, Clock } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { GenieChat } from '@/components/GenieChat';
import { CartPanel } from '@/components/CartPanel';
import { AuthModal } from '@/components/AuthModal';
import { OrderTracker } from '@/components/OrderTracker';
import type { CartView, PublicUserProfile } from '@/lib/types';

export default function HomePage() {
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [suggestions, setSuggestions] = useState<{
    preferences?: { usual_prompt: string | null };
    timeSuggestions?: { slot: string; greeting: string; suggested_prompts: string[] };
  } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [trigger, setTrigger] = useState<{ id: number; prompt: string } | null>(null);

  const loadSession = useCallback(async () => {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      setUser(data.user ?? null);
      return data.user as PublicUserProfile | null;
    }
    return null;
  }, []);

  const loadCart = useCallback(async () => {
    const res = await fetch('/api/cart');
    if (res.ok) {
      setCart(await res.json());
    } else {
      setCart(null);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    const res = await fetch('/api/suggestions');
    if (res.ok) {
      setSuggestions(await res.json());
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const u = await loadSession();
      if (u) {
        await Promise.all([loadCart(), loadSuggestions()]);
      }
    })();
  }, [loadSession, loadCart, loadSuggestions]);

  const handleAuthSuccess = async (u: PublicUserProfile) => {
    setUser(u);
    await Promise.all([loadCart(), loadSuggestions()]);
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    if (!user) { setAuthOpen(true); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/cart', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dish_id: dishId, quantity: qty }),
      });
      if (res.ok) setCart(await res.json());
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await fetch('/api/cart', { method: 'DELETE' });
      if (res.ok) setCart(await res.json());
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!user) { setAuthOpen(true); return; }
    setTrigger({ id: Date.now(), prompt: 'Preview my cart and show the total before ordering' });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar user={user} onOpenAuth={() => setAuthOpen(true)} cartCount={cart?.item_count ?? 0} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
        {/* Compact hero / guardrail bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white px-4 py-2.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
              <Sparkles className="h-3.5 w-3.5 text-orange-500" />
              {suggestions?.timeSuggestions?.slot ?? 'AI Food Ordering'}
            </span>
            <span className="hidden text-stone-300 sm:inline">|</span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Code-enforced allergen, diet & injection guardrails
            </span>
            <span className="hidden items-center gap-1 text-stone-600 lg:inline-flex">
              <Terminal className="h-3.5 w-3.5" />
              Remote MCP endpoint: <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px]">/mcp</code>
            </span>
          </div>

          {!user && (
            <button
              onClick={() => setAuthOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700 border border-orange-200 transition hover:bg-orange-100"
            >
              <Clock className="h-3.5 w-3.5" />
              Try Demo Account (Aarav • Veg, No Peanuts)
            </button>
          )}
        </div>

        {/* Active live order banner */}
        {activeOrderId && (
          <OrderTracker orderId={activeOrderId} compact />
        )}

        {/* Split workspace */}
        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12 min-h-[620px] lg:h-[calc(100vh-180px)]">
          <div className="lg:col-span-8 min-h-[520px] lg:h-full">
            <GenieChat
              user={user}
              suggestions={suggestions}
              onCartChanged={loadCart}
              onOrderPlaced={(id) => setActiveOrderId(id)}
              onRequireAuth={() => setAuthOpen(true)}
              externalTrigger={trigger}
            />
          </div>
          <div className="lg:col-span-4 min-h-[420px] lg:h-full">
            <CartPanel
              cart={cart}
              onUpdateQty={handleUpdateQty}
              onClear={handleClear}
              onPreviewOrder={handlePreview}
              busy={busy}
            />
          </div>
        </div>
      </main>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onSuccess={handleAuthSuccess} />
    </div>
  );
}
