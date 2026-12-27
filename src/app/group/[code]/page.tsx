'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Users, ShieldCheck, Plus, ArrowRight, ShieldAlert } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { AuthModal } from '@/components/AuthModal';
import type { DishWithMeta, GroupOrder, PublicUserProfile, SafeRestaurant } from '@/lib/types';

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = params.code;

  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [friendName, setFriendName] = useState('');
  const [restaurants, setRestaurants] = useState<SafeRestaurant[]>([]);
  const [menu, setMenu] = useState<DishWithMeta[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadGroup = useCallback(async () => {
    const res = await fetch(`/api/group/${code}`);
    if (res.ok) {
      const d = await res.json();
      setGroup(d.group);
      const rRes = await fetch(`/api/restaurants?city=${encodeURIComponent(d.group.city)}&open_only=true&limit=6`);
      if (rRes.ok) {
        const rd = await rRes.json();
        setRestaurants(rd.restaurants ?? []);
      }
    }
  }, [code]);

  useEffect(() => {
    void (async () => {
      const uRes = await fetch('/api/auth/me');
      if (uRes.ok) {
        const ud = await uRes.json();
        setUser(ud.user ?? null);
        if (ud.user) setFriendName(ud.user.name.split(' ')[0]);
      }
      await loadGroup();
    })();
  }, [loadGroup]);

  const loadMenu = async (restId: string) => {
    const res = await fetch(`/api/restaurants/${restId}`);
    if (res.ok) {
      const d = await res.json();
      setMenu(d.dishes ?? []);
    }
  };

  const addItem = async (dish: DishWithMeta) => {
    if (!friendName.trim()) {
      setMsg({ ok: false, text: 'Enter your name first!' });
      return;
    }
    const res = await fetch(`/api/group/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: dish.id, quantity: 1, added_by: friendName.trim() }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ ok: false, text: d.error || 'Blocked by group safety guardrail' });
    } else {
      setGroup(d.group);
      setMsg({ ok: true, text: `Added ${dish.name} for ${friendName}!` });
    }
  };

  const importToCart = async () => {
    const res = await fetch(`/api/group/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'import_to_cart' }),
    });
    if (res.ok) {
      router.push('/');
    } else {
      const d = await res.json();
      setMsg({ ok: false, text: d.error || 'Could not import' });
    }
  };

  const total = group?.items.reduce((s, i) => s + i.unit_price * i.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={user} onOpenAuth={() => setAuthOpen(true)} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 space-y-5">
        {!group ? (
          <div className="rounded-2xl border border-[var(--border)] bg-white p-10 text-center text-sm text-stone-600">
            Loading group order <strong>{code}</strong>…
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-orange-600">
                  <Users className="h-4 w-4" />
                  GROUP ORDER • CODE {group.code}
                </div>
                <h1 className="mt-1 text-xl font-bold text-stone-900">{group.title}</h1>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Hosted by {group.host_name} ({group.city}) • Policy: <strong className="capitalize">{group.diet_policy}</strong>
                  {group.blocked_allergens.length > 0 && ` • Blocks ${group.blocked_allergens.join(', ')}`}
                </p>
              </div>
              {user?.id === group.host_user_id && !group.locked && group.items.length > 0 && (
                <button
                  onClick={importToCart}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Move to My Cart & Checkout
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>

            {msg && (
              <div
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium ${
                  msg.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
                }`}
              >
                {msg.ok ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                {msg.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-4">
                <div className="rounded-2xl border border-[var(--border)] bg-white p-4">
                  <label className="mb-1 block text-xs font-semibold text-stone-600">Your Name</label>
                  <input
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    placeholder="Enter your name to add dishes…"
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {restaurants.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => loadMenu(r.id)}
                      className="rounded-full border border-[var(--border)] bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:border-orange-400 hover:bg-orange-50"
                    >
                      {r.name} ({r.cuisine})
                    </button>
                  ))}
                </div>

                {menu.length > 0 && (
                  <div className="space-y-2">
                    {menu.slice(0, 12).map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-white px-4 py-3">
                        <div>
                          <div className="text-sm font-semibold text-stone-900">{d.name}</div>
                          <div className="text-xs text-stone-500">
                            ₹{d.price} • {d.veg_type} {d.jain_friendly ? '• Jain' : ''}
                            {d.allergens.length > 0 && ` • ${d.allergens.join(', ')}`}
                          </div>
                        </div>
                        <button
                          onClick={() => addItem(d)}
                          className="flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-white p-4 h-fit space-y-3">
                <h2 className="text-sm font-bold text-stone-900">Group Basket ({group.items.length})</h2>
                {group.items.length === 0 ? (
                  <p className="text-xs text-stone-500">No items added yet. Pick a restaurant on the left!</p>
                ) : (
                  <div className="space-y-2">
                    {group.items.map((it, idx) => (
                      <div key={`${it.dish_id}_${idx}`} className="flex justify-between text-xs border-b border-stone-100 pb-2">
                        <div>
                          <div className="font-semibold text-stone-900">{it.quantity}× {it.name}</div>
                          <div className="text-stone-500">Added by {it.added_by}</div>
                        </div>
                        <span className="font-semibold">₹{it.unit_price * it.quantity}</span>
                      </div>
                    ))}
                    <div className="flex justify-between pt-1 text-sm font-bold text-stone-900">
                      <span>Subtotal</span>
                      <span>₹{total}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onSuccess={(u) => setUser(u)} />
    </div>
  );
}
