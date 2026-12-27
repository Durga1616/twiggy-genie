'use client';

import { useEffect, useState } from 'react';
import { Copy, Check, LogOut, ShieldCheck, Terminal, Save } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { AuthModal } from '@/components/AuthModal';
import { CITIES, KNOWN_ALLERGENS, type Diet, type PublicUserProfile } from '@/lib/types';

export default function ProfilePage() {
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [token, setToken] = useState<string>('');
  const [authOpen, setAuthOpen] = useState(false);

  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<'token' | 'cursor' | null>(null);

  const hydrate = (u: PublicUserProfile, t?: string) => {
    setUser(u);
    if (t) setToken(t);
    setName(u.name);
    setCity(u.city);
    setAddress(u.address);
    setDiet(u.diet);
    setAllergens(u.allergens);
    setBudget(u.budget);
  };

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const d = await res.json();
        if (d.user) hydrate(d.user, d.token);
      }
    })();
  }, []);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, city, address, diet, allergens, budget: Number(budget) }),
    });
    const d = await res.json();
    if (res.ok) {
      hydrate(d.profile, d.token);
      setSavedMsg('Profile saved! New diet & allergen guardrails apply immediately.');
      setTimeout(() => setSavedMsg(null), 4000);
    }
    setSaving(false);
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setToken('');
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app.vercel.app';
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: `${origin}/mcp`,
          headers: {
            Authorization: `Bearer ${token || 'YOUR_TOKEN'}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = async (txt: string, kind: 'token' | 'cursor') => {
    await navigator.clipboard?.writeText(txt).catch(() => {});
    setCopied(kind);
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={user} onOpenAuth={() => setAuthOpen(true)} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Profile & MCP Setup</h1>
            <p className="text-sm text-stone-500">
              Manage your dietary guardrails and connect Claude Desktop, Cursor, or MCP Inspector.
            </p>
          </div>
          {user && (
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Log out
            </button>
          )}
        </div>

        {!user ? (
          <div className="rounded-2xl border border-[var(--border)] bg-white p-10 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-orange-400" />
            <h2 className="mt-3 text-base font-bold text-stone-900">Sign in to manage your profile & MCP token</h2>
            <button
              onClick={() => setAuthOpen(true)}
              className="mt-4 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-white"
            >
              Sign In
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Profile form */}
            <form onSubmit={handleSave} className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-stone-900">Safety & Delivery Profile</h2>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                  >
                    {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Delivery Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Blocked Allergens (enforced in code)</label>
                <div className="flex flex-wrap gap-1.5">
                  {KNOWN_ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'bg-red-100 text-red-800 border border-red-300'
                            : 'bg-stone-100 text-stone-600 border border-transparent hover:bg-stone-200'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Default Budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-orange-400"
                />
              </div>

              {savedMsg && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{savedMsg}</p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving…' : 'Save Profile'}
              </button>
            </form>

            {/* MCP Connection Card */}
            <div className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-orange-600" />
                <h2 className="text-base font-bold text-stone-900">Connect External MCP Client</h2>
              </div>

              <p className="text-xs text-stone-600">
                Endpoint: <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono">{origin}/mcp</code> (Streamable HTTP with Bearer auth).
              </p>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700">Your Bearer Token</span>
                  <button
                    onClick={() => copyText(token, 'token')}
                    className="flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline"
                  >
                    {copied === 'token' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'token' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="max-h-20 overflow-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] text-emerald-300 break-all whitespace-pre-wrap">
                  {token}
                </pre>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700">Cursor / MCP Client JSON</span>
                  <button
                    onClick={() => copyText(cursorConfig, 'cursor')}
                    className="flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline"
                  >
                    {copied === 'cursor' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'cursor' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="overflow-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] text-stone-200">
                  {cursorConfig}
                </pre>
              </div>

              <div className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600 space-y-1">
                <p className="font-semibold text-stone-800">Automated Test Token API</p>
                <code className="block font-mono text-[11px] text-stone-700">
                  POST /api/eval/token {`{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`}
                </code>
              </div>
            </div>
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(u) => {
          void (async () => {
            const res = await fetch('/api/auth/me');
            const d = await res.json();
            hydrate(u, d.token);
          })();
        }}
      />
    </div>
  );
}
