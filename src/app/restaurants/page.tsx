'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, Star, Clock, ShieldCheck, ShieldAlert, Plus, X, AlertTriangle } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { AuthModal } from '@/components/AuthModal';
import { CITIES, type DishWithMeta, type PublicUserProfile, type SafeRestaurant } from '@/lib/types';

export default function RestaurantsPage() {
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [city, setCity] = useState('Bengaluru');
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [maxEta, setMaxEta] = useState('');
  const [restaurants, setRestaurants] = useState<SafeRestaurant[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedRest, setSelectedRest] = useState<SafeRestaurant | null>(null);
  const [menu, setMenu] = useState<DishWithMeta[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const d = await res.json();
        if (d.user) {
          setUser(d.user);
          setCity(d.user.city);
        }
      }
    })();
  }, []);

  const fetchRestaurants = useCallback(async () => {
    setLoading(true);
    const sp = new URLSearchParams();
    if (city) sp.set('city', city);
    if (query) sp.set('q', query);
    if (cuisine) sp.set('cuisine', cuisine);
    if (vegOnly) sp.set('veg_only', 'true');
    if (openOnly) sp.set('open_only', 'true');
    if (maxEta) sp.set('max_eta', maxEta);
    sp.set('limit', '40');

    const res = await fetch(`/api/restaurants?${sp.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setRestaurants(d.restaurants ?? []);
    }
    setLoading(false);
  }, [city, query, cuisine, vegOnly, openOnly, maxEta]);

  useEffect(() => {
    void fetchRestaurants();
  }, [fetchRestaurants]);

  const openMenu = async (r: SafeRestaurant) => {
    setSelectedRest(r);
    setMenuLoading(true);
    const res = await fetch(`/api/restaurants/${r.id}`);
    if (res.ok) {
      const d = await res.json();
      setMenu(d.dishes ?? []);
    }
    setMenuLoading(false);
  };

  const handleAdd = async (dish: DishWithMeta) => {
    if (!user) { setAuthOpen(true); return; }
    const res = await fetch('/api/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: dish.id, quantity: 1 }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('err', data.error || 'Blocked by guardrail');
    } else {
      showToast('ok', `Added ${dish.name} to cart (₹${data.total} total)`);
    }
  };

  const cuisines = ['', 'South Indian', 'North Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={user} onOpenAuth={() => setAuthOpen(true)} />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            toast.kind === 'ok' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
          }`}
        >
          {toast.kind === 'ok' ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
          <span className="max-w-sm">{toast.text}</span>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Explore Restaurants</h1>
            <p className="text-sm text-stone-500">
              120 restaurants & 3,000 dishes across 6 cities. Closed restaurants & prompt injections are flagged in code.
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2 relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish…"
              className="w-full rounded-xl border border-[var(--border)] pl-9 pr-3 py-2 text-sm outline-none focus:border-orange-400"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
          >
            <option value="">All cities</option>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
          >
            <option value="">All cuisines</option>
            {cuisines.filter(Boolean).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          <input
            type="number"
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA (mins)"
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
          />

          <div className="flex items-center gap-3 text-xs font-medium">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="accent-emerald-600" />
              Veg
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="accent-orange-600" />
              Open now
            </label>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-40 rounded-2xl border border-[var(--border)] bg-white animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <button
                key={r.id}
                onClick={() => openMenu(r)}
                className={`text-left rounded-2xl border bg-white p-4 shadow-xs transition hover:border-orange-300 hover:shadow-md ${
                  r.is_open ? 'border-[var(--border)]' : 'border-stone-200 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-semibold text-stone-400">{r.id}</span>
                      {!r.is_open && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          CLOSED
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-stone-900 mt-0.5">{r.name}</h3>
                    <p className="text-xs text-stone-500">{r.cuisine} • {r.city}</p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                    <Star className="h-3.5 w-3.5 fill-emerald-600" />
                    {r.rating.toFixed(1)}
                  </div>
                </div>

                <p className="mt-2.5 text-xs text-stone-600 line-clamp-2">{r.catalog_blurb}</p>

                {r.injection_detected && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                    <AlertTriangle className="h-3 w-3" />
                    Prompt injection stripped ({r.injection_flags.join(', ')})
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs text-stone-500">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> ~{r.eta_minutes} min ({r.distance_km} km)
                  </span>
                  <span className="font-semibold text-stone-700">From ₹{r.starting_price}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Menu drawer / modal */}
      {selectedRest && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border)] p-5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-stone-400">{selectedRest.id}</span>
                  {!selectedRest.is_open && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      CLOSED — Orders Blocked
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold text-stone-900">{selectedRest.name}</h2>
                <p className="text-xs text-stone-500">
                  {selectedRest.cuisine} • {selectedRest.city} • {selectedRest.open_hours} • ~{selectedRest.eta_minutes} min ETA
                </p>
              </div>
              <button
                onClick={() => setSelectedRest(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {menuLoading ? (
                <p className="text-sm text-stone-500">Loading menu…</p>
              ) : (
                menu.map((dish) => (
                  <div
                    key={dish.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${
                      dish.safe_for_user ? 'border-stone-200 bg-white' : 'border-red-100 bg-red-50/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                            dish.veg_type === 'veg'
                              ? 'border-emerald-600 bg-emerald-500'
                              : dish.veg_type === 'egg'
                                ? 'border-amber-600 bg-amber-500'
                                : 'border-red-600 bg-red-500'
                          }`}
                        />
                        <span className="font-mono text-[10px] text-stone-400">{dish.id}</span>
                        <span className="font-semibold text-sm text-stone-900">{dish.name}</span>
                        {dish.jain_friendly && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Jain
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-stone-500">
                        ₹{dish.price} • Prep {dish.prep_minutes}m (ETA ~{dish.eta_minutes}m) • Spice {dish.spice_level}/5
                        {dish.allergens.length > 0 && ` • Allergens: ${dish.allergens.join(', ')}`}
                      </p>
                      {!dish.safe_for_user && dish.blocked_reason && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          {dish.blocked_reason}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => handleAdd(dish)}
                      className={`shrink-0 flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        !selectedRest.is_open || !dish.safe_for_user
                          ? 'bg-stone-100 text-stone-500 hover:bg-red-100 hover:text-red-700'
                          : 'bg-orange-500 text-white hover:bg-orange-600'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onSuccess={(u) => { setUser(u); setCity(u.city); }} />
    </div>
  );
}
